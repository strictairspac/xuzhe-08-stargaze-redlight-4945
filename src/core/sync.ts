import { evaluate } from '../domain/analysis'
import { seedRecords } from '../domain/records'
import { createSnapshot } from './snapshots'
import type {
  ConflictCase,
  Credential,
  Handoff,
  Item,
  Parameters,
  RecordBinding,
  RecordDoc,
  RecordVersion,
  Role,
  RunStatus,
  SessionIdentity,
  Snapshot,
  WorkspaceData,
} from './types'

export const SCHEMA_VERSION = 2
/**
 * 样例基线时间取在过去（演练设定的 20:00 是业务时刻，不是记录时间戳），
 * 保证角色切换等按时间戳裁决的合并始终晚于基线。
 */
const SEED_AT = '2025-12-01T12:00:00.000Z'

export type SaveBase = { vid?: string; rev?: number }
export type SaveOutcome =
  | { type: 'created'; recordId: string }
  | { type: 'noop'; recordId: string }
  | { type: 'updated'; recordId: string; vid: string }
  | { type: 'conflict'; recordId: string; conflictId: string }

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

export function cloneItem(item: Item): Item {
  return { ...item, values: { ...item.values }, note: item.note ?? '' }
}

function cloneVersion(version: RecordVersion): RecordVersion {
  return { ...version, item: cloneItem(version.item), by: { ...version.by } }
}

function cloneConflict(conflict: ConflictCase): ConflictCase {
  return {
    ...conflict,
    candidates: conflict.candidates.map(cloneVersion),
    base: conflict.base ? cloneItem(conflict.base) : undefined,
    resolvedBy: conflict.resolvedBy ? { ...conflict.resolvedBy } : undefined,
  }
}

/** 记录内容指纹：只比较业务字段，与版本号/来源无关。 */
export function itemFingerprint(item: Item): string {
  const values: Record<string, string | number> = {}
  for (const key of Object.keys(item.values ?? {}).sort()) {
    values[key] = item.values[key]
  }
  return JSON.stringify({
    n: (item.name ?? '').trim(),
    g: (item.group ?? '').trim(),
    t: item.note ?? '',
    v: values,
  })
}

export function sameItemContent(a: Item, b: Item): boolean {
  return itemFingerprint(a) === itemFingerprint(b)
}

export function nowIso(): string {
  return new Date().toISOString()
}

function uuid(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36)
}

function unionBy<T>(left: T[], right: T[], key: (value: T) => string): T[] {
  const map = new Map<string, T>()
  for (const value of left) map.set(key(value), value)
  for (const value of right) {
    const k = key(value)
    if (!map.has(k)) map.set(k, value)
  }
  return [...map.values()]
}

/* ------------------------------------------------------------------ */
/* 初始化与迁移                                                        */
/* ------------------------------------------------------------------ */

export function createSeedData(role: Role = 'operator'): WorkspaceData {
  const records: RecordDoc[] = seedRecords.map(item => {
    const vid = 'seed-' + item.id
    const version: RecordVersion = {
      vid,
      seq: 1,
      item: cloneItem(item),
      by: { tabId: 'seed', label: '样例资料' },
      at: SEED_AT,
      kind: 'seed',
    }
    return {
      id: item.id,
      item: cloneItem(item),
      rev: 1,
      canonicalVid: vid,
      status: 'ok',
      versions: [version],
    }
  })
  return {
    schema: SCHEMA_VERSION,
    role,
    roleUpdatedAt: SEED_AT,
    records,
    conflicts: [],
    runs: [],
    handoffs: [],
    updatedAt: SEED_AT,
  }
}

function normalizeHandoff(raw: unknown, index: number): Handoff | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const h = raw as Partial<Handoff>
  if (typeof h.runId !== 'string' || typeof h.at !== 'string') return undefined
  return {
    id: typeof h.id === 'string' ? h.id : 'legacy-handoff-' + h.runId + '-' + index,
    runId: h.runId,
    at: h.at,
    note: typeof h.note === 'string' ? h.note : '',
    credential: h.credential,
  }
}

/** 把任意来源的存储内容规范化为 v2 工作区；无法识别时返回 undefined。 */
export function normalizeData(raw: unknown): WorkspaceData | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const data = raw as Partial<WorkspaceData> & { items?: Item[] }

  // 旧版 v1 结构：{ items, runs, handoffs, role }
  if (data.schema !== SCHEMA_VERSION) {
    if (!Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) {
      return undefined
    }
    const role: Role = data.role === 'reviewer' || data.role === 'reader' ? data.role : 'operator'
    const at = nowIso()
    const records: RecordDoc[] = data.items.map((item, index) => {
      const vid = 'legacy-' + (item.id || index)
      const version: RecordVersion = {
        vid,
        seq: 1,
        item: cloneItem(item),
        by: { tabId: 'legacy', label: '历史记录' },
        at,
        kind: 'seed',
      }
      return { id: item.id, item: cloneItem(item), rev: 1, canonicalVid: vid, status: 'ok' as const, versions: [version] }
    })
    const handoffs = data.handoffs
      .map((h, index) => normalizeHandoff(h, index))
      .filter((h): h is Handoff => Boolean(h))
    return {
      schema: SCHEMA_VERSION,
      role,
      roleUpdatedAt: at,
      records,
      conflicts: [],
      runs: data.runs as Snapshot[],
      handoffs,
      updatedAt: at,
    }
  }

  const records: RecordDoc[] = Array.isArray(data.records)
    ? data.records.map(doc => ({
        id: String(doc.id),
        item: cloneItem(doc.item),
        rev: Number(doc.rev) || 1,
        canonicalVid: String(doc.canonicalVid || doc.item?.id || 'v'),
        status: doc.status === 'conflict' ? 'conflict' : 'ok',
        conflictId: doc.conflictId,
        versions: Array.isArray(doc.versions) ? doc.versions : [],
      }))
    : []
  const conflicts: ConflictCase[] = Array.isArray(data.conflicts) ? data.conflicts : []
  const runs: Snapshot[] = Array.isArray(data.runs) ? data.runs : []
  const handoffs: Handoff[] = Array.isArray(data.handoffs)
    ? data.handoffs.map((h, i) => normalizeHandoff(h, i)).filter((h): h is Handoff => Boolean(h))
    : []
  const role: Role = data.role === 'reviewer' || data.role === 'reader' ? data.role : 'operator'
  return {
    schema: SCHEMA_VERSION,
    role,
    roleUpdatedAt: data.roleUpdatedAt,
    records,
    conflicts,
    runs,
    handoffs,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : nowIso(),
  }
}

export function parseDataText(text: string | null): WorkspaceData | undefined {
  if (!text) return undefined
  try {
    return normalizeData(JSON.parse(text))
  } catch {
    return undefined
  }
}

/* ------------------------------------------------------------------ */
/* 跨页面合并：不同记录的编辑各自保留，同一记录的分叉进入冲突            */
/* ------------------------------------------------------------------ */

function mergeRecordDocs(left?: RecordDoc, right?: RecordDoc): RecordDoc | undefined {
  if (!left) return right ? structuredCloneDoc(right) : undefined
  if (!right) return structuredCloneDoc(left)
  const versions = unionBy(left.versions, right.versions, v => v.vid).map(cloneVersion)
  const leftCanonical = versions.find(v => v.vid === left.canonicalVid)
  const rightCanonical = versions.find(v => v.vid === right.canonicalVid)
  // 规范指针先比序号，序号并列再比时间；真正的分叉由冲突对账处理。
  const leftSeq = leftCanonical?.seq ?? 0
  const rightSeq = rightCanonical?.seq ?? 0
  const leftTime = leftCanonical ? Date.parse(leftCanonical.at) || 0 : 0
  const rightTime = rightCanonical ? Date.parse(rightCanonical.at) || 0 : 0
  const winner = rightSeq > leftSeq || (rightSeq === leftSeq && rightTime > leftTime) ? right : left
  return {
    id: left.id,
    item: cloneItem(winner.item),
    rev: winner.rev,
    canonicalVid: winner.canonicalVid,
    status: winner.status,
    conflictId: winner.conflictId,
    versions,
  }
}

function structuredCloneDoc(doc: RecordDoc): RecordDoc {
  return {
    ...doc,
    item: cloneItem(doc.item),
    versions: doc.versions.map(cloneVersion),
  }
}

function mergeConflicts(left: ConflictCase[], right: ConflictCase[]): ConflictCase[] {
  const map = new Map<string, ConflictCase>()
  for (const conflict of [...left, ...right]) {
    const existing = map.get(conflict.id)
    if (!existing) {
      map.set(conflict.id, cloneConflict(conflict))
      continue
    }
    const candidates = unionBy(existing.candidates, conflict.candidates, v => v.vid).map(cloneVersion)
    let status = existing.status
    let chosenVid = existing.chosenVid
    let selectedCandidateVid = existing.selectedCandidateVid
    let resolvedAt = existing.resolvedAt
    let resolvedBy = existing.resolvedBy
    if (conflict.status === 'resolved') {
      if (existing.status !== 'resolved' || (conflict.resolvedAt ?? '') >= (existing.resolvedAt ?? '')) {
        status = 'resolved'
        chosenVid = conflict.chosenVid
        selectedCandidateVid = conflict.selectedCandidateVid
        resolvedAt = conflict.resolvedAt
        resolvedBy = conflict.resolvedBy ? { ...conflict.resolvedBy } : undefined
      }
    }
    map.set(conflict.id, {
      ...existing,
      recordName: conflict.recordName || existing.recordName,
      baseVid: existing.baseVid ?? conflict.baseVid,
      base: existing.base ? cloneItem(existing.base) : conflict.base ? cloneItem(conflict.base) : undefined,
      candidates,
      status,
      chosenVid,
      selectedCandidateVid,
      resolvedAt,
      resolvedBy,
      createdAt: existing.createdAt <= conflict.createdAt ? existing.createdAt : conflict.createdAt,
    })
  }
  return [...map.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/**
 * 合并安全网：即使两个页面的保存事务都没来得及看到对方，
 * 只要同一基线版本产生了内容不同的两个子版本，就对账出一个待选定冲突。
 */
function reconcileForks(records: RecordDoc[], conflicts: ConflictCase[]): void {
  for (const doc of records) {
    const childrenByParent = new Map<string, RecordVersion[]>()
    for (const version of doc.versions) {
      if (!version.parentVid) continue
      const list = childrenByParent.get(version.parentVid) ?? []
      list.push(version)
      childrenByParent.set(version.parentVid, list)
    }
    for (const [parentVid, children] of childrenByParent) {
      const distinct = children.filter((child, index) =>
        children.findIndex(other => itemFingerprint(other.item) === itemFingerprint(child.item)) === index,
      )
      if (distinct.length < 2) continue
      const conflictId = `cf:${doc.id}:${parentVid}`
      const existing = conflicts.find(c => c.id === conflictId)
      if (existing && existing.status === 'resolved') continue
      if (!existing) {
        const parent = doc.versions.find(v => v.vid === parentVid)
        conflicts.push({
          id: conflictId,
          recordId: doc.id,
          recordName: doc.item.name,
          baseVid: parentVid,
          base: parent ? cloneItem(parent.item) : undefined,
          candidates: distinct.map(cloneVersion),
          status: 'open',
          createdAt: new Date(Math.min(...distinct.map(v => Date.parse(v.at) || Date.now()))).toISOString(),
        })
      } else {
        for (const child of distinct) {
          if (!existing.candidates.some(c => c.vid === child.vid)) existing.candidates.push(cloneVersion(child))
        }
        existing.status = 'open'
      }
      doc.status = 'conflict'
      doc.conflictId = conflictId
    }
  }
}

/**
 * 冲突状态回填：规范指针（item/rev/canonicalVid）由 mergeRecordDocs 的
 * 版本序号排序与各写事务的 reducer 决定，这里绝不能用旧冲突的选定指针
 * 回滚之后的正常编辑；只依据合并后的冲突清单设置文档的冲突标记。
 */
function backfillConflictStatus(records: RecordDoc[], conflicts: ConflictCase[]): void {
  for (const doc of records) {
    const open = conflicts
      .filter(c => c.status === 'open' && c.recordId === doc.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
    if (open) {
      doc.status = 'conflict'
      doc.conflictId = open.id
    } else {
      doc.status = 'ok'
      doc.conflictId = undefined
    }
  }
}

function mergeHandoffs(left: Handoff[], right: Handoff[]): Handoff[] {
  const byId = unionBy(left, right, h => h.id)
  // 同一 run 只保留一份凭证；并发重复签发时保留最早一份，凭证内容随对象合并保留。
  const byRun = new Map<string, Handoff>()
  for (const handoff of byId) {
    const existing = byRun.get(handoff.runId)
    if (!existing) {
      byRun.set(handoff.runId, handoff)
      continue
    }
    const keep = Date.parse(handoff.at) < Date.parse(existing.at) ? handoff : existing
    const other = keep === handoff ? existing : handoff
    if (!keep.credential && other.credential) keep.credential = other.credential
    byRun.set(handoff.runId, keep)
  }
  return [...byRun.values()].sort((a, b) => b.at.localeCompare(a.at))
}

/**
 * 合并两个工作区快照。所有实体按 id/vid 并集合并，
 * 因此两个页面分别修改不同记录时，两边的编辑都会保留。
 */
export function mergeData(local: WorkspaceData, remote: WorkspaceData): WorkspaceData {
  const recordIds = new Set([...local.records.map(d => d.id), ...remote.records.map(d => d.id)])
  const records: RecordDoc[] = []
  for (const id of recordIds) {
    const doc = mergeRecordDocs(local.records.find(d => d.id === id), remote.records.find(d => d.id === id))
    if (doc) records.push(doc)
  }
  const conflicts = mergeConflicts(local.conflicts, remote.conflicts)
  reconcileForks(records, conflicts)
  backfillConflictStatus(records, conflicts)

  const runs = unionBy(local.runs, remote.runs, r => r.id)
    .map(run => ({ ...run, parameters: { ...run.parameters }, bindings: run.bindings ? run.bindings.map(b => ({ ...b, item: cloneItem(b.item) })) : undefined }))
    .sort((a, b) => b.at.localeCompare(a.at))
  const handoffs = mergeHandoffs(local.handoffs, remote.handoffs)

  const localRoleTime = local.roleUpdatedAt ? Date.parse(local.roleUpdatedAt) : 0
  const remoteRoleTime = remote.roleUpdatedAt ? Date.parse(remote.roleUpdatedAt) : 0
  const role: Role = remoteRoleTime > localRoleTime ? remote.role : local.role
  const updatedAt = [local.updatedAt, remote.updatedAt].sort().at(-1) ?? nowIso()

  return {
    schema: SCHEMA_VERSION,
    role,
    roleUpdatedAt: remoteRoleTime >= localRoleTime ? remote.roleUpdatedAt : local.roleUpdatedAt,
    records,
    conflicts,
    runs,
    handoffs,
    updatedAt,
  }
}

/* ------------------------------------------------------------------ */
/* 记录保存：顺序更新 / 内容收敛 / 同记录分叉冲突                        */
/* ------------------------------------------------------------------ */

export function saveRecord(data: WorkspaceData, source: Item, by: SessionIdentity, base?: SaveBase): SaveOutcome {
  const item = cloneItem(source)
  item.name = item.name.trim()
  item.group = item.group.trim()
  const at = nowIso()
  if (!item.id) item.id = uuid()

  const doc = data.records.find(record => record.id === item.id)
  if (!doc) {
    const vid = 'v-' + uuid()
    const version: RecordVersion = { vid, seq: 1, item, by: { ...by }, at, kind: 'committed' }
    data.records.push({ id: item.id, item, rev: 1, canonicalVid: vid, status: 'ok', versions: [version] })
    data.updatedAt = at
    return { type: 'created', recordId: item.id }
  }

  if (sameItemContent(doc.item, item)) {
    return { type: 'noop', recordId: doc.id }
  }

  const maxSeq = doc.versions.reduce((max, version) => Math.max(max, version.seq), 0)
  const incomingVid = 'v-' + uuid()
  const baseMatches = base?.vid
    ? base.vid === doc.canonicalVid
    : base?.rev !== undefined
      ? base.rev === doc.rev
      : true

  if (baseMatches) {
    const version: RecordVersion = {
      vid: incomingVid,
      seq: maxSeq + 1,
      item,
      by: { ...by },
      at,
      kind: 'committed',
      parentVid: doc.canonicalVid,
    }
    doc.versions.push(version)
    doc.item = item
    doc.rev = version.seq
    doc.canonicalVid = incomingVid
    doc.status = 'ok'
    doc.conflictId = undefined
    data.updatedAt = at
    return { type: 'updated', recordId: doc.id, vid: incomingVid }
  }

  // 编辑所依据的版本已不是规范版本，且提交内容与当前规范不同 → 同记录分叉。
  const baseVid = base?.vid ?? doc.canonicalVid
  const conflictId = `cf:${doc.id}:${baseVid}`
  const incoming: RecordVersion = {
    vid: incomingVid,
    seq: maxSeq + 1,
    item,
    by: { ...by },
    at,
    kind: 'candidate',
    parentVid: baseVid,
  }
  doc.versions.push(incoming)

  let conflict = data.conflicts.find(c => c.id === conflictId)
  const canonicalVersion = doc.versions.find(v => v.vid === doc.canonicalVid)
  if (!conflict) {
    const baseVersion = doc.versions.find(v => v.vid === baseVid)
    conflict = {
      id: conflictId,
      recordId: doc.id,
      recordName: doc.item.name || item.name,
      baseVid,
      base: baseVersion ? cloneItem(baseVersion.item) : undefined,
      candidates: [
        ...(canonicalVersion ? [cloneVersion(canonicalVersion)] : []),
        cloneVersion(incoming),
      ],
      status: 'open',
      createdAt: at,
    }
    data.conflicts.push(conflict)
  } else {
    if (!conflict.candidates.some(candidate => candidate.vid === incoming.vid)) {
      conflict.candidates.push(cloneVersion(incoming))
    }
    if (canonicalVersion && !conflict.candidates.some(candidate => candidate.vid === canonicalVersion.vid)) {
      conflict.candidates.push(cloneVersion(canonicalVersion))
    }
    if (conflict.status === 'resolved') {
      // 旧冲突已选定后又出现基于旧基线的新分歧：另立冲突，等待再次选定。
      const newId = `cf:${doc.id}:${baseVid}:${incomingVid}`
      const fresh: ConflictCase = {
        id: newId,
        recordId: doc.id,
        recordName: doc.item.name || item.name,
        baseVid,
        base: conflict.base,
        candidates: [
          ...(canonicalVersion ? [cloneVersion(canonicalVersion)] : []),
          cloneVersion(incoming),
        ],
        status: 'open',
        createdAt: at,
      }
      data.conflicts.push(fresh)
      doc.status = 'conflict'
      doc.conflictId = newId
      data.updatedAt = at
      return { type: 'conflict', recordId: doc.id, conflictId: newId }
    }
    conflict.status = 'open'
  }

  doc.status = 'conflict'
  doc.conflictId = conflictId
  data.updatedAt = at
  return { type: 'conflict', recordId: doc.id, conflictId }
}

/** 录入员选定某个候选版本：生成新的规范版本并关闭冲突。 */
export function resolveConflict(data: WorkspaceData, conflictId: string, chosenVid: string, by: SessionIdentity): string {
  const conflict = data.conflicts.find(c => c.id === conflictId)
  if (!conflict) return '没有找到这条版本冲突，请刷新后重试。'
  if (conflict.status === 'resolved') return '该冲突已经选定过版本。'
  const candidate = conflict.candidates.find(v => v.vid === chosenVid)
  if (!candidate) return '请选择要保留的版本。'
  const doc = data.records.find(record => record.id === conflict.recordId)
  if (!doc) return '对应的灯光记录已被删除，无法选定版本。'

  const at = nowIso()
  const maxSeq = doc.versions.reduce((max, version) => Math.max(max, version.seq), 0)
  const chosenVersion: RecordVersion = {
    vid: 'v-' + uuid(),
    seq: maxSeq + 1,
    item: cloneItem(candidate.item),
    by: { ...by },
    at,
    kind: 'chosen',
    parentVid: candidate.vid,
  }
  doc.versions.push(chosenVersion)
  doc.item = cloneItem(candidate.item)
  doc.rev = chosenVersion.seq
  doc.canonicalVid = chosenVersion.vid
  doc.status = 'ok'
  doc.conflictId = undefined

  conflict.status = 'resolved'
  conflict.chosenVid = chosenVersion.vid
  conflict.selectedCandidateVid = candidate.vid
  conflict.resolvedAt = at
  conflict.resolvedBy = { ...by }
  data.updatedAt = at
  return ''
}

export function removeRecord(data: WorkspaceData, id: string): void {
  const index = data.records.findIndex(record => record.id === id)
  if (index >= 0) data.records.splice(index, 1)
  data.conflicts = data.conflicts.filter(conflict => conflict.recordId !== id)
  data.updatedAt = nowIso()
}

/* ------------------------------------------------------------------ */
/* 演算绑定与签发裁决                                                   */
/* ------------------------------------------------------------------ */

/** 用当前规范记录生成演算快照，并冻结每条记录的完整输入与版本绑定。 */
export function createRun(
  data: WorkspaceData,
  parameters: Parameters,
  scenario: string,
  selectedIds: string[],
): Snapshot {
  const docs = data.records.filter(doc => selectedIds.includes(doc.id))
  const items = docs.map(doc => cloneItem(doc.item))
  const snapshot = createSnapshot(items, parameters, scenario)
  const bindings: RecordBinding[] = docs.map(doc => ({
    recordId: doc.id,
    vid: doc.canonicalVid,
    rev: doc.rev,
    fingerprint: itemFingerprint(doc.item),
    item: cloneItem(doc.item),
  }))
  return { ...snapshot, bindings }
}

/**
 * 裁决一份待签发演算当前是否可以签发：
 * - 引用记录存在未解决冲突 → 拒绝；
 * - 引用记录的规范字段相对演算绑定已变化（含选定版本后的新字段）→ 拒绝；
 * - 引用记录被删除 → 拒绝；
 * - 与该演算无关的记录变化不影响签发。
 */
export function checkRun(run: Snapshot, data: WorkspaceData): RunStatus {
  const issues: RunStatus['issues'] = []
  const bindings = run.bindings ?? []
  for (const binding of bindings) {
    const doc = data.records.find(record => record.id === binding.recordId)
    const recordName = binding.item?.name || doc?.item.name || binding.recordId
    if (!doc) {
      issues.push({
        kind: 'missing',
        recordId: binding.recordId,
        recordName,
        detail: `记录《${recordName}》已被删除，这份演算的输入不再完整。`,
      })
      continue
    }
    const openConflict = data.conflicts.find(c => c.status === 'open' && c.recordId === binding.recordId)
    if (openConflict || doc.status === 'conflict') {
      const count = openConflict?.candidates.length ?? 2
      issues.push({
        kind: 'conflict',
        recordId: binding.recordId,
        recordName,
        detail: `记录《${recordName}》有 ${count} 个并发版本尚未由录入员选定，冲突解决前相关演算不能签发。`,
      })
      continue
    }
    if (itemFingerprint(doc.item) !== binding.fingerprint) {
      issues.push({
        kind: 'updated',
        recordId: binding.recordId,
        recordName,
        detail: `记录《${recordName}》在本次演算之后字段已更新（演算依据第 ${binding.rev} 版，当前为第 ${doc.rev} 版），请按最新记录重新演算。`,
      })
    }
  }

  if (!issues.length) return { signable: true, issues: [], message: '' }
  const message = issues.map(issue => issue.detail).join('') + '请重新运行开场演算后再签发。'
  return { signable: false, issues, message }
}

/** 签发时构造凭证：再次按裁决后的当前输入重算结果，冻结完整输入与结果。 */
export function buildCredential(run: Snapshot, data: WorkspaceData, note: string, by: SessionIdentity): Handoff {
  const issuedAt = nowIso()
  const bindings = run.bindings ?? []
  const inputs: Item[] = bindings.map(binding => {
    const doc = data.records.find(record => record.id === binding.recordId)
    return cloneItem(doc?.item ?? binding.item)
  })
  // 裁决已保证绑定与当前规范一致，重算结果与演算快照一致；这里确保凭证自带结果。
  const result = evaluate(inputs, run.parameters)
  const credential: Credential = {
    id: 'cred-' + uuid(),
    runId: run.id,
    issuedAt,
    note: note.trim(),
    scenario: run.scenario,
    parameters: { ...run.parameters },
    inputs,
    bindings: bindings.map(binding => ({ ...binding, item: cloneItem(binding.item) })),
    result,
    adjudication: '签发裁决：逐记录核对版本绑定，无未解决冲突，所选记录字段与演算依据一致；凭证冻结签发当时的完整输入与结果，之后记录更新不改变本凭证。',
  }
  return { id: credential.id, runId: run.id, at: issuedAt, note: note.trim(), credential }
}
