import React, { useState } from 'react';

interface JsonTreeViewProps {
  data: unknown;
  search?: string;
  onCopyValue: (val: string) => void;
}

const JsonNode: React.FC<{
  label?: string;
  value: unknown;
  depth: number;
  search: string;
  onCopyValue: (val: string) => void;
}> = ({ label, value, depth, search, onCopyValue }) => {
  const [expanded, setExpanded] = useState(depth < 2);
  const isObj = value !== null && typeof value === 'object';
  const isArr = Array.isArray(value);

  const labelMatches =
    search && label && label.toLowerCase().includes(search.toLowerCase());

  if (!isObj) {
    const str = JSON.stringify(value);
    const valMatches = search && str.toLowerCase().includes(search.toLowerCase());
    return (
      <div
        className={`jtree-row ${labelMatches || valMatches ? 'is-match' : ''}`}
        style={{ paddingLeft: `${depth * 14}px` }}
      >
        {label !== undefined && <span className="jtree-key">{label}: </span>}
        <span
          className={`jtree-val jtree-${typeof value}`}
          onClick={() => onCopyValue(typeof value === 'string' ? value : str)}
          title="Click to copy value"
        >
          {str}
        </span>
      </div>
    );
  }

  const entries = isArr
    ? (value as unknown[]).map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);

  return (
    <div className="jtree-branch">
      <div
        className={`jtree-row is-toggle ${labelMatches ? 'is-match' : ''}`}
        style={{ paddingLeft: `${depth * 14}px` }}
        onClick={() => setExpanded((e) => !e)}
      >
        <span className="jtree-caret">{expanded ? '▾' : '▸'}</span>
        {label !== undefined && <span className="jtree-key">{label}: </span>}
        <span className="jtree-bracket">
          {isArr ? `[${entries.length}]` : `{${entries.length}}`}
        </span>
        <button
          type="button"
          className="jtree-copy"
          onClick={(e) => {
            e.stopPropagation();
            onCopyValue(JSON.stringify(value, null, 2));
          }}
        >
          copy
        </button>
      </div>
      {expanded &&
        entries.slice(0, 200).map(([k, v]) => (
          <JsonNode
            key={k}
            label={k}
            value={v}
            depth={depth + 1}
            search={search}
            onCopyValue={onCopyValue}
          />
        ))}
    </div>
  );
};

export const JsonTreeView: React.FC<JsonTreeViewProps> = ({
  data,
  search = '',
  onCopyValue,
}) => {
  return (
    <div className="jtree-root">
      <JsonNode value={data} depth={0} search={search} onCopyValue={onCopyValue} />
    </div>
  );
};
