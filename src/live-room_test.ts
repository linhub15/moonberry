import type { DurableObjectState } from "@cloudflare/workers-types";
import { expect, it, vi } from "vitest";

import { LiveRoom } from "./live-room";

it("skips only the saving tab and still broadcasts app writes and family updates", () => {
  const sender = { send: vi.fn() },
    sibling = { send: vi.fn() },
    legacy = { send: vi.fn() };
  const tab = crypto.randomUUID();
  const room = new LiveRoom({
    getWebSockets: () => [sender, sibling, legacy],
    getTags: (socket: unknown) => (socket === sender ? [tab] : socket === legacy ? [] : ["other"]),
  } as unknown as DurableObjectState);
  function send(topic: string, source = "") {
    room.fetch(
      new Request("https://room/" + topic, {
        method: "POST",
        headers: { "X-Moonberry-Tab": source },
      }),
    );
  }
  send("journal", tab);
  expect(sender.send).not.toHaveBeenCalled();
  expect(sibling.send).toHaveBeenCalledWith("journal");
  expect(legacy.send).toHaveBeenCalledWith("journal");
  send("journal");
  send("family", tab);
  expect(sender.send.mock.calls).toEqual([["journal"], ["family"]]);
});
