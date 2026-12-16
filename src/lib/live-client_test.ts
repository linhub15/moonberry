import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { journalSignal, watchHousehold } from "./live-client";

const sockets: (EventTarget & { close: () => void })[] = [];
function getSocket(index: number) {
  const socket = sockets[index];
  if (!socket) throw new Error(`Missing test socket ${index}`);
  return socket;
}
vi.mock("partysocket/ws", () => ({
  default: class extends EventTarget {
    close = vi.fn();
    constructor() {
      super();
      sockets.push(this);
    }
  },
}));
const family = vi.fn();
const journal = vi.fn();
let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  window.addEventListener(journalSignal, journal);
  stop = watchHousehold(family);
});
afterEach(() => {
  stop();
  window.removeEventListener(journalSignal, journal);
  sockets.length = 0;
  vi.clearAllMocks();
  vi.useRealTimers();
});
it("refreshes the right resource on push and reconciles at fifteen minutes", () => {
  const socket = getSocket(0);
  socket.dispatchEvent(new Event("open"));
  socket.dispatchEvent(new MessageEvent("message", { data: "journal" }));
  vi.advanceTimersByTime(899999);
  expect(journal).toHaveBeenCalledTimes(2);
  expect(family).toHaveBeenCalledTimes(1);
  socket.dispatchEvent(new MessageEvent("message", { data: "family" }));
  expect(family).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(1);
  expect(family).toHaveBeenCalledTimes(3);
  expect(journal).toHaveBeenCalledTimes(3);
});
it("loads without an upgrade and still polls when repeated connection attempts fail", () => {
  vi.advanceTimersByTime(750);
  expect(family).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 3; i++) {
    getSocket(0).dispatchEvent(new Event("close"));
    vi.advanceTimersByTime(10000);
  }
  expect(journal).toHaveBeenCalledTimes(2);
  getSocket(0).dispatchEvent(new Event("open"));
  expect(journal).toHaveBeenCalledTimes(3);
  vi.advanceTimersByTime(30000);
  expect(journal).toHaveBeenCalledTimes(3);
});
it("stops background work on pagehide and catches up on return", () => {
  window.dispatchEvent(new Event("pagehide"));
  expect(getSocket(0).close).toHaveBeenCalledOnce();
  getSocket(0).dispatchEvent(new Event("open"));
  vi.advanceTimersByTime(300000);
  expect(family).not.toHaveBeenCalled();
  window.dispatchEvent(new Event("pageshow"));
  getSocket(1).dispatchEvent(new Event("open"));
  expect(journal).toHaveBeenCalledOnce();
  expect(family).toHaveBeenCalledOnce();
});
