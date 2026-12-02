import { useState } from 'react'
import { fields } from '../domain/records'
import { sourceLabel } from '../core/session'
import { rowTime } from '../core/workspace'
import type { ConflictCase, RecordVersion } from '../core/types'
import { useWorkspace, workspace } from '../store'
import { Button, StatusPill } from '../library'

function VersionDetails({ version }: { version: RecordVersion }) {
  const item = version.item
  return <dl className="version-fields">
    <dt>记录名称</dt><dd>{item.name}</dd>
    <dt>分组</dt><dd>{item.group}</dd>
    {fields.map(field => <div className="version-field-row" key={field.key}>
      <dt>{field.label}{field.unit ? `（${field.unit}）` : ''}</dt>
      <dd data-testid="conflict-field" data-field={field.key}>{String(item.values[field.key] ?? '—')}</dd>
    </div>)}
    <dt>备注</dt><dd>{item.note || '—'}</dd>
  </dl>
}

function ConflictCard({ conflict, tabId, canChoose }: { conflict: ConflictCase; tabId: string; canChoose: boolean }) {
  const [error, setError] = useState('')
  return <article className="conflict-case" data-testid="conflict-case" data-conflict-id={conflict.id} data-record-id={conflict.recordId}>
    <header className="conflict-case-head">
      <div>
        <h3>《{conflict.recordName}》的两个不同值</h3>
        <small>共同基线：{conflict.base ? `第 ${conflict.base.values.minute ?? '?'} 分钟 · ${conflict.base.name}` : '样例版本'} · 发现于 {rowTime(conflict.createdAt)}</small>
      </div>
      <StatusPill tone="warn">冲突待选定</StatusPill>
    </header>
    <div className="conflict-versions">
      {conflict.candidates.map((version, index) => (
        <section className="conflict-version" key={version.vid} data-testid="conflict-version" data-vid={version.vid}>
          <div className="version-meta">
            <strong>版本 {index + 1}</strong>
            <span>{sourceLabel(version.by, tabId)} · {rowTime(version.at)}</span>
          </div>
          <VersionDetails version={version} />
          <Button
            primary
            className="conflict-choice"
            data-testid="conflict-choice"
            data-vid={version.vid}
            data-record-id={conflict.recordId}
            disabled={!canChoose}
            aria-label={`选定《${conflict.recordName}》的版本 ${index + 1}`}
            onClick={() => setError(workspace.resolveConflict(conflict.id, version.vid))}
          >选定此版本</Button>
        </section>
      ))}
    </div>
    {error && <p className="feedback" role="alert">{error}</p>}
    {!canChoose && <p className="conflict-role-hint">请切换到「录入员」身份后选定版本。</p>}
  </article>
}

export default function ConflictPanel() {
  const { conflicts, role, tabId } = useWorkspace()
  const open = conflicts.filter(conflict => conflict.status === 'open')
  const resolved = conflicts.filter(conflict => conflict.status === 'resolved').slice(0, 4)
  if (!open.length && !resolved.length) return null
  const canChoose = role === 'operator'

  return <section className="panel conflict-panel" data-testid="conflict-panel" aria-live="polite">
    <div className="conflict-head">
      <div>
        <h2>同一条记录的并发版本</h2>
        <p>两个页面把同一条灯光记录改成了不同值。不同记录的编辑已自动合并保留；同一条记录请由录入员核对后选定一个版本。冲突未解决、或选定版本后的字段再次更新时，引用它的待签发演算会失效并拒绝签发。</p>
      </div>
      <StatusPill tone={open.length ? 'warn' : 'good'} data-testid="conflict-count">{open.length ? `${open.length} 项待选定` : '冲突均已选定'}</StatusPill>
    </div>
    {open.map(conflict => <ConflictCard key={conflict.id} conflict={conflict} tabId={tabId} canChoose={canChoose} />)}
    {resolved.length > 0 && <div className="conflict-resolved" data-testid="conflict-resolved">
      <h3>已选定版本</h3>
      {resolved.map(conflict => (
        <p key={conflict.id}>
          《{conflict.recordName}》已采用候选版本（{sourceLabel(conflict.resolvedBy, tabId)}于 {rowTime(conflict.resolvedAt ?? conflict.createdAt)} 选定）。
          相关演算需按选定后的记录重新运行，方可签发。
        </p>
      ))}
    </div>}
  </section>
}
