import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { ConfirmDialog, useAction, useToast } from './ui'
import type { BackupInfo, BackupJob } from '../types'

const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** Whole-controller backup & restore (System page). */
export function BackupPanel({ controllerName, controllerId }: { controllerName: string; controllerId?: string }) {
  const [backups, setBackups] = useState<BackupInfo[]>()
  const [job, setJob] = useState<BackupJob>()
  const [restoring, setRestoring] = useState<BackupInfo>()
  const [deleting, setDeleting] = useState<BackupInfo>()
  const { busy, run } = useAction()
  const notify = useToast()
  const fileInput = useRef<HTMLInputElement>(null)
  const lastJobState = useRef<string>(undefined)

  const refresh = async () => {
    const r = await api.backups()
    setBackups(r.backups)
    setJob(r.job ?? undefined)
    return r.job
  }

  // Poll while a job runs; announce when it ends.
  useEffect(() => {
    void refresh()
  }, [])
  useEffect(() => {
    if (job?.state !== 'running') return
    const t = window.setInterval(() => void refresh(), 1000)
    return () => window.clearInterval(t)
  }, [job?.state])
  useEffect(() => {
    if (lastJobState.current === 'running' && job && job.state !== 'running') {
      if (job.state === 'done') notify(job.kind === 'backup' ? 'Backup finished' : 'Restore finished. The controller is rebooting.')
      else notify(`${job.kind === 'backup' ? 'Backup' : 'Restore'} failed: ${job.error}`, 'error')
    }
    lastJobState.current = job?.state
  }, [job, notify])

  const running = job?.state === 'running'

  const upload = async (file: File) => {
    await run(async () => {
      await api.uploadBackup(file)
      await refresh()
    }, `Uploaded ${file.name}`)
    if (fileInput.current) fileInput.current.value = ''
  }

  return (
    <section className="card panel wide">
      <div className="panel-head">
        <h2>Backup &amp; restore</h2>
        <div className="button-row tight-row">
          <input ref={fileInput} type="file" accept=".zip" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <button className="btn" disabled={busy || running} onClick={() => fileInput.current?.click()}>Upload a backup file…</button>
          <button className="btn btn-primary" disabled={busy || running}
                  onClick={() => run(async () => { setJob(await api.startBackup()) })}>Back up now</button>
        </div>
      </div>
      <p className="muted small">
        Backs up the controller's whole configuration (devices, scenes, programs, variables, settings) in the same format as the Java
        Admin Console, so backups from either work with both. Files are kept on the server in <span className="mono">data/backups/isy</span>.
      </p>

      {job && (job.state === 'running' || job.state === 'failed') && (
        <div className={`job ${job.state}`}>
          <div className="job-line">
            <strong>{job.kind === 'backup' ? 'Backup' : 'Restore'}</strong>
            <span>{job.state === 'failed' ? `failed: ${job.error}` : job.step}</span>
            {job.total > 0 && job.state === 'running' && <span className="muted">{job.done} / {job.total}</span>}
          </div>
          {job.state === 'running' && (
            <div className="progress"><div style={{ width: `${job.total ? (job.done / job.total) * 100 : 3}%` }} /></div>
          )}
          {job.kind === 'restore' && job.state === 'failed' && (
            <p className="small">
              If the controller's configuration was already cleared, run the restore again from the same file. A backup of how it was before
              the restore was saved first (named <span className="mono">before-restore-…</span>).
            </p>
          )}
        </div>
      )}

      {backups && backups.length === 0 && <div className="empty">No backups yet.</div>}
      {backups && backups.length > 0 && (
        <table className="table">
          <thead><tr><th>Backup</th><th>Made</th><th>Size</th><th>Files</th><th /></tr></thead>
          <tbody>
            {backups.map((b) => {
              const otherController = b.controllerId && controllerId && b.controllerId !== controllerId
              return (
                <tr key={b.name}>
                  <td>
                    <span className="mono small">{b.name}</span>
                    {!b.valid && <div className="error-text small">{b.problem}</div>}
                    {otherController && <div className="muted small">From another controller ({b.controllerId})</div>}
                  </td>
                  <td className="nowrap small">{when(b.created)}</td>
                  <td className="nowrap small">{size(b.size)}</td>
                  <td className="small">{b.files}</td>
                  <td className="right nowrap">
                    <a className="btn btn-sm" href={api.backupDownloadUrl(b.name)} download>Download</a>{' '}
                    <button className="btn btn-sm" disabled={!b.valid || running || busy} onClick={() => setRestoring(b)}>Restore…</button>{' '}
                    <button className="icon-btn" title="Delete this backup file" disabled={running || busy} onClick={() => setDeleting(b)}>✕</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {restoring && (
        <RestoreDialog backup={restoring} controllerName={controllerName}
                       otherController={!!(restoring.controllerId && controllerId && restoring.controllerId !== controllerId)}
                       onCancel={() => setRestoring(undefined)}
                       onConfirm={async (confirm) => {
                         const b = restoring
                         setRestoring(undefined)
                         await run(async () => setJob(await api.restoreBackup(b.name, confirm)))
                       }} />
      )}
      {deleting && (
        <ConfirmDialog title="Delete this backup file?" confirmLabel="Delete" danger onCancel={() => setDeleting(undefined)}
                       onConfirm={async () => {
                         const b = deleting
                         setDeleting(undefined)
                         await run(async () => { await api.deleteBackup(b.name); await refresh() }, 'Backup deleted')
                       }}>
          <span className="mono">{deleting.name}</span> is removed from the server. The controller is not affected.
        </ConfirmDialog>
      )}
    </section>
  )
}

function RestoreDialog({ backup, controllerName, otherController, onCancel, onConfirm }: {
  backup: BackupInfo
  controllerName: string
  otherController: boolean
  onCancel: () => void
  onConfirm: (confirm: string) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [typed, setTyped] = useState('')
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  const ok = typed.trim() === controllerName.trim()
  return (
    <dialog ref={ref} className="dialog wide" onCancel={onCancel}>
      <h3>Restore the controller from this backup?</h3>
      <div className="dialog-body form-stack">
        <p className="mono small">{backup.name} · {when(backup.created)} · {backup.files} files</p>
        <div className="notice error">
          This <b>replaces the controller's entire configuration</b> with the backup: devices, scenes, programs, variables and settings
          made since then are lost. The controller reboots at the end and is unavailable for a few minutes.
        </div>
        {otherController && (
          <div className="notice error">This backup was made on a different controller ({backup.controllerId}). Only continue if you are moving to replacement hardware.</div>
        )}
        <ol className="small steps">
          <li>A fresh backup of the controller as it is now is saved first, so this can be undone.</li>
          <li>The controller's configuration is cleared.</li>
          <li>The {backup.files} files from the backup are uploaded (a few minutes).</li>
          <li>The controller reboots.</li>
        </ol>
        <label className="field">
          <span>Type the controller's name, <b>{controllerName}</b>, to confirm</span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
        </label>
      </div>
      <div className="dialog-actions">
        <button className="btn" onClick={onCancel}>Cancel</button>
        <button className="btn btn-danger" disabled={!ok} onClick={() => onConfirm(typed)}>Restore</button>
      </div>
    </dialog>
  )
}
