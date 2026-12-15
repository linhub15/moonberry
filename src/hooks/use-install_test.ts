import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useInstall } from "./use-install";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function launch({
  standalone = false,
  ios = false,
  lookup,
}: { standalone?: boolean; ios?: boolean; lookup?: () => Promise<{ platform: string }[]> } = {}) {
  const mode = Object.assign(new EventTarget(), { matches: standalone });
  vi.stubGlobal("matchMedia", () => mode);
  vi.stubGlobal("navigator", { standalone: ios, getInstalledRelatedApps: lookup });
  return renderHook(useInstall).result;
}

it("hides the install button in standalone mode", () => {
  expect(launch({ standalone: true }).current.available).toBe(false);
});
it("recognizes an iOS home screen launch", () => {
  expect(launch({ ios: true }).current.available).toBe(false);
});
it("keeps manual instructions available when detection is blocked", async () => {
  const result = launch({
    lookup: async () => {
      throw new Error("Unavailable");
    },
  });
  await waitFor(() => expect(result.current.available).toBe(true));
});
it("detects an existing installation in a tab and rechecks on focus", async () => {
  const lookup = vi
    .fn()
    .mockResolvedValueOnce([{ platform: "webapp" }])
    .mockResolvedValue([]);
  const result = launch({ lookup });
  await act(async () => {});
  expect(lookup).toHaveBeenCalledOnce();
  expect(result.current.available).toBe(false);
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
  expect(result.current.available).toBe(true);
});
it("closes the sheet after installation even if a previous lookup finishes later", async () => {
  const result = launch({
    lookup: vi.fn().mockResolvedValue([]),
  });
  await waitFor(() => expect(result.current.available).toBe(true));
  act(() => result.current.setOpen(true));
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("appinstalled"));
  });
  expect(result.current.open).toBe(false);
  expect(result.current.available).toBe(false);
});
