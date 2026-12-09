import React, { useEffect, useState } from 'react';
import { ArrowUpRightIcon, CloseIcon } from './Icons';
import { RoseraLogo } from './RoseraLogo';

interface JsonPickerPanelProps {
  tabId: string | null;
  selector: string;
  json: string;
  onClose: () => void;
  onAskAgent: (prompt: string) => void;
  onRepick: () => void;
  onOpenExtraction?: () => void;
}

export const JsonPickerPanel: React.FC<JsonPickerPanelProps> = ({
  tabId,
  selector,
  json,
  onClose,
  onAskAgent,
  onRepick,
  onOpenExtraction,
}) => {
  const [explanation, setExplanation] = useState('');
  const [explaining, setExplaining] = useState(true);
  const [question, setQuestion] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setExplaining(true);
    setExplanation('');

    window.rosera
      .agentChat(tabId, [
        {
          role: 'user',
          content: `Explain what this clicked element & extracted JSON represents on the page in 2-3 clear sentences:\n\n\`\`\`json\n${json.slice(0, 4000)}\n\`\`\``,
        },
      ])
      .then((res) => {
        if (cancelled) return;
        setExplaining(false);
        setExplanation(res.ok ? res.reply : res.error || 'Could not generate explanation.');
      });

    return () => {
      cancelled = true;
    };
  }, [tabId, json]);

  const handleAskAgent = (customQuestion?: string) => {
    const q = (customQuestion ?? question).trim() || 'Analyze this extracted JSON data and tell me what I can do with it.';
    const fullPrompt = `Element: ${selector}\n\n\`\`\`json\n${json.slice(0, 4500)}\n\`\`\`\n\n${q}`;
    onAskAgent(fullPrompt);
  };

  return (
    <aside className="agent-panel">
      <div className="agent-header">
        <div className="agent-title-group">
          <RoseraLogo size={16} className="agent-logo" />
          <span className="agent-title">Picked JSON</span>
          <span className="agent-model-pill">{selector || 'element'}</span>
        </div>
        <button type="button" className="icon-btn-sm" onClick={onClose} title="Close">
          <CloseIcon size={13} />
        </button>
      </div>

      <div className="inspector-body">
        <div className="insp-btn-row">
          <button
            type="button"
            className="btn-pink-sm"
            onClick={() => {
              navigator.clipboard.writeText(json);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            }}
          >
            {copied ? 'Copied JSON' : 'Copy JSON'}
          </button>
          <button type="button" className="btn-light-sm" onClick={onRepick}>
            Pick Another
          </button>
          {onOpenExtraction && (
            <button type="button" className="btn-light-sm" onClick={onOpenExtraction}>
              Extraction Studio
            </button>
          )}
        </div>

        <div className="picker-explain-card">
          <div className="picker-explain-title">Nemotron Explanation</div>
          <div className="picker-explain-text">
            {explaining ? 'Analyzing clicked element...' : explanation}
          </div>
        </div>

        <div className="picker-ask-box">
          <input
            type="text"
            className="insp-input"
            placeholder="Optional question for Rosera Agent..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAskAgent()}
          />
          <button
            type="button"
            className="picker-ask-btn"
            onClick={() => handleAskAgent()}
          >
            <RoseraLogo size={13} />
            <span>Ask with Rosera Agent</span>
            <ArrowUpRightIcon size={13} />
          </button>
        </div>

        <pre className="insp-output-pre">{json}</pre>
      </div>
    </aside>
  );
};
