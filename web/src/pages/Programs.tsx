import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { hashParam, useDebounced, useIsyEvents, useLoader } from '../hooks'
import { Chevron, ConfirmDialog, LoadState, PageHeader, useAction } from '../components/ui'
import { ProgramView, type Lookup } from '../components/ProgramView'
import { ProgramEditor, type EditorRefs } from '../components/ProgramEditor'
import type { IsyProgram, ProgramDefinition } from '../types'

/** Status (REST) and definition (GetAllD2D) of one program, joined on the hex id. */
interface Entry {
  id: string
  name: string
  parentId?: string | null
  isFolder: boolean
  def?: ProgramDefinition
  status?: IsyProgram
}

const loadLookupData = () => Promise.all([api.nodes(), api.variables(), api.networkResources()])

export default function ProgramsPage() {
  const status = useLoader(api.programs)
  const defs = useLoader(api.programDefinitions)
  const refs = useLoader(loadLookupData)
  // deep links: #/programs?select=<hex id>&view=summary&edit=1
  const [view, setView] = useState<'details' | 'summary'>(() => (hashParam('view') === 'summary' ? 'summary' : 'details'))
  const [selected, setSelected] = useState<string | undefined>(() => hashParam('select'))
  const editOnLoad = useRef(hashParam('edit') === '1')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState('')
  // editing: an existing program id, or a new program/folder draft
  const [editing, setEditing] = useState<{ def: ProgramDefinition; isNew: boolean; isCopy?: boolean } | null>(null)
  const reloadStatus = useDebounced(status.reload, 500)
  const reloadDefs = useDebounced(defs.reload, 500)

  useIsyEvents((e) => {
    if (e.kind === 'program') reloadStatus()
    if (e.kind === 'programsChanged') {
      reloadDefs()
      reloadStatus()
    }
  })

  const entries = useMemo(() => {
    const map = new Map<string, Entry>()
    defs.data?.programs.forEach((d) => map.set(d.id, { id: d.id, name: d.name, parentId: d.parentId, isFolder: d.isFolder, def: d }))
    status.data?.forEach((s) => {
      const e = map.get(s.id)
      if (e) e.status = s
      else map.set(s.id, { id: s.id, name: s.name, parentId: s.parentId, isFolder: s.isFolder, status: s })
    })
    return map
  }, [defs.data, status.data])

  const children = useMemo(() => {
    const m = new Map<string, Entry[]>()
    entries.forEach((e) => {
      const parent = e.parentId ?? ''
      if (!m.has(parent)) m.set(parent, [])
      m.get(parent)!.push(e)
    })
    m.forEach((l) => l.sort((a, b) => Number(b.isFolder) - Number(a.isFolder) || a.name.localeCompare(b.name)))
    return m
  }, [entries])

  const lookup = useMemo<Lookup>(() => {
    const [nodes, vars, resources] = refs.data ?? [undefined, [], []]
    const nodeMap = new Map<string, { name: string; isScene: boolean }>()
    nodes?.nodes.forEach((n) => nodeMap.set(n.address, { name: n.name, isScene: false }))
    nodes?.scenes.forEach((s) => nodeMap.set(s.address, { name: s.name, isScene: true }))
    // the controller itself is addressed by its uuid in "Query all" style commands
    const varMap = new Map(vars.map((v) => [`${v.type}:${v.id}`, v.name]))
    const resMap = new Map(resources.map((r) => [r.id, r.name]))
    return {
      node: (a) => nodeMap.get(a),
      variable: (t, id) => varMap.get(`${t}:${id}`),
      program: (id) => entries.get(id)?.name,
      resource: (id) => resMap.get(id),
    }
  }, [refs.data, entries])

  const editorRefs = useMemo<EditorRefs>(() => {
    const [nodes, vars, resources] = refs.data ?? [undefined, [], []]
    return {
      nodes: nodes?.nodes ?? [],
      scenes: nodes?.scenes ?? [],
      variables: vars,
      resources,
      programs: [...entries.values()].map((e) => ({ id: e.id, name: e.name, isFolder: e.isFolder })),
    }
  }, [refs.data, entries])

  useEffect(() => {
    const def = selected ? defs.data?.programs.find((p) => p.id === selected) : undefined
    if (editOnLoad.current && def && refs.data) {
      editOnLoad.current = false
      setEditing({ def, isNew: false })
    }
  }, [defs.data, refs.data, selected])

  const startNew = (isFolder: boolean) => {
    const sel = selected ? entries.get(selected) : undefined
    const parentId = sel ? (sel.isFolder ? sel.id : sel.parentId ?? '0001') : '0001'
    setView('details')
    setEditing({
      isNew: true,
      def: { id: '', name: isFolder ? 'New Folder' : 'New Program', parentId, isFolder, if: [], then: [], else: [], comment: '' },
    })
  }

  /** Duplicate a program as a new, disabled program in the same folder. Items keep their stored XML. */
  const startCopy = (def: ProgramDefinition) => {
    const copy = structuredClone(def)
    copy.id = ''
    delete copy.decId
    copy.name = `${def.name} (copy)`
    setEditing({ def: copy, isNew: true, isCopy: true })
  }

  const afterSave = (id: string) => {
    setEditing(null)
    setSelected(id)
    void defs.reload()
    void status.reload()
  }

  const firstError = status.error ?? defs.error
  if (!status.data && !defs.data)
    return <><PageHeader title="Programs" /><LoadState loading={status.loading || defs.loading} error={firstError} onRetry={() => { void status.reload(); void defs.reload() }} /></>

  const toggle = (id: string) =>
    setCollapsed((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const q = query.toLowerCase()
  const filtered = q ? [...entries.values()].filter((e) => !e.isFolder && e.name.toLowerCase().includes(q)) : null
  const current = selected ? entries.get(selected) : undefined

  return (
    <>
      <PageHeader title="Programs">
        <input className="search" type="search" placeholder="Search programs" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="segmented">
          <button className={view === 'details' ? 'active' : ''} onClick={() => setView('details')}>Details</button>
          <button className={view === 'summary' ? 'active' : ''} onClick={() => setView('summary')}>Summary</button>
        </div>
        <button className="btn" onClick={() => { void status.reload(); void defs.reload(); void refs.reload() }}>Refresh</button>
        <button className="btn" disabled={!defs.data || !!editing} onClick={() => startNew(true)}>New folder</button>
        <button className="btn btn-primary" disabled={!defs.data || !!editing} onClick={() => startNew(false)}>New program</button>
      </PageHeader>

      {defs.error && <div className="notice error">Couldn't load program logic: {defs.error}</div>}
      {defs.data && defs.data.parseErrors.length > 0 && (
        <div className="notice error">{defs.data.parseErrors.length} program(s) couldn't be read and are hidden.</div>
      )}

      {view === 'details' ? (
        <div className="split split-programs">
          <div className="tree card">
            {filtered
              ? filtered.map((e) => <ProgramTreeRow key={e.id} entry={e} depth={0} selected={selected === e.id} onSelect={setSelected} />)
              : <TreeLevel parent="" depth={0} children_={children} collapsed={collapsed} toggle={toggle} selected={selected} onSelect={setSelected} />}
            {filtered?.length === 0 && <div className="empty">No programs match.</div>}
          </div>
          <section className="card program-detail">
            {editing && defs.data?.key ? (
              <div className="details-body">
                <h2 className="editor-title">
                  {editing.isCopy ? 'Copy of program' : editing.isNew ? (editing.def.isFolder ? 'New folder' : 'New program') : `Editing '${editing.def.name}'`}
                </h2>
                {editing.isCopy && (
                  <p className="notice info">The copy starts disabled so it doesn't run alongside the original. Enable it when your changes are ready.</p>
                )}
                <ProgramEditor
                  key={editing.def.id || 'new'}
                  initial={editing.def}
                  isNew={editing.isNew}
                  enabled={editing.isCopy ? false : editing.isNew ? true : entries.get(editing.def.id)?.status?.enabled ?? true}
                  runAtStartup={editing.isNew ? false : entries.get(editing.def.id)?.status?.runAtStartup ?? false}
                  programKey={defs.data.key}
                  refs={editorRefs}
                  lookup={lookup}
                  onCancel={() => setEditing(null)}
                  onSaved={afterSave}
                />
              </div>
            ) : current ? (
              <ProgramDetail entry={current} lookup={lookup} programKey={defs.data?.key}
                             hasChildren={(children.get(current.id) ?? []).length > 0}
                             onEdit={() => current.def && setEditing({ def: current.def, isNew: false })}
                             onCopy={() => current.def && startCopy(current.def)}
                             onDeleted={() => { setSelected(undefined); void defs.reload(); void status.reload() }} />
            ) : (
              <div className="empty">Select a program to see its If / Then / Else, or create a new one.</div>
            )}
          </section>
        </div>
      ) : (
        <SummaryTable entries={entries} children_={children} collapsed={collapsed} toggle={toggle} filtered={filtered}
                      onOpen={(id) => { setSelected(id); setView('details') }} />
      )}
    </>
  )
}

// ---------------------------------------------------------------- details view

function TreeLevel(props: {
  parent: string
  depth: number
  children_: Map<string, Entry[]>
  collapsed: Set<string>
  toggle: (id: string) => void
  selected?: string
  onSelect: (id: string) => void
}) {
  return (
    <>
      {(props.children_.get(props.parent) ?? []).map((e) => (
        <div key={e.id}>
          <ProgramTreeRow entry={e} depth={props.depth} selected={props.selected === e.id} onSelect={props.onSelect}
                          collapsed={props.collapsed.has(e.id)} onToggle={() => props.toggle(e.id)} />
          {e.isFolder && !props.collapsed.has(e.id) && <TreeLevel {...props} parent={e.id} depth={props.depth + 1} />}
        </div>
      ))}
    </>
  )
}

function ProgramTreeRow({ entry: e, depth, selected, onSelect, collapsed, onToggle }: {
  entry: Entry
  depth: number
  selected: boolean
  onSelect: (id: string) => void
  collapsed?: boolean
  onToggle?: () => void
}) {
  const s = e.status
  const running = s?.running && s.running !== 'idle'
  return (
    <div className={`row ${e.isFolder ? 'folder-row' : ''} ${selected ? 'selected' : ''}`} style={{ paddingLeft: 12 + depth * 18 }}
         onClick={() => onSelect(e.id)}>
      {e.isFolder
        ? <span onClick={(ev) => { ev.stopPropagation(); onToggle?.() }}><Chevron open={!collapsed} /></span>
        : <span className={`pgm-dot ${!s ? 'missing' : running ? 'running' : s.status ? 'true' : 'false'}`}
                title={!s ? 'Not loaded on the controller' : running ? 'Running' : s.status ? 'Last evaluated True' : 'Last evaluated False'} />}
      <span className={`row-name ${s && !s.enabled ? 'muted' : ''}`}>{e.name}</span>
      {!s && <span className="badge badge-error">Not loaded</span>}
      {s && !e.isFolder && !s.enabled && <span className="badge">Disabled</span>}
    </div>
  )
}

function ProgramDetail({ entry: e, lookup, programKey, hasChildren, onEdit, onCopy, onDeleted }: {
  entry: Entry
  lookup: Lookup
  programKey?: string
  hasChildren: boolean
  onEdit: () => void
  onCopy: () => void
  onDeleted: () => void
}) {
  const { busy, run } = useAction()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const isRoot = e.id === '0001'
  const s = e.status
  const cmd = (c: string, msg: string) => run(() => api.programCommand(e.id, c), msg)
  const running = s?.running && s.running !== 'idle'

  return (
    <div className="details-body">
      <div className="program-head">
        <div>
          <h2>{e.name}</h2>
          <div className="muted small">
            {e.isFolder ? 'Folder' : 'Program'} <span className="mono">{e.id}</span>
            {s?.runAtStartup && ' · Runs at startup'}
          </div>
        </div>
        <div className="program-head-actions">
          {!isRoot && e.def && <button className="btn" onClick={onEdit}>Edit</button>}
          {!e.isFolder && e.def && <button className="btn" onClick={onCopy} title="Duplicate this program to make a variation">Copy</button>}
          {!isRoot && e.def && (
            <button className="btn btn-danger" disabled={busy || hasChildren} title={hasChildren ? 'Empty the folder first' : undefined}
                    onClick={() => setConfirmDelete(true)}>Delete</button>
          )}
        </div>
      </div>
      {s && (
        <div className="program-badges">
            <span className={`badge ${s.status ? 'badge-true' : 'badge-false'}`}>{s.status ? 'True' : 'False'}</span>
            {!e.isFolder && <span className={`badge ${running ? 'badge-running' : ''}`}>{running ? cap(s.running!) : 'Idle'}</span>}
            {!e.isFolder && !s.enabled && <span className="badge">Disabled</span>}
        </div>
      )}
      {confirmDelete && programKey && (
        <ConfirmDialog
          title={`Delete ${e.isFolder ? 'folder' : 'program'} '${e.name}'?`}
          confirmLabel="Delete"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            setConfirmDelete(false)
            if (await run(() => api.deleteProgram(e.id, programKey), `Deleted '${e.name}'`)) onDeleted()
          }}
        >
          This removes it from the controller. A backup of all programs is saved on the server first.
        </ConfirmDialog>
      )}

      {!s && (
        <div className="notice error">
          This program is stored on the controller but isn't loaded, so it never runs. This usually happens when it refers to a device that
          was removed.
        </div>
      )}

      {s && !e.isFolder && (
        <>
          <dl className="kv compact">
            <dt>Last run</dt><dd>{s.lastRunTime ?? '—'}</dd>
            <dt>Last finished</dt><dd>{s.lastFinishTime ?? '—'}</dd>
            <dt>Next scheduled</dt><dd>{s.nextScheduledRunTime ?? '—'}</dd>
          </dl>
          <div className="button-row">
            <button className="btn" disabled={busy} onClick={() => cmd('run', `Ran If of ${e.name}`)}>Run If</button>
            <button className="btn" disabled={busy} onClick={() => cmd('runThen', `Ran Then of ${e.name}`)}>Run Then</button>
            <button className="btn" disabled={busy} onClick={() => cmd('runElse', `Ran Else of ${e.name}`)}>Run Else</button>
            <button className="btn" disabled={busy || !running} onClick={() => cmd('stop', `Stopped ${e.name}`)}>Stop</button>
            <button className="btn" disabled={busy} onClick={() => cmd(s.enabled ? 'disable' : 'enable', `${e.name} ${s.enabled ? 'disabled' : 'enabled'}`)}>
              {s.enabled ? 'Disable' : 'Enable'}
            </button>
          </div>
        </>
      )}

      {e.def ? (
        <ProgramView ifs={e.def.if} thens={e.def.then} elses={e.def.else} isFolder={e.isFolder} lookup={lookup} />
      ) : (
        <p className="muted">Program logic isn't available.</p>
      )}

      {e.def?.comment && (
        <>
          <h3>Comment</h3>
          <p className="pgm-comment">{e.def.comment}</p>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- summary view

function SummaryTable({ entries, children_, collapsed, toggle, filtered, onOpen }: {
  entries: Map<string, Entry>
  children_: Map<string, Entry[]>
  collapsed: Set<string>
  toggle: (id: string) => void
  filtered: Entry[] | null
  onOpen: (id: string) => void
}) {
  const render = (parent: string, depth: number): React.ReactNode =>
    (children_.get(parent) ?? []).map((e) => (
      <SummaryGroup key={e.id}>
        <SummaryRow entry={e} depth={depth} collapsed={collapsed.has(e.id)} onToggle={() => toggle(e.id)} onOpen={onOpen} />
        {e.isFolder && !collapsed.has(e.id) && render(e.id, depth + 1)}
      </SummaryGroup>
    ))
  return (
    <div className="card table-card">
      <table className="table">
        <thead>
          <tr>
            <th>Name</th><th>Condition</th><th>Activity</th><th>Enabled</th><th>Last run</th><th>Next run</th><th className="right">Run</th>
          </tr>
        </thead>
        <tbody>{filtered ? filtered.map((e) => <SummaryRow key={e.id} entry={e} depth={0} onOpen={onOpen} />) : render('', 0)}</tbody>
      </table>
      {entries.size === 0 && <div className="empty">No programs.</div>}
    </div>
  )
}

const SummaryGroup = ({ children }: { children: React.ReactNode }) => <>{children}</>

function SummaryRow({ entry: e, depth, collapsed, onToggle, onOpen }: {
  entry: Entry
  depth: number
  collapsed?: boolean
  onToggle?: () => void
  onOpen: (id: string) => void
}) {
  const { busy, run } = useAction()
  const p = e.status
  const cmd = (c: string, msg: string) => run(() => api.programCommand(e.id, c), msg)
  const running = p?.running && p.running !== 'idle'

  return (
    <tr className={e.isFolder ? 'folder-tr' : ''}>
      <td>
        <span className="cell-name" style={{ paddingLeft: depth * 18 }}>
          {e.isFolder ? <span onClick={onToggle} className="clickable"><Chevron open={!collapsed} /></span> : <span className="chevron-space" />}
          <a className={`link ${e.isFolder ? 'strong' : ''}`} onClick={() => onOpen(e.id)}>{e.name}</a>
          <span className="muted small mono">{e.id}</span>
        </span>
      </td>
      <td>{p ? <span className={`badge ${p.status ? 'badge-true' : 'badge-false'}`}>{p.status ? 'True' : 'False'}</span> : <span className="badge badge-error">Not loaded</span>}</td>
      <td>{e.isFolder || !p ? '' : <span className={running ? 'running' : 'muted'}>{running ? cap(p.running!) : 'Idle'}</span>}</td>
      <td>
        {!e.isFolder && p && (
          <label className="switch small" title={p.enabled ? 'Disable' : 'Enable'}>
            <input type="checkbox" checked={p.enabled} disabled={busy}
                   onChange={(ev) => cmd(ev.target.checked ? 'enable' : 'disable', `${e.name} ${ev.target.checked ? 'enabled' : 'disabled'}`)} />
            <span />
          </label>
        )}
      </td>
      <td className="muted small nowrap">{p?.lastRunTime ?? ''}</td>
      <td className="muted small nowrap">{p?.nextScheduledRunTime ?? ''}</td>
      <td className="right nowrap">
        {!e.isFolder && p && (
          <div className="button-group">
            <button className="btn btn-sm" disabled={busy} title="Evaluate the If, then run Then or Else" onClick={() => cmd('run', `Ran ${e.name}`)}>If</button>
            <button className="btn btn-sm" disabled={busy} title="Run the Then actions" onClick={() => cmd('runThen', `Ran Then of ${e.name}`)}>Then</button>
            <button className="btn btn-sm" disabled={busy} title="Run the Else actions" onClick={() => cmd('runElse', `Ran Else of ${e.name}`)}>Else</button>
            <button className="btn btn-sm" disabled={busy || !running} title="Stop" onClick={() => cmd('stop', `Stopped ${e.name}`)}>Stop</button>
          </div>
        )}
      </td>
    </tr>
  )
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
