import { fields } from '../domain/records'
import { controls } from '../domain/controls'
import { readData, writeData, workspaceStorageKey } from './storage'
import { getTabIdentity } from './session'
import {
  buildCredential,
  checkRun,
  createRun,
  createSeedData,
  mergeData,
  parseDataText,
  removeRecord,
  resolveConflict,
  saveRecord,
} from './sync'
import { validateFields } from './validation'
import type { Item, Parameters, Role, Snapshot, WorkspaceData, WorkspaceView } from './types'

export type SaveBase = { vid?: string; rev?: number }

export function createWorkspace() {
  let current: WorkspaceData = readData() ?? createSeedData('operator')
  const tab = getTabIdentity()
  const observers = new Set<() => void>()

  function emit() {
    for (const refresh of observers) refresh()
  }

  function state(): WorkspaceView {
    return {
      ...current,
      items: current.records.map(doc => doc.item),
      docs: current.records,
      tabId: tab.tabId,
    }
  }

  function persist(next: WorkspaceData): string {
    const error = writeData(next)
    if (!error) {
      current = next
      emit()
    }
    return error
  }

  /**
   * 写事务：先把本页内存与磁盘最新内容合并，在副本上执行修改，
   * 提交前再与磁盘合并一次，保证其他页面刚写入的记录/冲突/凭证不被覆盖。
   * 修改函数返回错误字符串时中止写入。
   */
  function transact(mutate: (draft: WorkspaceData) => string | void): string {
    const disk = readData()
    const merged = mergeData(current, disk ?? current)
    const draft: WorkspaceData = structuredClone(merged)
    const problem = mutate(draft)
    if (problem) return problem
    const folded = mergeData(draft, readData() ?? draft)
    return persist(folded)
  }

  // 其他页面写入同一存储键时，实时合并进本页并刷新界面。
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', event => {
      if (event.key !== workspaceStorageKey || !event.newValue) return
      const remote = parseDataText(event.newValue)
      if (!remote) return
      current = mergeData(current, remote)
      emit()
    })
  }

  return {
    state,
    tabId: tab.tabId,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },

    role(role: Role) {
      return transact(draft => {
        draft.role = role
        draft.roleUpdatedAt = new Date().toISOString()
      })
    },

    /** 保存记录。base 为编辑器打开时该记录的规范版本，用于识别同记录分叉。 */
    save(source: Item, base?: SaveBase) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item: Item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      return transact(draft => {
        saveRecord(draft, item, tab, base)
      })
    },

    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return transact(draft => removeRecord(draft, id))
    },

    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const selectedDocs = current.records.filter(doc => selected.includes(doc.id))
      if (!selectedDocs.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        return transact(draft => {
          const run = createRun(draft, parameters, scenario, selected)
          draft.runs.unshift(run)
        })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },

    /**
     * 签发裁决（改灯与签发并发时同样走这里）：
     * 基于合并后的最新状态核对该演算的全部记录绑定；
     * 若期间有记录更新或未解决冲突，拒绝签发并返回原因；
     * 通过则构造冻结完整输入/结果的凭证并写入交接。
     */
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'

      const merged = mergeData(current, readData() ?? current)
      const draft: WorkspaceData = structuredClone(merged)
      const run = draft.runs.find(row => row.id === runId)
      if (!run) return '这份演算记录已经不存在。'
      if (draft.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'

      const firstStatus = checkRun(run, draft)
      if (!firstStatus.signable) {
        current = draft
        emit()
        return firstStatus.message
      }

      const handoff = buildCredential(run, draft, note, tab)
      draft.handoffs.unshift(handoff)

      // 提交前再合并一次磁盘：吸收签发核对期间其他页面提交的改灯/冲突。
      const folded = mergeData(draft, readData() ?? draft)
      const concurrent = folded.handoffs.find(row => row.runId === runId)
      if (concurrent && concurrent.id !== handoff.id) {
        current = folded
        emit()
        return '这份演算已在另一个页面完成签发，凭证已留存。'
      }
      const finalStatus = checkRun(run, folded)
      if (!finalStatus.signable) {
        current = folded
        emit()
        return finalStatus.message
      }
      if (!folded.handoffs.some(row => row.id === handoff.id)) folded.handoffs.unshift(handoff)
      return persist(folded)
    },

    /** 录入员在冲突面板选定一个候选版本。 */
    resolveConflict(conflictId: string, chosenVid: string) {
      if (current.role !== 'operator') return '只有录入员可以选定冲突版本，请切换到录入员身份。'
      return transact(draft => resolveConflict(draft, conflictId, chosenVid, tab))
    },

    /** 供界面实时展示某份演算的可签发状态。 */
    statusFor(run: Snapshot) {
      return checkRun(run, state())
    },
  }
}

export const workspace = createWorkspace()
