export type PortType =
  | 'any'
  | 'string'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object'
  | 'records'
  | 'tab'
  | 'container'
  | 'database'
  | 'trigger';

export type NodeCategory =
  | 'Triggers'
  | 'Browser'
  | 'Network & API'
  | 'Data Extraction'
  | 'Database & Analytics'
  | 'Scripts'
  | 'Containers'
  | 'Logic & Flow'
  | 'Transform'
  | 'AI Agent'
  | 'Files';

export interface NodePortDef {
  name: string;
  type: PortType;
  required?: boolean;
  description?: string;
}

export interface NodeConfigField {
  key: string;
  label: string;
  kind: 'text' | 'textarea' | 'number' | 'boolean' | 'select' | 'json';
  options?: string[];
  placeholder?: string;
  required?: boolean;
}

export interface NodeManifest {
  type: string;
  label: string;
  category: NodeCategory;
  description: string;
  version: string;
  inputs: NodePortDef[];
  outputs: NodePortDef[];
  configSchema: NodeConfigField[];
  defaults: Record<string, unknown>;
  exportableToPlaywright?: boolean;
}

export type NodeErrorPolicy = 'stop' | 'continue' | 'skip' | 'fallback' | 'retry';

export interface GraphNode {
  id: string;
  type: string;
  label: string;
  x: number;
  y: number;
  groupId?: string;
  note?: string;
  disabled?: boolean;
  breakpoint?: boolean;
  config: Record<string, unknown>;
  timeoutMs: number;
  retries: number;
  onError: NodeErrorPolicy;
  fallbackValue?: string;
}

export interface GraphEdge {
  id: string;
  sourceNodeId: string;
  sourcePort: string;
  targetNodeId: string;
  targetPort: string;
  conditionBranch?: 'true' | 'false' | 'fallback';
}

export interface GraphGroup {
  id: string;
  title: string;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
  collapsed: boolean;
}

export interface StickyNote {
  id: string;
  text: string;
  x: number;
  y: number;
  color: string;
}

export type TriggerKind =
  | 'manual'
  | 'interval'
  | 'startup'
  | 'tab_created'
  | 'navigation'
  | 'webhook';

export interface WorkflowTrigger {
  id: string;
  kind: TriggerKind;
  enabled: boolean;
  config: Record<string, unknown>;
  cooldownMs: number;
}

export interface VisualWorkflowDefinition {
  schemaVersion: '2.0';
  id: string;
  name: string;
  description: string;
  folder: string;
  tags: string[];
  favorite: boolean;
  version: number;
  variables: Record<string, unknown>;
  triggers: WorkflowTrigger[];
  nodes: GraphNode[];
  edges: GraphEdge[];
  groups: GraphGroup[];
  notes: StickyNote[];
  maxConcurrency: number;
  createdAt: string;
  updatedAt: string;
}

export type NodeExecutionState =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'skipped'
  | 'paused'
  | 'retrying'
  | 'cancelled';

export interface VisualExecutionReport {
  executionId: string;
  workflowId: string;
  workflowName: string;
  triggerKind: TriggerKind;
  status: 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  startedAt: string;
  endedAt?: string;
  durationMs: number;
  nodeStates: Record<string, NodeExecutionState>;
  nodeOutputs: Record<string, unknown>;
  nodeErrors: Record<string, string>;
  nodeDurations: Record<string, number>;
  logs: string[];
  variables: Record<string, unknown>;
}

export interface WebhookLogEntry {
  id: string;
  workflowId: string;
  method: string;
  path: string;
  executionId: string;
  receivedAt: string;
}
