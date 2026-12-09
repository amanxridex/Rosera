export type WsConnectionStatus = 'connecting' | 'open' | 'closed' | 'failed';
export type WsMessageType = 'text' | 'json' | 'xml' | 'binary' | 'close' | 'ping' | 'pong';

export interface WsConnection {
  id: string;
  tabId: string;
  url: string;
  protocol: string;
  status: WsConnectionStatus;
  statusCode?: number;
  createdAt: number;
  closedAt?: number;
  reconnectCount: number;
  errorCount: number;
  sentCount: number;
  receivedCount: number;
  totalBytes: number;
  lastMessageAt?: number;
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  lastError?: string;
}

export interface WsMessage {
  id: string;
  connectionId: string;
  tabId: string;
  direction: 'in' | 'out';
  opcode: number;
  messageType: WsMessageType;
  payloadText: string;
  payloadBase64: string;
  sizeBytes: number;
  timestamp: number;
  elapsedMs: number;
  isError?: boolean;
}

export interface SseStream {
  id: string;
  tabId: string;
  url: string;
  status: 'open' | 'closed' | 'error';
  startedAt: number;
  closedAt?: number;
  eventCount: number;
  totalBytes: number;
  retryMs?: number;
}

export interface SseEvent {
  id: string;
  streamId: string;
  tabId: string;
  url: string;
  eventName: string;
  eventId: string;
  data: string;
  retryMs?: number;
  sizeBytes: number;
  timestamp: number;
}

export interface PlaygroundConnection {
  id: string;
  name: string;
  url: string;
  protocols: string[];
  status: 'connecting' | 'open' | 'closed' | 'error';
  createdAt: number;
  error?: string;
}

export interface RealtimeTemplate {
  id: string;
  name: string;
  mode: 'text' | 'json' | 'binary';
  payload: string;
}

export interface RealtimeSessionRecord {
  id: string;
  name: string;
  savedAt: string;
  connections: WsConnection[];
  messages: WsMessage[];
  sseStreams: SseStream[];
  sseEvents: SseEvent[];
}

export interface RealtimeSnapshot {
  paused: boolean;
  maxMessages: number;
  connections: WsConnection[];
  messages: WsMessage[];
  sseStreams: SseStream[];
  sseEvents: SseEvent[];
  playgroundConnections: PlaygroundConnection[];
  playgroundMessages: WsMessage[];
}

export interface StreamChunkEvent {
  executionId: string;
  chunkText: string;
  totalBytes: number;
  ttfbMs: number;
  chunkDeltaMs: number;
  throughputBps: number;
  done: boolean;
  status: 'streaming' | 'completed' | 'interrupted' | 'failed';
  error?: string;
}
