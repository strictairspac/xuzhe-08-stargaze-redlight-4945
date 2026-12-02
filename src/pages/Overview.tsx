import { Link } from 'react-router-dom'
import { meta } from '../core/workspace'
import { evaluate } from '../domain/analysis'
import { scenarios } from '../domain/controls'
import { checkRun } from '../core/sync'
import { useWorkspace } from '../store'
import PlotPanel from '../components/PlotPanel'
import { StatusPill } from '../library'

export default function Overview() {
  const workspaceState = useWorkspace()
  const { items, runs, handoffs, conflicts } = workspaceState
  const current = runs[0] || { result: evaluate(items, scenarios[0].values) }
  const openConflicts = conflicts.filter(conflict => conflict.status === 'open').length
  const blockedRuns = runs.filter(run => !handoffs.some(handoff => handoff.runId === run.id) && !checkRun(run, workspaceState).signable).length
  return <main>
    <section className="hero">
      <div className="hero-copy">
        <span className="hero-kicker">{meta.direction}</span>
        <h1>{meta.title.split('·').at(-1)}</h1>
        <p>{meta.intro}</p>
        <div className="actions">
          <Link className="app-link" to="/workbench">{meta.modules[2]} →</Link>
          <Link to="/records">{meta.modules[1]}</Link>
        </div>
      </div>
      <div className="hero-figure"><PlotPanel plot={current.result.plot} /></div>
    </section>
    <div className="overview-grid">
      <section className="panel"><h2>今日工作</h2><p>{meta.scenario}</p><ol className="inline-list">{meta.playbook.slice(0, 3).map(step => <li key={step}>{step}</li>)}</ol></section>
      <section className="panel"><h2>工作区进度</h2><p>{items.length} 条{meta.unit} · {runs.length} 份演算 · {handoffs.length} 份已签发交接凭证</p>
        <div className="overview-sync" data-testid="overview-sync">
          {openConflicts > 0
            ? <Link className="app-link" to="/records"><StatusPill tone="warn">{openConflicts} 项同记录冲突待录入员选定</StatusPill></Link>
            : <StatusPill tone="good">记录版本一致，无未解决冲突</StatusPill>}
          {blockedRuns > 0 && <Link className="app-link" to="/handoff"><StatusPill tone="warn">{blockedRuns} 份待签发演算已失效</StatusPill></Link>}
        </div>
        <Link className="app-link" to="/handoff">查看{meta.modules[3]}</Link>
      </section>
    </div>
  </main>
}
