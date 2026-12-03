import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

// ---------------------------------------------------------------- toasts

type ToastKind = 'info' | 'error'
interface Toast {
  id: number
  kind: ToastKind
  text: string
}

const ToastContext = createContext<(text: string, kind?: ToastKind) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const next = useRef(1)

  const notify = useCallback((text: string, kind: ToastKind = 'info') => {
    const id = next.current++
    setToasts((t) => [...t, { id, kind, text }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 8000 : 3000)
  }, [])

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)

/** Wraps an async action: reports failures as error toasts and tracks a busy flag. */
export function useAction() {
  const notify = useToast()
  const [busy, setBusy] = useState(false)
  const run = useCallback(
    async (fn: () => Promise<unknown>, success?: string) => {
      setBusy(true)
      try {
        await fn()
        if (success) notify(success)
        return true
      } catch (e) {
        notify((e as Error).message, 'error')
        return false
      } finally {
        setBusy(false)
      }
    },
    [notify],
  )
  return { busy, run }
}

// ---------------------------------------------------------------- confirm dialog

export function ConfirmDialog(props: {
  title: string
  children: ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="dialog" onCancel={props.onCancel}>
      <h3>{props.title}</h3>
      <div className="dialog-body">{props.children}</div>
      <div className="dialog-actions">
        <button className="btn" onClick={props.onCancel} autoFocus>
          Cancel
        </button>
        <button className={`btn ${props.danger ? 'btn-danger' : 'btn-primary'}`} onClick={props.onConfirm}>
          {props.confirmLabel}
        </button>
      </div>
    </dialog>
  )
}

/** Asks for a single line of text (rename, new scene). */
export function PromptDialog(props: {
  title: string
  label: string
  initial?: string
  confirmLabel: string
  onConfirm: (value: string) => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [value, setValue] = useState(props.initial ?? '')
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  const ok = value.trim().length > 0 && value.trim().length <= 64
  return (
    <dialog ref={ref} className="dialog" onCancel={props.onCancel}>
      <form method="dialog" onSubmit={(e) => { e.preventDefault(); if (ok) props.onConfirm(value.trim()) }}>
        <h3>{props.title}</h3>
        <label className="field dialog-body">
          <span>{props.label}</span>
          <input value={value} autoFocus maxLength={64} onChange={(e) => setValue(e.target.value)} />
        </label>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={props.onCancel}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!ok}>{props.confirmLabel}</button>
        </div>
      </form>
    </dialog>
  )
}

// ---------------------------------------------------------------- small pieces

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="page-header">
      <h1>{title}</h1>
      <div className="page-actions">{children}</div>
    </header>
  )
}

export function LoadState({ loading, error, onRetry }: { loading: boolean; error?: string; onRetry: () => void }) {
  if (error)
    return (
      <div className="load-state error">
        <p>{error}</p>
        <button className="btn" onClick={onRetry}>
          Try again
        </button>
      </div>
    )
  if (loading) return <div className="load-state">Loading…</div>
  return null
}

export function Chevron({ open }: { open: boolean }) {
  return (
    <svg className={`chevron ${open ? 'open' : ''}`} width="12" height="12" viewBox="0 0 12 12" aria-hidden>
      <path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

/** "2026-12-03T05:47:22" (controller-local wall time) → "Dec 3, 5:47 AM" */
export function formatLocal(iso?: string, withDate = true) {
  if (!iso) return '—'
  const [d, t] = iso.split('T')
  const [y, m, day] = d.split('-').map(Number)
  const [hh, mm] = t.split(':').map(Number)
  const date = new Date(y, m - 1, day, hh, mm)
  return withDate
    ? date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}
