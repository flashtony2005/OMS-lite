export type ReleaseStatus = 'experimental' | 'active' | 'deprecated';

export type DataType =
  | 'text'
  | 'numeric'
  | 'integer'
  | 'boolean'
  | 'timestamptz'
  | 'date'
  | 'jsonb'
  | 'uuid';

export type SemanticRole =
  | 'identifier'
  | 'dimension'
  | 'measure'
  | 'time'
  | 'status'
  | 'evidence'
  | 'text';

export type SensitivityLevel = 'public' | 'internal' | 'restricted';

export type Cardinality =
  | 'one_to_one'
  | 'one_to_many'
  | 'many_to_one'
  | 'many_to_many';

export type ConstraintKind = 'invariant' | 'guard' | 'rule';
export type ConstraintEnforcement =
  | 'write_path'
  | 'db_constraint'
  | 'view_predicate'
  | 'test'
  | 'doc_only';

export type AggregationOp = 'sum' | 'count' | 'min' | 'max';

export type QuestionIntent =
  | 'answerable'
  | 'must_clarify'
  | 'out_of_scope'
  | 'no_permission';

export type TermBindingStatus = 'mapped' | 'unmapped_concept';

export interface DomainSpec {
  domainKey: string;
  displayName: string;
  description: string;
  docPath: string;
  docContent: string;
  docSha256: string;
  owner: string;
}

export interface ValueTypeSpec {
  apiName: string;
  displayName: string;
  description: string;
  baseType: 'text' | 'numeric' | 'integer' | 'boolean' | 'timestamptz' | 'date';
  unit?: string;
  constraints: Record<string, unknown>;
}

export interface PropertySpec {
  objectType: string;
  apiName: string;
  ordinal: number;
  displayName: string;
  description: string;
  columnName: string;
  dataType: DataType;
  semanticRole: SemanticRole;
  unit?: string;
  valueType?: string;
  isNullable: boolean;
  primaryKeyOrdinal?: number;
  isFilterable: boolean;
  isGroupable: boolean;
  isAggregatable: boolean;
  sensitivity: SensitivityLevel;
}

export interface ObjectTypeSpec {
  apiName: string;
  domainKey: string;
  displayName: string;
  pluralName?: string;
  description: string;
  status: ReleaseStatus;
  sourceRelation: string;
  sourceKind: 'view';
  lineage: string[];
  primaryKey: string[];
  granularity: string;
  titleProperty?: string;
  timeProperty?: string;
  readCapability: string;
}

export interface LinkTypeSpec {
  apiName: string;
  displayName: string;
  description: string;
  sourceObjectType: string;
  targetObjectType: string;
  cardinality: Cardinality;
  joinMode: 'shared_property';
  sourceProperties: string[];
  targetProperties: string[];
  status: ReleaseStatus;
}

export interface ActionTypeSpec {
  apiName: string;
  displayName: string;
  description: string;
  targetObjectType: string;
  commandName: string;
  parameters: Record<string, string>;
  idempotencyKey: string;
  preconditionConstraints: string[];
  effectsSummary: string;
  status: ReleaseStatus;
}

export interface TermBindingSpec {
  targetKind:
    | 'object_type'
    | 'property'
    | 'link_type'
    | 'value_type'
    | 'action_type'
    | 'measure';
  targetObjectType?: string;
  targetApiName: string;
  note?: string;
}

export interface TermSpec {
  term: string;
  normalizedTerm: string;
  definition: string;
  aliases: string[];
  domainKey: string;
  bindingStatus: TermBindingStatus;
  distinctionNote?: string;
  clarificationPrompt?: string;
  bindings: TermBindingSpec[];
}

export interface ConstraintSpec {
  apiName: string;
  domainKey: string;
  objectType?: string;
  description: string;
  kind: ConstraintKind;
  enforcement: ConstraintEnforcement;
  enforcedBy: string;
  appliesToActions?: string[];
  remediationHint?: string;
  status: 'active' | 'deprecated';
}

export interface MeasureSpec {
  apiName: string;
  displayName: string;
  description: string;
  objectType: string;
  aggregation: AggregationOp;
  measureProperty?: string;
  filter: QueryFilterMap;
  groupBy: string[];
  timeProperty?: string;
  unitProperty?: string;
  status: ReleaseStatus;
}

export interface FilterOperatorValue {
  eq?: string | number | boolean;
  neq?: string | number | boolean;
  in?: Array<string | number>;
  gt?: string | number;
  gte?: string | number;
  lt?: string | number;
  lte?: string | number;
  contains?: string;
}

export type QueryFilterMap = Record<string, FilterOperatorValue>;

export interface AggregateClause {
  op: AggregationOp;
  property?: string;
  as?: string;
}

export interface OrderByClause {
  property: string;
  direction: 'asc' | 'desc';
}

export interface OntologyQueryRequest {
  objectType: string;
  select?: string[];
  filter?: QueryFilterMap;
  groupBy?: string[];
  aggregate?: AggregateClause[];
  orderBy?: OrderByClause[];
  limit?: number;
  cursor?: string;
  asOfEff?: string;
}

export interface QuestionExampleSpec {
  id: string;
  domainKey: string;
  question: string;
  intent: QuestionIntent;
  objectType?: string;
  query?: OntologyQueryRequest;
  expectation?: {
    rowCount?: number;
    minRows?: number;
    answerContains?: string;
  };
  explanation: string;
}

export interface DiagnosticPlaybookStep {
  stepNo: number;
  title: string;
  tool: 'describe' | 'query' | 'search' | 'catalog';
  actionSummary: string;
  signalToCheck: string;
  sampleQuery?: OntologyQueryRequest;
}

export interface DiagnosticPlaybookSpec {
  apiName: string;
  domainKey: string;
  objectTypes: string[];
  title: string;
  triggerQuestion: string;
  businessContext: string;
  steps: DiagnosticPlaybookStep[];
  conclusionRule: string;
}

export interface ReleaseChangeEntry {
  seq: number;
  resourceKind:
    | 'domain'
    | 'object_type'
    | 'property'
    | 'link_type'
    | 'term'
    | 'measure'
    | 'constraint'
    | 'question_example'
    | 'playbook'
    | 'action_type';
  resourceRef: string;
  changeKind: 'added' | 'changed' | 'removed';
  summary: string;
  before?: unknown;
  after?: unknown;
}

export interface ReleaseInputsHash {
  viewDdlHash: string;
  declarationsHash: string;
  docsHash: string;
}

export interface OntologySnapshotPayload {
  domains: DomainSpec[];
  objectTypes: ObjectTypeSpec[];
  valueTypes: ValueTypeSpec[];
  properties: PropertySpec[];
  linkTypes: LinkTypeSpec[];
  actionTypes: ActionTypeSpec[];
  terms: TermSpec[];
  constraints: ConstraintSpec[];
  measures: MeasureSpec[];
  questionExamples: QuestionExampleSpec[];
  playbooks: DiagnosticPlaybookSpec[];
}

export interface OntologyRelease {
  version: string;
  previousVersion: string | null;
  releasedAt: string;
  inputs: ReleaseInputsHash;
  notes: string;
  createdBy: string;
  snapshot: OntologySnapshotPayload;
  changes: ReleaseChangeEntry[];
}

export interface AuthoringState {
  viewDdlSql: string;
  docContent: string;
  inventoryBalanceDescription: string;
  onHandDescription: string;
  inventoryBalanceStatus: ReleaseStatus;
  includeActionShell: boolean;
}

export interface CatalogColumnInfo {
  columnName: string;
  dataType: string;
  isNullable: boolean;
  isPrimaryKey: boolean;
  comment: string;
}

export interface CatalogRelationInfo {
  relation: string;
  schema: string;
  kind: 'view' | 'table';
  securityInvoker: boolean;
  rlsForced: boolean;
  rowCount: number;
  comment: string;
  upstreamLineage: string[];
  columns: CatalogColumnInfo[];
}

export interface CatalogSnapshot {
  id: number;
  capturedAt: string;
  sourceHash: string;
  schemas: string[];
  relations: CatalogRelationInfo[];
}

export type ProposalStatus = 'candidate' | 'accepted' | 'rejected' | 'superseded';

export interface OntologyProposal {
  id: number;
  createdAt: string;
  source: 'discovery' | 'manual';
  status: ProposalStatus;
  title: string;
  resourceKind: string;
  payload: Record<string, unknown>;
  evidence: {
    relation?: string;
    sourceFile?: string;
    lineRef?: string;
    observation: string;
  };
  reviewedBy?: string;
  reviewedAt?: string;
  note?: string;
}

export interface SchemaTableDefinition {
  name: string;
  kind: 'table' | 'view';
  category: 'versioning' | 'tbox' | 'semantics' | 'discovery' | 'views';
  purpose: string;
  writer: string;
  appendOnly: boolean;
  primaryKey: string;
  keyColumns: string[];
  grants: {
    owner: string;
    appTenantRuntime: string;
    appReadonlyAnalytics: string;
  };
  ddl: string;
}

export interface TenantRowInventoryBalance {
  tenant_id: string;
  stock_key: string;
  warehouse_id: string;
  unit: string;
  on_hand: number;
}

export interface TenantRowInventoryMovement {
  tenant_id: string;
  posting_id: string;
  posting_type: 'receipt' | 'issue' | 'transfer_out' | 'transfer_in' | 'adjustment';
  stock_key: string;
  warehouse_id: string;
  unit: string;
  quantity_delta: number;
  as_of_eff: string;
  recorded_at: string;
  correlation_id: string;
  document_ref: string;
  counterparty_warehouse: string | null;
  memo: string;
  operator_id: string;
}

export interface QueryExecutionContext {
  tenantId: string;
  allowRestricted: boolean;
  asOf?: string;
}

export interface QuerySuccessResponse {
  ok: true;
  objectType: string;
  objects: Record<string, string | number | boolean | null>[];
  objectCount: number;
  truncated: boolean;
  nextCursor: string | null;
  asOf: string;
  asOfEffApplied: string | null;
  version: string;
  sql: string;
  params: Array<string | number | boolean>;
  rlsScope: string;
}

export interface QueryErrorResponse {
  ok: false;
  code:
    | 'UNKNOWN_OBJECT_TYPE'
    | 'UNDECLARED_PROPERTY'
    | 'INVALID_IDENTIFIER'
    | 'NOT_FILTERABLE'
    | 'NOT_GROUPABLE'
    | 'NOT_AGGREGATABLE'
    | 'INVALID_OPERATOR'
    | 'LIMIT_OUT_OF_RANGE'
    | 'RESTRICTED_PROPERTY_DENIED'
    | 'INVALID_CURSOR'
    | 'INVALID_AS_OF_EFF';
  message: string;
  version: string;
  hint: string;
}

export type QueryResponse = QuerySuccessResponse | QueryErrorResponse;

export interface SearchHit {
  kind:
    | 'term'
    | 'unmapped_concept'
    | 'object_type'
    | 'property'
    | 'measure'
    | 'constraint'
    | 'playbook'
    | 'example';
  title: string;
  subtitle: string;
  target: string;
  matchedOn: string;
  distinctionNote?: string;
  clarificationPrompt?: string;
  score: number;
}

export interface SearchResponse {
  query: string;
  version: string;
  totalHits: number;
  hasUnmappedConceptHit: boolean;
  hits: SearchHit[];
  goldenRuleAdvice: string;
}
