import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { useIsyEvents } from '../hooks'
import { useAction } from './ui'

/** Link options as the console words them (NodeOperationsFlag). */
const LINK_OPTIONS: [number, string, string][] = [
  [1, 'Remove existing links', 'Recommended. Clears the device and links it to the ISY only.'],
  [3, 'Add devices found in links and keep existing links', 'Also adds devices this one is linked to, and keeps its current links.'],
  [4, 'Add devices found in links and remove existing links', 'Also adds devices this one is linked to, then clears its links.'],
]

const LINKER_STATE: Record<string, string> = {
  '1': 'Found',
  '2': 'Already in the ISY',
  '3': 'Adding…',
  '4': 'Added',
  '5': 'Failed',
}
const LINKER_ERROR: Record<string, string> = {
  '1': 'could not be added',
  '2': "can't determine the device type",
  '3': "can't determine its Insteon engine",
  '4': 'not set up properly',
  '5': "can't communicate with the device",
  '6': "can't create the device database",
  '7': 'no more ISY nodes available',
  '8': 'it is an old PLM',
}

interface Found {
  address: string
  state: string
  error?: string
  type?: string
  name?: string
}

export function AddDeviceDialog({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [mode, setMode] = useState<'address' | 'linking'>('address')
  const [option, setOption] = useState(1)
  const [address, setAddress] = useState('')
  const [name, setName] = useState('')
  const [linking, setLinking] = useState(false)
  const [found, setFound] = useState<Found[]>([])
  const { busy, run } = useAction()
  const linkingRef = useRef(false)
  linkingRef.current = linking

  useEffect(() => {
    ref.current?.showModal()
    // Never leave the modem in linking mode if the dialog goes away.
    return () => {
      if (linkingRef.current) void api.stopLinking(1)
    }
  }, [])

  useIsyEvents((e) => {
    if (e.kind === 'linker' && e.node) {
      setFound((list) => {
        const rest = list.filter((f) => f.address !== e.node)
        return [...rest, { address: e.node!, state: e.linkerState ?? '1', error: e.linkerError, type: e.deviceType, name: e.name }]
      })
      if (e.linkerState === '4') onAdded()
    }
    if (e.kind === 'linkerFinished') setLinking(false)
  })

  const addByAddress = async () => {
    const ok = await run(() => api.addDevice(address, name, option), `Device ${address} added`)
    if (ok) {
      onAdded()
      onClose()
    }
  }

  const start = async () => {
    setFound([])
    if (await run(() => api.startLinking(option), 'Linking started. Press and hold the Set button on each device.')) setLinking(true)
  }

  const finish = async () => {
    if (await run(() => api.stopLinking(option), 'Linking finished')) {
      setLinking(false)
      onAdded()
    }
  }

  const close = async () => {
    if (linking) await api.stopLinking(option).catch(() => {})
    setLinking(false)
    onClose()
  }

  return (
    <dialog ref={ref} className="dialog wide" onCancel={(e) => { e.preventDefault(); void close() }}>
      <h3>Add Insteon device</h3>
      <div className="segmented dialog-tabs">
        <button className={mode === 'address' ? 'active' : ''} disabled={linking} onClick={() => setMode('address')}>By address</button>
        <button className={mode === 'linking' ? 'active' : ''} disabled={linking} onClick={() => setMode('linking')}>Linking mode</button>
      </div>

      {mode === 'address' ? (
        <div className="dialog-body form-stack">
          <label className="field">
            <span>Insteon address (on the device's label)</span>
            <input value={address} placeholder="1A.2B.3C" autoFocus onChange={(e) => setAddress(e.target.value)} />
          </label>
          <label className="field">
            <span>Name (optional)</span>
            <input value={name} maxLength={64} placeholder="e.g. Hall Light" onChange={(e) => setName(e.target.value)} />
          </label>
          <LinkOptions value={option} onChange={setOption} disabled={busy} />
          <p className="muted small">The device type is detected automatically. The device must be powered and reachable; battery devices must be awake (hold their Set button until the light blinks).</p>
        </div>
      ) : (
        <div className="dialog-body form-stack">
          {!linking && <LinkOptions value={option} onChange={setOption} disabled={busy} />}
          {linking ? (
            <div className="notice info linking-now">
              <span className="pulse" /> Linking mode is on. Press and hold the <b>Set</b> button on each device until it beeps or its
              light blinks, then click <b>Finish</b>.
            </div>
          ) : (
            <p className="muted small">Start linking, then press and hold the Set button on each new device. Devices found appear below.</p>
          )}
          {found.length > 0 && (
            <table className="table">
              <thead><tr><th>Address</th><th>Type</th><th>Status</th></tr></thead>
              <tbody>
                {found.map((f) => (
                  <tr key={f.address}>
                    <td className="mono">{f.address}</td>
                    <td className="mono muted">{f.type || '—'}</td>
                    <td className={f.state === '5' ? 'error-text' : f.state === '4' ? 'ok-text' : ''}>
                      {LINKER_STATE[f.state] ?? f.state}
                      {f.state === '5' && f.error && f.error !== '0' && `: ${LINKER_ERROR[f.error] ?? `error ${f.error}`}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <div className="dialog-actions">
        {/* Finishing is the only way out of linking mode: the controller has no separate "cancel". */}
        {!linking && <button className="btn" onClick={close} disabled={busy}>Close</button>}
        {mode === 'address' && (
          <button className="btn btn-primary" disabled={busy || !address.trim()} onClick={addByAddress}>{busy ? 'Adding…' : 'Add device'}</button>
        )}
        {mode === 'linking' && !linking && <button className="btn btn-primary" disabled={busy} onClick={start}>Start linking</button>}
        {mode === 'linking' && linking && <button className="btn btn-primary" disabled={busy} onClick={finish}>Finish</button>}
      </div>
    </dialog>
  )
}

function LinkOptions({ value, onChange, disabled }: { value: number; onChange: (v: number) => void; disabled: boolean }) {
  return (
    <fieldset className="link-options" disabled={disabled}>
      <legend>Existing links in the device</legend>
      {LINK_OPTIONS.map(([v, label, hint]) => (
        <label key={v} className="radio">
          <input type="radio" name="link-option" checked={value === v} onChange={() => onChange(v)} />
          <span>{label}<span className="muted small"> · {hint}</span></span>
        </label>
      ))}
    </fieldset>
  )
}
