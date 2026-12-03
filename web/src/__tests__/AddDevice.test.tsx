// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AddDeviceDialog } from '../components/AddDevice'
import { ToastProvider } from '../components/ui'

HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', '') }

// A fake EventSource so the test can push the controller's linker events.
class FakeEventSource {
  static last: FakeEventSource
  listeners: ((m: MessageEvent) => void)[] = []
  onerror: (() => void) | null = null
  constructor() { FakeEventSource.last = this }
  addEventListener(_: string, fn: (m: MessageEvent) => void) { this.listeners.push(fn) }
  emit(data: object) { this.listeners.forEach((l) => l(new MessageEvent('isy', { data: JSON.stringify(data) }))) }
}

function setup() {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ address: '1A 2B 3' }), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('EventSource', FakeEventSource)
  const onAdded = vi.fn()
  const onClose = vi.fn()
  render(<ToastProvider><AddDeviceDialog onClose={onClose} onAdded={onAdded} /></ToastProvider>)
  const bodies = () => (fetchMock.mock.calls as unknown as [string, RequestInit][]).map(([u, i]) => [u, JSON.parse(i.body as string)])
  return { onAdded, onClose, bodies }
}

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('AddDeviceDialog', () => {
  it('adds a device by address with the chosen link option', async () => {
    const user = userEvent.setup()
    const { onAdded, onClose, bodies } = setup()
    await user.type(screen.getByPlaceholderText('1A.2B.3C'), '1A.2B.03')
    await user.type(screen.getByPlaceholderText('e.g. Hall Light'), 'Hall Light')
    await user.click(screen.getByLabelText(/keep existing links/))
    await user.click(screen.getByRole('button', { name: 'Add device' }))
    expect(bodies()).toEqual([['/api/devices', { address: '1A.2B.03', name: 'Hall Light', option: 3 }]])
    expect(onAdded).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('runs linking mode and lists devices as the controller reports them', async () => {
    const user = userEvent.setup()
    const { bodies } = setup()
    await user.click(screen.getByRole('button', { name: 'Linking mode' }))
    await user.click(screen.getByRole('button', { name: 'Start linking' }))
    expect(screen.getByText(/Linking mode is on/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()

    act(() => {
      FakeEventSource.last.emit({ kind: 'linker', node: '1A 2B 3C', linkerState: '1', linkerError: '0', deviceType: '1.32.69.0' })
      FakeEventSource.last.emit({ kind: 'linker', node: '44 55 66', linkerState: '5', linkerError: '5', deviceType: '' })
    })
    expect(screen.getByText('Found')).toBeTruthy()
    expect(screen.getByText(/Failed: can't communicate with the device/)).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Finish' }))
    expect(bodies()).toEqual([['/api/linking/start', { option: 1 }], ['/api/linking/stop', { option: 1 }]])
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
  })
})
