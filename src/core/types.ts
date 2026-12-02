export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'

/** 一个浏览器页面（标签页）的身份，用于标注版本来源。 */
export type SessionIdentity = { tabId: string; label?: string }

/** 记录的一个不可变版本（样例、常规保存、冲突候选、选定结果）。 */
export type RecordVersionKind = 'seed' | 'committed' | 'candidate' | 'chosen'
export type RecordVersion = {
  vid: string
  /** 同一记录内的单调序号，冲突分叉时可能并列。 */
  seq: number
  item: Item
  by: SessionIdentity
  at: string
  kind: RecordVersionKind
  /** 该版本保存时所依据的规范版本 vid。 */
  parentVid?: string
}

/** 一条灯光/观测记录的版本文档；item 始终是当前规范（选定）内容。 */
export type RecordDoc = {
  id: string
  item: Item
  rev: number
  canonicalVid: string
  status: 'ok' | 'conflict'
  conflictId?: string
  versions: RecordVersion[]
}

/** 同一条记录被两个页面改成不同值后形成的版本冲突。 */
export type ConflictCase = {
  id: string
  recordId: string
  recordName: string
  /** 共同基线版本 vid。 */
  baseVid?: string
  base?: Item
  candidates: RecordVersion[]
  status: 'open' | 'resolved'
  /** 选定后生成的新规范版本 vid。 */
  chosenVid?: string
  /** 录入员点击的候选版本 vid。 */
  selectedCandidateVid?: string
  resolvedAt?: string
  resolvedBy?: SessionIdentity
  createdAt: string
}

/** 演算对某条记录的版本绑定与完整输入快照。 */
export type RecordBinding = {
  recordId: string
  vid: string
  rev: number
  fingerprint: string
  item: Item
}

export type Snapshot = {
  id: string
  at: string
  scenario: string
  parameters: Parameters
  /** 旧版展示用：名称 · id。 */
  inputs: string[]
  /** 新版：每条引用记录的完整字段与版本绑定。 */
  bindings?: RecordBinding[]
  result: Result
}

/** 签发凭证：冻结签发当时的完整输入与结果。 */
export type Credential = {
  id: string
  runId: string
  issuedAt: string
  note: string
  scenario: string
  parameters: Parameters
  inputs: Item[]
  bindings: RecordBinding[]
  result: Result
  /** 裁决依据说明。 */
  adjudication: string
}

export type Handoff = {
  /** 凭证/交接记录 id（与 credential.id 一致），兼容旧数据时由迁移补全。 */
  id: string
  runId: string
  at: string
  note: string
  credential?: Credential
}

/** 浏览器存储中的完整工作区数据（v2）。 */
export type WorkspaceData = {
  schema: 2
  role: Role
  roleUpdatedAt?: string
  records: RecordDoc[]
  conflicts: ConflictCase[]
  runs: Snapshot[]
  handoffs: Handoff[]
  updatedAt: string
}

/** 页面消费的视图：在持久化数据上派生规范记录列表与本页标识。 */
export type WorkspaceView = WorkspaceData & {
  items: Item[]
  /** records 的组件友好别名。 */
  docs: RecordDoc[]
  tabId: string
}

export type RunIssueKind = 'conflict' | 'updated' | 'missing'
export type RunIssue = { kind: RunIssueKind; recordId: string; recordName: string; detail: string }
export type RunStatus = { signable: boolean; issues: RunIssue[]; message: string }

/** @deprecated 使用 WorkspaceView；保留别名以便外部引用。 */
export type State = { items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; role: Role }
