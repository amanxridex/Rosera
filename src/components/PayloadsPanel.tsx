import React, { useMemo, useState } from 'react';
import { ArrowUpRightIcon, CloseIcon } from './Icons';
import { RoseraLogo } from './RoseraLogo';
import type { NetworkEntry, PagePayloadsResult, ReplayRequest } from '../types';
import { networkEntryToReplayRequest } from '../utils/replay-utils';

interface PayloadsPanelProps {
  tabId?: string | null;
  result: PagePayloadsResult | null;
  loading: boolean;
  onClose: () => void;
  onRecapture: () => void;
  onAskAgent: (prompt: string) => void;
  onOpenReplay: (req: ReplayRequest) => void;
}

type PayloadFilter = 'all' | 'json' | 'xhr' | 'js' | 'doc';
type DetailTab = 'response' | 'payload' | 'initiator' | 'headers';

function tryParseJson(raw?: string): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function tryFormat(raw?: string): string {
  if (!raw) return '';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export const PayloadsPanel: React.FC<PayloadsPanelProps> = ({
  tabId,
  result,
  loading,
  onClose,
  onRecapture,
  onAskAgent,
  onOpenReplay,
}) => {
  const [filter, setFilter] = useState<PayloadFilter>('all');
  const [selected, setSelected] = useState<NetworkEntry | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('response');
  const [copied, setCopied] = useState(false);
  const [mockEditing, setMockEditing] = useState(false);
  const [mockBody, setMockBody] = useState('');
  const [mockStatus, setMockStatus] = useState(200);
  const [mockNotice, setMockNotice] = useState('');

  const entries = result?.entries ?? [];

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      if (filter === 'xhr') return e.resourceType === 'xhr' || e.resourceType === 'fetch';
      if (filter === 'js') return e.resourceType === 'script';
      if (filter === 'doc') return e.resourceType === 'document' || e.resourceType === 'mainframe';
      if (filter === 'json') {
        return Boolean(
          e.postData ||
            (e.mimeType && e.mimeType.includes('json')) ||
            e.resourceType === 'xhr' ||
            e.resourceType === 'fetch'
        );
      }
      return true;
    });
  }, [entries, filter]);

  const fullBundleJson = useMemo(() => {
    if (!result) return '{}';
    const bundle = {
      pageUrl: result.pageUrl,
      pageTitle: result.pageTitle,
      capturedAt: result.capturedAt,
      totalRequests: result.entries.length,
      requests: result.entries.map((e) => ({
        method: e.method,
        url: e.url,
        type: e.resourceType,
        status: e.statusCode,
        mimeType: e.mimeType,
        initiator: e.initiator,
        requestPayload: tryParseJson(e.postData),
        responseBody: tryParseJson(e.responseBody),
      })),
    };
    return JSON.stringify(bundle, null, 2);
  }, [result]);

  const handleAskAgent = () => {
    const summaryEntries = entries
      .filter(
        (e) =>
          e.postData ||
          e.resourceType === 'xhr' ||
          e.resourceType === 'fetch' ||
          (e.mimeType && e.mimeType.includes('json'))
      )
      .slice(0, 15)
      .map((e) => ({
        method: e.method,
        url: e.url,
        status: e.statusCode,
        initiator: e.initiator?.url
          ? `${e.initiator.type} @ ${e.initiator.url}:${e.initiator.lineNumber ?? ''}`
          : e.initiator?.type,
        requestPayload: tryParseJson(e.postData),
        responsePreview: e.responseBody?.slice(0, 600),
      }));

    const prompt = `Analyze all captured network requests, payloads, and initiators from ${result?.pageUrl}:\n\n\`\`\`json\n${JSON.stringify(summaryEntries, null, 2).slice(0, 7500)}\n\`\`\`\n\nExplain every API/payload, what triggered it (initiator), and what data it sends/receives.`;
    onAskAgent(prompt);
  };

  return (
    <aside className="agent-panel">
      <div className="agent-header">
        <div className="agent-title-group">
          <RoseraLogo size={16} className="agent-logo" />
          <span className="agent-title">Page Payloads</span>
          {result?.ok && (
            <span className="agent-model-pill">{entries.length} reqs</span>
          )}
        </div>
        <button type="button" className="icon-btn-sm" onClick={onClose} title="Close">
          <CloseIcon size={13} />
        </button>
      </div>

      {loading ? (
        <div className="inspector-body">
          <div className="search-loading">
            <div className="search-loading-pill">
              Reloading page &amp; capturing all payloads, initiators &amp; requests...
            </div>
          </div>
        </div>
      ) : !result?.ok ? (
        <div className="inspector-body">
          <div className="insp-empty">{result?.error || 'Could not capture page payloads.'}</div>
        </div>
      ) : (
        <div className="inspector-body">
          <div className="insp-btn-row">
            <button
              type="button"
              className="btn-pink-sm"
              onClick={() => {
                navigator.clipboard.writeText(fullBundleJson);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1600);
              }}
            >
              {copied ? 'Copied All JSON' : 'Copy Full JSON'}
            </button>
            <button type="button" className="btn-light-sm" onClick={onRecapture}>
              Reload &amp; Re-Capture
            </button>
          </div>

          <button type="button" className="picker-ask-btn" onClick={handleAskAgent}>
            <RoseraLogo size={13} />
            <span>Ask Rosera Agent</span>
            <ArrowUpRightIcon size={13} />
          </button>

          <div className="insp-btn-row">
            {(
              [
                ['all', 'ALL'],
                ['json', 'JSON/PAYLOAD'],
                ['xhr', 'FETCH/XHR'],
                ['js', 'JS'],
                ['doc', 'DOC'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={filter === k ? 'btn-pink-sm' : 'btn-light-sm'}
                onClick={() => setFilter(k)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="net-list">
            {filtered.length === 0 ? (
              <div className="insp-empty">No requests match this filter.</div>
            ) : (
              filtered.map((entry) => (
                <div
                  key={entry.id}
                  className={`net-row ${selected?.id === entry.id ? 'is-selected' : ''}`}
                  onClick={() => {
                    setSelected(entry);
                    setDetailTab(entry.postData ? 'payload' : entry.responseBody ? 'response' : 'initiator');
                  }}
                >
                  <div className="net-row-top">
                    <span className="net-method">{entry.method}</span>
                    <span className="net-status">{entry.statusCode ?? '...'}</span>
                    <span className="net-type">{entry.resourceType}</span>
                    {entry.postData && <span className="net-payload-tag">PAYLOAD</span>}
                    {entry.initiator?.type && (
                      <span className="net-payload-tag">{entry.initiator.type}</span>
                    )}
                  </div>
                  <div className="net-url" title={entry.url}>
                    {entry.url}
                  </div>
                </div>
              ))
            )}
          </div>

          {selected && (
            <div className="net-detail">
              <div className="net-detail-header">
                <div className="net-detail-tabs">
                  {(['response', 'payload', 'initiator', 'headers'] as const).map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      className={`insp-tab ${detailTab === dt ? 'is-active' : ''}`}
                      onClick={() => setDetailTab(dt)}
                    >
                      {dt === 'response'
                        ? 'Response'
                        : dt === 'payload'
                          ? 'Payload'
                          : dt === 'initiator'
                            ? 'Initiator'
                            : 'Headers'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn-mini"
                  onClick={() => {
                    setMockBody(selected.responseBody ? tryFormat(selected.responseBody) : '{}');
                    setMockStatus(selected.statusCode || 200);
                    setMockEditing(!mockEditing);
                  }}
                >
                  {mockEditing ? 'Close Mock' : 'Mock Response'}
                </button>
                <button
                  type="button"
                  className="btn-mini"
                  onClick={() =>
                    onOpenReplay(networkEntryToReplayRequest(selected, selected.responseBody))
                  }
                >
                  Open in Replay Studio
                </button>
              </div>

              {mockEditing && (
                <div style={{ padding: 10, borderRadius: 10, background: 'var(--bg-subtle)', marginBottom: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button type="button" className="btn-mini" onClick={() => { setMockStatus(200); setMockBody('[]'); }}>Empty State</button>
                    <button type="button" className="btn-mini" onClick={() => { setMockStatus(500); setMockBody('{"error":"Simulated 500 error"}'); }}>Error 500</button>
                    <button
                      type="button"
                      className="btn-pink-sm"
                      onClick={async () => {
                        if (!tabId) return;
                        await window.rosera.setMockRule(tabId, {
                          enabled: true,
                          urlPattern: selected.url,
                          statusCode: mockStatus,
                          body: mockBody,
                        });
                        setMockNotice('Active CDP Mock applied for next request.');
                      }}
                    >
                      Apply Local Mock
                    </button>
                    <button
                      type="button"
                      className="btn-light-sm"
                      onClick={async () => {
                        if (!tabId) return;
                        await window.rosera.setMockRule(tabId, { enabled: false, urlPattern: '', statusCode: 200, body: '' });
                        setMockNotice('Restored original network response.');
                      }}
                    >
                      Restore Network
                    </button>
                  </div>
                  <textarea
                    className="insp-input"
                    rows={6}
                    style={{ fontFamily: 'monospace', fontSize: 11 }}
                    value={mockBody}
                    onChange={(e) => setMockBody(e.target.value)}
                  />
                  {mockNotice && <div style={{ fontSize: 11, color: 'var(--pink-600)' }}>{mockNotice}</div>}
                </div>
              )}

              {detailTab === 'response' && (
                <pre className="net-detail-pre">
                  {selected.responseBody
                    ? tryFormat(selected.responseBody)
                    : 'No text/JSON response body captured for this resource.'}
                </pre>
              )}

              {detailTab === 'payload' && (
                <pre className="net-detail-pre">
                  {selected.postData
                    ? tryFormat(selected.postData)
                    : 'No request payload (GET / empty body).'}
                </pre>
              )}

              {detailTab === 'initiator' && (
                <pre className="net-detail-pre">
                  {selected.initiator
                    ? JSON.stringify(selected.initiator, null, 2)
                    : 'No initiator recorded.'}
                </pre>
              )}

              {detailTab === 'headers' && (
                <pre className="net-detail-pre">
                  {JSON.stringify(
                    {
                      requestHeaders: selected.requestHeaders ?? {},
                      responseHeaders: selected.responseHeaders ?? {},
                    },
                    null,
                    2
                  )}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
