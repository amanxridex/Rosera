export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export type BodyMode = 'none' | 'json' | 'text' | 'form-data' | 'urlencoded' | 'xml' | 'graphql';

export interface KeyValueRow {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export type AssertionType =
  | 'status'
  | 'maxTime'
  | 'headerExists'
  | 'jsonFieldExists'
  | 'jsonEquals'
  | 'bodyContains';

export interface AssertionRule {
  id: string;
  type: AssertionType;
  target: string;
  expected: string;
  enabled: boolean;
}

export interface AssertionResult {
  id: string;
  label: string;
  passed: boolean;
  actual: string;
}

export interface OriginalCapturedSnapshot {
  statusCode: number | null;
  headers: Record<string, string>;
  body: string;
  capturedAt?: string;
}

export interface ReplayRequest {
  id: string;
  name: string;
  method: HttpMethod;
  url: string;
  params: KeyValueRow[];
  headers: KeyValueRow[];
  cookies: KeyValueRow[];
  bodyMode: BodyMode;
  bodyText: string;
  graphqlVariables: string;
  formRows: KeyValueRow[];
  timeoutMs: number;
  followRedirects: boolean;
  useSessionAuth: boolean;
  assertions: AssertionRule[];
  originalSnapshot?: OriginalCapturedSnapshot;
}

export interface RedirectHop {
  url: string;
  statusCode: number;
}

export interface ReplayResponse {
  executionId: string;
  requestId: string;
  ok: boolean;
  statusCode: number | null;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  contentType: string;
  headers: Record<string, string>;
  cookies: string[];
  redirectHistory: RedirectHop[];
  bodyText: string;
  bodyBase64: string;
  isBinary: boolean;
  error?: string;
  assertionResults: AssertionResult[];
  executedAt: string;
}

export interface ReplayHistoryItem {
  id: string;
  request: ReplayRequest;
  response: ReplayResponse;
}

export interface ReplayFolder {
  id: string;
  name: string;
  requests: ReplayRequest[];
}

export interface ReplayCollection {
  id: string;
  name: string;
  folders: ReplayFolder[];
  requests: ReplayRequest[];
}

export interface ReplayEnvironment {
  id: string;
  name: string;
  variables: KeyValueRow[];
}

export interface ReplayStoreData {
  history: ReplayHistoryItem[];
  collections: ReplayCollection[];
  environments: ReplayEnvironment[];
  activeEnvironmentId: string | null;
}
