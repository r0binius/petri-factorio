import { DurableObject } from 'cloudflare:workers'
import * as Y from 'yjs'

interface Env { ROOM: DurableObjectNamespace<Room> }

export default {
  async fetch(req: Request, env: Env) {
    const m = new URL(req.url).pathname.match(/^\/ws\/([\w-]{8,64})$/)
    if (!m) return new Response('not found', { status: 404 })
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 })
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req)
  },
}

// One room = one net. Holds the merged Y.Doc, relays raw Yjs updates between sockets.
export class Room extends DurableObject<Env> {
  doc = new Y.Doc()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<Uint8Array>('doc')
      if (saved) Y.applyUpdate(this.doc, saved)
    })
  }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    server.send(Y.encodeStateAsUpdate(this.doc))
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, msg: ArrayBuffer | string) {
    if (typeof msg === 'string') return
    const update = new Uint8Array(msg)
    try { Y.applyUpdate(this.doc, update) } catch { return ws.close(1003, 'bad update') }
    for (const other of this.ctx.getWebSockets()) if (other !== ws) other.send(update)
    await this.ctx.storage.put('doc', Y.encodeStateAsUpdate(this.doc))
  }

  async webSocketClose(ws: WebSocket, code: number) { ws.close(code) }
}
