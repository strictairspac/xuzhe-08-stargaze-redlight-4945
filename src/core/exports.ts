import type { Handoff, Snapshot } from './types'
import { meta } from './workspace'

/**
 * 导出交接凭证 JSON：
 * - run 为演算快照（新版含每条记录的完整输入与版本绑定）；
 * - handoff.credential 为签发当时冻结的完整输入与结果；
 * 旧版凭证没有 credential 时仍按原结构导出，照常查看。
 */
export function exportHandoff(run: Snapshot, handoff?: Handoff) {
  const payload = {
    format: 'chizi-redlight-handoff/v2',
    workspace: meta.title,
    exportedAt: new Date().toISOString(),
    run,
    handoff: handoff ?? null,
    credential: handoff?.credential ?? null,
  }
  const text = JSON.stringify(payload, null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: meta.slug + '-' + run.id.slice(0, 8) + '.json',
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
