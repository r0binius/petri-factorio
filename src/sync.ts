import * as Y from 'yjs'

/** Relays raw Yjs updates through the room's Durable Object; reconnects forever. */
export function connect(doc: Y.Doc, room: string, onStatus: (online: boolean) => void) {
  let ws: WebSocket
  // A drag makes ~60 updates/s and the room saves on every message: send them merged, a few times a second.
  let pending: Uint8Array[] = [], timer = 0
  const flush = () => {
    timer = 0
    if (ws.readyState === WebSocket.OPEN) ws.send(Y.mergeUpdates(pending) as Uint8Array<ArrayBuffer>)
    pending = [] // when offline, onopen sends the whole state anyway
  }
  doc.on('update', (u: Uint8Array, origin: unknown) => {
    if (origin === 'remote') return
    pending.push(u)
    timer ||= setTimeout(flush, 150)
  })
  const open = () => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/${room}`)
    ws.binaryType = 'arraybuffer'
    // Send our whole state on (re)connect so edits made while offline are not lost.
    ws.onopen = () => { onStatus(true); ws.send(Y.encodeStateAsUpdate(doc) as Uint8Array<ArrayBuffer>) }
    ws.onmessage = e => Y.applyUpdate(doc, new Uint8Array(e.data), 'remote')
    ws.onclose = () => { onStatus(false); setTimeout(open, 2000) }
  }
  open()
}
