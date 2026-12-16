import ReconnectingWebSocket from "partysocket/ws";

export const tabId = typeof window === "undefined" ? "" : crypto.randomUUID();
export const journalSignal = "moonberry:journal";

export function watchHousehold(refreshFamily: () => void) {
  let socket: ReconnectingWebSocket | undefined;
  let timer = 0;
  let interval = 0;
  let fallback = 0;
  const journal = () => window.dispatchEvent(new Event(journalSignal));
  function refresh() {
    refreshFamily();
    journal();
  }
  function schedule(ms: number) {
    if (interval === ms) return;
    interval = ms;
    window.clearInterval(timer);
    timer = window.setInterval(refresh, ms);
  }
  function stop() {
    interval = 0;
    window.clearTimeout(fallback);
    window.clearInterval(timer);
    const old = socket;
    socket = undefined;
    old?.close();
  }
  function start() {
    if (document.hidden || !navigator.onLine) {
      stop();
      return;
    }
    if (socket) return;
    schedule(30_000);
    if (!window.WebSocket) {
      refresh();
      return;
    }
    fallback = window.setTimeout(refresh, 750);
    const url = new URL("/api/live", location.href);
    url.searchParams.set("tab", tabId);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const connection = new ReconnectingWebSocket(url.href, [], {
      maxReconnectionDelay: 60_000,
      reconnectionDelayGrowFactor: 2,
      connectionTimeout: 10_000,
    });
    socket = connection;
    connection.addEventListener("open", () => {
      if (socket !== connection) return;
      window.clearTimeout(fallback);
      refresh();
      schedule(900_000);
    });
    connection.addEventListener("message", ({ data }) => {
      if (socket !== connection) return;
      if (data === "family") refreshFamily();
      if (data === "journal") journal();
    });
    connection.addEventListener("close", () => {
      if (socket === connection) {
        if (interval !== 30_000) console.debug("Live connection lost. Polling until reconnected.");
        schedule(30_000);
      }
    });
  }
  function resume() {
    if (document.hidden || !navigator.onLine) {
      stop();
      return;
    }
    if (!socket) start();
  }
  start();
  window.addEventListener("online", resume);
  window.addEventListener("offline", stop);
  window.addEventListener("pagehide", stop);
  window.addEventListener("pageshow", resume);
  document.addEventListener("visibilitychange", resume);
  return () => {
    stop();
    window.removeEventListener("online", resume);
    window.removeEventListener("offline", stop);
    window.removeEventListener("pagehide", stop);
    window.removeEventListener("pageshow", resume);
    document.removeEventListener("visibilitychange", resume);
  };
}
