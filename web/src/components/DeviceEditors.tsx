import { useEffect, useState } from 'react'
import { api } from '../api'
import { useLoader } from '../hooks'
import { ConfirmDialog, PromptDialog, useAction } from './ui'
import type { IsyFolder, IsyNode, IsyScene, LinkParam, SceneController } from '../types'

/** Insteon ramp rates by index (console labels IX_I_RR-0 … 31). */
export const RAMP_RATES = [
  '9.0 minutes', '8.0 minutes', '7.0 minutes', '6.0 minutes', '5.0 minutes', '4.5 minutes', '4.0 minutes', '3.5 minutes',
  '3.0 minutes', '2.5 minutes', '2.0 minutes', '1.5 minutes', '1.0 minute', '47.0 seconds', '43.0 seconds', '38.5 seconds',
  '34.0 seconds', '32.0 seconds', '30.0 seconds', '28.0 seconds', '26.0 seconds', '23.5 seconds', '21.5 seconds', '19.0 seconds',
  '8.5 seconds', '6.5 seconds', '4.5 seconds', '2.0 seconds', '0.5 seconds', '0.3 seconds', '0.2 seconds', '0.1 seconds',
]

const pctFromProperty = (v?: string, uom?: string) => {
  const n = Number(v)
  if (Number.isNaN(n)) return 0
  return uom === '100' ? Math.round((n / 255) * 100) : n
}

// ---------------------------------------------------------------- device local settings

/** On Level and Ramp Rate stored in the device itself (used when the device's own paddle is pressed). */
export function DeviceSettings({ node }: { node: IsyNode }) {
  const { busy, run } = useAction()
  const ol = node.properties.OL
  const rr = node.properties.RR
  const [level, setLevel] = useState<number>(() => pctFromProperty(ol?.value, ol?.uom))
  useEffect(() => setLevel(pctFromProperty(ol?.value, ol?.uom)), [ol?.value, ol?.uom])

  if (!node.settings.includes('OL') && !node.settings.includes('RR')) return null
  const currentPct = pctFromProperty(ol?.value, ol?.uom)

  return (
    <>
      <h3>Device settings</h3>
      <p className="muted small hint">Used when the device's own switch is pressed. Changes are written to the device.</p>
      <div className="settings-grid">
        {node.settings.includes('OL') && (
          <>
            <label htmlFor={`ol-${node.address}`}>On level</label>
            <div className="setting-control">
              <input id={`ol-${node.address}`} type="range" min={1} max={100} value={level} disabled={busy}
                     onChange={(e) => setLevel(Number(e.target.value))} />
              <span className="setting-value">{level}%</span>
              {level !== currentPct && (
                <>
                  <button className="btn btn-sm btn-primary" disabled={busy}
                          onClick={() => run(() => api.setNodeSetting(node.address, 'OL', level), `On level set to ${level}%`)}>Apply</button>
                  <button className="btn btn-sm" disabled={busy} onClick={() => setLevel(currentPct)}>Reset</button>
                </>
              )}
            </div>
          </>
        )}
        {node.settings.includes('RR') && rr && (
          <>
            <label htmlFor={`rr-${node.address}`}>Ramp rate</label>
            <div className="setting-control">
              <select id={`rr-${node.address}`} value={rr.value} disabled={busy}
                      onChange={(e) => run(() => api.setNodeSetting(node.address, 'RR', Number(e.target.value)), `Ramp rate set to ${RAMP_RATES[Number(e.target.value)]}`)}>
                {RAMP_RATES.map((label, i) => <option key={i} value={String(i)}>{label}</option>)}
              </select>
            </div>
          </>
        )}
      </div>
    </>
  )
}

// ---------------------------------------------------------------- rename / folder

export function RenameButton({ kind, address, name }: { kind: 'node' | 'scene'; address: string; name: string }) {
  const [open, setOpen] = useState(false)
  const { busy, run } = useAction()
  return (
    <>
      <button className="btn btn-sm" disabled={busy} onClick={() => setOpen(true)}>Rename</button>
      {open && (
        <PromptDialog title={`Rename ${kind === 'scene' ? 'scene' : 'device'}`} label="Name" initial={name} confirmLabel="Rename"
                      onCancel={() => setOpen(false)}
                      onConfirm={(v) => {
                        setOpen(false)
                        if (v !== name) void run(() => (kind === 'scene' ? api.renameScene(address, v) : api.renameNode(address, v)), `Renamed to '${v}'`)
                      }} />
      )}
    </>
  )
}

export function FolderSelect({ kind, address, current, folders }: { kind: 'nodes' | 'scenes'; address: string; current?: string; folders: IsyFolder[] }) {
  const { busy, run } = useAction()
  const byId = new Map(folders.map((f) => [f.address, f]))
  const path = (f: IsyFolder): string => {
    const parts = [f.name]
    for (let p = f.parent, guard = 0; p && byId.has(p) && guard < 10; guard++) {
      parts.unshift(byId.get(p)!.name)
      p = byId.get(p)!.parent
    }
    return parts.join(' / ')
  }
  const options = folders.map((f) => ({ id: f.address, label: path(f) })).sort((a, b) => a.label.localeCompare(b.label))
  const value = current && byId.has(current) ? current : ''
  return (
    <select className="inline-select" value={value} disabled={busy}
            onChange={(e) => run(() => api.moveToFolder(kind, address, e.target.value || null), 'Moved')}>
      <option value="">(top level)</option>
      {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
    </select>
  )
}

// ---------------------------------------------------------------- scenes

/** Members with add/remove, and the per-controller responder levels. */
export function SceneEditor({ scene, nodes, onChanged }: { scene: IsyScene; nodes: Map<string, IsyNode>; onChanged: () => void }) {
  const links = useLoader(() => api.sceneLinks(scene.address))
  const { busy, run } = useAction()
  const [controller, setController] = useState(scene.address)
  const [removing, setRemoving] = useState<string>()
  const [adding, setAdding] = useState({ node: '', controller: false })

  // reload when membership changes (structure events reload the scene list in the parent)
  const memberKey = scene.members.map((m) => `${m.address}:${m.isController}`).join(',')
  useEffect(() => {
    void links.reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberKey, scene.address])

  const name = (a: string) => nodes.get(a)?.name ?? (a === scene.address ? `${scene.name} (the ISY)` : a)
  const controllers = links.data ?? []
  const selected: SceneController | undefined = controllers.find((c) => c.controller === controller) ?? controllers[0]
  const candidates = [...nodes.values()]
    .filter((n) => !scene.members.some((m) => m.address === n.address))
    .sort((a, b) => a.name.localeCompare(b.name))

  const add = async () => {
    if (!adding.node) return
    const ok = await run(() => api.addSceneMember(scene.address, adding.node, adding.controller),
      `Added ${name(adding.node)} as ${adding.controller ? 'controller' : 'responder'}`)
    if (ok) {
      setAdding({ node: '', controller: false })
      onChanged()
    }
  }

  return (
    <>
      <h3>Members</h3>
      {scene.members.length === 0 && <p className="muted">This scene has no members yet.</p>}
      <ul className="member-list">
        {scene.members.map((m) => (
          <li key={m.address}>
            <span className="row-main">
              <span>{name(m.address)}</span>
              <span className="muted small">{m.isController ? 'Controller' : 'Responder'}</span>
            </span>
            <span className="status-text">{nodes.get(m.address)?.properties.ST?.formatted ?? '—'}</span>
            <button className="icon-btn" title={`Remove ${name(m.address)} from this scene`} disabled={busy} onClick={() => setRemoving(m.address)}>✕</button>
          </li>
        ))}
      </ul>
      <div className="add-member">
        <select value={adding.node} disabled={busy} onChange={(e) => setAdding((a) => ({ ...a, node: e.target.value }))}>
          <option value="">Add a device…</option>
          {candidates.map((n) => <option key={n.address} value={n.address}>{n.name}</option>)}
        </select>
        <select value={adding.controller ? 'c' : 'r'} disabled={busy} onChange={(e) => setAdding((a) => ({ ...a, controller: e.target.value === 'c' }))}>
          <option value="r">as responder</option>
          <option value="c">as controller</option>
        </select>
        <button className="btn btn-sm btn-primary" disabled={busy || !adding.node} onClick={add}>Add</button>
      </div>
      <p className="muted small hint">Adding or removing members writes links into the devices; the ISY may be busy for a few seconds.</p>

      {controllers.length > 0 && (
        <>
          <h3>Responder levels</h3>
          {controllers.length > 1 && (
            <div className="setting-control controller-pick">
              <span className="muted small">When controlled by</span>
              <select value={selected?.controller} onChange={(e) => setController(e.target.value)}>
                {controllers.map((c) => <option key={c.controller} value={c.controller}>{name(c.controller)}</option>)}
              </select>
            </div>
          )}
          {selected && selected.responders.length === 0 && <p className="muted">No responders.</p>}
          {selected && selected.responders.length > 0 && (
            <table className="table responders">
              <thead>
                <tr><th>Responder</th><th>On level</th><th>Ramp rate</th><th /></tr>
              </thead>
              <tbody>
                {selected.responders.map((r) => (
                  <ResponderRow key={`${selected.controller}-${r.node}`} scene={scene.address} controller={selected.controller}
                                node={r.node} name={name(r.node)} params={r.params} onSaved={links.reload} />
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
      {links.error && <p className="notice error">{links.error}</p>}

      {removing && (
        <ConfirmDialog title={`Remove ${name(removing)} from '${scene.name}'?`} confirmLabel="Remove" danger
                       onCancel={() => setRemoving(undefined)}
                       onConfirm={async () => {
                         const node = removing
                         setRemoving(undefined)
                         if (await run(() => api.removeSceneMember(scene.address, node), `Removed ${name(node)}`)) onChanged()
                       }}>
          The scene's links are removed from the device. You can add it back later.
        </ConfirmDialog>
      )}
    </>
  )
}

function ResponderRow({ scene, controller, node, name, params, onSaved }: {
  scene: string
  controller: string
  node: string
  name: string
  params: LinkParam[]
  onSaved: () => void
}) {
  const { busy, run } = useAction()
  const ol = params.find((p) => p.id === 'OL')
  const rr = params.find((p) => p.id === 'RR')
  const [draft, setDraft] = useState<{ OL?: number; RR?: number }>({})
  const olNow = ol ? pctFromProperty(ol.value, ol.uom) : undefined
  const rrNow = rr ? Number(rr.value) : undefined
  const olValue = draft.OL ?? olNow
  const rrValue = draft.RR ?? rrNow
  const dirty = (draft.OL !== undefined && draft.OL !== olNow) || (draft.RR !== undefined && draft.RR !== rrNow)
  const other = params.filter((p) => p.id !== 'OL' && p.id !== 'RR')

  const save = async () => {
    const values: Record<string, number> = {}
    if (draft.OL !== undefined && draft.OL !== olNow) values.OL = draft.OL
    if (draft.RR !== undefined && draft.RR !== rrNow) values.RR = draft.RR
    if (await run(() => api.updateResponder(scene, controller, node, values), `Updated ${name}`)) {
      setDraft({})
      onSaved()
    }
  }

  return (
    <tr>
      <td>{name}{other.length > 0 && <div className="muted small">{other.map((p) => `${p.id} ${p.value}`).join(' · ')}</div>}</td>
      <td className="nowrap">
        {ol ? (
          <label className="inline">
            <input type="number" className="num-sm" min={0} max={100} value={olValue} disabled={busy}
                   onChange={(e) => setDraft((d) => ({ ...d, OL: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }))} />%
          </label>
        ) : '—'}
      </td>
      <td>
        {rr ? (
          <select value={String(rrValue)} disabled={busy} onChange={(e) => setDraft((d) => ({ ...d, RR: Number(e.target.value) }))}>
            {RAMP_RATES.map((label, i) => <option key={i} value={String(i)}>{label}</option>)}
          </select>
        ) : '—'}
      </td>
      <td className="right nowrap">
        {dirty && (
          <>
            <button className="btn btn-sm btn-primary" disabled={busy} onClick={save}>Apply</button>{' '}
            <button className="btn btn-sm" disabled={busy} onClick={() => setDraft({})}>Reset</button>
          </>
        )}
      </td>
    </tr>
  )
}

export function SceneHeaderActions({ scene, onDeleted }: { scene: IsyScene; onDeleted: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const { busy, run } = useAction()
  return (
    <div className="button-row tight">
      <RenameButton kind="scene" address={scene.address} name={scene.name} />
      <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => setConfirm(true)}>Delete scene</button>
      {confirm && (
        <ConfirmDialog title={`Delete scene '${scene.name}'?`} confirmLabel="Delete" danger onCancel={() => setConfirm(false)}
                       onConfirm={async () => {
                         setConfirm(false)
                         if (await run(() => api.deleteScene(scene.address), `Deleted '${scene.name}'`)) onDeleted()
                       }}>
          Its links are removed from {scene.members.length} device{scene.members.length === 1 ? '' : 's'}. Programs that use this scene will
          show it as missing.
        </ConfirmDialog>
      )}
    </div>
  )
}
