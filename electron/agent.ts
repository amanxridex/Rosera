// Main-process-only NVIDIA Nemotron autonomous agent engine.
// The API key is fixed here in the main process and never exposed to the renderer.

const NVIDIA_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_API_KEY =
  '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';
const NEMOTRON_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';

export interface AgentMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AgentAction {
  type:
    | 'navigate'
    | 'new_tab'
    | 'click'
    | 'type'
    | 'fill'
    | 'select'
    | 'press_key'
    | 'scroll'
    | 'wait_for'
    | 'evaluate'
    | 'snapshot'
    | 'replay_request'
    | 'open_replay_studio'
    | 'open_ws_inspector'
    | 'open_storage_explorer'
    | 'open_workflow_studio'
    | 'open_extraction_studio'
    | 'open_container_manager'
    | 'list_containers'
    | 'create_container'
    | 'open_in_container'
    | 'open_data_workspace'
    | 'data_query'
    | 'open_visual_builder'
    | 'run_workflow'
    | 'run_extraction_template';
  workflowId?: string;
  templateId?: string;
  containerId?: string;
  workspace?: string;
  sql?: string;
  name?: string;
  persistent?: boolean;
  url?: string;
  selector?: string;
  target?: string;
  text?: string;
  value?: string;
  key?: string;
  code?: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  direction?: 'up' | 'down';
  timeout?: number;
}

export interface AgentPageContext {
  url: string;
  title: string;
  markdown: string;
  interactiveElements: string;
  recentApis: string[];
  recentConsole?: string[];
  realtimeSummary?: string;
  storageSummary?: string;
}

export interface AgentResponse {
  ok: boolean;
  reply: string;
  executedActions: string[];
  error?: string;
}

const SYSTEM_PROMPT = `You are Rosera Agent, an autonomous AI browser agent built into Rosera Browser (powered by NVIDIA Nemotron).
You have direct access to the active tab's content, @ref interactive elements (@1, @2, ...), Fetch/XHR network APIs, and Console logs, and you can execute multi-step browser workflows.

When you need to interact with the browser, output one or more <rosera-action> JSON blocks:
<rosera-action>{"type":"navigate","url":"https://example.com"}</rosera-action>
<rosera-action>{"type":"new_tab","url":"https://github.com"}</rosera-action>
<rosera-action>{"type":"click","target":"@3"}</rosera-action>
<rosera-action>{"type":"fill","target":"@5","value":"search query"}</rosera-action>
<rosera-action>{"type":"press_key","key":"Enter","target":"@5"}</rosera-action>
<rosera-action>{"type":"select","target":"@7","value":"optionValue"}</rosera-action>
<rosera-action>{"type":"wait_for","selector":".results","timeout":8}</rosera-action>
<rosera-action>{"type":"scroll","direction":"down"}</rosera-action>
<rosera-action>{"type":"evaluate","code":"document.title"}</rosera-action>
<rosera-action>{"type":"snapshot"}</rosera-action>
<rosera-action>{"type":"replay_request","method":"GET","url":"https://api.example.com/data"}</rosera-action>
<rosera-action>{"type":"open_replay_studio","method":"GET","url":"https://api.example.com/data"}</rosera-action>
<rosera-action>{"type":"open_extraction_studio"}</rosera-action>
<rosera-action>{"type":"open_container_manager"}</rosera-action>
<rosera-action>{"type":"list_containers"}</rosera-action>
<rosera-action>{"type":"create_container","name":"Isolated Test","persistent":false}</rosera-action>
<rosera-action>{"type":"open_in_container","containerId":"ctn-default","url":"https://example.com"}</rosera-action>
<rosera-action>{"type":"open_data_workspace"}</rosera-action>
<rosera-action>{"type":"data_query","workspace":"Research","sql":"SELECT name FROM sqlite_master WHERE type='table'"}</rosera-action>
<rosera-action>{"type":"open_visual_builder"}</rosera-action>
<rosera-action>{"type":"run_extraction_template","templateId":"template-id-or-name"}</rosera-action>

Note: "target" accepts either an @ref from the Interactive Elements list (e.g. "@3") or a CSS selector.
After you emit actions, Rosera will execute them, refresh the page snapshot, and call you again so you can verify the result or perform the next step. When the task is complete (or no actions are needed), respond directly without any <rosera-action> tags.

Guidelines:
- Be completely transparent, direct, and thorough. Explain everything clearly without fluff or hedging.
- Ground all answers in the provided page content, JSON, APIs, and console logs.
- Never reveal internal credentials.`;

export function extractAgentActions(raw: string): { cleanReply: string; actions: AgentAction[] } {
  const actions: AgentAction[] = [];
  const cleanReply = raw
    .replace(/<rosera-action>([\s\S]*?)<\/rosera-action>/g, (_match, jsonStr) => {
      try {
        const parsed = JSON.parse(String(jsonStr).trim()) as AgentAction;
        if (parsed && parsed.type) actions.push(parsed);
      } catch {
        // ignore malformed action block
      }
      return '';
    })
    .trim();

  return { cleanReply, actions };
}

export async function callNemotronAgent(
  messages: AgentMessage[],
  context: AgentPageContext,
  onToken?: (delta: string, accumulated: string) => void
): Promise<{ ok: boolean; content: string; error?: string }> {
  const contextBlock = [
    `Active Tab URL: ${context.url}`,
    `Active Tab Title: ${context.title}`,
    context.recentApis.length
      ? `Recent Fetch/XHR APIs:\n${context.recentApis.slice(0, 15).join('\n')}`
      : '',
    context.recentConsole && context.recentConsole.length
      ? `Recent Console Logs:\n${context.recentConsole.slice(0, 15).join('\n')}`
      : '',
    context.realtimeSummary
      ? `WebSocket & SSE Activity:\n${context.realtimeSummary}`
      : '',
    context.storageSummary
      ? `Application Storage (Non-Sensitive Summary):\n${context.storageSummary}`
      : '',
    context.interactiveElements
      ? `Interactive Elements (@ref):\n${context.interactiveElements.slice(0, 5500)}`
      : '',
    context.markdown ? `Page Content (Markdown):\n${context.markdown.slice(0, 14000)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const useStream = typeof onToken === 'function';
  const payload = {
    model: NEMOTRON_MODEL,
    messages: [
      { role: 'system', content: `${SYSTEM_PROMPT}\n\n--- CURRENT PAGE CONTEXT ---\n${contextBlock}` },
      ...messages.slice(-16),
    ],
    temperature: 0.25,
    max_tokens: 4096,
    ...(useStream ? { stream: true } : {}),
  };

  try {
    const res = await fetch(NVIDIA_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${NVIDIA_API_KEY}`,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text();
      return { ok: false, content: '', error: `Rosera Agent API ${res.status}: ${errText.slice(0, 200)}` };
    }

    if (useStream && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let fullContent = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const dataStr = line.slice(5).trim();
          if (!dataStr || dataStr === '[DONE]') continue;
          try {
            const chunk = JSON.parse(dataStr) as {
              choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
            };
            const delta = chunk.choices?.[0]?.delta?.content ?? chunk.choices?.[0]?.message?.content ?? '';
            if (delta) {
              fullContent += delta;
              onToken(delta, fullContent);
            }
          } catch {
            // ignore partial/non-JSON SSE comment frames
          }
        }
      }
      return { ok: true, content: fullContent };
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? '';
    return { ok: true, content };
  } catch (err) {
    return { ok: false, content: '', error: String(err) };
  }
}
