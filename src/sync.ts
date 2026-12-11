import * as Y from 'yjs'

/** Relays raw Yjs updates through the room's Durable Object; reconnects forever. */
export function connect(doc: Y.Doc, room: string, onStatus: (online: boolean) => void) {
  let ws: WebSocket
  doc.on('update', (u: Uint8Array, origin: unknown) => {
    if (origin !== 'remote' && ws.readyState === WebSocket.OPEN) ws.send(u as Uint8Array<ArrayBuffer>)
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
