import type {
  DurableObjectState,
  WebSocket,
  WebSocketPair as Pair,
} from "@cloudflare/workers-types";
declare const WebSocketPair: typeof Pair;

export class LiveRoom {
  constructor(private state: DurableObjectState) {}
  fetch(request: Request) {
    const tab = request.headers.get("X-Moonberry-Tab");
    const tag = tab && /^[a-f0-9-]{36}$/i.test(tab) ? tab : null;
    if (request.method === "POST") {
      const topic = new URL(request.url).pathname.slice(1);
      if (topic !== "journal" && topic !== "family") return new Response(null, { status: 400 });
      for (const socket of this.state.getWebSockets()) {
        try {
          if (topic === "journal" && tag && this.state.getTags(socket).includes(tag)) continue;
          socket.send(topic);
        } catch {
          socket.close(1011, "Reconnect");
        }
      }
      return new Response(null, { status: 204 });
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response(null, { status: 426 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.state.acceptWebSocket(server, tag ? [tag] : []);
    const init = { status: 101, webSocket: client };
    return new Response(null, init);
  }
  webSocketMessage(socket: WebSocket) {
    socket.close(1008, "Receive only");
  }
  webSocketClose(socket: WebSocket) {
    socket.close(1000);
  }
  webSocketError(socket: WebSocket) {
    socket.close(1011);
  }
}
