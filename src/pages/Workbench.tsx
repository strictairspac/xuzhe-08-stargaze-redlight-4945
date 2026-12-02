import { useState } from 'react'
import { Link } from 'react-router-dom'
import { meta } from '../core/workspace'
import { controls, scenarios } from '../domain/controls'
import { useWorkspace, workspace } from '../store'
import { Button, StatusPill } from '../library'
import FieldInput from '../components/FieldInput'
import ResultPanel from '../components/ResultPanel'
import ScenarioPicker from '../components/ScenarioPicker'
import SectionHead from '../components/SectionHead'
import RunStatusNote from '../components/RunStatus'

export default function Workbench() {
  const { docs, role, runs } = useWorkspace()
  const [scenarioIndex, setScenario] = useState(0)
  const [values, setValues] = useState({ ...scenarios[0].values })
  const [excluded, setExcluded] = useState<string[]>([])
  const [error, setError] = useState('')
  const run = runs[0]
  function choose(index: number) {
    setScenario(index)
    setValues({ ...scenarios[index].values })
    setError('')
  }
  function toggle(id: string) {
    setExcluded(excluded.includes(id) ? excluded.filter(value => value !== id) : [...excluded, id])
  }
  return <main>
    <SectionHead title={meta.modules[2]} hint="选择方案与输入记录，生成可以复核的结果。记录存在未解决冲突时，演算仍可运行，但相关演算在冲突解决并重新演算前不能签发。" />
    <div className="work-grid">
      <form className="panel" noValidate onSubmit={event => {
        event.preventDefault()
        setError(workspace.run(values, scenarios[scenarioIndex].name, docs.filter(doc => !excluded.includes(doc.id)).map(doc => doc.id)))
      }}>
        <h2>演算方案</h2><ScenarioPicker active={scenarioIndex} onChoose={choose} />
        <div className="form-grid compact">
          {controls.map(field => <FieldInput key={field.key} field={field} value={values[field.key] ?? ''}
            onValue={value => setValues({ ...values, [field.key]: value })} />)}
        </div>
        <fieldset className="checklist"><legend>输入记录</legend>
          {docs.map(doc => <label key={doc.id} className={doc.status === 'conflict' ? 'checklist-conflict' : ''}>
            <input type="checkbox" checked={!excluded.includes(doc.id)} onChange={() => toggle(doc.id)} />
            <span className="checklist-name">{doc.item.name}</span>
            {doc.status === 'conflict' && <StatusPill tone="warn">冲突待选定</StatusPill>}
          </label>)}
        </fieldset>
        <div className="actions"><Button primary type="submit" data-testid="run-button" disabled={role === 'reader'}>{meta.action}</Button>
          {run && <Link className="app-link" to="/handoff">转到{meta.modules[3]}</Link>}
        </div>
        {error && <p className="feedback" role="alert">{error}</p>}
      </form>
      <div className="result-stack">
        {run && <section className="panel run-validity-bar" data-testid="latest-run-validity"><RunStatusNote run={run} detailed /></section>}
        {run ? <ResultPanel result={run.result} /> : <section className="panel"><h2>等待演算</h2><p>{meta.method}</p></section>}
      </div>
    </div>
  </main>
}
