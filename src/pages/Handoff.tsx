import { useState } from 'react'
import { Link } from 'react-router-dom'
import { exportHandoff } from '../core/exports'
import { checkRun } from '../core/sync'
import { fields as recordFields } from '../domain/records'
import { meta, rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import { Button, StatusPill } from '../library'
import ResultPanel from '../components/ResultPanel'
import SectionHead from '../components/SectionHead'

function CredentialDetails({ runId }: { runId: string }) {
  const { runs, handoffs } = useWorkspace()
  const handoff = handoffs.find(row => row.runId === runId)
  const credential = handoff?.credential
  const run = runs.find(row => row.id === runId)
  const inputs = credential?.inputs ?? run?.bindings?.map(binding => binding.item) ?? []
  if (!handoff) return null
  return <details className="credential-detail" data-testid="credential-detail">
    <summary>凭证留存的完整输入与结果（{inputs.length} 条记录 · {credential?.scenario ?? run?.scenario ?? ''}）</summary>
    <div className="credential-body">
      <p className="credential-rule">{credential?.adjudication ?? '该凭证为升级前签发，按当时演算快照与交接记录照常查看。'}</p>
      <div className="credential-inputs" data-testid="credential-inputs">
        {inputs.map((item, index) => (
          <section className="credential-input-card" key={item.id + index} data-testid="credential-input-card" data-record-id={item.id}>
            <h4>{item.name} <small>{item.group} · {item.id}</small></h4>
            <dl className="version-fields">
              {recordFields.map(field => <div className="version-field-row" key={field.key}>
                <dt>{field.label}{field.unit ? `（${field.unit}）` : ''}</dt>
                <dd>{String(item.values[field.key] ?? '—')}</dd>
              </div>)}
              <dt>备注</dt><dd>{item.note || '—'}</dd>
            </dl>
          </section>
        ))}
      </div>
      {credential && <p className="credential-params">演算参数：{Object.entries(credential.parameters).map(([key, value]) => `${key}=${String(value)}`).join('，')}</p>}
    </div>
  </details>
}

export default function Handoff() {
  const workspaceState = useWorkspace()
  const { runs, role, handoffs } = workspaceState
  const [selected, setSelected] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const run = runs.find(row => row.id === selected) ?? runs[0]
  const signed = handoffs.find(handoff => handoff.runId === run?.id)
  const status = run ? checkRun(run, workspaceState) : undefined

  function chooseRun(id: string) {
    setSelected(id)
    setNote('')
    setError('')
  }

  return <main>
    <SectionHead title={meta.modules[3]} hint="检查输入快照和演算结论，签发并导出交接凭证。记录冲突未解决或所选记录更新后，相关待签发演算自动失效；未受影响的演算仍可签发。" />
    {run ? <div className="work-grid">
      <div className="result-stack">
        <section className="panel"><h2>演算历史</h2><div className="run-list">
          {runs.map(row => {
            const rowSigned = handoffs.some(handoff => handoff.runId === row.id)
            const rowStatus = checkRun(row, workspaceState)
            return <button key={row.id} type="button" className="run-choice" aria-pressed={run.id === row.id}
              data-testid="run-choice" data-run-id={row.id}
              onClick={() => chooseRun(row.id)}>
              <span className="run-meta-row">
                <strong>{row.scenario}</strong>
                {rowSigned
                  ? <StatusPill tone="good">已签发</StatusPill>
                  : <StatusPill tone={rowStatus.signable ? 'good' : 'warn'} data-testid="run-status" data-signable={rowStatus.signable ? 'true' : 'false'}>
                      {rowStatus.signable ? '可签发' : '已失效'}
                    </StatusPill>}
              </span>
              <small>{rowTime(row.at)} · {row.inputs.length} 条输入</small>
            </button>
          })}
        </div></section>
        <section className="panel" data-testid="handoff-panel">
          <div className="actions"><h2>交接凭证</h2>
            {signed ? <StatusPill tone="good">已签发</StatusPill>
              : <StatusPill tone={status?.signable ? 'neutral' : 'warn'} data-testid="handoff-status" data-signable={status?.signable ? 'true' : 'false'}>
                  {status?.signable ? '待签发·可签发' : '待签发·已失效'}
                </StatusPill>}
          </div>
          {signed ? <>
            <p className="signed-note">{signed.note}<br /><small>{rowTime(signed.at)}</small></p>
            <CredentialDetails runId={run.id} />
          </> : <>
            <label className="field"><span>交接说明</span><textarea aria-label="交接说明" rows={3} disabled={role !== 'reviewer'} value={note} onChange={event => { setNote(event.target.value); setError('') }} /></label>
            {status && !status.signable && <div className="adjudication-box" data-testid="sign-blocked-reasons" role="alert">
              <strong>签发裁决未通过，本份演算已失效：</strong>
              <ul className="issue-list">
                {status.issues.map(issue => <li key={issue.recordId + issue.kind}>{issue.detail}</li>)}
              </ul>
              <p>请在「灯光与观测表」解决冲突或按最新记录重新运行「恢复推演」，再回到本页签发。未引用这些记录的其他演算不受影响。</p>
            </div>}
            <div className="actions action-row">
              <Button primary data-testid="sign-button" aria-label={'签发交接凭证：' + meta.handoff}
                disabled={role !== 'reviewer'}
                onClick={() => setError(workspace.sign(run.id, note))}>{meta.handoff}</Button>
            </div>
            {error && <p className="feedback" role="alert" data-testid="sign-error">{error}</p>}
            {!signed && role !== 'reviewer' && <p>请切换到复核员签发。</p>}
            {role === 'reviewer' && !note.trim() && status?.signable && <p className="muted">请填写交接说明后签发。</p>}
          </>}
          <div className="actions action-row">
            <Button onClick={() => exportHandoff(run, signed)} disabled={!signed || role === 'reader'} data-testid="export-button">导出凭证</Button>
          </div>
        </section>
      </div>
      <ResultPanel result={run.result} />
    </div> : <section className="empty">暂无结果。<Link className="app-link" to="/workbench">前往{meta.modules[2]}</Link></section>}
  </main>
}
