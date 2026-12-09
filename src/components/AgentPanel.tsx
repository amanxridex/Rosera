import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRightIcon, CloseIcon } from './Icons';
import { RoseraLogo } from './RoseraLogo';
import type { AgentChatMessage, TabInfo } from '../types';

interface AgentPanelProps {
  activeTab: TabInfo | null;
  pendingPrompt?: { id: number; text: string } | null;
  onClose: () => void;
}

interface DisplayMessage extends AgentChatMessage {
  actions?: string[];
  isError?: boolean;
}

const QUICK_PROMPTS = [
  'Summarize this page',
  'What APIs is this page calling?',
  'List all key links & actions',
];

export const AgentPanel: React.FC<AgentPanelProps> = ({
  activeTab,
  pendingPrompt,
  onClose,
}) => {
  const [messages, setMessages] = useState<DisplayMessage[]>([
    {
      role: 'assistant',
      content:
        'Hi! I am Rosera Agent. Ask me anything about the open page, or tell me to navigate, click, type, or inspect APIs.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const lastHandledPromptId = useRef<number>(0);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const nextHistory: DisplayMessage[] = [...messages, { role: 'user', content: trimmed }];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    const apiMessages: AgentChatMessage[] = nextHistory.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const res = await window.rosera.agentChat(activeTab?.id ?? null, apiMessages);
    setLoading(false);

    if (!res.ok) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.error || 'Request failed.', isError: true },
      ]);
      return;
    }

    setMessages((prev) => [
      ...prev,
      {
        role: 'assistant',
        content: res.reply,
        actions: res.executedActions,
      },
    ]);
  };

  useEffect(() => {
    if (pendingPrompt && pendingPrompt.id !== lastHandledPromptId.current) {
      lastHandledPromptId.current = pendingPrompt.id;
      sendMessage(pendingPrompt.text);
    }
  }, [pendingPrompt]);

  return (
    <aside className="agent-panel">
      <div className="agent-header">
        <div className="agent-title-group">
          <RoseraLogo size={16} className="agent-logo" />
          <span className="agent-title">Rosera Agent</span>
          <span className="agent-model-pill">Nemotron</span>
        </div>
        <button type="button" className="icon-btn-sm" onClick={onClose} title="Close Agent">
          <CloseIcon size={13} />
        </button>
      </div>

      <div className="agent-context-bar">
        <span className="agent-context-label">Page:</span>
        <span className="agent-context-url" title={activeTab?.url}>
          {activeTab?.title || 'New Tab'}
        </span>
      </div>

      <div ref={listRef} className="agent-messages">
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`agent-msg ${msg.role === 'user' ? 'is-user' : 'is-assistant'} ${
              msg.isError ? 'is-error' : ''
            }`}
          >
            <div className="agent-msg-text">{msg.content}</div>
            {msg.actions && msg.actions.length > 0 && (
              <div className="agent-actions-list">
                {msg.actions.map((act, i) => (
                  <span key={i} className="agent-action-chip">
                    {act}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="agent-msg is-assistant">
            <div className="agent-thinking">Thinking with Nemotron...</div>
          </div>
        )}
      </div>

      <div className="agent-quick-prompts">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="agent-quick-chip"
            onClick={() => sendMessage(prompt)}
            disabled={loading}
          >
            {prompt}
          </button>
        ))}
      </div>

      <form
        className="agent-input-form"
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
      >
        <input
          type="text"
          className="agent-input"
          placeholder="Ask Rosera Agent or give a command..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
        />
        <button type="submit" className="agent-send-btn" disabled={loading || !input.trim()}>
          <ArrowUpRightIcon size={15} />
        </button>
      </form>
    </aside>
  );
};
