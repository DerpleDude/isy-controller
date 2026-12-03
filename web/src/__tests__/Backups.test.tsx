// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BackupPanel } from '../components/Backups'
import { ToastProvider } from '../components/ui'

HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', '') }

const backup = { name: 'ISY-Backup.v5.3.2__2026.12.03_08.15.02.zip', size: 47439, created: '2026-12-03T08:15:02-08:00', controllerId: '00:21:b9:00:00:01', files: 236, valid: true }

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('BackupPanel', () => {
  it('only restores after the controller name is typed exactly', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/backups') return new Response(JSON.stringify({ backups: [backup], job: null }), { status: 200 })
      if (url.endsWith('/restore')) return new Response(JSON.stringify({ kind: 'restore', state: 'running', step: 'Starting', done: 0, total: 0, started: '' }), { status: 200 })
      return new Response(JSON.stringify({}), { status: init?.method === 'POST' ? 200 : 404 })
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<ToastProvider><BackupPanel controllerName="Home" controllerId="00:21:b9:00:00:01" /></ToastProvider>)

    await user.click(await screen.findByRole('button', { name: 'Restore…' }))
    const restore = screen.getByRole('button', { name: 'Restore' }) as HTMLButtonElement
    expect(restore.disabled).toBe(true)
    await user.type(screen.getByRole('textbox'), 'my house')
    expect(restore.disabled).toBe(true)
    await user.clear(screen.getByRole('textbox'))
    await user.type(screen.getByRole('textbox'), 'Home')
    expect(restore.disabled).toBe(false)
    await user.click(restore)

    const restoreCalls = (fetchMock.mock.calls as unknown as [string, RequestInit][]).filter(([u]) => u.endsWith('/restore'))
    expect(restoreCalls).toHaveLength(1)
    expect(restoreCalls[0][0]).toBe(`/api/backups/${encodeURIComponent(backup.name)}/restore`)
    expect(JSON.parse(restoreCalls[0][1].body as string)).toEqual({ confirm: 'Home' })
    expect(await screen.findByText('Starting')).toBeTruthy()
  })
})
