import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { hashParam, useDebounced, useIsyEvents, useLoader } from '../hooks'
import { Chevron, LoadState, PageHeader, PromptDialog, useAction } from '../components/ui'
import { AddDeviceDialog } from '../components/AddDevice'
import { DeviceSettings, FolderSelect, RenameButton, SceneEditor, SceneHeaderActions } from '../components/DeviceEditors'
import type { IsyFolder, IsyNode, IsyScene, NodesResponse } from '../types'

type Item =
  | { type: 'folder'; key: string; folder: IsyFolder }
  | { type: 'node'; key: string; node: IsyNode }
  | { type: 'scene'; key: string; scene: IsyScene }

const PROPERTY_LABELS: Record<string, string> = {
  ST: 'Status',
  OL: 'On level',
  RR: 'Ramp rate',
  ERR: 'Comm. error',
  BATLVL: 'Battery',
  CLITEMP: 'Temperature',
}

/** Brightness 0–100 from a node's ST property. */
export function levelPct(node: IsyNode): number {
  const st = node.properties.ST
  if (!st || st.value === '' || st.value === ' ') return 0
  const v = Number(st.value)
  if (Number.isNaN(v)) return 0
  if (st.uom === '100') return Math.round((v / 255) * 100)
  if (st.uom === '51') return Math.round(v)
  return v > 0 ? 100 : 0
}

const isOn = (n: IsyNode) => levelPct(n) > 0

export default function DevicesPage() {
  const { data, setData, error, loading, reload } = useLoader(api.nodes)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  // deep links: #/devices?select=n:<address>|s:<scene>&expand=all
  const [selected, setSelected] = useState<string | undefined>(() => hashParam('select'))
  const expandAll = useRef(hashParam('expand') === 'all')
  useEffect(() => {
    if (data && expandAll.current) {
      expandAll.current = false
      setExpanded(new Set(data.folders.map((f) => f.address)))
    }
  }, [data])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'devices' | 'scenes' | 'problems'>('all')
  const reloadSoon = useDebounced(reload, 800)
  const [newScene, setNewScene] = useState(false)
  const [addDevice, setAddDevice] = useState(false)
  const sceneAction = useAction()
  const createScene = async (name: string) => {
    let address: string | undefined
    await sceneAction.run(async () => { address = (await api.createScene(name)).address }, `Scene '${name}' created`)
    return address
  }

  useIsyEvents((e) => {
    if (e.kind === 'property') {
      setData((d) => d && patchNode(d, e.node, (n) => ({
        ...n,
        properties: { ...n.properties, [e.property]: { id: e.property, value: e.value, formatted: e.formatted, uom: e.uom } },
        error: e.property === 'ERR' ? e.value !== '0' : n.error,
      })))
    } else if (e.kind === 'nodeError') {
      setData((d) => d && patchNode(d, e.node, (n) => ({ ...n, error: e.error })))
    } else if (e.kind === 'structure') {
      reloadSoon()
    }
  })

  const model = useMemo(() => (data ? buildModel(data) : undefined), [data])

  if (!data || !model) return <><PageHeader title="Devices & Scenes" /><LoadState loading={loading} error={error} onRetry={reload} /></>

  const toggle = (key: string) =>
    setExpanded((s) => {
      const next = new Set(s)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const matches = (item: Item): boolean => {
    if (item.type === 'folder') return false
    if (filter === 'devices' && item.type !== 'node') return false
    if (filter === 'scenes' && item.type !== 'scene') return false
    if (filter === 'problems' && !(item.type === 'node' && (item.node.error || !item.node.enabled))) return false
    if (!query) return true
    const q = query.toLowerCase()
    const name = item.type === 'node' ? item.node.name : item.scene.name
    const addr = item.type === 'node' ? item.node.address : item.scene.address
    return name.toLowerCase().includes(q) || addr.toLowerCase().includes(q)
  }
  const flat = query !== '' || filter !== 'all'
  const problems = data.nodes.filter((n) => n.error).length

  const selectedItem = selected ? model.byKey.get(selected) : undefined

  return (
    <>
      <PageHeader title="Devices & Scenes">
        <input className="search" type="search" placeholder="Search name or address" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="segmented">
          {(['all', 'devices', 'scenes', 'problems'] as const).map((f) => (
            <button key={f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>
              {f === 'problems' ? `Problems${problems ? ` (${problems})` : ''}` : f[0].toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
        <button className="btn" onClick={() => setExpanded(new Set(data.folders.map((f) => f.address)))}>Expand all</button>
        <button className="btn" onClick={() => setExpanded(new Set())}>Collapse</button>
        <button className="btn" onClick={() => setNewScene(true)}>New scene</button>
        <button className="btn btn-primary" onClick={() => setAddDevice(true)}>Add device</button>
      </PageHeader>
      {addDevice && <AddDeviceDialog onClose={() => setAddDevice(false)} onAdded={reloadSoon} />}
      {newScene && (
        <PromptDialog title="New scene" label="Scene name" confirmLabel="Create" onCancel={() => setNewScene(false)}
                      onConfirm={async (name) => {
                        setNewScene(false)
                        const created = await createScene(name)
                        if (created) { setSelected(`s:${created}`); reloadSoon() }
                      }} />
      )}

      <div className="split">
        <div className="tree card">
          {flat ? (
            [...model.byKey.values()].filter(matches).map((item) => (
              <Row key={item.key} item={item} depth={0} model={model} path={model.pathOf(item)}
                   selected={selected === item.key} onSelect={setSelected} />
            ))
          ) : (
            <TreeLevel parent="" depth={0} model={model} expanded={expanded} toggle={toggle} selected={selected} onSelect={setSelected} />
          )}
          {flat && ![...model.byKey.values()].some(matches) && <div className="empty">Nothing matches.</div>}
        </div>

        <aside className="details card">
          {selectedItem
            ? <Details item={selectedItem} model={model} folders={data.folders} reload={reloadSoon} onDeleted={() => { setSelected(undefined); reloadSoon() }} />
            : <div className="empty">Select a device or scene to see its details.</div>}
        </aside>
      </div>
    </>
  )
}

// ---------------------------------------------------------------- tree

interface Model {
  children: Map<string, Item[]>
  byKey: Map<string, Item>
  nodes: Map<string, IsyNode>
  scenesOf: (address: string) => IsyScene[]
  pathOf: (item: Item) => string
}

function buildModel(d: NodesResponse): Model {
  const folders = new Map(d.folders.map((f) => [f.address, f]))
  const nodes = new Map(d.nodes.map((n) => [n.address, n]))
  const children = new Map<string, Item[]>()
  const byKey = new Map<string, Item>()

  // A node's parent may be another node (e.g. keypad buttons); file it in that node's folder.
  const folderOf = (parent?: string): string => {
    for (let p = parent, guard = 0; p && guard < 10; guard++) {
      if (folders.has(p)) return p
      p = nodes.get(p)?.parent
    }
    return ''
  }
  const add = (parent: string, item: Item) => {
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent)!.push(item)
    byKey.set(item.key, item)
  }

  d.folders.forEach((f) => add(folderOf(f.parent), { type: 'folder', key: `f:${f.address}`, folder: f }))
  d.scenes.forEach((s) => add(folderOf(s.parent), { type: 'scene', key: `s:${s.address}`, scene: s }))
  d.nodes.forEach((n) => add(folderOf(n.parent), { type: 'node', key: `n:${n.address}`, node: n }))

  const order = { folder: 0, scene: 1, node: 2 }
  const name = (i: Item) => (i.type === 'folder' ? i.folder.name : i.type === 'scene' ? i.scene.name : i.node.name)
  children.forEach((list) => list.sort((a, b) => order[a.type] - order[b.type] || name(a).localeCompare(name(b))))

  return {
    children,
    byKey,
    nodes,
    scenesOf: (address) => d.scenes.filter((s) => s.members.some((m) => m.address === address)),
    pathOf: (item) => {
      const parent = item.type === 'folder' ? item.folder.parent : item.type === 'scene' ? item.scene.parent : item.node.parent
      const parts: string[] = []
      for (let p = folderOf(parent), guard = 0; p && guard < 10; guard++) {
        const f = folders.get(p)!
        parts.unshift(f.name)
        p = folderOf(f.parent)
      }
      return parts.join(' / ')
    },
  }
}

function patchNode(d: NodesResponse, address: string, fn: (n: IsyNode) => IsyNode): NodesResponse {
  const i = d.nodes.findIndex((n) => n.address === address)
  if (i < 0) return d
  const nodes = d.nodes.slice()
  nodes[i] = fn(nodes[i])
  return { ...d, nodes }
}

function TreeLevel(props: {
  parent: string
  depth: number
  model: Model
  expanded: Set<string>
  toggle: (key: string) => void
  selected?: string
  onSelect: (key: string) => void
}) {
  const items = props.model.children.get(props.parent) ?? []
  return (
    <>
      {items.map((item) =>
        item.type === 'folder' ? (
          <div key={item.key}>
            <div className="row folder-row" style={{ paddingLeft: 12 + props.depth * 18 }} onClick={() => props.toggle(item.folder.address)}>
              <Chevron open={props.expanded.has(item.folder.address)} />
              <FolderIcon />
              <span className="row-name">{item.folder.name}</span>
              <span className="muted small">{countDeep(props.model, item.folder.address)}</span>
            </div>
            {props.expanded.has(item.folder.address) && <TreeLevel {...props} parent={item.folder.address} depth={props.depth + 1} />}
          </div>
        ) : (
          <Row key={item.key} item={item} depth={props.depth} model={props.model} selected={props.selected === item.key} onSelect={props.onSelect} />
        ),
      )}
    </>
  )
}

function countDeep(model: Model, folder: string): number {
  return (model.children.get(folder) ?? []).reduce((sum, i) => sum + (i.type === 'folder' ? countDeep(model, i.folder.address) : 1), 0)
}

function Row(props: { item: Item; depth: number; model: Model; path?: string; selected: boolean; onSelect: (key: string) => void }) {
  const { item } = props
  return (
    <div className={`row ${props.selected ? 'selected' : ''}`} style={{ paddingLeft: 30 + props.depth * 18 }} onClick={() => props.onSelect(item.key)}>
      {item.type === 'node' ? <NodeRow node={item.node} path={props.path} /> : item.type === 'scene' ? <SceneRow scene={item.scene} model={props.model} path={props.path} /> : null}
    </div>
  )
}

function NodeRow({ node, path }: { node: IsyNode; path?: string }) {
  const pct = levelPct(node)
  return (
    <>
      <span className={`bulb ${pct > 0 ? 'on' : ''}`} style={{ '--level': pct / 100 } as React.CSSProperties} />
      <span className="row-main">
        <span className="row-name">{node.name}</span>
        <span className="muted small mono">{path ? `${path} · ` : ''}{node.address}</span>
      </span>
      {node.error && <span className="badge badge-error">No response</span>}
      {!node.enabled && <span className="badge">Disabled</span>}
      <span className="status-text">{node.properties.ST?.formatted ?? '—'}</span>
      <span className="controls" onClick={(e) => e.stopPropagation()}>
        <NodeControls node={node} />
      </span>
    </>
  )
}

function SceneRow({ scene, model, path }: { scene: IsyScene; model: Model; path?: string }) {
  const members = scene.members.map((m) => model.nodes.get(m.address)).filter((n): n is IsyNode => !!n)
  const on = members.filter(isOn).length
  const { busy, run } = useAction()
  return (
    <>
      <SceneIcon on={on > 0} />
      <span className="row-main">
        <span className="row-name">{scene.name}</span>
        <span className="muted small">{path ? `${path} · ` : ''}Scene · {scene.members.length} members</span>
      </span>
      <span className="status-text">{members.length ? `${on}/${members.length} on` : '—'}</span>
      <span className="controls" onClick={(e) => e.stopPropagation()}>
        <button className="btn btn-sm" disabled={busy} onClick={() => run(() => api.nodeCommand(scene.address, 'DOF'))}>Off</button>
        <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => run(() => api.nodeCommand(scene.address, 'DON'))}>On</button>
      </span>
    </>
  )
}

function NodeControls({ node }: { node: IsyNode }) {
  const { busy, run } = useAction()
  const [dragging, setDragging] = useState<number>()
  const pct = levelPct(node)

  if (node.kind === 'readonly') return null

  if (node.kind === 'relay')
    return (
      <label className="switch" title={isOn(node) ? 'Turn off' : 'Turn on'}>
        <input type="checkbox" checked={isOn(node)} disabled={busy}
               onChange={(e) => run(() => api.nodeCommand(node.address, e.target.checked ? 'DON' : 'DOF'))} />
        <span />
      </label>
    )

  const commit = (value: number) => {
    // Only send when the user actually moved the slider (focus/Tab keys also fire keyup).
    if (dragging === undefined) return
    setDragging(undefined)
    if (value === pct) return
    void run(() => (value === 0 ? api.nodeCommand(node.address, 'DOF') : api.nodeCommand(node.address, 'DON', Math.round((value / 100) * 255))))
  }
  return (
    <>
      <button className="btn btn-sm" disabled={busy} onClick={() => run(() => api.nodeCommand(node.address, 'DOF'))}>Off</button>
      <input type="range" className="level" min={0} max={100} step={1} value={dragging ?? pct} disabled={busy}
             onChange={(e) => setDragging(Number(e.target.value))}
             onPointerUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
             onKeyUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
             aria-label={`${node.name} level`} />
      <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => run(() => api.nodeCommand(node.address, 'DON'))}>On</button>
    </>
  )
}

// ---------------------------------------------------------------- details panel

function Details({ item, model, folders, reload, onDeleted }: {
  item: Item
  model: Model
  folders: IsyFolder[]
  reload: () => void
  onDeleted: () => void
}) {
  const { busy, run } = useAction()
  if (item.type === 'folder') return null

  const address = item.type === 'node' ? item.node.address : item.scene.address
  const cmd = (c: string, label: string) => run(() => api.nodeCommand(address, c), label)
  const commandButtons = (
    <div className="button-row">
      <button className="btn" disabled={busy} onClick={() => cmd('DON', 'On sent')}>On</button>
      <button className="btn" disabled={busy} onClick={() => cmd('DOF', 'Off sent')}>Off</button>
      <button className="btn" disabled={busy} onClick={() => cmd('DFON', 'Fast on sent')}>Fast on</button>
      <button className="btn" disabled={busy} onClick={() => cmd('DFOF', 'Fast off sent')}>Fast off</button>
      {(item.type === 'scene' || item.node.kind === 'dimmer') && (
        <>
          <button className="btn" disabled={busy} onClick={() => cmd('BRT', 'Brighten sent')}>Brighten</button>
          <button className="btn" disabled={busy} onClick={() => cmd('DIM', 'Dim sent')}>Dim</button>
        </>
      )}
      {item.type === 'node' && <button className="btn" disabled={busy} onClick={() => cmd('QUERY', 'Query sent')}>Query</button>}
    </div>
  )

  if (item.type === 'scene') {
    const { scene } = item
    return (
      <div className="details-body">
        <h2>{scene.name}</h2>
        <SceneHeaderActions scene={scene} onDeleted={onDeleted} />
        <dl className="kv">
          <dt>Type</dt><dd>Scene</dd>
          <dt>Address</dt><dd className="mono">{scene.address}</dd>
          <dt>Folder</dt><dd><FolderSelect kind="scenes" address={scene.address} current={scene.parent} folders={folders} /></dd>
        </dl>
        {scene.members.length > 0 && commandButtons}
        <SceneEditor scene={scene} nodes={model.nodes} onChanged={reload} />
      </div>
    )
  }

  const { node } = item
  const scenes = model.scenesOf(node.address)
  return (
    <div className="details-body">
      <h2>{node.name}</h2>
      <div className="button-row tight"><RenameButton kind="node" address={node.address} name={node.name} /></div>
      {node.error && <div className="notice error">The ISY can't reach this device. Check its power and wiring, then Query it.</div>}
      <dl className="kv">
        <dt>Address</dt><dd className="mono">{node.address}</dd>
        <dt>Folder</dt><dd><FolderSelect kind="nodes" address={node.address} current={node.parent} folders={folders} /></dd>
        <dt>Device type</dt><dd className="mono">{node.nodeDefId ?? '—'} <span className="muted">({node.type})</span></dd>
        <dt>Enabled</dt><dd>{node.enabled ? 'Yes' : 'No'}</dd>
        {Object.values(node.properties).map((p) => (
          <FragmentKV key={p.id} k={PROPERTY_LABELS[p.id] ?? p.id} v={p.formatted} />
        ))}
      </dl>
      {node.kind !== 'readonly' && commandButtons}
      {node.kind === 'readonly' && (
        <div className="button-row"><button className="btn" disabled={busy} onClick={() => cmd('QUERY', 'Query sent')}>Query</button></div>
      )}
      <DeviceSettings node={node} />
      <h3>Scenes</h3>
      {scenes.length === 0 ? <p className="muted">Not in any scene.</p> : (
        <ul className="member-list">
          {scenes.map((s) => (
            <li key={s.address}>
              <span className="row-main"><span>{s.name}</span></span>
              <span className="muted small">{s.members.find((m) => m.address === node.address)?.isController ? 'Controller' : 'Responder'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const FragmentKV = ({ k, v }: { k: string; v: string }) => (<><dt>{k}</dt><dd>{v}</dd></>)

const FolderIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" className="folder-icon" aria-hidden>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" fill="currentColor" />
  </svg>
)

const SceneIcon = ({ on }: { on: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" className={`scene-icon ${on ? 'on' : ''}`} aria-hidden>
    <circle cx="8" cy="9" r="4" fill="currentColor" opacity=".55" />
    <circle cx="16" cy="9" r="4" fill="currentColor" opacity=".75" />
    <circle cx="12" cy="15" r="4" fill="currentColor" />
  </svg>
)
