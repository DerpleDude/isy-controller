import type { ReactNode } from 'react'
import type { PAction, PCondition, PTime, PValue } from '../types'

/** Everything needed to turn ids and addresses into names. */
export interface Lookup {
  node: (address: string) => { name: string; isScene: boolean } | undefined
  variable: (type: number, id: number) => string | undefined
  program: (hexId: string) => string | undefined
  resource: (id: string) => string | undefined
}

export function ProgramView({ ifs, thens, elses, isFolder, lookup }: {
  ifs: PCondition[]
  thens: PAction[]
  elses: PAction[]
  isFolder: boolean
  lookup: Lookup
}) {
  return (
    <div className="pgm">
      <div className="pgm-block">
        <div className="pgm-keyword">If</div>
        {ifs.length === 0 ? (
          <div className="pgm-empty">{isFolder ? 'No folder conditions — programs in this folder are always allowed to run.' : 'No conditions. It only runs when called by another program or by hand.'}</div>
        ) : (
          <Conditions list={ifs} depth={0} lookup={lookup} />
        )}
      </div>
      {!isFolder && (
        <>
          <div className="pgm-block">
            <div className="pgm-keyword">Then</div>
            <Actions list={thens} lookup={lookup} />
          </div>
          <div className="pgm-block">
            <div className="pgm-keyword">Else</div>
            <Actions list={elses} lookup={lookup} />
          </div>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- conditions

function Conditions({ list, depth, lookup }: { list: PCondition[]; depth: number; lookup: Lookup }) {
  return (
    <>
      {list.map((c, i) => {
        const conj = i === 0 ? '' : c.conj === 'or' ? 'Or' : 'And'
        if (c.type === 'paren')
          return (
            <div key={i}>
              <Line conj={conj} depth={depth}><span className="pgm-paren">(</span></Line>
              <Conditions list={c.children} depth={depth + 1} lookup={lookup} />
              <Line conj="" depth={depth}><span className="pgm-paren">)</span></Line>
            </div>
          )
        return condition(c, lookup).map((content, j) => (
          <Line key={`${i}-${j}`} conj={j === 0 ? conj : ''} depth={depth}>{content}</Line>
        ))
      })}
    </>
  )
}

function Line({ conj, depth, children }: { conj: string; depth: number; children: ReactNode }) {
  return (
    <div className="pgm-line" style={{ paddingLeft: depth * 22 }}>
      <span className={`pgm-conj ${conj === 'Or' ? 'or' : ''}`}>{conj}</span>
      <span className="pgm-text">{children}</span>
    </div>
  )
}

/** A condition can take more than one line (e.g. From … / To …). */
export function condition(c: PCondition, lookup: Lookup): ReactNode[] {
  switch (c.type) {
    case 'status':
      return [<>Status <NodeRef address={c.node} lookup={lookup} /> {opWord(c.op)} <Val>{formatLevel(c.value)}</Val>{c.prop !== 'ST' && <span className="muted"> ({c.prop})</span>}</>]
    case 'control':
      return [<>Control <NodeRef address={c.node} lookup={lookup} /> {c.op === 'ISNOT' ? 'is not' : 'is'} switched <Val>{cmdName(c.cmd)}</Val>{c.value && <> <Val>{formatLevel(c.value)}</Val></>}</>]
    case 'var':
      return [<><VarRef type={c.varType} id={c.varId} lookup={lookup} /> {opWord(c.op)} {c.rhsVar ? <VarRef type={c.rhsVar.varType} id={c.rhsVar.varId} lookup={lookup} /> : <Val>{formatPlain(c.value)}</Val>}</>]
    case 'program':
      return [<>Program <ProgramRef id={c.refId} lookup={lookup} /> is <Val>{c.state === 'false' ? 'False' : 'True'}</Val></>]
    case 'schedule':
      return schedule(c, lookup)
    case 'raw':
      return [<Raw xml={c.xml} />]
    default:
      return []
  }
}

function schedule(c: Extract<PCondition, { type: 'schedule' }>, lookup: Lookup): ReactNode[] {
  const lines: ReactNode[] = []
  if (c.days?.length) lines.push(<>On <Val>{c.days.map(day).join(', ')}</Val></>)
  if (c.at) lines.push(<>Time is <Val>{formatTime(c.at, lookup)}</Val></>)
  if (c.from) lines.push(<>From <Val>{formatTime(c.from, lookup)}</Val></>)
  if (c.to) lines.push(<>To <Val>{formatTime(c.to, lookup)}</Val> <span className="muted">({c.to.dayOffset ? (c.to.dayOffset === 1 ? 'next day' : `+${c.to.dayOffset} days`) : 'same day'})</span></>)
  if (c.for !== undefined) lines.push(<>For <Val>{formatDuration(c.for)}</Val></>)
  if (c.raw) lines.push(<Raw xml={c.raw} />)
  return lines
}

// ---------------------------------------------------------------- actions

function Actions({ list, lookup }: { list: PAction[]; lookup: Lookup }) {
  if (list.length === 0) return <div className="pgm-empty">No actions.</div>
  return (
    <>
      {list.map((a, i) => (
        <Line key={i} conj="" depth={0}>{action(a, lookup)}</Line>
      ))}
    </>
  )
}

export const PROGRAM_ACTIONS: Record<string, [string, string]> = {
  runif: ['Run program', '(If)'],
  runthen: ['Run program', '(Then path)'],
  runelse: ['Run program', '(Else path)'],
  stop: ['Stop program', ''],
  enable: ['Enable program', ''],
  disable: ['Disable program', ''],
  rebootrun: ['Set program', 'to run at startup'],
  rebootnotrun: ['Set program', 'not to run at startup'],
}

export const VAR_ASSIGN: Record<string, string> = {
  EQ: '=', ADD: '+=', SUB: '−=', MUL: '×=', DIV: '÷=', MOD: '%=', AND: '&=', OR: '|=', XOR: '^=', INIT: 'Init to', RAND: '= random',
}

export function action(a: PAction, lookup: Lookup): ReactNode {
  switch (a.type) {
    case 'cmd':
      return <>Set <NodeRef address={a.node} lookup={lookup} /> <Val>{a.value ? formatLevel(a.value) : cmdName(a.cmd)}</Val></>
    case 'wait':
      return <>Wait <Val>{formatDuration(a.seconds)}</Val>{a.random && <span className="muted"> (random)</span>}</>
    case 'repeat':
      return a.times !== undefined
        ? <>Repeat <Val>{a.times} times</Val>{a.random && <span className="muted"> (random)</span>}</>
        : <>Repeat every <Val>{formatDuration(a.every ?? 0)}</Val>{a.random && <span className="muted"> (random)</span>}</>
    case 'var':
      return <><VarRef type={a.varType} id={a.varId} lookup={lookup} /> {VAR_ASSIGN[a.op] ?? a.op} {a.rhsVar ? <VarRef type={a.rhsVar.varType} id={a.rhsVar.varId} lookup={lookup} /> : <Val>{formatPlain(a.value)}</Val>}</>
    case 'program': {
      const [before, after] = PROGRAM_ACTIONS[a.action] ?? [a.action, '']
      return <>{before} <ProgramRef id={a.refId} lookup={lookup} />{after && <> {after}</>}</>
    }
    case 'net': {
      const name = lookup.resource(a.resourceId)
      const label = a.kind === 'wol' ? 'Wake on LAN' : a.kind === 'resource' ? 'Network resource' : `Network command ${a.cmd}`
      return name
        ? <>{label} <Ref>{name}</Ref></>
        : <>{label} <Missing title="This id is not in the controller's network resource list">#{a.resourceId}</Missing></>
    }
    case 'notify':
      return <>Send notification to group <Val>{a.group}</Val>{a.content && <> with content <Val>{a.content}</Val></>}</>
    case 'raw':
      return <Raw xml={a.xml} />
  }
}

// ---------------------------------------------------------------- references & values

const Val = ({ children }: { children: ReactNode }) => <span className="pgm-val">{children}</span>
const Ref = ({ children, title }: { children: ReactNode; title?: string }) => <span className="pgm-ref" title={title}>'{children}'</span>
const Missing = ({ children, title }: { children: ReactNode; title?: string }) => <span className="pgm-missing" title={title}>{children}</span>
const Raw = ({ xml }: { xml: string }) => (
  <span className="pgm-raw" title="Not yet understood by this app; shown as stored on the controller">{xml}</span>
)

function NodeRef({ address, lookup }: { address: string; lookup: Lookup }) {
  const n = lookup.node(address)
  return n
    ? <Ref title={`${n.isScene ? 'Scene' : 'Device'} ${address}`}>{n.name}</Ref>
    : <Missing title="This device or scene no longer exists on the controller">missing device {address}</Missing>
}

function VarRef({ type, id, lookup }: { type: number; id: number; lookup: Lookup }) {
  const name = lookup.variable(type, id)
  return name
    ? <span className="pgm-var" title={`${type === 1 ? 'Integer' : 'State'} variable ${id}`}>${name}</span>
    : <Missing>missing {type === 1 ? 'integer' : 'state'} variable {id}</Missing>
}

function ProgramRef({ id, lookup }: { id: string; lookup: Lookup }) {
  const name = lookup.program(id)
  return name ? <Ref title={`Program ${id}`}>{name}</Ref> : <Missing>missing program {id}</Missing>
}

const OPS: Record<string, string> = { IS: 'is', ISNOT: 'is not', LT: '<', LE: '<=', GT: '>', GE: '>=', '=': 'is', '!=': 'is not', '<': '<', '<=': '<=', '>': '>', '>=': '>=' }
const opWord = (op: string) => OPS[op] ?? op

export const CMD_NAMES: Record<string, string> = {
  DON: 'On', DOF: 'Off', DFON: 'Fast On', DFOF: 'Fast Off', QUERY: 'Query', BRT: 'Brighten', DIM: 'Dim',
  BEEP: 'Beep', BMAN: 'Start manual change', SMAN: 'Stop manual change', LOCK: 'Lock', UNLOCK: 'Unlock',
}
const cmdName = (cmd: string) => CMD_NAMES[cmd] ?? cmd

/** Device levels: uom 51 = percent, 100 = 0–255 Insteon level. 0 is Off, full is On. */
function formatLevel(v?: PValue | null): string {
  if (!v) return ''
  const n = Number(v.value) / 10 ** (v.prec || 0)
  if (Number.isNaN(n)) return v.value
  if (v.uom === '51') return n === 0 ? 'Off' : n === 100 ? 'On' : `${n}%`
  if (v.uom === '100') return n === 0 ? 'Off' : n === 255 ? 'On' : `${Math.round((n / 255) * 100)}%`
  return String(n)
}

const formatPlain = (v?: PValue | null) => (v ? String(Number(v.value) / 10 ** (v.prec || 0)) : '')

export function formatDuration(total: number): string {
  if (total === 0) return '0 seconds'
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const parts = [h && `${h} hour${h > 1 ? 's' : ''}`, m && `${m} minute${m > 1 ? 's' : ''}`, s && `${s} second${s > 1 ? 's' : ''}`].filter(Boolean)
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : String(parts[0])
}

export function clock(secs: number): string {
  const h = Math.floor(secs / 3600) % 24
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${String(m).padStart(2, '0')}${s ? `:${String(s).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`
}

function formatTime(t: PTime, lookup: Lookup): string {
  const secs = t.seconds ?? 0
  switch (t.kind) {
    case 'time':
      return clock(secs)
    case 'sunrise':
    case 'sunset': {
      const name = t.kind === 'sunrise' ? 'Sunrise' : 'Sunset'
      return secs === 0 ? name : `${name} ${secs < 0 ? '−' : '+'} ${formatDuration(Math.abs(secs))}`
    }
    case 'lastRun':
      return `Last run time of '${lookup.program(t.refId ?? '') ?? t.refId}' + ${formatDuration(secs)}`
    default:
      return t.xml ?? '?'
  }
}


export const DAYS: Record<string, string> = { sun: 'Sun', mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' }
const day = (d: string) => DAYS[d] ?? d
