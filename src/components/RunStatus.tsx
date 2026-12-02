import { checkRun } from '../core/sync'
import type { Snapshot } from '../core/types'
import { useWorkspace } from '../store'
import { StatusPill } from '../library'

/** 某份演算在当前记录状态下的签发裁决徽标与原因列表。 */
export default function RunStatusNote({ run, detailed = false }: { run: Snapshot; detailed?: boolean }) {
  const workspace = useWorkspace()
  const signed = workspace.handoffs.some(handoff => handoff.runId === run.id)
  const status = checkRun(run, workspace)

  if (signed) {
    return <StatusPill tone="good" data-testid="run-status" data-signable="true">已签发凭证</StatusPill>
  }

  return (
    <span className="run-status-wrap" data-testid="run-status" data-signable={status.signable ? 'true' : 'false'}>
      <StatusPill tone={status.signable ? 'good' : 'warn'}>
        {status.signable ? '待签发·可签发' : '待签发·已失效'}
      </StatusPill>
      {detailed && !status.signable && (
        <ul className="issue-list" role="alert">
          {status.issues.map(issue => (
            <li key={issue.recordId + issue.kind}>{issue.detail}</li>
          ))}
        </ul>
      )}
    </span>
  )
}
