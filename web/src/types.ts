export interface NodeProperty {
  id: string
  value: string
  formatted: string
  uom?: string
  prec?: number
}

export interface IsyFolder {
  address: string
  name: string
  parent?: string
}

export type NodeKind = 'dimmer' | 'relay' | 'readonly'

export interface IsyNode {
  address: string
  name: string
  parent?: string
  nodeDefId?: string
  type?: string
  kind: NodeKind
  enabled: boolean
  error: boolean
  primaryNode?: string
  properties: Record<string, NodeProperty>
  /** Local settings this device type accepts: OL (on level), RR (ramp rate), BL (backlight). */
  settings: string[]
}

export interface LinkParam {
  id: string
  value: string
  uom: string
}

export interface SceneLink {
  node: string
  linkDef: string
  native: boolean
  params: LinkParam[]
}

export interface SceneController {
  controller: string
  responders: SceneLink[]
}

export interface SceneMember {
  address: string
  isController: boolean
}

export interface IsyScene {
  address: string
  name: string
  parent?: string
  members: SceneMember[]
}

export interface NodesResponse {
  folders: IsyFolder[]
  nodes: IsyNode[]
  scenes: IsyScene[]
}

export interface IsyProgram {
  id: string
  parentId?: string
  name: string
  isFolder: boolean
  status: boolean
  enabled: boolean
  runAtStartup: boolean
  running?: string
  lastRunTime?: string
  lastFinishTime?: string
  nextScheduledRunTime?: string
}

export interface IsyVariable {
  type: 1 | 2
  id: number
  name: string
  value: number
  init: number
  prec: number
  lastChanged?: string
}

export interface Feature {
  id: string
  description: string
  installed: boolean
}

export interface SystemInfo {
  name?: string
  uuid?: string
  product?: string
  platform?: string
  firmware?: string
  buildTimestamp?: string
  security?: string
  localTime?: string
  timeZoneOffsetSeconds?: number
  dst?: boolean
  sunrise?: string
  sunset?: string
  latitude?: string
  longitude?: string
  ipAddress?: string
  dhcp?: boolean
  httpPort?: string
  httpsPort?: string
  ntpHost?: string
  ntpEnabled?: boolean
  queryOnInit?: boolean
  features: Feature[]
}

export type IsyEvent =
  | { kind: 'connection'; connected: boolean }
  | { kind: 'heartbeat' }
  | { kind: 'property'; node: string; property: string; value: string; formatted: string; uom?: string }
  | { kind: 'nodeError'; node: string; error: boolean }
  | { kind: 'structure'; action: string; node?: string }
  | { kind: 'program'; programId?: string }
  | { kind: 'programsChanged' }
  | { kind: 'variable'; varType: number; varId: number; varValue?: number; varInit?: number; varTimestamp?: string }
  | { kind: 'systemStatus'; status: 'idle' | 'busy' | 'safeMode' }
  | { kind: 'linker'; node?: string; linkerState?: string; linkerError?: string; deviceType?: string; name?: string }
  | { kind: 'linkerFinished' }

// ---- program definitions (If / Then / Else), see server/Isy/ProgramParser.cs

export interface PValue {
  value: string
  uom?: string | null
  prec: number
}

export interface PTime {
  kind: 'time' | 'sunrise' | 'sunset' | 'lastRun' | 'raw'
  seconds?: number
  dayOffset?: number
  daily?: boolean
  refId?: string
  xml?: string
}

/** xml: the item exactly as stored. Dropped when the item is edited so the server rewrites it. */
export type PCondition = { conj: 'and' | 'or'; xml?: string } & (
  | { type: 'paren'; children: PCondition[] }
  | { type: 'status'; node: string; prop: string; op: string; value?: PValue | null }
  | { type: 'control'; node: string; cmd: string; op: string; value?: PValue | null }
  | { type: 'schedule'; days?: string[]; at?: PTime; from?: PTime; to?: PTime; for?: number; raw?: string }
  | { type: 'var'; varType: number; varId: number; op: string; value?: PValue; rhsVar?: { varType: number; varId: number } }
  | { type: 'program'; refId: string; state: 'true' | 'false' | null }
  | { type: 'raw'; tag: string; xml: string }
)

export type PAction = { xml?: string } & (
  | { type: 'cmd'; node: string; cmd: string; value?: PValue | null }
  | { type: 'wait'; seconds: number; random: boolean }
  | { type: 'repeat'; every?: number; times?: number; random: boolean }
  | { type: 'var'; varType: number; varId: number; op: string; value?: PValue; rhsVar?: { varType: number; varId: number } }
  | { type: 'program'; action: string; refId: string }
  | { type: 'net'; kind: 'resource' | 'wol' | 'other'; cmd: string; resourceId: string }
  | { type: 'notify'; content: string; group: string }
  | { type: 'raw'; tag: string; xml: string }
)

export interface ProgramDefinition {
  id: string
  decId?: number
  name: string
  parentId?: string | null
  isFolder: boolean
  if: PCondition[]
  then: PAction[]
  else: PAction[]
  comment: string
}

export interface ProgramDefinitions {
  key?: string
  programs: ProgramDefinition[]
  parseErrors: string[]
}

export interface NetworkResource {
  id: string
  name: string
}

export interface BackupInfo {
  name: string
  size: number
  created: string
  controllerId?: string
  files: number
  valid: boolean
  problem?: string
}

export interface BackupJob {
  kind: 'backup' | 'restore'
  state: 'running' | 'done' | 'failed'
  step: string
  done: number
  total: number
  file?: string
  error?: string
  started: string
  finished?: string
}
