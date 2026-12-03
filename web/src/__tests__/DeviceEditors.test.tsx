// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DeviceSettings, SceneEditor } from '../components/DeviceEditors'
import { ToastProvider } from '../components/ui'
import type { IsyNode, IsyScene } from '../types'

// Kitchen Light 1 exactly as the server reports it.
const office1: IsyNode = {
  address: '1A 2B 3C 1', name: 'Kitchen Light 1', parent: '5000', nodeDefId: 'DimmerLampSwitch_ADV', type: '1.32.69.0',
  kind: 'dimmer', enabled: true, error: false, primaryNode: '1A 2B 3C 1', settings: ['OL', 'RR', 'BL'],
  properties: {
    OL: { id: 'OL', value: '114', formatted: '45%', uom: '100' },
    RR: { id: 'RR', value: '28', formatted: '0.5 seconds', uom: '25' },
    ST: { id: 'ST', value: '0', formatted: 'Off', uom: '100' },
  },
}
const office2: IsyNode = { ...office1, address: '1A 2B 3D 1', name: 'Kitchen Light 2' }
const scene: IsyScene = { address: '12345', name: 'All Kitchen Lights', parent: '5000', members: [{ address: '1A 2B 3C 1', isController: false }] }
const links = [{ controller: '12345', responders: [{ node: '1A 2B 3C 1', linkDef: 'I_DIMMER', native: true, params: [{ id: 'OL', value: '100', uom: '51' }, { id: 'RR', value: '31', uom: '25' }] }] }]

type Call = [string, RequestInit | undefined]
function mockFetch() {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/links') && (!init || !init.method || init.method === 'GET')) return new Response(JSON.stringify(links), { status: 200 })
    return new Response(null, { status: 204 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
const writes = (m: ReturnType<typeof mockFetch>) =>
  (m.mock.calls as unknown as Call[]).filter(([, i]) => i?.method && i.method !== 'GET').map(([u, i]) => [u, i!.method, i!.body ? JSON.parse(i!.body as string) : null])

// jsdom has no modal dialogs; open them in place
HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', '') }

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('DeviceSettings', () => {
  it('shows the current on level and ramp rate and applies changes', async () => {
    const user = userEvent.setup()
    const fetchMock = mockFetch()
    render(<ToastProvider><DeviceSettings node={office1} /></ToastProvider>)

    expect(screen.getByText('45%')).toBeTruthy()
    const rr = screen.getByLabelText('Ramp rate') as HTMLSelectElement
    expect(rr.value).toBe('28')
    expect(rr.selectedOptions[0].text).toBe('0.5 seconds')

    fireEvent.change(screen.getByLabelText('On level'), { target: { value: '60' } })
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await user.selectOptions(rr, '27')

    expect(writes(fetchMock)).toEqual([
      ['/api/nodes/1A%202B%203C%201/settings/OL', 'PUT', { value: 60 }],
      ['/api/nodes/1A%202B%203C%201/settings/RR', 'PUT', { value: 27 }],
    ])
  })
})

describe('SceneEditor', () => {
  it('edits a responder level, adds a member and removes one', async () => {
    const user = userEvent.setup()
    const fetchMock = mockFetch()
    const onChanged = vi.fn()
    const nodes = new Map([[office1.address, office1], [office2.address, office2]])
    render(<ToastProvider><SceneEditor scene={scene} nodes={nodes} onChanged={onChanged} /></ToastProvider>)

    // responder level 100% -> 80%
    const row = (await screen.findByRole('cell', { name: 'Kitchen Light 1' })).closest('tr') as HTMLElement
    const level = within(row).getByRole('spinbutton') as HTMLInputElement
    expect(level.value).toBe('100')
    await user.clear(level)
    await user.type(level, '80')
    await user.click(within(row).getByRole('button', { name: 'Apply' }))

    // add Kitchen Light 2 as controller
    await user.selectOptions(screen.getByDisplayValue('Add a device…'), '1A 2B 3D 1')
    await user.selectOptions(screen.getByDisplayValue('as responder'), 'c')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    // remove Kitchen Light 1 (with confirmation)
    await user.click(screen.getByTitle('Remove Kitchen Light 1 from this scene'))
    await user.click(screen.getByRole('button', { name: 'Remove' }))

    expect(writes(fetchMock)).toEqual([
      ['/api/scenes/12345/controllers/12345/responders/1A%202B%203C%201', 'PUT', { OL: 80 }],
      ['/api/scenes/12345/members/1A%202B%203D%201', 'PUT', { controller: true }],
      ['/api/scenes/12345/members/1A%202B%203C%201', 'DELETE', null],
    ])
    expect(onChanged).toHaveBeenCalledTimes(2)
  })
})
