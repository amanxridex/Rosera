export type EditingMode = 'snapshot' | 'live_dom' | 'api_mock';

export type DomPropKind = 'text' | 'html' | 'style' | 'attr' | 'visible';

export interface DomFieldBinding {
  path: string;
  label: string;
  selector: string;
  xpath: string;
  propKind: DomPropKind;
  propName: string;
  originalValue: string;
  currentValue: string;
  mapped: boolean;
  writable: boolean;
  role?: string;
}

export interface BoundElementExtraction {
  ok: boolean;
  selector: string;
  xpath: string;
  tag: string;
  frameContext: string;
  shadowHost?: string;
  rect?: { x: number; y: number; width: number; height: number };
  json: Record<string, unknown>;
  bindings: DomFieldBinding[];
  error?: string;
}

export interface DomChangeRecord {
  id: string;
  tabId: string;
  url: string;
  selector: string;
  propKind: DomPropKind;
  propName: string;
  originalValue: string;
  newValue: string;
  mode: EditingMode;
  timestamp: string;
  active: boolean;
}

export interface TransactionOp {
  selector: string;
  opKind: 'prop' | 'html' | 'delete' | 'duplicate' | 'insert_child' | 'move';
  propKind?: DomPropKind;
  propName?: string;
  beforeValue: string;
  afterValue: string;
}

export interface EditTransaction {
  id: string;
  tabId: string;
  label: string;
  timestamp: string;
  undone: boolean;
  ops: TransactionOp[];
}

export interface DomTreeNode {
  selector: string;
  tag: string;
  idAttr?: string;
  classes: string[];
  textPreview: string;
  childCount: number;
  inShadow?: boolean;
  children: DomTreeNode[];
}

export interface CssContextReport {
  inlineStyles: Record<string, string>;
  computedStyles: Record<string, string>;
  matchedRules: Array<{ selectorText: string; origin: string; cssText: string }>;
  cssVariables: Record<string, string>;
}

export interface PageCheckpoint {
  id: string;
  tabId: string;
  label: string;
  url: string;
  title: string;
  bodyHtml: string;
  createdAt: string;
}

export interface LiveScenario {
  id: string;
  name: string;
  description: string;
  overrides: LocalPageOverride[];
  mocks: SavedApiMock[];
  createdAt: string;
}

export interface AppStateReport {
  frameworksDetected: string[];
  stateStoresDetected?: string[];
  appJsonStateKeys?: string[];
  devHooksAvailable: boolean;
  networkAssociations: Array<{
    textSample: string;
    endpointUrl: string;
    confidence: 'probable' | 'unknown';
  }>;
  note: string;
}

export interface LiveEditSyncEvent {
  tabId: string;
  selector: string;
  propKind: DomPropKind;
  propName: string;
  originalValue: string;
  newValue: string;
  innerHTML?: string;
  outerHTML?: string;
  overrideCount: number;
  pageEditMode: boolean;
  source: 'native_dom' | 'json_panel' | 'html_editor' | 'reset';
}

export type OverridePersistenceMode =
  | 'until_refresh'
  | 'until_tab_close'
  | 'until_browser_close'
  | '5m'
  | '15m'
  | '30m'
  | '1h'
  | '24h'
  | 'custom'
  | 'until_reset';

export type OverrideScope =
  | 'element'
  | 'page'
  | 'matching_pages'
  | 'tab'
  | 'session'
  | 'domain'
  | 'container'
  | 'component';

export interface OverrideEntityBinding {
  entityId?: string;
  dataAttrName?: string;
  dataAttrValue?: string;
  componentSelector?: string;
  childRelativeSelector?: string;
}

export interface LocalPageOverride {
  id: string;
  name: string;
  enabled: boolean;
  status: 'active' | 'disabled' | 'expired' | 'unresolved';
  domainPattern: string;
  urlPattern: string;
  selector: string;
  propKind: DomPropKind;
  propName: string;
  originalValue: string;
  value: string;
  effectiveValue: string;
  persistenceMode: OverridePersistenceMode;
  expiresAt?: number;
  scope: OverrideScope;
  tabId?: string;
  containerId?: string;
  entity?: OverrideEntityBinding;
  appliedCount: number;
  lastAppliedAt?: string;
  createdAt: string;
}

export interface SavedApiMock {
  id: string;
  name: string;
  enabled: boolean;
  urlPattern: string;
  statusCode: number;
  body: string;
  statePreset: 'custom' | 'loading' | 'empty' | 'error';
  createdAt: string;
}

export interface BulkEditRequest {
  selector: string;
  propKind: DomPropKind;
  propName: string;
  value: string;
  regexPattern?: string;
  regexReplace?: string;
}

export interface BulkEditPreview {
  matchCount: number;
  samples: Array<{ before: string; after: string }>;
}
