import { meta } from './workspace'
import { parseDataText } from './sync'
import type { WorkspaceData } from './types'

/**
 * 所有工作区数据仍存于站点的一个 localStorage 键中（v2 结构）。
 * 读取时兼容初始快照版本的 v1 结构并自动迁移；跨页面同步由 state 层
 * 监听 storage 事件并走 mergeData 合并，避免整表覆盖丢编辑。
 */
export const workspaceStorageKey = meta.slug + ':workspace:v1'

export function readData(): WorkspaceData | undefined {
  try {
    if (typeof localStorage === 'undefined') return undefined
    return parseDataText(localStorage.getItem(workspaceStorageKey))
  } catch {
    return undefined
  }
}

export function writeData(data: WorkspaceData): string {
  try {
    if (typeof localStorage === 'undefined') return '当前环境不支持浏览器存储。'
    localStorage.setItem(workspaceStorageKey, JSON.stringify(data))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
