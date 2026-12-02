import type { Field, RecordDoc } from '../core/types'
import { Button, StatusPill } from '../library'

export default function RecordTable({ docs, fields, editable, onEdit }: {
  docs: RecordDoc[]; fields: Field[]; editable: boolean; onEdit: (doc: RecordDoc) => void
}) {
  if (!docs.length) return <div className="empty">没有符合条件的记录。请调整搜索或分组。</div>
  return <div className="table-scroll"><table aria-label="业务记录">
    <thead><tr><th scope="col">记录名称</th><th scope="col">分组</th>
      {fields.map(field => <th scope="col" key={field.key}>{field.label} {field.unit && <small>{field.unit}</small>}</th>)}
      <th scope="col">备注</th>{editable && <th scope="col">操作</th>}
    </tr></thead>
    <tbody>{docs.map(doc => {
      const item = doc.item
      return <tr key={doc.id} data-testid="record-row" data-record-id={doc.id} data-rev={doc.rev} data-conflict={doc.status === 'conflict'}>
        <th scope="row">
          <span className="record-name-cell">{item.name}
            {doc.status === 'conflict' && <StatusPill tone="warn" className="row-conflict-pill">版本冲突</StatusPill>}
          </span>
        </th>
        <td>{item.group}</td>
        {fields.map(field => <td key={field.key} data-field={field.key}>{String(item.values[field.key] ?? '')}</td>)}
        <td>{item.note || '—'}</td>
        {editable && <td><Button className="small-button" onClick={() => onEdit(doc)} aria-label={'编辑 ' + item.name}>编辑</Button></td>}
      </tr>
    })}</tbody>
  </table></div>
}
