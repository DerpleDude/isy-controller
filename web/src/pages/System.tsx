import { useState } from 'react'
import { api } from '../api'
import { useLoader } from '../hooks'
import { ConfirmDialog, LoadState, PageHeader, formatLocal, useAction } from '../components/ui'
import { BackupPanel } from '../components/Backups'

export default function SystemPage() {
  const { data: s, error, loading, reload } = useLoader(api.system)
  const { busy, run } = useAction()
  const [confirm, setConfirm] = useState<'reboot' | 'query'>()

  if (!s) return <><PageHeader title="System" /><LoadState loading={loading} error={error} onRetry={reload} /></>

  const tz = s.timeZoneOffsetSeconds !== undefined ? `UTC${s.timeZoneOffsetSeconds >= 0 ? '+' : '−'}${Math.abs(s.timeZoneOffsetSeconds / 3600)}` : '—'

  return (
    <>
      <PageHeader title="System">
        <button className="btn" onClick={reload}>Refresh</button>
      </PageHeader>

      <div className="grid">
        <section className="card panel">
          <h2>Controller</h2>
          <dl className="kv">
            <dt>Name</dt><dd>{s.name ?? '—'}</dd>
            <dt>Model</dt><dd>{s.product ?? '—'}</dd>
            <dt>Platform</dt><dd className="mono">{s.platform ?? '—'}</dd>
            <dt>Firmware</dt><dd className="mono">{s.firmware ?? '—'}</dd>
            <dt>Built</dt><dd className="mono">{s.buildTimestamp ?? '—'}</dd>
            <dt>UUID</dt><dd className="mono">{s.uuid ?? '—'}</dd>
          </dl>
        </section>

        <section className="card panel">
          <h2>Clock & location</h2>
          <dl className="kv">
            <dt>Controller time</dt><dd>{formatLocal(s.localTime)}</dd>
            <dt>Time zone</dt><dd>{tz}{s.dst ? ', DST observed' : ''}</dd>
            <dt>Sunrise</dt><dd>{formatLocal(s.sunrise, false)}</dd>
            <dt>Sunset</dt><dd>{formatLocal(s.sunset, false)}</dd>
            <dt>Location</dt><dd className="mono">{s.latitude}, {s.longitude}</dd>
            <dt>NTP</dt><dd>{s.ntpEnabled ? s.ntpHost : 'Off'}</dd>
          </dl>
        </section>

        <section className="card panel">
          <h2>Network</h2>
          <dl className="kv">
            <dt>IP address</dt><dd className="mono">{s.ipAddress ?? '—'}</dd>
            <dt>Addressing</dt><dd>{s.dhcp ? 'DHCP' : 'Static'}</dd>
            <dt>HTTP port</dt><dd className="mono">{s.httpPort ?? '—'}</dd>
            <dt>HTTPS port</dt><dd className="mono">{s.httpsPort ?? '—'}</dd>
            <dt>Security</dt><dd>{s.security ?? '—'}</dd>
          </dl>
        </section>

        <section className="card panel">
          <h2>Actions</h2>
          <div className="action-list">
            <div>
              <button className="btn" disabled={busy} onClick={() => setConfirm('query')}>Query all devices</button>
              <p className="muted small">Asks every device for its current state. Takes a while on a large Insteon network.</p>
            </div>
            <div>
              <button className="btn btn-danger" disabled={busy} onClick={() => setConfirm('reboot')}>Reboot controller</button>
              <p className="muted small">Devices keep working from their own links, but programs and schedules stop until the ISY is back (about a minute).</p>
            </div>
          </div>
        </section>

        <BackupPanel controllerName={s.name ?? ''} controllerId={s.uuid} />

        <section className="card panel wide">
          <h2>Modules</h2>
          <ul className="features">
            {s.features.map((f) => (
              <li key={f.id} className={f.installed ? '' : 'muted'}>
                <span className={`dot ${f.installed ? 'on' : ''}`} />
                {f.description}
              </li>
            ))}
          </ul>
        </section>
      </div>

      {confirm === 'reboot' && (
        <ConfirmDialog
          title="Reboot the ISY?"
          confirmLabel="Reboot"
          danger
          onCancel={() => setConfirm(undefined)}
          onConfirm={() => {
            setConfirm(undefined)
            void run(api.reboot, 'Reboot requested. The live link will reconnect when the ISY is back.')
          }}
        >
          Programs and schedules pause until it restarts, usually about a minute.
        </ConfirmDialog>
      )}
      {confirm === 'query' && (
        <ConfirmDialog
          title="Query all devices?"
          confirmLabel="Query all"
          onCancel={() => setConfirm(undefined)}
          onConfirm={() => {
            setConfirm(undefined)
            void run(api.queryAll, 'Query started')
          }}
        >
          This sends a status request to every device and can keep the Insteon network busy for a few minutes.
        </ConfirmDialog>
      )}
    </>
  )
}
