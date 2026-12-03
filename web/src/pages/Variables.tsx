import { useState } from 'react'
import { api } from '../api'
import { useIsyEvents, useLoader } from '../hooks'
import { LoadState, PageHeader, formatLocal, useAction } from '../components/ui'
import type { IsyVariable } from '../types'

const scale = (v: IsyVariable, raw: number) => (v.prec > 0 ? raw / 10 ** v.prec : raw)
const unscale = (v: IsyVariable, shown: number) => Math.round(v.prec > 0 ? shown * 10 ** v.prec : shown)

export default function VariablesPage() {
  const { data, setData, error, loading, reload } = useLoader(api.variables)

  useIsyEvents((e) => {
    if (e.kind !== 'variable') return
    setData((d) =>
      d?.map((v) =>
        v.type === e.varType && v.id === e.varId
          ? { ...v, value: e.varValue ?? v.value, init: e.varInit ?? v.init, lastChanged: e.varTimestamp ?? v.lastChanged }
          : v,
      ),
    )
  })

  if (!data) return <><PageHeader title="Variables" /><LoadState loading={loading} error={error} onRetry={reload} /></>

  return (
    <>
      <PageHeader title="Variables">
        <button className="btn" onClick={reload}>Refresh</button>
      </PageHeader>
      <VariableTable
        title="Integer variables"
        hint="Changes to integer variables never trigger programs."
        vars={data.filter((v) => v.type === 1)}
      />
      <VariableTable
        title="State variables"
        hint="Changes to state variables trigger any program that uses them in its If."
        vars={data.filter((v) => v.type === 2)}
      />
    </>
  )
}

function VariableTable({ title, hint, vars }: { title: string; hint: string; vars: IsyVariable[] }) {
  return (
    <section className="section">
      <h2>{title}</h2>
      <p className="muted small">{hint}</p>
      <div className="card table-card">
        {vars.length === 0 ? (
          <div className="empty">None defined.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th className="narrow">ID</th>
                <th>Name</th>
                <th>Value</th>
                <th>Init</th>
                <th>Last changed</th>
              </tr>
            </thead>
            <tbody>
              {vars.map((v) => (
                <tr key={`${v.type}-${v.id}`}>
                  <td className="mono muted">{v.id}</td>
                  <td className="mono">{v.name}</td>
                  <td><EditableNumber variable={v} field="value" /></td>
                  <td><EditableNumber variable={v} field="init" /></td>
                  <td className="muted small">{formatLocal(v.lastChanged)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}

function EditableNumber({ variable: v, field }: { variable: IsyVariable; field: 'value' | 'init' }) {
  const [draft, setDraft] = useState<string>()
  const { busy, run } = useAction()
  const current = scale(v, v[field])

  const save = async () => {
    if (draft === undefined) return
    const n = Number(draft)
    if (draft.trim() === '' || Number.isNaN(n)) {
      setDraft(undefined)
      return
    }
    if (n === current) {
      setDraft(undefined)
      return
    }
    const ok = await run(() => api.setVariable(v.type, v.id, { [field]: unscale(v, n) }), `${v.name} ${field === 'init' ? 'init ' : ''}set to ${n}`)
    if (ok) setDraft(undefined)
  }

  return (
    <input
      className={`num-input ${draft !== undefined ? 'dirty' : ''}`}
      type="number"
      step={v.prec > 0 ? 1 / 10 ** v.prec : 1}
      value={draft ?? String(current)}
      disabled={busy}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') setDraft(undefined)
      }}
      aria-label={`${v.name} ${field}`}
    />
  )
}
