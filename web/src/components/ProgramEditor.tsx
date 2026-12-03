import { useMemo, useState, type ReactNode } from 'react'
import { api } from '../api'
import { useAction } from './ui'
import { action as actionText, condition as conditionLines, PROGRAM_ACTIONS, type Lookup } from './ProgramView'
import type { IsyNode, IsyScene, IsyVariable, NetworkResource, PAction, PCondition, PTime, PValue, ProgramDefinition } from '../types'

export interface EditorRefs {
  nodes: IsyNode[]
  scenes: IsyScene[]
  variables: IsyVariable[]
  programs: { id: string; name: string; isFolder: boolean }[]
  resources: NetworkResource[]
}

type Block = 'if' | 'then' | 'else'
interface Selection {
  block: Block
  path: number[]
}

/**
 * Edits one program or folder. Untouched conditions/actions keep their stored XML; anything edited
 * loses it (see strip()) so the server regenerates exactly that item.
 */
export function ProgramEditor(props: {
  initial: ProgramDefinition
  isNew: boolean
  enabled: boolean
  runAtStartup: boolean
  programKey: string
  refs: EditorRefs
  lookup: Lookup
  onCancel: () => void
  onSaved: (id: string) => void
}) {
  const [draft, setDraft] = useState<ProgramDefinition>(() => structuredClone(props.initial))
  const [enabled, setEnabled] = useState(props.enabled)
  const [runAtStartup, setRunAtStartup] = useState(props.runAtStartup)
  const [selected, setSelected] = useState<Selection | null>(null)
  const [dirty, setDirty] = useState(props.isNew)
  const { busy, run } = useAction()

  const change = (mutate: (d: ProgramDefinition) => void) => {
    const next = structuredClone(draft)
    mutate(next)
    setDraft(next)
    setDirty(true)
  }

  const save = async () => {
    if (!draft.name.trim()) return
    let savedId = draft.id
    const ok = await run(async () => {
      const r = await api.saveProgram(props.isNew ? null : draft.id, {
        key: props.programKey,
        program: { ...draft, name: draft.name.trim() },
        enabled,
        runAtStartup,
      })
      savedId = r.id
    }, `${draft.isFolder ? 'Folder' : 'Program'} '${draft.name.trim()}' saved`)
    if (ok) props.onSaved(savedId)
  }

  const defaults = useDefaults(props.refs)
  const isFolder = draft.isFolder

  return (
    <div className="editor">
      <div className="editor-head">
        <label className="field grow">
          <span>Name</span>
          <input value={draft.name} autoFocus={props.isNew} onChange={(e) => change((d) => { d.name = e.target.value })} />
        </label>
        {!isFolder && (
          <div className="editor-flags">
            <label className="check"><input type="checkbox" checked={enabled} onChange={(e) => { setEnabled(e.target.checked); setDirty(true) }} /> Enabled</label>
            <label className="check"><input type="checkbox" checked={runAtStartup} onChange={(e) => { setRunAtStartup(e.target.checked); setDirty(true) }} /> Run at startup</label>
          </div>
        )}
      </div>

      <div className="pgm editing">
        <div className="pgm-block">
          <div className="pgm-keyword">If {isFolder && <span className="muted small">(folder conditions: programs inside only run while these are true)</span>}</div>
          <ConditionList list={draft.if} path={[]} depth={0} lookup={props.lookup} refs={props.refs}
                         selected={selected} setSelected={setSelected} change={change} defaults={defaults} />
        </div>
        {!isFolder && (['then', 'else'] as const).map((block) => (
          <div className="pgm-block" key={block}>
            <div className="pgm-keyword">{block === 'then' ? 'Then' : 'Else'}</div>
            <ActionList block={block} list={draft[block]} lookup={props.lookup} refs={props.refs}
                        selected={selected} setSelected={setSelected} change={change} defaults={defaults} />
          </div>
        ))}
      </div>

      <label className="field">
        <span>Comment</span>
        <textarea rows={3} value={draft.comment} onChange={(e) => change((d) => { d.comment = e.target.value })} />
      </label>

      <div className="editor-actions">
        <button className="btn" onClick={props.onCancel} disabled={busy}>Cancel</button>
        <button className="btn btn-primary" onClick={save} disabled={busy || !dirty || !draft.name.trim()}>
          {busy ? 'Saving…' : props.isNew ? 'Create' : 'Save changes'}
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- defaults for new items

function useDefaults(refs: EditorRefs) {
  return useMemo(() => {
    const node = [...refs.nodes].sort((a, b) => a.name.localeCompare(b.name))[0]?.address ?? ''
    const v = refs.variables[0]
    const prog = refs.programs.find((p) => !p.isFolder)?.id ?? '0001'
    const conditions: Record<string, () => PCondition> = {
      schedule: () => ({ conj: 'and', type: 'schedule', at: { kind: 'time', seconds: 18 * 3600 } }),
      status: () => ({ conj: 'and', type: 'status', node, prop: 'ST', op: 'IS', value: { value: '100', uom: '51', prec: 0 } }),
      control: () => ({ conj: 'and', type: 'control', node, cmd: 'DON', op: 'IS', value: null }),
      var: () => ({ conj: 'and', type: 'var', varType: v?.type ?? 2, varId: v?.id ?? 1, op: 'IS', value: { value: '0', prec: 0 } }),
      program: () => ({ conj: 'and', type: 'program', refId: prog, state: 'true' }),
      paren: () => ({ conj: 'and', type: 'paren', children: [] }),
    }
    const actions: Record<string, () => PAction> = {
      cmd: () => ({ type: 'cmd', node, cmd: 'DON', value: null }),
      wait: () => ({ type: 'wait', seconds: 60, random: false }),
      repeat: () => ({ type: 'repeat', every: 60, random: false }),
      var: () => ({ type: 'var', varType: v?.type ?? 2, varId: v?.id ?? 1, op: 'EQ', value: { value: '0', prec: 0 } }),
      program: () => ({ type: 'program', action: 'runif', refId: prog }),
      net: () => ({ type: 'net', kind: 'resource', cmd: '6', resourceId: refs.resources[0]?.id ?? '1' }),
    }
    return { conditions, actions }
  }, [refs])
}
type Defaults = ReturnType<typeof useDefaults>

/** Removes the stored XML from an edited item so the server writes it fresh. */
function strip<T extends { xml?: string }>(item: T): T {
  if ((item as { type?: string }).type === 'raw') return item
  const copy = { ...item }
  delete copy.xml
  return copy
}

const samePath = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i])

// ---------------------------------------------------------------- conditions

function listAt(root: PCondition[], path: number[]): PCondition[] {
  let list = root
  for (const i of path) {
    const c = list[i]
    if (c.type !== 'paren') throw new Error('bad path')
    list = c.children
  }
  return list
}

function ConditionList(props: {
  list: PCondition[]
  path: number[]
  depth: number
  lookup: Lookup
  refs: EditorRefs
  selected: Selection | null
  setSelected: (s: Selection | null) => void
  change: (m: (d: ProgramDefinition) => void) => void
  defaults: Defaults
}) {
  const { list, path, depth, change } = props
  const edit = (_i: number, fn: (list: PCondition[]) => void) => change((d) => fn(listAt(d.if, path)))
  const isSel = (i: number) => props.selected?.block === 'if' && samePath(props.selected.path, [...path, i])

  return (
    <>
      {list.length === 0 && depth === 0 && <div className="pgm-empty">No conditions.</div>}
      {list.map((c, i) => {
        const conj = i === 0 ? '' : c.conj === 'or' ? 'Or' : 'And'
        const tools = (
          <Tools
            onUp={i > 0 ? () => edit(i, (l) => { [l[i - 1], l[i]] = [l[i], l[i - 1]] }) : undefined}
            onDown={i < list.length - 1 ? () => edit(i, (l) => { [l[i + 1], l[i]] = [l[i], l[i + 1]] }) : undefined}
            onDelete={() => { edit(i, (l) => { l.splice(i, 1) }); props.setSelected(null) }}
          />
        )
        const conjButton = i > 0 && (
          <button className="conj-toggle" title="Switch between And / Or"
                  onClick={(e) => { e.stopPropagation(); edit(i, (l) => { l[i] = { ...l[i], conj: l[i].conj === 'or' ? 'and' : 'or' } }) }}>
            {conj}
          </button>
        )

        if (c.type === 'paren')
          return (
            <div key={i} className="ed-group">
              <div className="ed-line" style={{ paddingLeft: depth * 22 }}>
                <span className="pgm-conj">{conjButton}</span>
                <span className="pgm-text"><span className="pgm-paren">(</span></span>
                {tools}
              </div>
              <ConditionList {...props} list={c.children} path={[...path, i]} depth={depth + 1} />
              <div className="ed-line" style={{ paddingLeft: depth * 22 }}>
                <span className="pgm-conj" />
                <span className="pgm-text"><span className="pgm-paren">)</span></span>
              </div>
            </div>
          )

        const lines = conditionLines(c, props.lookup)
        return (
          <div key={i}>
            <div className={`ed-line ${isSel(i) ? 'selected' : ''}`} style={{ paddingLeft: depth * 22 }}
                 onClick={() => props.setSelected(isSel(i) ? null : { block: 'if', path: [...path, i] })}>
              <span className="pgm-conj">{conjButton}</span>
              <span className="pgm-text">{lines.map((l, j) => <div key={j}>{l}</div>)}</span>
              {tools}
            </div>
            {isSel(i) && (
              <div className="ed-form" style={{ marginLeft: depth * 22 + 40 }}>
                <ConditionForm value={c} refs={props.refs} onChange={(n) => edit(i, (l) => { l[i] = strip(n) })} />
              </div>
            )}
          </div>
        )
      })}
      <div className="ed-add" style={{ paddingLeft: depth * 22 + 40 }}>
        <AddMenu
          label={depth === 0 ? '+ Add condition' : '+ Add to group'}
          options={[
            ['schedule', 'Schedule (time / sunrise / sunset)'],
            ['status', 'Device status'],
            ['control', 'Device control (switched on/off)'],
            ['var', 'Variable'],
            ['program', 'Program is true/false'],
            ...(depth === 0 ? [['paren', 'Group ( … )'] as [string, string]] : []),
          ]}
          onPick={(t) => {
            change((d) => listAt(d.if, path).push(props.defaults.conditions[t]()))
            if (t !== 'paren') props.setSelected({ block: 'if', path: [...path, list.length] })
          }}
        />
      </div>
    </>
  )
}

function ConditionForm({ value: c, refs, onChange }: { value: PCondition; refs: EditorRefs; onChange: (c: PCondition) => void }) {
  switch (c.type) {
    case 'schedule':
      return <ScheduleForm value={c} onChange={onChange} />
    case 'status':
      return (
        <Row>
          <NodeSelect value={c.node} refs={refs} scenes={false} onChange={(node) => onChange({ ...c, node })} />
          <OpSelect value={c.op} ops={COMPARE_OPS} onChange={(op) => onChange({ ...c, op })} />
          <LevelField value={c.value ?? null} allowNone={false} onChange={(value) => onChange({ ...c, value })} />
        </Row>
      )
    case 'control':
      return (
        <Row>
          <NodeSelect value={c.node} refs={refs} scenes={false} onChange={(node) => onChange({ ...c, node })} />
          <OpSelect value={c.op} ops={[['IS', 'is switched'], ['ISNOT', 'is not switched']]} onChange={(op) => onChange({ ...c, op })} />
          <select value={c.cmd} onChange={(e) => onChange({ ...c, cmd: e.target.value })}>
            {CONTROL_CMDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Row>
      )
    case 'var':
      return <VarForm value={c} refs={refs} ops={COMPARE_OPS} onChange={(v) => onChange({ ...c, ...v })} />
    case 'program':
      return (
        <Row>
          <span>Program</span>
          <ProgramSelect value={c.refId} refs={refs} onChange={(refId) => onChange({ ...c, refId })} />
          <span>is</span>
          <select value={c.state ?? 'true'} onChange={(e) => onChange({ ...c, state: e.target.value as 'true' | 'false' })}>
            <option value="true">True</option>
            <option value="false">False</option>
          </select>
        </Row>
      )
    default:
      return <p className="muted small">This condition can't be edited here yet. You can move or delete it, and it is saved unchanged.</p>
  }
}

// ---------------------------------------------------------------- actions

function ActionList(props: {
  block: 'then' | 'else'
  list: PAction[]
  lookup: Lookup
  refs: EditorRefs
  selected: Selection | null
  setSelected: (s: Selection | null) => void
  change: (m: (d: ProgramDefinition) => void) => void
  defaults: Defaults
}) {
  const { block, list, change } = props
  const edit = (fn: (l: PAction[]) => void) => change((d) => fn(d[block]))
  const isSel = (i: number) => props.selected?.block === block && props.selected.path[0] === i

  return (
    <>
      {list.length === 0 && <div className="pgm-empty">No actions.</div>}
      {list.map((a, i) => (
        <div key={i}>
          <div className={`ed-line ${isSel(i) ? 'selected' : ''}`} onClick={() => props.setSelected(isSel(i) ? null : { block, path: [i] })}>
            <span className="pgm-conj" />
            <span className="pgm-text">{actionText(a, props.lookup)}</span>
            <Tools
              onUp={i > 0 ? () => edit((l) => { [l[i - 1], l[i]] = [l[i], l[i - 1]] }) : undefined}
              onDown={i < list.length - 1 ? () => edit((l) => { [l[i + 1], l[i]] = [l[i], l[i + 1]] }) : undefined}
              onDelete={() => { edit((l) => { l.splice(i, 1) }); props.setSelected(null) }}
            />
          </div>
          {isSel(i) && (
            <div className="ed-form" style={{ marginLeft: 40 }}>
              <ActionForm value={a} refs={props.refs} onChange={(n) => edit((l) => { l[i] = strip(n) })} />
            </div>
          )}
        </div>
      ))}
      <div className="ed-add" style={{ paddingLeft: 40 }}>
        <AddMenu
          label="+ Add action"
          options={[
            ['cmd', 'Set device or scene'],
            ['wait', 'Wait'],
            ['repeat', 'Repeat'],
            ['var', 'Variable'],
            ['program', 'Program (run / stop / enable…)'],
            ['net', 'Network resource'],
          ]}
          onPick={(t) => {
            edit((l) => { l.push(props.defaults.actions[t]()) })
            props.setSelected({ block, path: [list.length] })
          }}
        />
      </div>
    </>
  )
}

function ActionForm({ value: a, refs, onChange }: { value: PAction; refs: EditorRefs; onChange: (a: PAction) => void }) {
  switch (a.type) {
    case 'cmd': {
      const mode = a.value ? 'LEVEL' : a.cmd
      return (
        <Row>
          <span>Set</span>
          <NodeSelect value={a.node} refs={refs} scenes onChange={(node) => onChange({ ...a, node })} />
          <select value={mode} onChange={(e) => {
            const m = e.target.value
            onChange(m === 'LEVEL' ? { ...a, cmd: 'DON', value: { value: '50', uom: '51', prec: 0 } } : { ...a, cmd: m, value: null })
          }}>
            {ACTION_CMDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            {!ACTION_CMDS.some(([k]) => k === mode) && <option value={mode}>{mode}</option>}
          </select>
          {a.value && (
            <label className="inline">
              <input type="number" min={1} max={100} value={Number(a.value.value)}
                     onChange={(e) => onChange({ ...a, value: { value: String(clamp(Number(e.target.value), 1, 100)), uom: '51', prec: 0 } })} />%
            </label>
          )}
        </Row>
      )
    }
    case 'wait':
      return (
        <Row>
          <span>Wait</span>
          <DurationField seconds={a.seconds} onChange={(seconds) => onChange({ ...a, seconds })} />
          <label className="check"><input type="checkbox" checked={a.random} onChange={(e) => onChange({ ...a, random: e.target.checked })} /> Random (up to)</label>
        </Row>
      )
    case 'repeat':
      return (
        <Row>
          <select value={a.times !== undefined ? 'times' : 'every'}
                  onChange={(e) => onChange(e.target.value === 'times' ? { type: 'repeat', times: 2, random: false } : { type: 'repeat', every: 60, random: false })}>
            <option value="every">Repeat every</option>
            <option value="times">Repeat a number of times</option>
          </select>
          {a.times !== undefined
            ? <label className="inline"><input type="number" min={1} value={a.times} onChange={(e) => onChange({ ...a, times: Math.max(1, Number(e.target.value)) })} /> times</label>
            : <DurationField seconds={a.every ?? 60} onChange={(every) => onChange({ ...a, every })} />}
        </Row>
      )
    case 'var':
      return <VarForm value={a} refs={refs} ops={ASSIGN_OPS} onChange={(v) => onChange({ ...a, ...v })} />
    case 'program':
      return (
        <Row>
          <select value={a.action} onChange={(e) => onChange({ ...a, action: e.target.value })}>
            {Object.entries(PROGRAM_ACTIONS).map(([k, [before, after]]) => <option key={k} value={k}>{`${before} … ${after}`.trim()}</option>)}
          </select>
          <ProgramSelect value={a.refId} refs={refs} onChange={(refId) => onChange({ ...a, refId })} />
        </Row>
      )
    case 'net':
      return (
        <Row>
          <span>Network resource</span>
          <select value={a.resourceId} onChange={(e) => onChange({ ...a, kind: 'resource', cmd: '6', resourceId: e.target.value })}>
            {refs.resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            {!refs.resources.some((r) => r.id === a.resourceId) && <option value={a.resourceId}>#{a.resourceId} (not in the resource list)</option>}
          </select>
        </Row>
      )
    default:
      return <p className="muted small">This action can't be edited here yet. You can move or delete it, and it is saved unchanged.</p>
  }
}

// ---------------------------------------------------------------- fields

const COMPARE_OPS: [string, string][] = [['IS', 'is'], ['ISNOT', 'is not'], ['GT', '>'], ['GE', '>='], ['LT', '<'], ['LE', '<=']]
const ASSIGN_OPS: [string, string][] = [['EQ', '='], ['ADD', '+='], ['SUB', '−='], ['MUL', '×='], ['DIV', '÷='], ['MOD', '%=']]
const CONTROL_CMDS: [string, string][] = [['DON', 'On'], ['DOF', 'Off'], ['DFON', 'Fast On'], ['DFOF', 'Fast Off'], ['BRT', 'Brighten'], ['DIM', 'Dim']]
const ACTION_CMDS: [string, string][] = [['DON', 'On'], ['LEVEL', 'On at level…'], ['DOF', 'Off'], ['DFON', 'Fast On'], ['DFOF', 'Fast Off'], ['BRT', 'Brighten'], ['DIM', 'Dim'], ['QUERY', 'Query']]

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo))
const Row = ({ children }: { children: ReactNode }) => <div className="ed-row">{children}</div>

function OpSelect({ value, ops, onChange }: { value: string; ops: [string, string][]; onChange: (op: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {ops.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      {!ops.some(([k]) => k === value) && <option value={value}>{value}</option>}
    </select>
  )
}

function NodeSelect({ value, refs, scenes, onChange }: { value: string; refs: EditorRefs; scenes: boolean; onChange: (a: string) => void }) {
  const byName = <T extends { name: string }>(l: T[]) => [...l].sort((a, b) => a.name.localeCompare(b.name))
  const known = refs.nodes.some((n) => n.address === value) || (scenes && refs.scenes.some((s) => s.address === value))
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="node-select">
      {!known && <option value={value}>missing device {value}</option>}
      {scenes && (
        <optgroup label="Scenes">
          {byName(refs.scenes).map((s) => <option key={s.address} value={s.address}>{s.name}</option>)}
        </optgroup>
      )}
      <optgroup label="Devices">
        {byName(refs.nodes).map((n) => <option key={n.address} value={n.address}>{n.name}</option>)}
      </optgroup>
    </select>
  )
}

function ProgramSelect({ value, refs, onChange }: { value: string; refs: EditorRefs; onChange: (id: string) => void }) {
  const list = [...refs.programs].filter((p) => !p.isFolder).sort((a, b) => a.name.localeCompare(b.name))
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {!list.some((p) => p.id === value) && <option value={value}>missing program {value}</option>}
      {list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  )
}

/** Device level as the ISY stores it in conditions: percent (uom 51), Off = 0, On = 100. */
function LevelField({ value, onChange }: { value: PValue | null; allowNone: boolean; onChange: (v: PValue) => void }) {
  const pct = value ? (value.uom === '100' ? Math.round((Number(value.value) / 255) * 100) : Number(value.value)) : 100
  const mode = pct === 0 ? 'off' : pct === 100 ? 'on' : 'level'
  const set = (n: number) => onChange({ value: String(n), uom: '51', prec: 0 })
  return (
    <>
      <select value={mode} onChange={(e) => set(e.target.value === 'off' ? 0 : e.target.value === 'on' ? 100 : 50)}>
        <option value="on">On</option>
        <option value="off">Off</option>
        <option value="level">Level…</option>
      </select>
      {mode === 'level' && (
        <label className="inline"><input type="number" min={1} max={99} value={pct} onChange={(e) => set(clamp(Number(e.target.value), 1, 99))} />%</label>
      )}
    </>
  )
}

function VarForm({ value: v, refs, ops, onChange }: {
  value: { varType: number; varId: number; op: string; value?: PValue; rhsVar?: { varType: number; varId: number } }
  refs: EditorRefs
  ops: [string, string][]
  onChange: (v: { varType: number; varId: number; op: string; value?: PValue; rhsVar?: { varType: number; varId: number } }) => void
}) {
  const varKey = (t: number, id: number) => `${t}:${id}`
  const parse = (k: string) => { const [t, id] = k.split(':').map(Number); return { varType: t, varId: id } }
  const options = (
    <>
      {(['2', '1'] as const).map((t) => (
        <optgroup key={t} label={t === '1' ? 'Integer variables' : 'State variables'}>
          {refs.variables.filter((x) => String(x.type) === t).map((x) => <option key={x.id} value={varKey(x.type, x.id)}>${x.name}</option>)}
        </optgroup>
      ))}
    </>
  )
  return (
    <Row>
      <select value={varKey(v.varType, v.varId)} onChange={(e) => onChange({ ...v, ...parse(e.target.value) })}>{options}</select>
      <OpSelect value={v.op} ops={ops} onChange={(op) => onChange({ ...v, op })} />
      <select value={v.rhsVar ? 'var' : 'value'} onChange={(e) => onChange(e.target.value === 'var'
        ? { ...v, value: undefined, rhsVar: { varType: v.varType, varId: v.varId } }
        : { ...v, rhsVar: undefined, value: { value: '0', prec: 0 } })}>
        <option value="value">value</option>
        <option value="var">variable</option>
      </select>
      {v.rhsVar
        ? <select value={varKey(v.rhsVar.varType, v.rhsVar.varId)} onChange={(e) => onChange({ ...v, rhsVar: parse(e.target.value) })}>{options}</select>
        : <input type="number" value={Number(v.value?.value ?? 0)} onChange={(e) => onChange({ ...v, value: { value: String(Math.trunc(Number(e.target.value) || 0)), prec: 0 } })} />}
    </Row>
  )
}

function DurationField({ seconds, onChange }: { seconds: number; onChange: (s: number) => void }) {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60
  const set = (nh: number, nm: number, ns: number) => onChange(Math.max(0, nh) * 3600 + Math.max(0, nm) * 60 + Math.max(0, ns))
  return (
    <span className="duration">
      <label className="inline"><input type="number" min={0} value={h} onChange={(e) => set(Number(e.target.value), m, s)} />h</label>
      <label className="inline"><input type="number" min={0} max={59} value={m} onChange={(e) => set(h, Number(e.target.value), s)} />m</label>
      <label className="inline"><input type="number" min={0} max={59} value={s} onChange={(e) => set(h, m, Number(e.target.value))} />s</label>
    </span>
  )
}

const toHms = (secs: number) => [Math.floor(secs / 3600) % 24, Math.floor((secs % 3600) / 60), secs % 60].map((n) => String(n).padStart(2, '0')).join(':')
const fromHms = (s: string) => { const [h, m, sec] = s.split(':').map(Number); return (h || 0) * 3600 + (m || 0) * 60 + (sec || 0) }

function TimeField({ value, allowDayOffset, onChange }: { value: PTime; allowDayOffset: boolean; onChange: (t: PTime) => void }) {
  if (value.kind === 'raw' || value.kind === 'lastRun')
    return <span className="muted small">(a date or last-run time: not editable here yet)</span>
  const secs = value.seconds ?? 0
  return (
    <>
      <select value={value.kind} onChange={(e) => onChange(e.target.value === 'time' ? { kind: 'time', seconds: 18 * 3600 } : { kind: e.target.value as 'sunrise' | 'sunset', seconds: 0 })}>
        <option value="time">Time</option>
        <option value="sunrise">Sunrise</option>
        <option value="sunset">Sunset</option>
      </select>
      {value.kind === 'time' ? (
        <>
          <input type="time" step={1} value={toHms(secs)} onChange={(e) => onChange({ ...value, seconds: fromHms(e.target.value) })} />
          {allowDayOffset && (
            <label className="check"><input type="checkbox" checked={!!value.dayOffset} onChange={(e) => onChange({ ...value, dayOffset: e.target.checked ? 1 : undefined })} /> next day</label>
          )}
        </>
      ) : (
        <>
          <select value={secs < 0 ? '-' : '+'} onChange={(e) => onChange({ ...value, seconds: (e.target.value === '-' ? -1 : 1) * Math.abs(secs) })}>
            <option value="-">minus</option>
            <option value="+">plus</option>
          </select>
          <DurationField seconds={Math.abs(secs)} onChange={(s) => onChange({ ...value, seconds: (secs < 0 ? -1 : 1) * s })} />
        </>
      )}
    </>
  )
}

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

function ScheduleForm({ value: c, onChange }: { value: Extract<PCondition, { type: 'schedule' }>; onChange: (c: PCondition) => void }) {
  const mode = c.at ? 'at' : c.to ? 'fromTo' : 'fromFor'
  const start = c.at ?? c.from ?? { kind: 'time', seconds: 18 * 3600 }
  const days = c.days?.length ? c.days : [...DAY_KEYS]
  const base = { conj: c.conj, type: 'schedule' as const, days: c.days }
  if (c.raw) return <p className="muted small">This schedule uses options that can't be edited here yet. You can move or delete it.</p>
  return (
    <div className="ed-stack">
      <Row>
        <select value={mode} onChange={(e) => {
          const m = e.target.value
          onChange(m === 'at' ? { ...base, at: start }
            : m === 'fromTo' ? { ...base, from: start, to: { kind: 'time', seconds: ((start.kind === 'time' ? start.seconds ?? 0 : 0) + 3600) % 86400 } }
            : { ...base, from: start, for: 3600 })
        }}>
          <option value="at">Time is</option>
          <option value="fromTo">From … to …</option>
          <option value="fromFor">From … for …</option>
        </select>
        {mode === 'at'
          ? <TimeField value={start} allowDayOffset={false} onChange={(at) => onChange({ ...c, at })} />
          : <><span>From</span><TimeField value={start} allowDayOffset={false} onChange={(from) => onChange({ ...c, from })} /></>}
      </Row>
      {mode === 'fromTo' && (
        <Row><span>To</span><TimeField value={c.to!} allowDayOffset onChange={(to) => onChange({ ...c, to })} /></Row>
      )}
      {mode === 'fromFor' && (
        <Row><span>For</span><DurationField seconds={c.for ?? 3600} onChange={(f) => onChange({ ...c, for: f })} /></Row>
      )}
      <Row>
        <span>On</span>
        {DAY_KEYS.map((d) => (
          <label key={d} className="check day">
            <input type="checkbox" checked={days.includes(d)} onChange={(e) => {
              const next = e.target.checked ? [...days, d] : days.filter((x) => x !== d)
              if (next.length === 0) return
              onChange({ ...c, days: next.length === 7 ? undefined : next })
            }} />
            {d[0].toUpperCase() + d.slice(1)}
          </label>
        ))}
      </Row>
    </div>
  )
}

// ---------------------------------------------------------------- small controls

function Tools({ onUp, onDown, onDelete }: { onUp?: () => void; onDown?: () => void; onDelete: () => void }) {
  const stop = (fn?: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn?.() }
  return (
    <span className="ed-tools">
      <button title="Move up" disabled={!onUp} onClick={stop(onUp)}>↑</button>
      <button title="Move down" disabled={!onDown} onClick={stop(onDown)}>↓</button>
      <button title="Delete" className="danger" onClick={stop(onDelete)}>✕</button>
    </span>
  )
}

function AddMenu({ label, options, onPick }: { label: string; options: [string, string][]; onPick: (key: string) => void }) {
  return (
    <select className="add-menu" value="" onChange={(e) => { if (e.target.value) onPick(e.target.value) }}>
      <option value="">{label}</option>
      {options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  )
}
