import type { SessionIdentity } from './types'

const TAB_ID_KEY = 'xuzhe-stargaze:tab-id'

/**
 * 每个浏览器页面（标签页）一个稳定标识，存于 sessionStorage：
 * 同一标签页刷新后不变，新开的页面互不相同，用于标注并发版本来源。
 */
export function getTabIdentity(): SessionIdentity {
  try {
    let tabId = sessionStorage.getItem(TAB_ID_KEY)
    if (!tabId) {
      tabId = typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : 'tab-' + Math.random().toString(36).slice(2, 10)
      sessionStorage.setItem(TAB_ID_KEY, tabId)
    }
    return { tabId }
  } catch {
    return { tabId: 'tab-' + Math.random().toString(36).slice(2, 10) }
  }
}

/** 把版本来源翻译成相对当前页面的中文标签。 */
export function sourceLabel(by: SessionIdentity | undefined, currentTabId: string): string {
  if (!by || by.tabId === 'seed') return '样例基线'
  if (by.tabId === 'legacy') return '历史记录'
  if (by.tabId === currentTabId) return '本页录入'
  return '另一页面录入'
}
