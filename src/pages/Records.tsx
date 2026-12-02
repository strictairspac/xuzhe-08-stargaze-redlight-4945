import { useState } from 'react'
import { meta } from '../core/workspace'
import { groupNames, matchingRecords } from '../core/records'
import { emptyRecord } from '../core/validation'
import type { Item, RecordDoc } from '../core/types'
import type { SaveBase } from '../core/state'
import { fields } from '../domain/records'
import { Button } from '../library'
import { useWorkspace, workspace } from '../store'
import SectionHead from '../components/SectionHead'
import RecordTable from '../components/RecordTable'
import RecordEditor from '../components/RecordEditor'
import ConflictPanel from '../components/ConflictPanel'

type EditedDraft = { item: Item; base?: SaveBase }

export default function Records() {
  const { items, docs, role } = useWorkspace()
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [edited, setEdited] = useState<EditedDraft>()
  const editable = role === 'operator'
  const visibleItems = matchingRecords(items, query, group)
  // 表格按版本文档渲染；筛选命中的记录需要映射回文档。
  const visibleDocs = docs.filter(doc => visibleItems.some(item => item.id === doc.id))

  function openEdit(doc: RecordDoc) {
    setEdited({ item: doc.item, base: { vid: doc.canonicalVid, rev: doc.rev } })
  }

  return <main>
    <SectionHead title={meta.modules[1]} hint="筛选本批资料。两个页面的并发编辑会自动合并，同一条记录的分歧在此选定版本；演算可直接引用这里的记录。">
      {editable && <Button primary data-testid="new-record" onClick={() => setEdited({ item: emptyRecord(fields) })}>新增记录</Button>}
    </SectionHead>
    <ConflictPanel />
    <section className="panel records-panel">
      <div className="filters">
        <label className="field"><span>搜索记录</span><input aria-label="搜索记录" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="名称、分组、备注或字段值" /></label>
        <label className="field"><span>分组</span><select aria-label="分组筛选" value={group} onChange={event => setGroup(event.target.value)}><option value="">全部分组</option>
          {groupNames(items).map(name => <option key={name}>{name}</option>)}</select></label>
        <small>{visibleDocs.length} / {docs.length} 条</small>
      </div>
      <RecordTable docs={visibleDocs} fields={fields} editable={editable} onEdit={openEdit} />
    </section>
    {edited && editable && <RecordEditor source={edited.item} base={edited.base}
      onSave={workspace.save} onRemove={workspace.remove} onClose={() => setEdited(undefined)} />}
  </main>
}
