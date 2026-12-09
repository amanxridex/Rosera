import json
import re
import sys
from html.parser import HTMLParser
from urllib.parse import urljoin


class RoseraHTMLParser(HTMLParser):
    def __init__(self, base_url: str) -> None:
        super().__init__(convert_charrefs=True)
        self.base_url = base_url
        self.skip_stack: list[str] = []
        self.in_title = False
        self.in_ld_json = False
        self.in_heading: str | None = None
        self.in_link: str | None = None
        self.in_table = False
        self.in_row = False
        self.in_cell = False

        self.title = ""
        self.text_chunks: list[str] = []
        self.headings: list[dict[str, str]] = []
        self.links: list[dict[str, str]] = []
        self.images: list[dict[str, str]] = []
        self.meta: dict[str, str] = {}
        self.json_ld: list[object] = []
        self.tables: list[list[list[str]]] = []

        self._cur_heading: list[str] = []
        self._cur_link_text: list[str] = []
        self._cur_ld: list[str] = []
        self._cur_table: list[list[str]] = []
        self._cur_row: list[str] = []
        self._cur_cell: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}

        if t in ("script", "style", "noscript", "svg"):
            if t == "script" and attr_map.get("type", "").lower() == "application/ld+json":
                self.in_ld_json = True
                self._cur_ld = []
            else:
                self.skip_stack.append(t)
            return

        if t == "title":
            self.in_title = True
        elif t == "meta":
            key = attr_map.get("property") or attr_map.get("name")
            val = attr_map.get("content")
            if key and val:
                self.meta[key] = val
        elif t in ("h1", "h2", "h3", "h4"):
            self.in_heading = t
            self._cur_heading = []
        elif t == "a" and attr_map.get("href"):
            href = urljoin(self.base_url, attr_map["href"])
            if href.startswith(("http://", "https://")):
                self.in_link = href
                self._cur_link_text = []
        elif t == "img" and attr_map.get("src"):
            self.images.append({
                "alt": attr_map.get("alt", ""),
                "src": urljoin(self.base_url, attr_map["src"]),
            })
        elif t == "table":
            self.in_table = True
            self._cur_table = []
        elif t == "tr" and self.in_table:
            self.in_row = True
            self._cur_row = []
        elif t in ("th", "td") and self.in_row:
            self.in_cell = True
            self._cur_cell = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if self.in_ld_json and t == "script":
            self.in_ld_json = False
            raw = "".join(self._cur_ld).strip()
            if raw:
                try:
                    self.json_ld.append(json.loads(raw))
                except Exception:
                    pass
            return

        if self.skip_stack and self.skip_stack[-1] == t:
            self.skip_stack.pop()
            return

        if t == "title":
            self.in_title = False
        elif t == self.in_heading:
            text = " ".join("".join(self._cur_heading).split())
            if text:
                self.headings.append({"level": t, "text": text})
            self.in_heading = None
        elif t == "a" and self.in_link is not None:
            text = " ".join("".join(self._cur_link_text).split())
            self.links.append({"text": text[:120], "href": self.in_link})
            self.in_link = None
        elif t in ("th", "td") and self.in_cell:
            self._cur_row.append(" ".join("".join(self._cur_cell).split()))
            self.in_cell = False
        elif t == "tr" and self.in_row:
            if any(self._cur_row):
                self._cur_table.append(self._cur_row)
            self.in_row = False
        elif t == "table" and self.in_table:
            if self._cur_table:
                self.tables.append(self._cur_table)
            self.in_table = False

    def handle_data(self, data: str) -> None:
        if self.in_ld_json:
            self._cur_ld.append(data)
            return
        if self.skip_stack:
            return
        if self.in_title:
            self.title += data
        if self.in_heading:
            self._cur_heading.append(data)
        if self.in_link is not None:
            self._cur_link_text.append(data)
        if self.in_cell:
            self._cur_cell.append(data)
        stripped = data.strip()
        if stripped:
            self.text_chunks.append(stripped)


def main() -> None:
    raw = sys.stdin.read()
    payload = json.loads(raw)
    url = payload.get("url", "")
    html = payload.get("html", "")

    parser = RoseraHTMLParser(url)
    parser.feed(html)

    full_text = " ".join(parser.text_chunks)
    emails = sorted(set(re.findall(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", full_text)))[:30]
    prices = sorted(set(re.findall(r"(?:USD|CAD|EUR|INR|\$|€|£|₹)\s?\d[\d,]*(?:\.\d{1,2})?", full_text)))[:30]

    result = {
        "engine": "rosera-python-extractor",
        "url": url,
        "title": " ".join(parser.title.split()),
        "meta": parser.meta,
        "jsonLd": parser.json_ld,
        "headings": parser.headings[:50],
        "tables": parser.tables[:15],
        "emails": emails,
        "prices": prices,
        "linksCount": len(parser.links),
        "links": parser.links[:60],
        "imagesCount": len(parser.images),
        "images": parser.images[:30],
        "readableText": "\n".join(parser.text_chunks)[:8000],
    }
    sys.stdout.write(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
