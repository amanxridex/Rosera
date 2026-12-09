export type SelectorKind =
  | 'id'
  | 'data-attr'
  | 'aria'
  | 'css'
  | 'xpath'
  | 'text'
  | 'relative';

export interface SelectorCandidate {
  kind: SelectorKind;
  value: string;
  score: number;
}

export interface TargetLocator {
  primary: string;
  candidates: SelectorCandidate[];
  framePath?: string[];
  shadowHost?: string;
  tag?: string;
}

export type WorkflowActionType =
  | 'navigate'
  | 'click'
  | 'dblclick'
  | 'rightclick'
  | 'input'
  | 'keypress'
  | 'select'
  | 'check'
  | 'submit'
  | 'scroll'
  | 'hover'
  | 'drag'
  | 'wait'
  | 'extract'
  | 'extract_template'
  | 'api_request'
  | 'assert'
  | 'if'
  | 'loop'
  | 'call_workflow'
  | 'new_tab'
  | 'switch_tab'
  | 'close_tab'
  | 'screenshot'
  | 'pdf'
  | 'create_container'
  | 'select_container'
  | 'destroy_container'
  | 'data_query'
  | 'data_insert'
  | 'data_pipeline';

export type WaitConditionKind =
  | 'appear'
  | 'disappear'
  | 'visible'
  | 'clickable'
  | 'text'
  | 'url'
  | 'navigation'
  | 'network_request'
  | 'network_response'
  | 'dom'
  | 'delay';

export interface WaitCondition {
  kind: WaitConditionKind;
  value: string;
  timeoutMs: number;
}

export type ExtractMode =
  | 'text'
  | 'html'
  | 'attr'
  | 'links'
  | 'images'
  | 'json'
  | 'table'
  | 'python';

export type WorkflowAssertKind =
  | 'element_exists'
  | 'element_visible'
  | 'element_text'
  | 'page_title'
  | 'url_matches'
  | 'element_count'
  | 'var_equals'
  | 'http_status'
  | 'json_field';

export interface WorkflowStep {
  id: string;
  name: string;
  type: WorkflowActionType;
  enabled: boolean;
  breakpoint?: boolean;
  notes?: string;
  group?: string;
  tabAlias?: string;
  containerId?: string;
  target?: TargetLocator;
  dropTarget?: TargetLocator;
  value?: string;
  variableName?: string;
  wait?: WaitCondition;
  extractMode?: ExtractMode;
  extractionTemplateId?: string;
  maxPages?: number;
  attrName?: string;
  assertKind?: WorkflowAssertKind;
  expected?: string;
  conditionExpr?: string;
  loopCount?: number;
  thenSteps?: WorkflowStep[];
  elseSteps?: WorkflowStep[];
  subWorkflowId?: string;
  apiUrl?: string;
  apiMethod?: string;
  onError: 'stop' | 'continue' | 'retry';
  retries: number;
  delayAfterMs: number;
  timeoutMs: number;
  timestamp?: number;
}

export interface WorkflowDefinition {
  schemaVersion: '1.0';
  id: string;
  name: string;
  description: string;
  tags: string[];
  folder: string;
  favorite: boolean;
  version: number;
  variables: Record<string, string>;
  sensitiveVars: string[];
  steps: WorkflowStep[];
  createdAt: string;
  updatedAt: string;
}

export interface StepExecutionLog {
  stepId: string;
  stepName: string;
  type: WorkflowActionType;
  status: 'completed' | 'failed' | 'skipped' | 'running' | 'pending';
  durationMs: number;
  error?: string;
  outputPreview?: string;
  screenshotBase64?: string;
}

export interface WorkflowExecutionReport {
  executionId: string;
  workflowId: string;
  workflowName: string;
  startedAt: string;
  endedAt?: string;
  durationMs: number;
  status: 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  currentStepId?: string;
  completedSteps: number;
  failedSteps: number;
  skippedSteps: number;
  assertionsPassed: number;
  assertionsFailed: number;
  variables: Record<string, string>;
  extractedData: unknown[];
  logs: StepExecutionLog[];
}

export interface RecorderState {
  status: 'idle' | 'recording' | 'paused';
  startedAt: number | null;
  durationMs: number;
  actionCount: number;
  steps: WorkflowStep[];
}
