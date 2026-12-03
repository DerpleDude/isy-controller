// A pretend ISY994 for demos, screenshots and trying isy-controller without hardware.
// It answers the REST, SOAP and event-subscription calls isy-controller uses, with a made-up home.
// Commands change the in-memory state and emit live events; program edits, backups and restores
// are accepted but not kept. No dependencies: `node server.mjs` (port 9080, any user/password).

import http from 'node:http'
import crypto from 'node:crypto'

const PORT = Number(process.env.PORT ?? 9080)
const UUID = '00:21:b9:00:00:01'

// ---------------------------------------------------------------- the made-up home

const folders = [
  ['1001', 'Living Room'], ['1002', 'Kitchen'], ['1003', 'Bedrooms'], ['1004', 'Outside'], ['1005', 'Garage'],
]

// address, name, folder, nodeDefId, type, status 0-255, on level 0-255, ramp rate index, comm error
const devices = [
  ['1A 2B 3C 1', 'Living Room Lamp', '1001', 'DimmerLampSwitch_ADV', '1.32.69.0', 191, 255, 28],
  ['1A 2B 3D 1', 'Living Room Ceiling', '1001', 'DimmerLampSwitch_ADV', '1.32.69.0', 0, 204, 28],
  ['1A 2B 3E 1', 'Fireplace Accent', '1001', 'RelayLampSwitch_ADV', '2.42.67.0', 255],
  ['2B 3C 4D 1', 'Kitchen Main Lights', '1002', 'DimmerLampSwitch_ADV', '1.32.69.0', 255, 255, 27],
  ['2B 3C 4E 1', 'Island Pendants', '1002', 'DimmerLampSwitch_ADV', '1.32.69.0', 128, 115, 28],
  ['2B 3C 4F 1', 'Under-Cabinet Lights', '1002', 'RelayLampOnly', '2.31.68.0', 0],
  ['3C 4D 5E 1', 'Primary Bedroom Lights', '1003', 'DimmerLampSwitch_ADV', '1.32.69.0', 0, 178, 24],
  ['3C 4D 5F 1', 'Bedside Lamp', '1003', 'DimmerLampSwitch', '1.14.65.0', 64, 128, 25],
  ['4D 5E 6F 1', 'Porch Light', '1004', 'RelayLampSwitch_ADV', '2.42.67.0', 255],
  ['4D 5E 70 1', 'Backyard String Lights', '1004', 'DimmerLampSwitch_ADV', '1.32.69.0', 0, 255, 28],
  ['4D 5E 71 1', 'Driveway Floodlight', '1004', 'RelayLampSwitch_ADV', '2.42.67.0', 0],
  ['5E 6F 7A 1', 'Garage Door Sensor', '1005', 'BinaryControl_ADV', '7.0.65.0', 0],
  ['5E 6F 7B 1', 'Garage Door Relay', '1005', 'RelayLampOnly', '7.0.65.0', 0],
  ['6F 7A 8B 1', 'Hallway Mini Remote', null, 'RemoteLinc2_ADV', '0.27.57.0', 0],
  ['7A 8B 9C 1', 'Basement Light', null, 'DimmerLampSwitch_ADV', '1.32.69.0', 0, 255, 28, true],
].map(([address, name, folder, nodeDefId, type, st, ol, rr, error]) => ({ address, name, folder, nodeDefId, type, st, ol, rr, error: !!error }))
const device = (a) => devices.find((d) => d.address === a)

// address, name, folder, members [address, controller?], responder levels {address: [on level %, ramp index]}
const scenes = [
  ['23001', 'Movie Time', '1001', [['1A 2B 3C 1'], ['1A 2B 3D 1'], ['1A 2B 3E 1']], { '1A 2B 3C 1': [20, 25], '1A 2B 3D 1': [0, 25], '1A 2B 3E 1': [100] }],
  ['23002', 'Kitchen Morning', '1002', [['2B 3C 4D 1', true], ['2B 3C 4E 1'], ['2B 3C 4F 1']], { '2B 3C 4D 1': [100, 28], '2B 3C 4E 1': [60, 27], '2B 3C 4F 1': [100] }],
  ['23003', 'All Outside Lights', '1004', [['4D 5E 6F 1'], ['4D 5E 70 1'], ['4D 5E 71 1']], { '4D 5E 6F 1': [100], '4D 5E 70 1': [80, 26], '4D 5E 71 1': [100] }],
  ['23004', 'Goodnight', null, [['6F 7A 8B 1', true], ['3C 4D 5E 1'], ['3C 4D 5F 1'], ['1A 2B 3C 1'], ['1A 2B 3D 1']], { '3C 4D 5E 1': [0, 24], '3C 4D 5F 1': [15, 24], '1A 2B 3C 1': [0, 25], '1A 2B 3D 1': [0, 25] }],
].map(([address, name, folder, members, levels]) => ({ address, name, folder, members, levels }))

// Programs: decimal id, parent, name, folder?, if, then, else (exactly the controller's D2D XML)
const and = '<and />', or = '<or />'
const status = (node, value, op = 'IS') => `<status id="ST" node="${node}" op="${op}"><val uom="51" prec="0">${value}</val></status>`
const cmd = (node, id, level) => `<cmd id="${id}" node="${node}">${level === undefined ? '' : `<p id=""><val uom="51" prec="0">${level}</val></p>`}</cmd>`
const variable = (type, id, op, value) => `<var id="${id}" type="${type}"><op>${op}</op><val prec="0">${value}</val></var>`
const programs = [
  [1, 0, 'My Programs', true],
  [2, 1, 'Lighting', true],
  [3, 1, 'Security', true],
  [10, 2, 'Porch Light at Sunset', false,
    `${and}<schedule><from><sunset>-900</sunset></from><to><time>82800</time></to></schedule>`,
    cmd('4D 5E 6F 1', 'DON'), cmd('4D 5E 6F 1', 'DOF')],
  [11, 2, 'Movie Time Dimming', false,
    `${and}<control op="IS" node="1A 2B 3C 1" id="DFON" />`,
    `${cmd('23001', 'DON')}<wait><seconds>2</seconds></wait>${cmd('1A 2B 3D 1', 'DOF')}`, ''],
  [12, 2, 'Kitchen Morning Routine', false,
    `${and}<schedule><daysofweek><mon /><tue /><wed /><thu /><fri /></daysofweek><at><time>23400</time></at></schedule>${and}${variable(2, 1, 'IS', 0)}`,
    `${cmd('23002', 'DON')}<wait><minutes>45</minutes></wait>${cmd('2B 3C 4F 1', 'DOF')}`, ''],
  [13, 3, 'Garage Left Open at Night', false,
    `${and}${status('5E 6F 7A 1', 100)}${and}<schedule><from><time>75600</time></from><to><time>21600</time><day>1</day></to></schedule>`,
    `<wait><minutes>10</minutes></wait>${cmd('4D 5E 71 1', 'DON')}${variable(1, 1, 'ADD', 1)}<repeat><every><minutes>15</minutes></every></repeat>${cmd('4D 5E 71 1', 'DFON')}`,
    cmd('4D 5E 71 1', 'DOF')],
  [14, 3, 'Away Mode Lights', false,
    `${and}${variable(2, 1, 'IS', 1)}${and}<paren>${and}<schedule><from><sunset>0</sunset></from><to><time>84600</time></to></schedule>${or}${variable(2, 3, 'IS', 1)}</paren>`,
    `${cmd('1A 2B 3C 1', 'DON', 60)}<wait><minutes>45</minutes><random /></wait>${cmd('1A 2B 3C 1', 'DOF')}${cmd('3C 4D 5F 1', 'DON', 30)}<wait><minutes>20</minutes><random /></wait>${cmd('3C 4D 5F 1', 'DOF')}`,
    cmd('1A 2B 3C 1', 'DOF')],
  [15, 3, 'Arrive Home', false,
    `${and}${variable(2, 1, 'IS', 0)}${and}${status('5E 6F 7A 1', 100)}`,
    `${cmd('2B 3C 4D 1', 'DON')}${cmd('1A 2B 3C 1', 'DON', 75)}<runthen>14</runthen>`, ''],
  [16, 1, 'Nightly Device Query', false,
    `${and}<schedule><at><time>10800</time></at></schedule>`, cmd(UUID, 'QUERY'), ''],
].map(([id, parent, name, isFolder, ifs = '', thens = '', elses = '']) => ({ id, parent, name, isFolder, ifs, thens, elses }))
const programState = {
  10: { status: true, enabled: true, last: '2026/12/03  4:29:20 PM', next: '2026/12/04  4:28:41 PM' },
  11: { status: false, enabled: true, last: '2026/12/02  8:14:03 PM' },
  12: { status: false, enabled: true, last: '2026/12/03  6:30:00 AM', next: '2026/12/04  6:30:00 AM' },
  13: { status: false, enabled: true, last: '2026/12/02  9:00:00 PM', next: '2026/12/03  9:00:00 PM' },
  14: { status: false, enabled: false },
  15: { status: true, enabled: true, last: '2026/12/03  5:52:17 PM' },
  16: { status: true, enabled: true, last: '2026/12/03  3:00:00 AM', next: '2026/12/04  3:00:00 AM' },
}

// type 1 = integer, 2 = state: id, name, value, init
const variables = { 1: [[1, 'GarageAlerts', 2, 0], [2, 'LastWakeHour', 6, 6]], 2: [[1, 'Away', 0, 0], [2, 'isNight', 1, 0], [3, 'GuestMode', 0, 0]] }

// ---------------------------------------------------------------- XML

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const hex4 = (n) => n.toString(16).toUpperCase().padStart(4, '0')
const fmtLevel = (v) => (v === 0 ? 'Off' : v === 255 ? 'On' : `${Math.round((v / 255) * 100)}%`)
const RR = ['9.0 minutes', '8.0 minutes', '7.0 minutes', '6.0 minutes', '5.0 minutes', '4.5 minutes', '4.0 minutes', '3.5 minutes', '3.0 minutes', '2.5 minutes', '2.0 minutes', '1.5 minutes', '1.0 minute', '47.0 seconds', '43.0 seconds', '38.5 seconds', '34.0 seconds', '32.0 seconds', '30.0 seconds', '28.0 seconds', '26.0 seconds', '23.5 seconds', '21.5 seconds', '19.0 seconds', '8.5 seconds', '6.5 seconds', '4.5 seconds', '2.0 seconds', '0.5 seconds', '0.3 seconds', '0.2 seconds', '0.1 seconds']
const props = (d) =>
  [
    d.ol !== undefined && `<property id="OL" value="${d.ol}" formatted="${fmtLevel(d.ol) === 'On' ? '100%' : fmtLevel(d.ol)}" uom="100" />`,
    d.rr !== undefined && `<property id="RR" value="${d.rr}" formatted="${RR[d.rr]}" uom="25" />`,
    `<property id="ST" value="${d.st}" formatted="${fmtLevel(d.st)}" uom="100" />`,
    d.error && '<property id="ERR" value="1" formatted="1" uom="25" />',
  ].filter(Boolean).join('')

const nodesXml = () =>
  '<?xml version="1.0" encoding="UTF-8"?><nodes><root></root>' +
  folders.map(([a, n]) => `<folder flag="0"><address>${a}</address><name>${esc(n)}</name></folder>`).join('') +
  devices.map((d) => `<node flag="128" nodeDefId="${d.nodeDefId}"><address>${d.address}</address><name>${esc(d.name)}</name>${d.folder ? `<parent type="3">${d.folder}</parent>` : ''}<type>${d.type}</type><enabled>true</enabled><pnode>${d.address}</pnode><property id="ST" value="${d.st}" formatted="${fmtLevel(d.st)}" uom="100" /></node>`).join('') +
  `<group flag="12" nodeDefId="InsteonDimmer"><address>${UUID}</address><name>Demo Home</name><family>6</family><members>${devices.map((d) => `<link type="0">${d.address}</link>`).join('')}</members></group>` +
  scenes.map((s) => `<group flag="132" nodeDefId="InsteonDimmer"><address>${s.address}</address><name>${esc(s.name)}</name>${s.folder ? `<parent type="3">${s.folder}</parent>` : ''}<members>${s.members.map(([a, c]) => `<link type="${c ? 16 : 32}">${a}</link>`).join('')}</members></group>`).join('') +
  '</nodes>'

const statusXml = () => `<?xml version="1.0" encoding="UTF-8"?><nodes>${devices.map((d) => `<node id="${d.address}">${props(d)}</node>`).join('')}</nodes>`

const programsXml = () =>
  '<?xml version="1.0" encoding="UTF-8"?><programs>' +
  programs.map((p) => {
    const s = programState[p.id] ?? { status: true, enabled: true }
    const parent = p.parent ? ` parentId="${hex4(p.parent)}"` : ''
    if (p.isFolder) return `<program id="${hex4(p.id)}"${parent} status="true" folder="true"><name>${esc(p.name)}</name><lastRunTime /><lastFinishTime /></program>`
    return `<program id="${hex4(p.id)}"${parent} status="${s.status}" folder="false" enabled="${s.enabled}" runAtStartup="false" running="idle"><name>${esc(p.name)}</name><lastRunTime>${s.last ?? ''}</lastRunTime><lastFinishTime>${s.last ?? ''}</lastFinishTime>${s.next ? `<nextScheduledRunTime>${s.next}</nextScheduledRunTime>` : ''}</program>`
  }).join('') + '</programs>'

const d2dXml = () =>
  '<?xml version="1.0"?><key>DEMO.0001</key><triggers>' +
  programs.map((p) => `<d2d><trigger><id>${p.id}</id><name>${esc(p.name)}</name><parent>${p.parent}</parent>${p.isFolder ? '<folder />' : ''}<if>${p.ifs}</if><then>${p.thens}</then><else>${p.elses}</else><comment></comment></trigger></d2d>`).join('') +
  '</triggers>'

const ntp = (h, m) => {
  const now = new Date()
  return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), h, m) - Date.UTC(1900, 0, 1)) / 1000)
}
const now1900 = () => {
  const n = new Date()
  return Math.round((Date.UTC(n.getFullYear(), n.getMonth(), n.getDate(), n.getHours(), n.getMinutes(), n.getSeconds()) - Date.UTC(1900, 0, 1)) / 1000)
}

const features = [['21010', 'OpenADR', false], ['21040', 'Networking Module', true], ['21050', 'AMI Electricity Meter', false], ['21075', 'Portal Integration - UDI', true], ['21090', 'Z-Wave', false], ['21100', 'Elk Security System', false]]
const configXml = () => `<?xml version="1.0" encoding="UTF-8"?><configuration><app>Insteon_UD994</app><app_version>5.3.2</app_version><app_full_version>5.3.2</app_full_version><platform>ISY-C-994</platform><build_timestamp>2021-01-24-15:54:11</build_timestamp><root><id>${UUID}</id><name>Demo Home</name></root><product><id>1110</id><desc>ISY 994i 1024 IR</desc></product><features>${features.map(([id, d, i]) => `<feature><id>${id}</id><desc>${d}</desc><isInstalled>${i}</isInstalled><isAvailable>true</isAvailable></feature>`).join('')}</features><triggers><maxTriggers>2048</maxTriggers></triggers><variables>true</variables><nodedefs>true</nodedefs><security v="3.3">SSL</security></configuration>`

const linksXml = (sceneId) => {
  const s = scenes.find((x) => x.address === sceneId)
  if (!s) return '<?xml version="1.0" encoding="UTF-8"?><RestResponse succeeded="false"><status>404</status></RestResponse>'
  const rsp = s.members.filter(([, c]) => !c).map(([a]) => {
    const d = device(a)
    const [ol, rr] = s.levels[a] ?? [100, 28]
    const dimmer = d.nodeDefId.includes('Dimmer')
    return `<link linkdef="${dimmer ? 'I_DIMMER' : 'I_RELAY'}" type="native" node="${a}"><p id="OL"><val uom="51" prec="0">${ol}</val></p>${dimmer ? `<p id="RR"><val uom="25" prec="0">${rr ?? 28}</val></p>` : ''}</link>`
  }).join('')
  const controllers = [s.address, ...s.members.filter(([, c]) => c).map(([a]) => a)]
  return `<?xml version="1.0" encoding="UTF-8"?><groups><group id="${s.address}">${controllers.map((c) => `<ctl id="${c}"><rsp>${rsp}</rsp></ctl>`).join('')}</group></groups>`
}

const ok = '<?xml version="1.0" encoding="UTF-8"?><RestResponse succeeded="true"><status>200</status></RestResponse>'
const soapOk = '<?xml version="1.0" encoding="UTF-8"?><s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"><s:Body><UDIDefaultResponse><status>200</status><info>n/a</info></UDIDefaultResponse></s:Body></s:Envelope>'

// ---------------------------------------------------------------- live events (minimal WebSocket server)

const sockets = new Set()
let seq = 0
function frame(text) {
  const payload = Buffer.from(text)
  const header = payload.length < 126 ? Buffer.from([0x81, payload.length]) : Buffer.from([0x81, 126, payload.length >> 8, payload.length & 255])
  return Buffer.concat([header, payload])
}
function emit(control, action, node = '', extra = '') {
  const xml = `<?xml version="1.0"?><Event seqnum="${seq++}" sid="uuid:1"><control>${control}</control>${action}<node>${node}</node><eventInfo></eventInfo>${extra}</Event>`
  for (const s of sockets) s.write(frame(xml))
}
function setStatus(d, value) {
  d.st = value
  emit('ST', `<action uom="100" prec="0">${value}</action>`, d.address, `<fmtAct>${fmtLevel(value)}</fmtAct>`)
}
setInterval(() => emit('_0', '<action>120</action>'), 60_000)

// ---------------------------------------------------------------- HTTP

const send = (res, body, type = 'text/xml', code = 200) => {
  res.writeHead(code, { 'Content-Type': type })
  res.end(body)
}

function command(address, cmdId, value) {
  const targets = scenes.find((s) => s.address === address)?.members.map(([a]) => device(a)) ?? [device(address)]
  for (const d of targets.filter(Boolean)) {
    if (d.nodeDefId.startsWith('Remote') || d.nodeDefId.startsWith('Binary') || d.error) continue
    if (cmdId === 'DON') setStatus(d, value !== undefined ? Math.min(255, Number(value)) : d.ol ?? 255)
    if (cmdId === 'DFON') setStatus(d, 255)
    if (cmdId === 'DOF' || cmdId === 'DFOF') setStatus(d, 0)
    if (cmdId === 'BRT') setStatus(d, Math.min(255, d.st + 32))
    if (cmdId === 'DIM') setStatus(d, Math.max(0, d.st - 32))
    if (cmdId === 'OL') { d.ol = Math.round((Number(value) / 100) * 255); emit('OL', `<action uom="100" prec="0">${d.ol}</action>`, d.address, `<fmtAct>${fmtLevel(d.ol)}</fmtAct>`) }
    if (cmdId === 'RR') { d.rr = Number(value); emit('RR', `<action uom="25" prec="0">${d.rr}</action>`, d.address, `<fmtAct>${RR[d.rr]}</fmtAct>`) }
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://demo')
  const path = decodeURIComponent(url.pathname)
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    if (req.method === 'POST' && path === '/services') {
      const action = /<u:(\w+)/.exec(body)?.[1]
      if (action === 'GetAllD2D') return send(res, d2dXml())
      if (action === 'GetSysConfFiles') return send(res, '<?xml version="1.0"?><dir name="/CONF"></dir>')
      return send(res, soapOk)
    }
    if (req.method === 'POST') return send(res, '') // program/file uploads: accepted, not kept

    if (path === '/rest/nodes') return send(res, nodesXml())
    if (path === '/rest/status') return send(res, statusXml())
    if (path === '/rest/programs') return send(res, programsXml())
    if (path === '/rest/config') return send(res, configXml())
    if (path === '/rest/time') return send(res, `<?xml version="1.0" encoding="UTF-8"?><DT><NTP>${now1900()}</NTP><TMZOffset>-18000</TMZOffset><DST>true</DST><DSTRule>NAM</DSTRule><Lat>40.712800</Lat><Long>74.006000</Long><Sunrise>${ntp(7, 6)}</Sunrise><Sunset>${ntp(16, 29)}</Sunset><IsMilitary>false</IsMilitary></DT>`)
    if (path === '/rest/network') return send(res, '<?xml version="1.0" encoding="UTF-8"?><NetworkConfig><Interface isDHCP="true" isUPnP="false"><ip>192.168.1.50</ip></Interface><WebServer><httpPort>80</httpPort><httpsPort>443</httpsPort></WebServer></NetworkConfig>')
    if (path === '/rest/sys') return send(res, '<?xml version="1.0" encoding="UTF-8"?><SystemOptions><QueryOnInit>true</QueryOnInit><NTPHost>pool.ntp.org</NTPHost><NTPEnabled>true</NTPEnabled></SystemOptions>')
    if (path === '/rest/networking/resources') return send(res, '<NetConfig><NetRule><name>Notify phone</name><id>1</id></NetRule><NetRule><name>Sonos: pause kitchen</name><id>2</id></NetRule></NetConfig>')
    const vars = /^\/rest\/vars\/(definitions|get|set|init)\/([12])(?:\/(\d+)\/(-?\d+))?$/.exec(path)
    if (vars) {
      const [, op, type, id, value] = vars
      if (op === 'definitions') return send(res, `<CList type="VAR_INT">${variables[type].map(([i, n]) => `<e id="${i}" name="${n}" />`).join('')}</CList>`)
      if (op === 'get') return send(res, `<?xml version="1.0" encoding="UTF-8"?><vars>${variables[type].map(([i, , v, init]) => `<var type="${type}" id="${i}"><init>${init}</init><prec>0</prec><val>${v}</val><ts>20261203 06:30:00</ts></var>`).join('')}</vars>`)
      const v = variables[type].find(([i]) => String(i) === id)
      if (v) v[op === 'set' ? 2 : 3] = Number(value)
      return send(res, ok)
    }
    const links = /^\/rest\/links\/groups\/([^/]+)(?:\/controllers\/[^/]+)?$/.exec(path)
    if (links) return send(res, linksXml(links[1]))
    const update = /^\/rest\/links\/groups\/([^/]+)\/controllers\/[^/]+\/responders\/([^/]+)\/update/.exec(path)
    if (update) {
      const s = scenes.find((x) => x.address === update[1])
      const cur = s?.levels[update[2]] ?? [100, 28]
      if (s) s.levels[update[2]] = [Number(url.searchParams.get('OL.51') ?? cur[0]), Number(url.searchParams.get('RR.25') ?? cur[1])]
      return send(res, ok)
    }
    const node = /^\/rest\/nodes\/(.+?)\/cmd\/(\w+)(?:\/(\d+))?/.exec(path)
    if (node) {
      command(node[1], node[2], node[3])
      return send(res, ok)
    }
    if (path.startsWith('/rest/query') || path.startsWith('/rest/programs/')) return send(res, ok)
    send(res, '<?xml version="1.0" encoding="UTF-8"?><RestResponse succeeded="false"><status>404</status></RestResponse>', 'text/xml', 404)
  })
})

server.on('upgrade', (req, socket) => {
  if (!req.url.startsWith('/rest/subscribe')) return socket.destroy()
  const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\nSec-WebSocket-Protocol: ISYSUB\r\n\r\n`)
  sockets.add(socket)
  socket.on('data', () => {}) // ignore client frames (keep-alive pongs)
  socket.on('close', () => sockets.delete(socket))
  socket.on('error', () => sockets.delete(socket))
  socket.write(frame('<?xml version="1.0" encoding="UTF-8"?><SubscriptionResponse><SID>uuid:1</SID><duration>0</duration></SubscriptionResponse>'))
})

server.listen(PORT, () => console.log(`Demo ISY listening on :${PORT}`))
