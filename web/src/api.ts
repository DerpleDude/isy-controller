import type { BackupInfo, BackupJob, IsyEvent, IsyProgram, IsyVariable, NetworkResource, NodesResponse, SceneController, ProgramDefinition, ProgramDefinitions, SystemInfo } from './types'

export class ApiError extends Error {}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`
    try {
      const problem = await res.json()
      if (problem?.title) message = problem.title
    } catch {
      /* not JSON */
    }
    throw new ApiError(message)
  }
  if (res.status === 204 || res.status === 202) return undefined as T
  return res.json() as Promise<T>
}

const enc = encodeURIComponent

export const api = {
  nodes: () => request<NodesResponse>('GET', '/api/nodes'),
  nodeCommand: (address: string, command: string, value?: number) =>
    request<void>('POST', `/api/nodes/${enc(address)}/${command}${value === undefined ? '' : `?value=${value}`}`),

  setNodeSetting: (address: string, setting: 'OL' | 'RR' | 'BL', value: number) =>
    request<void>('PUT', `/api/nodes/${enc(address)}/settings/${setting}`, { value }),
  renameNode: (address: string, name: string) => request<void>('PUT', `/api/nodes/${enc(address)}/name`, { name }),
  moveToFolder: (type: 'nodes' | 'scenes', address: string, folder: string | null) =>
    request<void>('PUT', `/api/${type}/${enc(address)}/folder`, { folder }),

  addDevice: (address: string, name: string, option: number) =>
    request<{ address: string }>('POST', '/api/devices', { address, name: name.trim() || null, option }),
  startLinking: (option: number) => request<void>('POST', '/api/linking/start', { option }),
  stopLinking: (option: number) => request<void>('POST', '/api/linking/stop', { option }),

  sceneLinks: (scene: string) => request<SceneController[]>('GET', `/api/scenes/${enc(scene)}/links`),
  updateResponder: (scene: string, controller: string, responder: string, values: Record<string, number>) =>
    request<void>('PUT', `/api/scenes/${enc(scene)}/controllers/${enc(controller)}/responders/${enc(responder)}`, values),
  createScene: (name: string, folder?: string) => request<{ address: string }>('POST', '/api/scenes', { name, folder }),
  renameScene: (scene: string, name: string) => request<void>('PUT', `/api/scenes/${enc(scene)}/name`, { name }),
  deleteScene: (scene: string) => request<void>('DELETE', `/api/scenes/${enc(scene)}`),
  addSceneMember: (scene: string, node: string, controller: boolean) =>
    request<void>('PUT', `/api/scenes/${enc(scene)}/members/${enc(node)}`, { controller }),
  removeSceneMember: (scene: string, node: string) => request<void>('DELETE', `/api/scenes/${enc(scene)}/members/${enc(node)}`),

  programs: () => request<IsyProgram[]>('GET', '/api/programs'),
  programDefinitions: () => request<ProgramDefinitions>('GET', '/api/programs/definitions'),
  networkResources: () => request<NetworkResource[]>('GET', '/api/network-resources'),
  saveProgram: (id: string | null, body: { key: string; program: ProgramDefinition; enabled: boolean; runAtStartup: boolean }) =>
    request<{ id: string; key: string }>(id ? 'PUT' : 'POST', id ? `/api/programs/${enc(id)}` : '/api/programs', body),
  deleteProgram: (id: string, key: string) => request<{ key: string }>('DELETE', `/api/programs/${enc(id)}?key=${enc(key)}`),
  programCommand: (id: string, command: string) => request<void>('POST', `/api/programs/${enc(id)}/${command}`),

  variables: () => request<IsyVariable[]>('GET', '/api/variables'),
  setVariable: (type: number, id: number, update: { value?: number; init?: number }) =>
    request<void>('PUT', `/api/variables/${type}/${id}`, update),

  system: () => request<SystemInfo>('GET', '/api/system'),
  backups: () => request<{ backups: BackupInfo[]; job?: BackupJob | null }>('GET', '/api/backups'),
  startBackup: () => request<BackupJob>('POST', '/api/backups'),
  restoreBackup: (name: string, confirm: string) => request<BackupJob>('POST', `/api/backups/${enc(name)}/restore`, { confirm }),
  deleteBackup: (name: string) => request<void>('DELETE', `/api/backups/${enc(name)}`),
  backupDownloadUrl: (name: string) => `/api/backups/${enc(name)}/download`,
  uploadBackup: async (file: File) => {
    const res = await fetch('/api/backups/upload', { method: 'POST', body: file, headers: { 'X-File-Name': file.name, 'Content-Type': 'application/zip' } })
    if (!res.ok) throw new ApiError((await res.json().catch(() => null))?.title ?? `${res.status} ${res.statusText}`)
    return (await res.json()) as BackupInfo
  },
  queryAll: () => request<void>('POST', '/api/system/query-all'),
  reboot: () => request<void>('POST', '/api/system/reboot'),
}

// ---- one shared EventSource, fanned out to subscribers

type Listener = (e: IsyEvent) => void
const listeners = new Set<Listener>()
let source: EventSource | null = null

function ensureSource() {
  if (source) return
  source = new EventSource('/api/events')
  source.addEventListener('isy', (msg) => {
    const event = JSON.parse((msg as MessageEvent).data) as IsyEvent
    listeners.forEach((l) => l(event))
  })
  source.onerror = () => {
    // The browser reconnects by itself; tell the UI the live link is down meanwhile.
    listeners.forEach((l) => l({ kind: 'connection', connected: false }))
  }
}

export function subscribe(listener: Listener): () => void {
  ensureSource()
  listeners.add(listener)
  return () => listeners.delete(listener)
}
