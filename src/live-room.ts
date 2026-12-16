import type {
  DurableObjectState,
  WebSocket,
  WebSocketPair as Pair,
} from "@cloudflare/workers-types";
declare const WebSocketPair: typeof Pair;

// Hibernation retains the sockets without a resident Worker, timer or database.
export class LiveRoom {
  constructor(private state: DurableObjectState) {}
  fetch(request: Request) {
    if (request.method === "POST") {
      const topic = new URL(request.url).pathname.slice(1);
      if (topic !== "journal" && topic !== "family") return new Response(null, { status: 400 });
      for (const socket of this.state.getWebSockets()) {
        try {
          socket.send(topic);
        } catch {
          socket.close(1011, "Reconnect");
        }
      }
      return new Response(null, { status: 204 });
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response(null, { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    this.state.acceptWebSocket(server);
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
