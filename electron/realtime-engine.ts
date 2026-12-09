import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  PlaygroundConnection,
  RealtimeSessionRecord,
  RealtimeSnapshot,
  SseEvent,
  SseStream,
  WsConnection,
  WsMessage,
  WsMessageType,
} from './realtime-types';

let paused = false;
let maxMessages = 2000;

const connections = new Map<string, WsConnection>();
const messages: WsMessage[] = [];
const sseStreams = new Map<string, SseStream>();
const sseEvents: SseEvent[] = [];

const pgSockets = new Map<string, WebSocket>();
const pgConnections = new Map<string, PlaygroundConnection>();
const pgMessages: WsMessage[] = [];

const urlReconnectTracker = new Map<string, number>();

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function classifyPayload(opcode: number, payloadData: string): {
  messageType: WsMessageType;
  payloadText: string;
  payloadBase64: string;
  sizeBytes: number;
} {
  if (opcode === 8) {
    return { messageType: 'close', payloadText: payloadData, payloadBase64: '', sizeBytes: 0 };
  }
  if (opcode === 9) {
    return { messageType: 'ping', payloadText: payloadData, payloadBase64: '', sizeBytes: 0 };
  }
  if (opcode === 10) {
    return { messageType: 'pong', payloadText: payloadData, payloadBase64: '', sizeBytes: 0 };
  }
  if (opcode === 2) {
    const buf = Buffer.from(payloadData || '', 'base64');
    return {
      messageType: 'binary',
      payloadText: buf.toString('utf8'),
      payloadBase64: payloadData || '',
      sizeBytes: buf.length,
    };
  }

  const text = payloadData || '';
  const sizeBytes = Buffer.byteLength(text, 'utf8');
  const payloadBase64 = Buffer.from(text, 'utf8').toString('base64');
  const trimmed = text.trim();

  let messageType: WsMessageType = 'text';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      JSON.parse(trimmed);
      messageType = 'json';
    } catch {
      messageType = 'text';
    }
  } else if (trimmed.startsWith('<') && trimmed.endsWith('>')) {
    messageType = 'xml';
  }

  return { messageType, payloadText: text, payloadBase64, sizeBytes };
}

function pushMessage(msg: WsMessage): void {
  messages.push(msg);
  if (messages.length > maxMessages) {
    messages.splice(0, messages.length - maxMessages);
  }
}

function pushSseEvent(ev: SseEvent): void {
  sseEvents.push(ev);
  if (sseEvents.length > maxMessages) {
    sseEvents.splice(0, sseEvents.length - maxMessages);
  }
}

export function handleRealtimeCdpEvent(
  tabId: string,
  method: string,
  params: Record<string, unknown>
): boolean {
  if (paused) return false;
  const now = Date.now();

  if (method === 'Network.webSocketCreated') {
    const requestId = String(params.requestId ?? '');
    const url = String(params.url ?? '');
    const key = `${tabId}:${url}`;
    const prevCount = urlReconnectTracker.get(key) ?? 0;
    urlReconnectTracker.set(key, prevCount + 1);

    connections.set(`${tabId}:${requestId}`, {
      id: requestId,
      tabId,
      url,
      protocol: '',
      status: 'connecting',
      createdAt: now,
      reconnectCount: prevCount,
      errorCount: 0,
      sentCount: 0,
      receivedCount: 0,
      totalBytes: 0,
      requestHeaders: {},
      responseHeaders: {},
    });
    return true;
  }

  if (method === 'Network.webSocketWillSendHandshakeRequest') {
    const requestId = String(params.requestId ?? '');
    const conn = connections.get(`${tabId}:${requestId}`);
    const req = (params.request ?? {}) as { headers?: Record<string, string> };
    if (conn && req.headers) {
      conn.requestHeaders = req.headers;
      const proto = req.headers['Sec-WebSocket-Protocol'] || req.headers['sec-websocket-protocol'];
      if (proto) conn.protocol = String(proto);
    }
    return true;
  }

  if (method === 'Network.webSocketHandshakeResponseReceived') {
    const requestId = String(params.requestId ?? '');
    const conn = connections.get(`${tabId}:${requestId}`);
    const res = (params.response ?? {}) as {
      status?: number;
      headers?: Record<string, string>;
    };
    if (conn) {
      conn.statusCode = res.status;
      conn.responseHeaders = res.headers ?? {};
      conn.status = res.status && res.status >= 400 ? 'failed' : 'open';
      const proto =
        conn.responseHeaders['Sec-WebSocket-Protocol'] ||
        conn.responseHeaders['sec-websocket-protocol'];
      if (proto) conn.protocol = String(proto);
    }
    return true;
  }

  if (method === 'Network.webSocketFrameSent' || method === 'Network.webSocketFrameReceived') {
    const requestId = String(params.requestId ?? '');
    const conn = connections.get(`${tabId}:${requestId}`);
    const res = (params.response ?? {}) as { opcode?: number; payloadData?: string };
    const opcode = res.opcode ?? 1;
    const classified = classifyPayload(opcode, res.payloadData ?? '');
    const direction = method === 'Network.webSocketFrameSent' ? 'out' : 'in';

    let elapsedMs = 0;
    if (conn) {
      if (conn.status === 'connecting') conn.status = 'open';
      elapsedMs = conn.lastMessageAt ? now - conn.lastMessageAt : now - conn.createdAt;
      conn.lastMessageAt = now;
      if (direction === 'out') conn.sentCount += 1;
      else conn.receivedCount += 1;
      conn.totalBytes += classified.sizeBytes;
    }

    pushMessage({
      id: uid('wsm'),
      connectionId: requestId,
      tabId,
      direction,
      opcode,
      messageType: classified.messageType,
      payloadText: classified.payloadText,
      payloadBase64: classified.payloadBase64,
      sizeBytes: classified.sizeBytes,
      timestamp: now,
      elapsedMs,
    });
    return true;
  }

  if (method === 'Network.webSocketFrameError') {
    const requestId = String(params.requestId ?? '');
    const conn = connections.get(`${tabId}:${requestId}`);
    const errMsg = String(params.errorMessage ?? 'WebSocket frame error');
    if (conn) {
      conn.errorCount += 1;
      conn.lastError = errMsg;
    }
    pushMessage({
      id: uid('wse'),
      connectionId: requestId,
      tabId,
      direction: 'in',
      opcode: 0,
      messageType: 'text',
      payloadText: errMsg,
      payloadBase64: '',
      sizeBytes: Buffer.byteLength(errMsg, 'utf8'),
      timestamp: now,
      elapsedMs: conn?.lastMessageAt ? now - conn.lastMessageAt : 0,
      isError: true,
    });
    return true;
  }

  if (method === 'Network.webSocketClosed') {
    const requestId = String(params.requestId ?? '');
    const conn = connections.get(`${tabId}:${requestId}`);
    if (conn) {
      conn.status = 'closed';
      conn.closedAt = now;
    }
    return true;
  }

  if (method === 'Network.responseReceived') {
    const res = (params.response ?? {}) as { url?: string; mimeType?: string; status?: number };
    if (res.mimeType && res.mimeType.toLowerCase().includes('text/event-stream')) {
      const requestId = String(params.requestId ?? '');
      sseStreams.set(`${tabId}:${requestId}`, {
        id: requestId,
        tabId,
        url: res.url ?? '',
        status: res.status && res.status >= 400 ? 'error' : 'open',
        startedAt: now,
        eventCount: 0,
        totalBytes: 0,
      });
      return true;
    }
  }

  if (method === 'Network.eventSourceMessageReceived') {
    const requestId = String(params.requestId ?? '');
    const key = `${tabId}:${requestId}`;
    let stream = sseStreams.get(key);
    if (!stream) {
      stream = {
        id: requestId,
        tabId,
        url: 'EventSource',
        status: 'open',
        startedAt: now,
        eventCount: 0,
        totalBytes: 0,
      };
      sseStreams.set(key, stream);
    }

    const data = String(params.data ?? '');
    const sizeBytes = Buffer.byteLength(data, 'utf8');
    stream.eventCount += 1;
    stream.totalBytes += sizeBytes;

    pushSseEvent({
      id: uid('sse'),
      streamId: requestId,
      tabId,
      url: stream.url,
      eventName: String(params.eventName ?? 'message'),
      eventId: String(params.eventId ?? ''),
      data,
      sizeBytes,
      timestamp: now,
    });
    return true;
  }

  if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') {
    const requestId = String(params.requestId ?? '');
    const stream = sseStreams.get(`${tabId}:${requestId}`);
    if (stream && stream.status === 'open') {
      stream.status = method === 'Network.loadingFailed' ? 'error' : 'closed';
      stream.closedAt = now;
      return true;
    }
  }

  return false;
}

export function getRealtimeSnapshot(tabId?: string): RealtimeSnapshot {
  const filterTab = <T extends { tabId: string }>(arr: T[]) =>
    tabId ? arr.filter((x) => x.tabId === tabId) : arr;

  return {
    paused,
    maxMessages,
    connections: filterTab(Array.from(connections.values())),
    messages: filterTab(messages),
    sseStreams: filterTab(Array.from(sseStreams.values())),
    sseEvents: filterTab(sseEvents),
    playgroundConnections: Array.from(pgConnections.values()),
    playgroundMessages: [...pgMessages],
  };
}

export function setRealtimePaused(next: boolean): void {
  paused = next;
}

export function setRealtimeLimit(limit: number): void {
  maxMessages = Math.max(100, Math.min(20000, Math.round(limit)));
}

export function clearRealtimeForTab(tabId?: string): void {
  if (!tabId) {
    connections.clear();
    messages.length = 0;
    sseStreams.clear();
    sseEvents.length = 0;
    return;
  }
  for (const [k, v] of connections.entries()) {
    if (v.tabId === tabId) connections.delete(k);
  }
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].tabId === tabId) messages.splice(i, 1);
  }
  for (const [k, v] of sseStreams.entries()) {
    if (v.tabId === tabId) sseStreams.delete(k);
  }
  for (let i = sseEvents.length - 1; i >= 0; i--) {
    if (sseEvents[i].tabId === tabId) sseEvents.splice(i, 1);
  }
}

// WebSocket Playground (independent user-controlled connections)
export function pgConnect(
  url: string,
  protocols: string[] = [],
  onUpdate?: () => void
): PlaygroundConnection {
  const id = uid('pg');
  const conn: PlaygroundConnection = {
    id,
    name: url,
    url,
    protocols,
    status: 'connecting',
    createdAt: Date.now(),
  };
  pgConnections.set(id, conn);

  try {
    const ws = protocols.length > 0 ? new WebSocket(url, protocols) : new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    pgSockets.set(id, ws);

    ws.addEventListener('open', () => {
      conn.status = 'open';
      onUpdate?.();
    });

    ws.addEventListener('message', (ev) => {
      const now = Date.now();
      let payloadText = '';
      let payloadBase64 = '';
      let sizeBytes = 0;
      let opcode = 1;
      let messageType: WsMessageType = 'text';

      if (ev.data instanceof ArrayBuffer) {
        const buf = Buffer.from(ev.data);
        opcode = 2;
        messageType = 'binary';
        payloadBase64 = buf.toString('base64');
        payloadText = buf.toString('utf8');
        sizeBytes = buf.length;
      } else {
        const classified = classifyPayload(1, String(ev.data ?? ''));
        messageType = classified.messageType;
        payloadText = classified.payloadText;
        payloadBase64 = classified.payloadBase64;
        sizeBytes = classified.sizeBytes;
      }

      pgMessages.push({
        id: uid('pgm'),
        connectionId: id,
        tabId: 'playground',
        direction: 'in',
        opcode,
        messageType,
        payloadText,
        payloadBase64,
        sizeBytes,
        timestamp: now,
        elapsedMs: 0,
      });
      if (pgMessages.length > 1000) pgMessages.shift();
      onUpdate?.();
    });

    ws.addEventListener('error', () => {
      conn.status = 'error';
      conn.error = 'WebSocket connection error';
      onUpdate?.();
    });

    ws.addEventListener('close', () => {
      conn.status = 'closed';
      pgSockets.delete(id);
      onUpdate?.();
    });
  } catch (err) {
    conn.status = 'error';
    conn.error = String(err);
  }

  return conn;
}

export function pgSend(
  connectionId: string,
  payload: string,
  mode: 'text' | 'json' | 'binary'
): { ok: boolean; error?: string } {
  const ws = pgSockets.get(connectionId);
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    return { ok: false, error: 'WebSocket is not open.' };
  }
  try {
    let sizeBytes = 0;
    let payloadBase64 = '';
    if (mode === 'binary') {
      const buf = Buffer.from(payload, 'base64');
      ws.send(buf);
      sizeBytes = buf.length;
      payloadBase64 = payload;
    } else {
      ws.send(payload);
      sizeBytes = Buffer.byteLength(payload, 'utf8');
      payloadBase64 = Buffer.from(payload, 'utf8').toString('base64');
    }

    pgMessages.push({
      id: uid('pgm'),
      connectionId,
      tabId: 'playground',
      direction: 'out',
      opcode: mode === 'binary' ? 2 : 1,
      messageType: mode,
      payloadText: payload,
      payloadBase64,
      sizeBytes,
      timestamp: Date.now(),
      elapsedMs: 0,
    });
    if (pgMessages.length > 1000) pgMessages.shift();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export function pgDisconnect(connectionId: string): void {
  const ws = pgSockets.get(connectionId);
  if (ws) {
    try {
      ws.close();
    } catch {
      // ignore
    }
    pgSockets.delete(connectionId);
  }
  const conn = pgConnections.get(connectionId);
  if (conn) conn.status = 'closed';
}

// Saved Sessions Persistence
function getSessionsPath(): string {
  return path.join(app.getPath('userData'), 'rosera-realtime-sessions.json');
}

export function loadRealtimeSessions(): RealtimeSessionRecord[] {
  try {
    const p = getSessionsPath();
    if (!fs.existsSync(p)) return [];
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(parsed) ? (parsed as RealtimeSessionRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveRealtimeSession(name: string, tabId?: string): RealtimeSessionRecord {
  const snap = getRealtimeSnapshot(tabId);
  const record: RealtimeSessionRecord = {
    id: uid('sess'),
    name: name.trim() || `Session ${new Date().toLocaleTimeString()}`,
    savedAt: new Date().toISOString(),
    connections: snap.connections,
    messages: snap.messages,
    sseStreams: snap.sseStreams,
    sseEvents: snap.sseEvents,
  };
  const all = [record, ...loadRealtimeSessions()].slice(0, 50);
  try {
    fs.writeFileSync(getSessionsPath(), JSON.stringify(all, null, 2), 'utf8');
  } catch {
    // ignore
  }
  return record;
}

export function deleteRealtimeSession(sessionId: string): RealtimeSessionRecord[] {
  const next = loadRealtimeSessions().filter((s) => s.id !== sessionId);
  try {
    fs.writeFileSync(getSessionsPath(), JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // ignore
  }
  return next;
}
