import type { RealtimeSessionRecord, SseEvent, WsConnection, WsMessage } from '../types';

export type RealtimeCodeLang = 'javascript' | 'nodejs' | 'python' | 'rust';

export function generateWsCode(
  url: string,
  lang: RealtimeCodeLang,
  samplePayload = '{"ping": true}'
): string {
  const safeUrl = url || 'wss://echo.websocket.events';
  if (lang === 'javascript' || lang === 'nodejs') {
    return `const ws = new WebSocket(${JSON.stringify(safeUrl)});\nws.addEventListener('open', () => {\n  ws.send(${JSON.stringify(samplePayload)});\n});\nws.addEventListener('message', (event) => {\n  console.log('Received:', event.data);\n});`;
  }
  if (lang === 'python') {
    return `import asyncio, websockets\n\nasync def main():\n    async with websockets.connect(${JSON.stringify(safeUrl)}) as ws:\n        await ws.send(${JSON.stringify(samplePayload)})\n        print("Received:", await ws.recv())\n\nasyncio.run(main())`;
  }
  return `use tungstenite::{connect, Message};\n\nfn main() -> Result<(), Box<dyn std::error::Error>> {\n    let (mut socket, _) = connect(${JSON.stringify(safeUrl)})?;\n    socket.send(Message::Text(${JSON.stringify(samplePayload)}.into()))?;\n    let msg = socket.read()?;\n    println!("Received: {}", msg);\n    Ok(())\n}`;
}

export function generateSseCode(url: string, lang: RealtimeCodeLang): string {
  const safeUrl = url || 'https://example.com/events';
  if (lang === 'javascript') {
    return `const es = new EventSource(${JSON.stringify(safeUrl)});\nes.onmessage = (e) => console.log('Event:', e.data);\nes.onerror = (err) => console.error('SSE error:', err);`;
  }
  if (lang === 'nodejs') {
    return `const res = await fetch(${JSON.stringify(safeUrl)}, { headers: { Accept: 'text/event-stream' } });\nfor await (const chunk of res.body) {\n  console.log(new TextDecoder().decode(chunk));\n}`;
  }
  if (lang === 'python') {
    return `import httpx\n\nwith httpx.stream("GET", ${JSON.stringify(safeUrl)}, headers={"Accept": "text/event-stream"}) as r:\n    for line in r.iter_lines():\n        if line:\n            print(line)`;
  }
  return `use std::io::{BufRead, BufReader};\n\nfn main() -> Result<(), Box<dyn std::error::Error>> {\n    let resp = reqwest::blocking::get(${JSON.stringify(safeUrl)})?;\n    for line in BufReader::new(resp).lines() {\n        println!("{}", line?);\n    }\n    Ok(())\n}`;
}

export type SessionExportFormat = 'json' | 'jsonl' | 'csv' | 'text' | 'raw';

export function exportSessionData(
  record: Pick<RealtimeSessionRecord, 'name' | 'savedAt' | 'connections' | 'messages' | 'sseStreams' | 'sseEvents'>,
  format: SessionExportFormat
): string {
  if (format === 'json') {
    return JSON.stringify(record, null, 2);
  }
  if (format === 'jsonl') {
    const wsLines = record.messages.map((m) => JSON.stringify({ kind: 'ws', ...m }));
    const sseLines = record.sseEvents.map((e) => JSON.stringify({ kind: 'sse', ...e }));
    return [...wsLines, ...sseLines].join('\n');
  }
  if (format === 'csv') {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = ['kind,timestamp,direction_or_event,connection_or_stream,size_bytes,payload'];
    for (const m of record.messages) {
      rows.push(
        [
          'ws',
          new Date(m.timestamp).toISOString(),
          m.direction,
          m.connectionId,
          m.sizeBytes,
          m.payloadText,
        ]
          .map(esc)
          .join(',')
      );
    }
    for (const e of record.sseEvents) {
      rows.push(
        [
          'sse',
          new Date(e.timestamp).toISOString(),
          e.eventName,
          e.streamId,
          e.sizeBytes,
          e.data,
        ]
          .map(esc)
          .join(',')
      );
    }
    return rows.join('\n');
  }
  if (format === 'text') {
    const wsTxt = record.messages.map(
      (m) =>
        `[${new Date(m.timestamp).toISOString()}] WS ${m.direction.toUpperCase()} (${m.messageType}, ${m.sizeBytes}B): ${m.payloadText}`
    );
    const sseTxt = record.sseEvents.map(
      (e) =>
        `[${new Date(e.timestamp).toISOString()}] SSE ${e.eventName} (${e.sizeBytes}B): ${e.data}`
    );
    return [...wsTxt, ...sseTxt].join('\n');
  }
  return record.messages.map((m) => m.payloadText).join('\n');
}

export function computeConnectionStats(conn: WsConnection, msgs: WsMessage[]) {
  const connMsgs = msgs.filter((m) => m.connectionId === conn.id);
  const uptimeMs = (conn.closedAt ?? Date.now()) - conn.createdAt;
  const uptimeSec = Math.max(0.1, uptimeMs / 1000);
  const totalCount = conn.sentCount + conn.receivedCount;
  const avgSize = totalCount > 0 ? Math.round(conn.totalBytes / totalCount) : 0;
  const msgPerSec = Number((totalCount / uptimeSec).toFixed(2));
  return {
    uptimeSec: Math.round(uptimeSec),
    avgSize,
    msgPerSec,
    connMsgs,
  };
}

export function reconstructSseText(events: SseEvent[]): string {
  return events
    .map((e) => {
      try {
        const parsed = JSON.parse(e.data);
        return (
          parsed?.choices?.[0]?.delta?.content ??
          parsed?.delta?.text ??
          parsed?.token ??
          parsed?.text ??
          e.data
        );
      } catch {
        return e.data;
      }
    })
    .join('');
}
