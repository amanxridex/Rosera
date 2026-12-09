import csv
import datetime
import difflib
import html
import importlib.util
import io
import json
import os
import re
import sqlite3
import sys
import time
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile
from html.parser import HTMLParser


def has_pkg(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


def safe_ident(name: str) -> str:
    cleaned = re.sub(r'[^A-Za-z0-9_]', '_', (name or '').strip())
    if not cleaned:
        cleaned = 'col'
    if cleaned[0].isdigit():
        cleaned = '_' + cleaned
    return cleaned


def quote_ident(name: str) -> str:
    return '"' + str(name).replace('"', '""') + '"'


class SimpleTableParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tables = []
        self._in_table = False
        self._in_row = False
        self._in_cell = False
        self._cur_table = []
        self._cur_row = []
        self._cur_cell = []

    def handle_starttag(self, tag, attrs):
        t = tag.lower()
        if t == 'table':
            self._in_table = True
            self._cur_table = []
        elif t == 'tr' and self._in_table:
            self._in_row = True
            self._cur_row = []
        elif t in ('td', 'th') and self._in_row:
            self._in_cell = True
            self._cur_cell = []

    def handle_endtag(self, tag):
        t = tag.lower()
        if t in ('td', 'th') and self._in_cell:
            self._in_cell = False
            self._cur_row.append(''.join(self._cur_cell).strip())
        elif t == 'tr' and self._in_row:
            self._in_row = False
            if self._cur_row:
                self._cur_table.append(self._cur_row)
        elif t == 'table' and self._in_table:
            self._in_table = False
            if self._cur_table:
                self.tables.append(self._cur_table)

    def handle_data(self, data):
        if self._in_cell:
            self._cur_cell.append(data)


def infer_sql_type(values):
    non_null = [v for v in values if v is not None and str(v).strip() != '']
    if not non_null:
        return 'TEXT'
    all_int = True
    all_float = True
    for v in non_null[:200]:
        if isinstance(v, bool):
            continue
        s = str(v).strip()
        if not re.fullmatch(r'-?\d+', s):
            all_int = False
        if not re.fullmatch(r'-?\d+(\.\d+)?', s):
            all_float = False
    if all_int:
        return 'INTEGER'
    if all_float:
        return 'REAL'
    return 'TEXT'


def normalize_cell(v):
    if v is None:
        return None
    if isinstance(v, (dict, list)):
        return json.dumps(v, ensure_ascii=False)
    if isinstance(v, bool):
        return 1 if v else 0
    return v


def cmd_capabilities(_req):
    return {
        'ok': True,
        'sqliteVersion': sqlite3.sqlite_version,
        'duckdbAvailable': has_pkg('duckdb'),
        'pandasAvailable': has_pkg('pandas'),
        'pyarrowAvailable': has_pkg('pyarrow'),
        'matplotlibAvailable': has_pkg('matplotlib'),
        'scipyAvailable': has_pkg('scipy'),
    }


def cmd_inspect_db(req):
    db_path = req['dbPath']
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    conn = sqlite3.connect(db_path)
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name"
        )
        objs = cur.fetchall()
        tables = []
        for name, obj_type in objs:
            q = quote_ident(name)
            cur.execute(f"PRAGMA table_info({q})")
            cols = [
                {
                    'name': r[1],
                    'type': r[2] or 'TEXT',
                    'notnull': bool(r[3]),
                    'defaultValue': str(r[4]) if r[4] is not None else None,
                    'pk': bool(r[5]),
                }
                for r in cur.fetchall()
            ]
            row_count = 0
            try:
                cur.execute(f"SELECT COUNT(*) FROM {q}")
                row_count = int(cur.fetchone()[0])
            except Exception:
                row_count = 0
            cur.execute(f"PRAGMA index_list({q})")
            indexes = [r[1] for r in cur.fetchall()]
            cur.execute(f"PRAGMA foreign_key_list({q})")
            fks = [{'from': r[3], 'table': r[2], 'to': r[4]} for r in cur.fetchall()]
            tables.append(
                {
                    'name': name,
                    'type': obj_type,
                    'columns': cols,
                    'rowCount': row_count,
                    'indexes': indexes,
                    'foreignKeys': fks,
                }
            )
        return {'ok': True, 'tables': tables}
    finally:
        conn.close()


def cmd_execute_sql(req):
    db_path = req['dbPath']
    sql = (req.get('sql') or '').strip()
    engine = req.get('engine', 'sqlite')
    max_rows = int(req.get('maxRows', 2000))
    include_explain = bool(req.get('explain', False))
    params = req.get('params') or []

    if not sql:
        return {'ok': False, 'columns': [], 'rows': [], 'rowCount': 0, 'changes': 0, 'durationMs': 0, 'engine': engine, 'error': 'Empty SQL query'}

    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    start = time.perf_counter()

    if engine == 'duckdb':
        if not has_pkg('duckdb'):
            return {
                'ok': False,
                'columns': [],
                'rows': [],
                'rowCount': 0,
                'changes': 0,
                'durationMs': 0,
                'engine': 'duckdb',
                'error': 'DuckDB Python package is not installed on this machine. Run `pip install duckdb` or switch engine to SQLite.',
            }
        import duckdb
        con = duckdb.connect(db_path)
        try:
            res = con.execute(sql, params if params else None)
            cols = [d[0] for d in (res.description or [])]
            fetched = res.fetchmany(max_rows) if cols else []
            rows = [dict(zip(cols, r)) for r in fetched]
            dur = round((time.perf_counter() - start) * 1000, 2)
            return {
                'ok': True,
                'columns': cols,
                'rows': rows,
                'rowCount': len(rows),
                'changes': 0,
                'durationMs': dur,
                'engine': 'duckdb',
            }
        except Exception as e:
            return {'ok': False, 'columns': [], 'rows': [], 'rowCount': 0, 'changes': 0, 'durationMs': 0, 'engine': 'duckdb', 'error': str(e)}
        finally:
            con.close()

    conn = sqlite3.connect(db_path)
    try:
        cur = conn.cursor()
        explain_plan = []
        statements = [s.strip() for s in sql.split(';') if s.strip()]
        last_cols = []
        last_rows = []
        total_changes_before = conn.total_changes

        if len(statements) == 1:
            stmt = statements[0]
            if include_explain and re.match(r'^(SELECT|WITH|PRAGMA)\b', stmt, re.I):
                try:
                    cur.execute(f'EXPLAIN QUERY PLAN {stmt}', params)
                    explain_plan = [' | '.join(str(x) for x in r) for r in cur.fetchall()]
                except Exception:
                    pass
            cur.execute(stmt, params)
            if cur.description:
                last_cols = [d[0] for d in cur.description]
                fetched = cur.fetchmany(max_rows)
                last_rows = [dict(zip(last_cols, r)) for r in fetched]
            conn.commit()
        else:
            for stmt in statements:
                cur.execute(stmt)
                if cur.description:
                    last_cols = [d[0] for d in cur.description]
                    fetched = cur.fetchmany(max_rows)
                    last_rows = [dict(zip(last_cols, r)) for r in fetched]
                else:
                    last_cols = []
                    last_rows = []
            conn.commit()

        dur = round((time.perf_counter() - start) * 1000, 2)
        return {
            'ok': True,
            'columns': last_cols,
            'rows': last_rows,
            'rowCount': len(last_rows),
            'changes': conn.total_changes - total_changes_before,
            'durationMs': dur,
            'engine': 'sqlite',
            'explainPlan': explain_plan,
        }
    except Exception as e:
        return {
            'ok': False,
            'columns': [],
            'rows': [],
            'rowCount': 0,
            'changes': 0,
            'durationMs': round((time.perf_counter() - start) * 1000, 2),
            'engine': 'sqlite',
            'error': str(e),
        }
    finally:
        conn.close()


def cmd_query_page(req):
    db_path = req['dbPath']
    table = req['table']
    limit = int(req.get('limit', 100))
    offset = int(req.get('offset', 0))
    sort_col = req.get('sortCol') or ''
    sort_dir = 'DESC' if str(req.get('sortDir', 'ASC')).upper() == 'DESC' else 'ASC'
    search = (req.get('search') or '').strip()

    conn = sqlite3.connect(db_path)
    try:
        cur = conn.cursor()
        qt = quote_ident(table)
        cur.execute(f"PRAGMA table_info({qt})")
        cols = [r[1] for r in cur.fetchall()]
        where_sql = ''
        params = []
        if search and cols:
            likes = [f"CAST({quote_ident(c)} AS TEXT) LIKE ?" for c in cols]
            where_sql = ' WHERE ' + ' OR '.join(likes)
            params = [f'%{search}%'] * len(cols)
        cur.execute(f"SELECT COUNT(*) FROM {qt}{where_sql}", params)
        total = int(cur.fetchone()[0])

        order_sql = f" ORDER BY {quote_ident(sort_col)} {sort_dir}" if sort_col in cols else ''
        cur.execute(f"SELECT rowid AS _rowid_, * FROM {qt}{where_sql}{order_sql} LIMIT ? OFFSET ?", params + [limit, offset])
        out_cols = [d[0] for d in cur.description]
        rows = [dict(zip(out_cols, r)) for r in cur.fetchall()]
        return {'ok': True, 'columns': cols, 'rows': rows, 'total': total}
    finally:
        conn.close()


def cmd_mutate_grid(req):
    db_path = req['dbPath']
    table = req['table']
    op = req['op']
    qt = quote_ident(table)
    conn = sqlite3.connect(db_path)
    try:
        cur = conn.cursor()
        if op == 'update_cell':
            cur.execute(
                f"UPDATE {qt} SET {quote_ident(req['column'])} = ? WHERE rowid = ?",
                [req.get('value'), int(req['rowid'])],
            )
        elif op == 'insert_row':
            row = req.get('row') or {}
            if row:
                cols = ', '.join(quote_ident(k) for k in row.keys())
                qs = ', '.join('?' for _ in row)
                cur.execute(f"INSERT INTO {qt} ({cols}) VALUES ({qs})", [normalize_cell(v) for v in row.values()])
            else:
                cur.execute(f"INSERT INTO {qt} DEFAULT VALUES")
        elif op == 'delete_rows':
            rowids = [int(x) for x in req.get('rowids', [])]
            if rowids:
                qs = ', '.join('?' for _ in rowids)
                cur.execute(f"DELETE FROM {qt} WHERE rowid IN ({qs})", rowids)
        elif op == 'add_column':
            cur.execute(f"ALTER TABLE {qt} ADD COLUMN {quote_ident(req['column'])} {req.get('colType', 'TEXT')}")
        elif op == 'drop_table':
            cur.execute(f"DROP TABLE IF EXISTS {qt}")
        elif op == 'rename_table':
            cur.execute(f"ALTER TABLE {qt} RENAME TO {quote_ident(req['newName'])}")
        conn.commit()
        return {'ok': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}
    finally:
        conn.close()


def parse_file_to_records(file_path: str, fmt: str = ''):
    ext = fmt.lower() if fmt else os.path.splitext(file_path)[1].lower().lstrip('.')
    if ext in ('csv', 'tsv'):
        delim = '\t' if ext == 'tsv' else ','
        with open(file_path, 'r', encoding='utf-8-sig', errors='replace') as f:
            sample = f.read(4096)
            f.seek(0)
            if ext == 'csv':
                try:
                    delim = csv.Sniffer().sniff(sample, delimiters=',;\t|').delimiter
                except Exception:
                    delim = ','
            reader = csv.DictReader(f, delimiter=delim)
            return list(reader)
    if ext == 'json':
        with open(file_path, 'r', encoding='utf-8-sig') as f:
            data = json.load(f)
        if isinstance(data, list):
            return [r if isinstance(r, dict) else {'value': r} for r in data]
        if isinstance(data, dict):
            for v in data.values():
                if isinstance(v, list):
                    return [r if isinstance(r, dict) else {'value': r} for r in v]
            return [data]
    if ext == 'jsonl':
        rows = []
        with open(file_path, 'r', encoding='utf-8-sig') as f:
            for line in f:
                line = line.strip()
                if line:
                    obj = json.loads(line)
                    rows.append(obj if isinstance(obj, dict) else {'value': obj})
        return rows
    if ext == 'xlsx' and has_pkg('pandas'):
        import pandas as pd
        df = pd.read_excel(file_path)
        return df.where(pd.notnull(df), None).to_dict(orient='records')
    if ext in ('html', 'htm'):
        with open(file_path, 'r', encoding='utf-8', errors='replace') as f:
            parser = SimpleTableParser()
            parser.feed(f.read())
        if not parser.tables:
            return []
        tbl = parser.tables[0]
        headers = [safe_ident(h) for h in tbl[0]]
        return [dict(zip(headers, r + [''] * (len(headers) - len(r)))) for r in tbl[1:]]
    if ext == 'xml':
        tree = ET.parse(file_path)
        root = tree.getroot()
        rows = []
        for child in root:
            row = {sub.tag: sub.text for sub in child}
            if row:
                rows.append(row)
        return rows
    if ext in ('sqlite', 'db'):
        src = sqlite3.connect(file_path)
        try:
            cur = src.cursor()
            cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' LIMIT 1")
            r = cur.fetchone()
            if not r:
                return []
            cur.execute(f"SELECT * FROM {quote_ident(r[0])}")
            cols = [d[0] for d in cur.description]
            return [dict(zip(cols, row)) for row in cur.fetchall()]
        finally:
            src.close()
    # plain text lines
    with open(file_path, 'r', encoding='utf-8', errors='replace') as f:
        return [{'line_no': idx + 1, 'text': line.rstrip('\r\n')} for idx, line in enumerate(f)]


def cmd_import_data(req):
    db_path = req['dbPath']
    table = safe_ident(req.get('table') or 'imported_data')
    mode = req.get('mode', 'append')
    unique_key = req.get('uniqueKey') or ''
    records = req.get('records')
    if records is None and req.get('filePath'):
        records = parse_file_to_records(req['filePath'], req.get('format', ''))
    records = records or []
    if not records:
        return {'ok': True, 'table': table, 'inserted': 0, 'updated': 0, 'skipped': 0, 'totalRows': 0}

    all_keys = []
    seen_k = set()
    for r in records:
        if isinstance(r, dict):
            for k in r.keys():
                if k not in seen_k:
                    seen_k.add(k)
                    all_keys.append(k)

    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    conn = sqlite3.connect(db_path)
    try:
        cur = conn.cursor()
        qt = quote_ident(table)
        if mode == 'replace':
            cur.execute(f"DROP TABLE IF EXISTS {qt}")

        cur.execute(f"PRAGMA table_info({qt})")
        existing_cols = {r[1] for r in cur.fetchall()}

        if not existing_cols:
            col_defs = []
            for k in all_keys:
                col_type = infer_sql_type([r.get(k) for r in records[:200] if isinstance(r, dict)])
                pk_sql = ' PRIMARY KEY' if unique_key and k == unique_key else ''
                col_defs.append(f"{quote_ident(k)} {col_type}{pk_sql}")
            cur.execute(f"CREATE TABLE {qt} ({', '.join(col_defs)})")
        else:
            for k in all_keys:
                if k not in existing_cols:
                    cur.execute(f"ALTER TABLE {qt} ADD COLUMN {quote_ident(k)} TEXT")

        inserted = 0
        updated = 0
        skipped = 0

        if mode == 'upsert' and unique_key and unique_key in all_keys:
            qk = quote_ident(unique_key)
            for r in records:
                kv = normalize_cell(r.get(unique_key))
                cur.execute(f"SELECT {', '.join(quote_ident(k) for k in all_keys)} FROM {qt} WHERE {qk} = ?", [kv])
                found = cur.fetchone()
                vals = [normalize_cell(r.get(k)) for k in all_keys]
                if not found:
                    cols_sql = ', '.join(quote_ident(k) for k in all_keys)
                    qs = ', '.join('?' for _ in all_keys)
                    cur.execute(f"INSERT INTO {qt} ({cols_sql}) VALUES ({qs})", vals)
                    inserted += 1
                elif list(found) != vals:
                    sets = ', '.join(f"{quote_ident(k)} = ?" for k in all_keys)
                    cur.execute(f"UPDATE {qt} SET {sets} WHERE {qk} = ?", vals + [kv])
                    updated += 1
                else:
                    skipped += 1
        else:
            cols_sql = ', '.join(quote_ident(k) for k in all_keys)
            qs = ', '.join('?' for _ in all_keys)
            batch = [[normalize_cell(r.get(k)) for k in all_keys] for r in records]
            cur.executemany(f"INSERT INTO {qt} ({cols_sql}) VALUES ({qs})", batch)
            inserted = len(batch)

        conn.commit()
        cur.execute(f"SELECT COUNT(*) FROM {qt}")
        total = int(cur.fetchone()[0])
        return {'ok': True, 'table': table, 'inserted': inserted, 'updated': updated, 'skipped': skipped, 'totalRows': total}
    finally:
        conn.close()


def cmd_export_data(req):
    db_path = req['dbPath']
    sql = req.get('sql') or f"SELECT * FROM {quote_ident(req['table'])}"
    fmt = req['format']
    out_path = req['outPath']

    conn = sqlite3.connect(db_path)
    try:
        cur = conn.cursor()
        cur.execute(sql)
        cols = [d[0] for d in (cur.description or [])]
        rows = [dict(zip(cols, r)) for r in cur.fetchall()]
    finally:
        conn.close()

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    if fmt in ('csv', 'tsv'):
        delim = '\t' if fmt == 'tsv' else ','
        with open(out_path, 'w', newline='', encoding='utf-8') as f:
            w = csv.DictWriter(f, fieldnames=cols, delimiter=delim)
            w.writeheader()
            w.writerows(rows)
    elif fmt == 'json':
        with open(out_path, 'w', encoding='utf-8') as f:
            json.dump(rows, f, indent=2, ensure_ascii=False)
    elif fmt == 'jsonl':
        with open(out_path, 'w', encoding='utf-8') as f:
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False) + '\n')
    elif fmt == 'markdown':
        lines = ['| ' + ' | '.join(cols) + ' |', '| ' + ' | '.join('---' for _ in cols) + ' |']
        for r in rows:
            lines.append('| ' + ' | '.join(str(r.get(c, '')).replace('\n', ' ') for c in cols) + ' |')
        with open(out_path, 'w', encoding='utf-8') as f:
            f.write('\n'.join(lines))
    elif fmt == 'html':
        th = ''.join(f'<th>{html.escape(c)}</th>' for c in cols)
        trs = ''.join('<tr>' + ''.join(f'<td>{html.escape(str(r.get(c, "")))}</td>' for c in cols) + '</tr>' for r in rows)
        with open(out_path, 'w', encoding='utf-8') as f:
            f.write(f'<!doctype html><html><body><table><thead><tr>{th}</tr></thead><tbody>{trs}</tbody></table></body></html>')
    elif fmt == 'xml':
        body = ''.join('<record>' + ''.join(f'<{safe_ident(c)}>{html.escape(str(r.get(c, "")))}</{safe_ident(c)}>' for c in cols) + '</record>' for r in rows)
        with open(out_path, 'w', encoding='utf-8') as f:
            f.write(f'<?xml version="1.0" encoding="UTF-8"?><dataset>{body}</dataset>')
    elif fmt == 'sql':
        tname = safe_ident(req.get('table') or 'exported_table')
        lines = []
        for r in rows:
            vals = ', '.join('NULL' if r.get(c) is None else "'" + str(r.get(c)).replace("'", "''") + "'" for c in cols)
            lines.append(f"INSERT INTO {quote_ident(tname)} ({', '.join(quote_ident(c) for c in cols)}) VALUES ({vals});")
        with open(out_path, 'w', encoding='utf-8') as f:
            f.write('\n'.join(lines))
    elif fmt == 'sqlite':
        out_con = sqlite3.connect(out_path)
        try:
            tname = safe_ident(req.get('table') or 'exported_table')
            qt = quote_ident(tname)
            out_con.execute(f"DROP TABLE IF EXISTS {qt}")
            out_con.execute(f"CREATE TABLE {qt} ({', '.join(quote_ident(c) + ' TEXT' for c in cols)})")
            out_con.executemany(
                f"INSERT INTO {qt} VALUES ({', '.join('?' for _ in cols)})",
                [[r.get(c) for c in cols] for r in rows],
            )
            out_con.commit()
        finally:
            out_con.close()
    elif fmt == 'xlsx':
        def col_letter(n):
            res = ''
            while n > 0:
                n, rem = divmod(n - 1, 26)
                res = chr(65 + rem) + res
            return res
        all_rows = [cols] + [[r.get(c, '') for c in cols] for r in rows]
        sheet_rows = []
        for r_idx, row in enumerate(all_rows, 1):
            cells = []
            for c_idx, val in enumerate(row, 1):
                ref = f'{col_letter(c_idx)}{r_idx}'
                cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{html.escape(str("" if val is None else val))}</t></is></c>')
            sheet_rows.append(f'<row r="{r_idx}">{"".join(cells)}</row>')
        sheet_xml = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + ''.join(sheet_rows) + '</sheetData></worksheet>'
        with zipfile.ZipFile(out_path, 'w', zipfile.ZIP_DEFLATED) as z:
            z.writestr('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
            z.writestr('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
            z.writestr('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Dataset" sheetId="1" r:id="rId1"/></sheets></workbook>')
            z.writestr('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
            z.writestr('xl/worksheets/sheet1.xml', sheet_xml)
    elif fmt == 'parquet':
        if not has_pkg('pyarrow') or not has_pkg('pandas'):
            return {'ok': False, 'error': 'Parquet export requires `pyarrow` installed in Python.'}
        import pandas as pd
        pd.DataFrame(rows).to_parquet(out_path, index=False)
    elif fmt == 'duckdb':
        if not has_pkg('duckdb') or not has_pkg('pandas'):
            return {'ok': False, 'error': 'DuckDB export requires `duckdb` installed in Python.'}
        import duckdb, pandas as pd
        df = pd.DataFrame(rows)
        con = duckdb.connect(out_path)
        con.execute('CREATE OR REPLACE TABLE exported_data AS SELECT * FROM df')
        con.close()
    return {'ok': True, 'rowCount': len(rows)}


def cmd_profile_table(req):
    import pandas as pd
    conn = sqlite3.connect(req['dbPath'])
    try:
        df = pd.read_sql_query(f"SELECT * FROM {quote_ident(req['table'])}", conn)
    finally:
        conn.close()

    profiles = []
    for col in df.columns:
        s = df[col]
        total = int(len(s))
        nulls = int(s.isna().sum())
        non_null = s.dropna()
        unique_cnt = int(non_null.nunique())
        top_vals = [
            {'value': str(k)[:80], 'count': int(v)}
            for k, v in non_null.astype(str).value_counts().head(5).items()
        ]
        num = pd.to_numeric(non_null, errors='coerce').dropna()
        if len(non_null) > 0 and len(num) >= len(non_null) * 0.8:
            profiles.append({
                'column': str(col),
                'kind': 'numeric',
                'totalCount': total,
                'nullCount': nulls,
                'uniqueCount': unique_cnt,
                'min': float(num.min()),
                'max': float(num.max()),
                'mean': round(float(num.mean()), 4),
                'median': round(float(num.median()), 4),
                'std': round(float(num.std(ddof=0)), 4) if len(num) > 1 else 0.0,
                'p25': round(float(num.quantile(0.25)), 4),
                'p75': round(float(num.quantile(0.75)), 4),
                'sum': round(float(num.sum()), 4),
                'topValues': top_vals,
            })
        else:
            lens = non_null.astype(str).str.len()
            profiles.append({
                'column': str(col),
                'kind': 'text',
                'totalCount': total,
                'nullCount': nulls,
                'uniqueCount': unique_cnt,
                'minLen': int(lens.min()) if len(lens) else 0,
                'maxLen': int(lens.max()) if len(lens) else 0,
                'topValues': top_vals,
            })
    return {'ok': True, 'profiles': profiles}


def cmd_quality_scan(req):
    import pandas as pd
    conn = sqlite3.connect(req['dbPath'])
    try:
        df = pd.read_sql_query(f"SELECT * FROM {quote_ident(req['table'])}", conn)
    finally:
        conn.close()

    issues = []
    dup_rows = int(df.duplicated().sum()) if len(df) else 0
    for col in df.columns:
        s = df[col]
        nulls = int(s.isna().sum())
        if nulls == len(df) and len(df) > 0:
            issues.append({'column': col, 'kind': 'empty_column', 'count': nulls, 'sample': '', 'suggestion': 'Consider dropping empty column'})
        elif nulls > 0:
            issues.append({'column': col, 'kind': 'nulls', 'count': nulls, 'sample': 'NULL', 'suggestion': 'Fill missing values or filter rows'})

        strs = s.dropna().astype(str)
        ws = strs[strs != strs.str.strip()]
        if len(ws) > 0:
            issues.append({'column': col, 'kind': 'whitespace', 'count': int(len(ws)), 'sample': repr(ws.iloc[0]), 'suggestion': 'Apply TRIM(col)'})

        if 'url' in col.lower() or 'link' in col.lower():
            bad_urls = strs[~strs.str.match(r'^https?://', case=False)]
            if len(bad_urls) > 0:
                issues.append({'column': col, 'kind': 'invalid_url', 'count': int(len(bad_urls)), 'sample': str(bad_urls.iloc[0])[:60], 'suggestion': 'Normalize relative URLs'})

        num = pd.to_numeric(strs, errors='coerce').dropna()
        if len(num) >= 8:
            q1, q3 = num.quantile(0.25), num.quantile(0.75)
            iqr = q3 - q1
            if iqr > 0:
                outliers = num[(num < q1 - 1.5 * iqr) | (num > q3 + 1.5 * iqr)]
                if len(outliers) > 0:
                    issues.append({'column': col, 'kind': 'outlier', 'count': int(len(outliers)), 'sample': str(outliers.iloc[0]), 'suggestion': 'Inspect statistical IQR outliers'})

    return {'ok': True, 'report': {'table': req['table'], 'rowCount': int(len(df)), 'duplicateRows': dup_rows, 'issues': issues}}


def cmd_fuse_datasets(req):
    import pandas as pd
    conn = sqlite3.connect(req['dbPath'])
    try:
        df1 = pd.read_sql_query(f"SELECT * FROM {quote_ident(req['leftTable'])}", conn)
        df2 = pd.read_sql_query(f"SELECT * FROM {quote_ident(req['rightTable'])}", conn)
        df1['_source'] = req['leftTable']
        df2['_source'] = req['rightTable']
        mode = req.get('mode', 'join')
        left_key = req.get('leftKey', '')
        right_key = req.get('rightKey', '')
        if mode == 'append':
            out = pd.concat([df1, df2], ignore_index=True)
        elif mode == 'fuzzy' and left_key and right_key:
            right_vals = df2[right_key].astype(str).tolist()
            matched_idx = []
            for v in df1[left_key].astype(str):
                best = difflib.get_close_matches(v, right_vals, n=1, cutoff=float(req.get('threshold', 0.75)))
                matched_idx.append(right_vals.index(best[0]) if best else None)
            right_matched = df2.iloc[[i if i is not None else 0 for i in matched_idx]].reset_index(drop=True)
            for idx, m in enumerate(matched_idx):
                if m is None:
                    right_matched.iloc[idx] = None
            out = pd.concat([df1.reset_index(drop=True), right_matched.add_prefix('right_')], axis=1)
        else:
            out = pd.merge(df1, df2, left_on=left_key, right_on=right_key, how=req.get('joinType', 'inner'), suffixes=('', '_right'))
        target = safe_ident(req.get('targetTable') or 'fused_dataset')
        out.to_sql(target, conn, if_exists='replace', index=False)
        return {'ok': True, 'targetTable': target, 'rowCount': int(len(out))}
    finally:
        conn.close()


def cmd_snapshot(req):
    op = req['op']
    if op == 'create':
        conn = sqlite3.connect(req['dbPath'])
        try:
            cur = conn.cursor()
            cur.execute(f"SELECT * FROM {quote_ident(req['table'])}")
            cols = [d[0] for d in cur.description]
            rows = [dict(zip(cols, r)) for r in cur.fetchall()]
        finally:
            conn.close()
        os.makedirs(os.path.dirname(req['snapPath']), exist_ok=True)
        with open(req['snapPath'], 'w', encoding='utf-8') as f:
            json.dump(rows, f)
        return {'ok': True, 'rowCount': len(rows)}
    if op == 'diff':
        with open(req['snapPathA'], 'r', encoding='utf-8') as f:
            a = json.load(f)
        with open(req['snapPathB'], 'r', encoding='utf-8') as f:
            b = json.load(f)
        key = req.get('keyCol') or ''
        def row_key(r, idx):
            return str(r.get(key)) if key and key in r else f'__idx_{idx}'
        map_a = {row_key(r, i): r for i, r in enumerate(a)}
        map_b = {row_key(r, i): r for i, r in enumerate(b)}
        added = [map_b[k] for k in map_b if k not in map_a]
        removed = [map_a[k] for k in map_a if k not in map_b]
        modified = [{'key': k, 'before': map_a[k], 'after': map_b[k]} for k in map_b if k in map_a and map_a[k] != map_b[k]]
        return {
            'ok': True,
            'diff': {
                'addedCount': len(added),
                'removedCount': len(removed),
                'modifiedCount': len(modified),
                'addedSample': added[:25],
                'removedSample': removed[:25],
                'modifiedSample': modified[:25],
            },
        }
    if op == 'restore':
        with open(req['snapPath'], 'r', encoding='utf-8') as f:
            rows = json.load(f)
        return cmd_import_data({'dbPath': req['dbPath'], 'table': req['table'], 'mode': 'replace', 'records': rows})


def cmd_python_transform(req):
    import pandas as pd
    conn = sqlite3.connect(req['dbPath'])
    try:
        df = pd.read_sql_query(req.get('sql') or f"SELECT * FROM {quote_ident(req['table'])}", conn)
        local_ns = {'df': df, 'pd': pd}
        exec(req['code'], {'__builtins__': __builtins__}, local_ns)
        out_df = local_ns.get('df', df)
        if req.get('targetTable'):
            out_df.to_sql(safe_ident(req['targetTable']), conn, if_exists='replace', index=False)
        preview = out_df.head(200).where(pd.notnull(out_df.head(200)), None).to_dict(orient='records')
        return {'ok': True, 'rowCount': int(len(out_df)), 'columns': list(out_df.columns), 'rows': preview}
    except Exception as e:
        return {'ok': False, 'error': str(e)}
    finally:
        conn.close()


HANDLERS = {
    'capabilities': cmd_capabilities,
    'inspect_db': cmd_inspect_db,
    'execute_sql': cmd_execute_sql,
    'query_page': cmd_query_page,
    'mutate_grid': cmd_mutate_grid,
    'import_data': cmd_import_data,
    'export_data': cmd_export_data,
    'profile_table': cmd_profile_table,
    'quality_scan': cmd_quality_scan,
    'fuse_datasets': cmd_fuse_datasets,
    'snapshot': cmd_snapshot,
    'python_transform': cmd_python_transform,
}


if __name__ == '__main__':
    raw = sys.stdin.read()
    req = json.loads(raw)
    cmd = req.get('cmd')
    handler = HANDLERS.get(cmd)
    if not handler:
        print(json.dumps({'ok': False, 'error': f'Unknown command: {cmd}'}))
        sys.exit(1)
    try:
        out = handler(req)
        print(json.dumps(out, default=str))
    except Exception as exc:
        print(json.dumps({'ok': False, 'error': str(exc)}))
