import { readFile } from "node:fs/promises";

import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";

import type { CareEvent } from "../../src/lib/events";

async function openJournal(
  page: Page,
  scenario?: "mixed" | "sessions" | "milk" | "awake" | "asleep" | "month" | "week" | "weight",
  now = Date.now(),
  role = "owner",
) {
  const child = {
    id: "baby",
    name: "Mia",
    birthdate: new Date(
      now -
        (scenario === "milk" || scenario === "month" || scenario === "week" ? 35 : 3) * 86400000,
    )
      .toISOString()
      .slice(0, 10),
    gender: null,
  };
  const user = { id: "caregiver", name: "Alex" };
  function diaper(minutes: number): CareEvent {
    const start = now - minutes * 60000;
    return {
      id: crypto.randomUUID(),
      mutationId: crypto.randomUUID(),
      kind: "diaper",
      diaperType: "wet",
      start,
      end: null,
      author: user.name,
      userId: user.id,
      editedBy: user.name,
      createdAt: start,
      updatedAt: start,
      timezone: "UTC",
      title: "",
      notes: "Spare clothes",
      tags: [],
      foodType: "",
      side: "",
      unit: "",
      amount: null,
      fedAsleep: false,
      wasWakeEvidence: false,
      deleted: false,
      revision: 1,
    };
  }
  const events = Array.from({ length: 18 }, (_, i) => diaper(10 + i * 35));
  const [latest] = events;
  const oldest = events.at(-1);
  if (!latest || !oldest) throw new Error("Expected sample entries");
  oldest.notes = "";
  oldest.title = "Changed after a long walk around the neighbourhood";
  if (scenario === "sessions" || scenario === "mixed") {
    events.length = 0;
    for (const [ago, amount] of [
      [25, 40],
      [5, 20],
    ] as const) {
      events.push({
        ...diaper(ago),
        kind: "food",
        foodType: scenario === "mixed" && ago === 25 ? "breast" : "formula",
        amount,
        unit: "mL",
        notes: "",
      });
    }
    events.push(diaper(15));
    if (scenario === "mixed") {
      events.push({ ...diaper(12), kind: "food", foodType: "nursing", notes: "" });
    }
  } else if (scenario === "milk") {
    events.length = 0;
    for (let i = 0; i < 7; i++) {
      const ago = 45 + i * 198;
      events.push(
        {
          ...diaper(ago),
          kind: "food",
          foodType: "formula",
          amount: [140, 105, 120, 95, 115, 85, 70][i]!,
          unit: "mL",
        },
        { ...diaper(ago + 125), kind: "sleep", end: now - (ago + 15) * 60000 },
        { ...diaper(ago - 18), diaperType: i % 3 === 0 ? "mixed" : "wet" },
      );
    }
    for (const day of [0, 4]) {
      events.push({
        ...diaper(day * 1440 + 180),
        kind: "weight",
        diaperType: "",
        amount: 3400 - day * 30,
        unit: "g",
      });
    }
    for (const day of [0, 4]) {
      events.push({
        ...diaper(day * 1440 + 180),
        kind: "height",
        diaperType: "",
        amount: 52 - day / 4,
        unit: "cm",
      });
    }
    for (let day = 1; day < 30; day++) {
      for (let feed = 0; feed < 5; feed++) {
        const ago = day * 1440 + feed * 250 + 60;
        events.push(
          {
            ...diaper(ago),
            kind: "food",
            foodType: "breast",
            amount: 120 - day * 2 + (day % 4) * 4 + feed,
            unit: "mL",
          },
          { ...diaper(ago + 140), kind: "sleep", end: now - (ago + 10) * 60000 },
          { ...diaper(ago - 15), diaperType: feed === day % 6 ? "mixed" : "wet" },
        );
      }
    }
  } else if (scenario === "weight") {
    events.push(
      { ...diaper(1440), kind: "weight", diaperType: "", amount: 3300, unit: "g" },
      { ...diaper(60), kind: "weight", diaperType: "", amount: 3280, unit: "g" },
    );
  } else if (scenario === "month") {
    for (const hours of [36, 240]) {
      events.push(
        {
          ...diaper(hours * 60),
          kind: "weight",
          diaperType: "",
          amount: hours === 36 ? 3500 : 3300,
          unit: "g",
        },
        {
          ...diaper(hours * 60),
          kind: "height",
          diaperType: "",
          amount: hours === 36 ? 53 : 51,
          unit: "cm",
        },
      );
      const event = diaper(hours * 60);
      events.push(
        event,
        {
          ...diaper(hours * 60),
          kind: "food",
          diaperType: "",
          foodType: "formula",
          amount: 120,
          unit: "mL",
        },
        { ...diaper(hours * 60 + 60), kind: "sleep", diaperType: "", end: event.start },
      );
    }
  } else if (scenario === "week") {
    for (let day = 0; day < 6; day++) {
      for (const [offset, length] of [
        [55, 60],
        [245, 95],
        [510, 65],
        [740, 215],
        [1000, 300],
      ] as const) {
        const minutes = day * 1440 + offset + ((day * offset) % 40);
        events.push({
          ...diaper(minutes + length + day * 4),
          kind: "sleep",
          diaperType: "",
          end: now - minutes * 60000,
        });
      }
    }
  } else if (scenario) {
    const awake = scenario === "awake";
    if (!awake) {
      events.push({ ...diaper(305), kind: "sleep", diaperType: "", end: now - 304 * 60000 });
    }
    events.push(
      {
        ...diaper(149),
        kind: "food",
        diaperType: "",
        foodType: "breast",
        fedAsleep: true,
        amount: 90,
        unit: "mL",
      },
      { ...diaper(360), kind: "weight", diaperType: "", amount: 3280, unit: "g" },
    );
    events.push({
      ...diaper(awake ? 333 : 303),
      kind: "sleep",
      diaperType: "",
      notes: "",
      end: awake ? now - 30 * 60000 : null,
    });
  }
  const unexpected: string[] = [];
  page.on("pageerror", (error) => unexpected.push(error.message));
  let live: WebSocketRoute | undefined;
  let timezone: string | null = null;
  let edited: CareEvent | undefined;
  await page.routeWebSocket("**/api/live?*", (ws) => {
    live = ws;
  });
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "GET") {
      if (url.pathname === "/api/auth/get-session")
        return route.fulfill({
          json: {
            user,
            session: {
              id: "session",
              userId: user.id,
              expiresAt: new Date(now + 86400000).toISOString(),
            },
          },
        });
      if (url.pathname === "/api/family")
        return route.fulfill({
          json: {
            cacheKey: btoa("m".repeat(32)),
            user_id: user.id,
            label: user.name,
            role,
            caregivers: [
              { user_id: user.id, label: user.name, role },
              { user_id: "sam", label: "Sam", role: role === "owner" ? "viewer" : "owner" },
            ],
            children: [child],
            timezone,
          },
        });
      if (url.pathname === "/api/events" && request.headers()["x-moonberry-child"] === child.id) {
        const cursor = Number(url.searchParams.get("cursor"));
        return route.fulfill({
          json: { events: events.slice(cursor), cursor: events.length, more: false },
        });
      }
    }
    if (request.method() === "POST" && url.pathname === "/api/family") {
      const body = request.postDataJSON();
      if (body.action === "account" && body.userId === user.id) {
        timezone = body.timezone;
        return route.fulfill({ json: { label: user.name, timezone } });
      }
    }
    if (
      request.method() === "POST" &&
      url.pathname === "/api/events" &&
      request.headers()["x-moonberry-child"] === child.id
    ) {
      const { event, expectedRevision } = request.postDataJSON();
      edited = { ...event, revision: expectedRevision + 1 };
      return route.fulfill({ json: { event: edited } });
    }
    unexpected.push(request.method() + " " + url.pathname);
    return route.abort();
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Mia/ })).toBeVisible();
  await expect.poll(() => !!live).toBe(true);
  return {
    latest,
    edited: () => edited,
    remoteDiaper() {
      events.push({ ...diaper(1), author: "Sam", userId: "partner", editedBy: "Sam" });
      live!.send("journal");
    },
    verify() {
      expect(unexpected).toEqual([]);
    },
  };
}

test("a caregiver update appears in the open filtered Timeline and the row opens history", async ({
  page,
}) => {
  const journal = await openJournal(page);
  await expect(page.getByText(/Latest measurements?/)).toHaveCount(0);
  await page.locator(".snapshot.diaper").tap();
  await expect(page.locator(".event-row")).toHaveCount(18);
  journal.remoteDiaper();
  await expect(page.locator(".event-row")).toHaveCount(19);
  const row = page
    .getByRole("article")
    .filter({ has: page.locator(".event-time") })
    .first();
  await expect(row).not.toContainText("Sam");
  await row.tap({ position: { x: 20, y: 24 } });
  const sheet = page.getByRole("dialog");
  await sheet.getByText("Entry history").tap();
  await expect(sheet.getByText(/Originally logged by Sam/)).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).tap();
  await expect(sheet).toBeHidden();
  await page.evaluate(() => scrollTo(0, 700));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Timeline", exact: true }).tap();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator(".timeline-controls [aria-pressed=true]")).toContainText("Diaper");
  await page.goBack();
  await expect(page.locator(".snapshot.diaper")).toBeVisible();
  journal.verify();
});

test("height appears on Home after saving and opens its timeline", async ({ page }, testInfo) => {
  const journal = await openJournal(page, "awake");
  const card = page.locator(".snapshot.height");
  await expect(card).toHaveCount(0);
  await page.getByRole("button", { name: "Add entry", exact: true }).tap();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Height" }).tap();
  await sheet.getByRole("spinbutton", { name: "Height (cm)" }).fill("52.3");
  await sheet.getByRole("button", { name: "Save entry" }).tap();
  await expect(card).toContainText("52.3 cm");
  await expect.poll(journal.edited).toMatchObject({ kind: "height", amount: 52.3, unit: "cm" });
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("height.png") });
  await card.tap();
  await expect(page.locator(".event-row")).toContainText("52.3 cm");
  journal.verify();
});

test("sleep presets cross midnight and Now uses save time", async ({ page }, testInfo) => {
  const now = Date.parse("2026-12-16T00:03:43Z");
  await page.clock.setFixedTime(now);
  const journal = await openJournal(page, "awake", now);
  await page.getByRole("button", { name: "Fell asleep" }).tap();
  const sheet = page.getByRole("dialog");
  const start = sheet.getByRole("group", { name: "Fell asleep at" });
  await expect(start.getByRole("button", { name: "Now" })).toHaveAttribute("aria-pressed", "true");
  await start.getByRole("button", { name: "10 minutes ago" }).tap();
  await expect(start).toContainText("Dec 15, 11:53 PM");
  await sheet.getByRole("checkbox", { name: "Include wake-up time" }).tap();
  expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("picker.png") });
  await page.clock.setFixedTime(now + 120000);
  await sheet.getByRole("button", { name: "Save entry" }).tap();
  await expect.poll(journal.edited).toMatchObject({ start: now - 600000, end: now + 120000 });
  journal.verify();
});

test("custom time replaces a preset", async ({ page }, testInfo) => {
  const now = Date.parse("2026-12-16T12:03:43Z");
  await page.clock.setFixedTime(now);
  const journal = await openJournal(page, "awake", now);
  await page.getByRole("button", { name: "Fell asleep" }).tap();
  const sheet = page.getByRole("dialog");
  const below = sheet.getByRole("checkbox", { name: "Include wake-up time" });
  const before = await below.boundingBox();
  await sheet.getByRole("button", { name: "5 minutes ago", exact: true }).tap();
  await sheet.getByRole("button", { name: "Custom time" }).tap();
  await page.keyboard.press("Escape");
  await expect(sheet.locator('input[type="date"]')).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: "Change date, Today" })).toBeVisible();
  await sheet.locator('input[type="time"]').fill("11:50");
  await expect(sheet.getByRole("button", { name: "Now" })).toHaveCount(0);
  expect(await below.boundingBox()).toEqual(before);
  await page.screenshot({ path: testInfo.outputPath("time.png") });
  await sheet.getByRole("button", { name: "Back to presets" }).tap();
  await expect(sheet.getByText("Today, 11:50 AM")).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Custom time" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await below.boundingBox()).toEqual(before);
  await sheet.getByRole("button", { name: "Save entry" }).tap();
  await expect.poll(journal.edited).toMatchObject({ start: Date.parse("2026-12-16T11:50:00Z") });
  journal.verify();
});

test("changing to yesterday preserves the chosen time", async ({ page }, testInfo) => {
  const now = Date.parse("2026-12-16T01:03:43Z");
  await page.clock.setFixedTime(now);
  const journal = await openJournal(page, undefined, now);
  await page.getByRole("button", { name: "Fell asleep" }).tap();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Custom time" }).tap();
  await page.keyboard.press("Escape");
  await sheet.locator('input[type="time"]').fill("23:50");
  await sheet.getByRole("button", { name: "Change date, Today" }).tap();
  await page.keyboard.press("Escape");
  await sheet.locator('input[type="date"]').fill("2026-12-15");
  await page.screenshot({ path: testInfo.outputPath("date.png") });
  await sheet.getByRole("button", { name: "Change time, 11:50 PM" }).tap();
  await page.keyboard.press("Escape");
  await expect(sheet.getByRole("button", { name: "Change date, Dec 15" })).toBeVisible();
  await sheet.getByRole("button", { name: "Save entry" }).tap();
  await expect.poll(journal.edited).toMatchObject({ start: Date.parse("2026-12-15T23:50:00Z") });
  journal.verify();
});

test("long forms keep Close and Save visible while the body scrolls", async ({ page }) => {
  const journal = await openJournal(page);
  await page.getByRole("button", { name: "Add entry", exact: true }).tap();
  await page.getByRole("dialog").getByRole("button", { name: "Food" }).tap();
  const sheet = page.getByRole("dialog");
  await sheet.getByText("Notes, title & tags").tap();
  const close = sheet.getByRole("button", { name: "Close" });
  const save = sheet.getByRole("button", { name: "Save entry" });
  const body = sheet.locator(".sheet-body");
  await expect(close).toBeInViewport({ ratio: 1 });
  await expect(save).toBeInViewport({ ratio: 1 });
  await body.evaluate((el) => (el.scrollTop = 0));
  const before = await Promise.all([close.boundingBox(), save.boundingBox()]);
  await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
  expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await Promise.all([close.boundingBox(), save.boundingBox()])).toEqual(before);
  expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await close.tap();
  await expect(sheet).toBeHidden();
  journal.verify();
});

test("changing time zone changes the editor clock without moving a saved entry", async ({
  page,
}) => {
  const journal = await openJournal(page);
  await page.getByRole("button", { name: "Settings", exact: true }).tap();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: /My account/ }).tap();
  await sheet.getByRole("combobox", { name: /Time zone/i }).tap();
  await page.getByPlaceholder("Search by city").fill("Edmonton");
  await page.getByRole("option", { name: "America/Edmonton" }).tap();
  await sheet.getByRole("button", { name: "Save changes" }).tap();
  await expect(sheet.getByRole("status")).toContainText("saved");
  await sheet.getByRole("button", { name: "Close" }).tap();
  await page.locator(".snapshot.diaper").tap();
  await page.locator(".event-open").first().tap();
  const expected = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Edmonton",
    dateStyle: "short",
    timeStyle: "short",
  })
    .format(journal.latest.start)
    .replace(" ", "T");
  await sheet.getByRole("button", { name: "Custom time" }).tap();
  await page.keyboard.press("Escape");
  await expect(sheet.locator('input[name="start"]')).toHaveValue(expected.slice(11));
  await sheet.getByRole("button", { name: /Change date/ }).tap();
  await page.keyboard.press("Escape");
  await expect(sheet.locator('input[type="date"]')).toHaveValue(expected.slice(0, 10));
  await sheet.getByRole("button", { name: "Save entry" }).tap();
  await expect
    .poll(journal.edited)
    .toMatchObject({ id: journal.latest.id, start: journal.latest.start, timezone: "UTC" });
  journal.verify();
});

for (const state of ["awake", "asleep"] as const) {
  test(`sleep total opens history independently of the quick timer while ${state}`, async ({
    page,
  }, testInfo) => {
    const awake = state === "awake";
    const journal = await openJournal(page, state);
    const cards = page.locator(".snapshot");
    await expect(cards).toHaveCount(4);
    await expect(
      page.locator(".snapshot.food").getByText("2h 29m ago", { exact: true }),
    ).toBeVisible();
    await expect(
      page.locator(".snapshot.diaper").getByText("10m ago", { exact: true }),
    ).toBeVisible();
    await expect(
      page.locator(".snapshot.weight").getByText(/^[A-Z][a-z]{2} \d{1,2}$/),
    ).toBeVisible();
    await expect(cards.first()).toContainText("Sleep");
    await expect(cards.first()).toContainText(awake ? "5h 3m" : "5h 4m");
    await expect(cards.first()).toContainText(
      awake ? "Woke 30m ago" : "Woke 5h 4m ago · Awake for 1m",
    );
    await expect(page.locator(".today-tools .lucide-chevron-right")).toHaveCount(0);
    await expect(page.locator(".sleep-banner")).not.toContainText("24h");
    const action = page.getByRole("button", { name: awake ? "Fell asleep" : "Woke up" });
    await expect(action).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: testInfo.outputPath("home.png"), animations: "disabled" });
    await action.tap();
    const editor = page.getByRole("dialog");
    await expect(editor.getByText("Fell asleep at")).toBeVisible();
    await expect(editor.getByRole("group", { name: "Woke up at" })).toHaveCount(awake ? 0 : 1);
    await editor.getByRole("button", { name: "Close" }).tap();
    await cards.first().tap();
    await expect(page.getByRole("heading", { name: "Sleep trends" })).toBeVisible();
    await expect(page.locator(".timeline-controls [aria-pressed=true]")).toContainText("Sleep");
    journal.verify();
  });
}

test("Sleep trends compare Last 24h and calendar days", async ({ page }, testInfo) => {
  const now = new Date("2026-12-16T12:00:00Z");
  await page.clock.setFixedTime(now);
  const journal = await openJournal(page, "week", now.getTime());
  await page.locator(".snapshot.sleep").tap();
  const trend = page.locator(".trend");
  const rows = trend.locator(".sleep-period");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toHaveAttribute("aria-pressed", "true");
  await expect(rows.first()).toContainText("Last 24h");
  await expect(rows.first()).toContainText("from 12:00 PM");
  await expect(rows.nth(1)).toContainText("Today");
  await expect(rows.nth(2)).toContainText("Yesterday");
  await expect(trend.locator(".sleep-future")).toHaveCount(1);
  await expect(rows.nth(1).locator(".sleep-future")).toHaveAttribute("style", /left: 50%/);
  await expect(rows.first().locator(".sleep-strip")).toHaveCSS("height", "8px");
  await expect(trend).not.toContainText("Ending");
  await trend.screenshot({ path: testInfo.outputPath("sleep-default.png") });
  await trend.getByRole("button", { name: "Show 7 days" }).tap();
  await expect(rows).toHaveCount(8);

  await trend.screenshot({ path: testInfo.outputPath("sleep-chart.png") });
  const summary = trend.getByRole("status");
  const positions = () =>
    rows.evaluateAll((buttons) => buttons.map((row) => row.getBoundingClientRect().top + scrollY));
  const initial = await positions();
  await expect(trend.getByRole("button", { name: "Details" })).toHaveCount(0);
  await expect(rows.locator(".lucide-check")).toHaveCount(0);
  await expect(rows.first().locator(".sleep-preview")).toBeHidden();
  await expect(summary).toContainText("Last 24h");
  await rows.nth(2).tap();
  await expect(summary).toContainText("Yesterday · Dec 15");
  expect(await positions()).toEqual(initial);
  await rows.nth(1).tap();
  await expect(rows.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(summary).toContainText("Today · Dec 16");
  await expect(summary).toContainText("Longest1h 35m");
  await expect(trend).toContainText("Later");
  expect(await positions()).toEqual(initial);
  await trend.screenshot({ path: testInfo.outputPath("sleep-today.png") });
  await expect(trend.locator(".sleep-metrics")).toHaveCount(1);
  await trend.getByRole("button", { name: "Table" }).tap();
  await expect(trend.getByRole("row")).toHaveCount(9);
  await trend.screenshot({ path: testInfo.outputPath("sleep-table.png") });
  await expect(trend.getByRole("row").nth(2)).toContainText("1h 35m");
  await trend.getByRole("button", { name: "Chart" }).tap();
  await trend.getByRole("button", { name: "Show less" }).tap();
  await expect(rows).toHaveCount(3);
  await expect(page.locator("body")).toHaveJSProperty("scrollWidth", page.viewportSize()!.width);
  journal.verify();
});

test.describe("Desktop sleep chart", () => {
  test.use({ hasTouch: false, isMobile: false, viewport: { width: 1280, height: 900 } });
  test("previews without selecting and supports keyboard selection", async ({ page }, testInfo) => {
    const now = new Date("2026-12-16T12:00:00Z");
    await page.clock.setFixedTime(now);
    const journal = await openJournal(page, "week", now.getTime());
    await page.locator(".snapshot.sleep").click();
    const today = page.locator(".sleep-period").nth(1);
    await today.hover();
    await expect(today.locator(".sleep-preview")).toBeVisible();
    await expect(today).toHaveAttribute("aria-pressed", "false");
    await page.locator(".trend").screenshot({ path: testInfo.outputPath("hover.png") });
    await today.press("Enter");
    await expect(today).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("dialog")).toBeHidden();
    journal.verify();
  });
});

test("sync stays quiet until a failure and Retry catches up", async ({ page }) => {
  const journal = await openJournal(page);
  const warning = page.locator(".sync-warning");
  const diapers = page.locator(".snapshot.diaper");
  await expect(diapers).toContainText("18 pee");
  await expect(
    page.getByRole("banner").getByRole("button", { name: /sync|pending|saved/i }),
  ).toHaveCount(0);
  await expect(warning).toHaveCount(0);
  await page.route(
    "**/api/events?**",
    (route) => route.fulfill({ status: 503, json: { error: "Unavailable" } }),
    { times: 1 },
  );
  journal.remoteDiaper();
  await expect(warning).toContainText("Couldn’t sync");
  await expect(diapers).toContainText("18 pee");
  await warning.getByRole("button", { name: "Retry" }).tap();
  await expect(diapers).toContainText("19 pee");
  await expect(warning).toHaveCount(0);
  await page.context().setOffline(true);
  await expect(warning).toContainText("Offline");
  await page.context().setOffline(false);
  await expect(warning).toHaveCount(0);
  journal.verify();
});

test("Timeline filters preview, apply, cancel and reset in a responsive dialog", async ({
  page,
}, testInfo) => {
  const journal = await openJournal(page);
  await page.getByRole("button", { name: "Timeline", exact: true }).tap();
  journal.remoteDiaper();
  await expect(page.locator(".event-row")).toHaveCount(19);
  const trigger = page.getByRole("button", { name: "Search, filters and export" });
  const dialog = page.getByRole("dialog", { name: "Filters" });
  await trigger.tap();
  const search = dialog.getByLabel("Search entries");
  await expect(search).toBeVisible();
  await expect
    .poll(() => dialog.evaluate((el) => Math.abs(el.getBoundingClientRect().bottom - innerHeight)))
    .toBeLessThan(1);
  await expect(dialog.getByRole("button", { name: "Show 19 entries" })).toBeInViewport({
    ratio: 1,
  });
  await page.screenshot({ path: testInfo.outputPath("filters.png"), animations: "disabled" });
  await search.fill("no such note");
  await expect(dialog.getByRole("button", { name: "Show 0 entries" })).toBeVisible();
  await dialog.getByRole("button", { name: "Reset" }).tap();
  await dialog.getByLabel("Logged by").tap();
  await page.getByRole("option", { name: "Sam" }).tap();
  const downloaded = page.waitForEvent("download");
  await dialog.getByRole("button", { name: /Export CSV/ }).tap();
  const csv = await readFile(await (await downloaded).path(), "utf8");
  expect(csv).toContain("caregiver=Sam");
  expect(csv.trim().split("\n")).toHaveLength(3);
  await dialog.getByRole("button", { name: "Show 1 entry" }).tap();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".event-row")).toHaveCount(1);
  await trigger.tap();
  await expect(dialog.getByLabel("Logged by")).toContainText("Sam");
  await dialog.getByRole("button", { name: "Reset" }).tap();
  await dialog.getByRole("button", { name: "Close" }).tap();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".event-row")).toHaveCount(1);
  await page.setViewportSize({ width: 1120, height: 800 });
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect
    .poll(() =>
      dialog.evaluate((el) =>
        Math.abs(el.getBoundingClientRect().top + el.getBoundingClientRect().bottom - innerHeight),
      ),
    )
    .toBeLessThan(1);
  await dialog.getByRole("button", { name: "Reset" }).click();
  await dialog.getByRole("button", { name: "Show 19 entries" }).click();
  await expect(page.locator(".event-row")).toHaveCount(19);
  journal.verify();
});

test("Timeline has a single scrollable row of category tabs", async ({ page }, testInfo) => {
  const journal = await openJournal(page, "awake");
  await page.getByRole("button", { name: "Timeline", exact: true }).tap();
  const category = page.getByRole("group", { name: "Category" });
  const tabs = category.getByRole("button");
  await expect(tabs).toHaveText([
    "All",
    "Sleep",
    "Food",
    "Diaper",
    "Weight",
    "Height",
    "Note",
    "Activity",
  ]);
  await expect(category.locator("svg")).toHaveCount(8);
  expect(
    await tabs.evaluateAll(
      (nodes) => new Set(nodes.map((n) => n.getBoundingClientRect().top)).size,
    ),
  ).toBe(1);
  await expect(page.locator(".event-row").getByText("Fed while asleep")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("categories.png"), animations: "disabled" });
  const tab = (name: string) => category.getByRole("button", { name, exact: true });
  await tab("Activity").tap();
  await expect(tab("Activity")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("No entries here yet")).toBeVisible();
  await tab("Diaper").tap();
  await expect(page.locator(".event-row")).toHaveCount(18);
  await tab("All").tap();
  await expect(page.locator(".event-row")).toHaveCount(21);
  await expect(page.locator("body")).toHaveJSProperty("scrollWidth", page.viewportSize()!.width);
  journal.verify();
});

test("journal reacts to network changes without losing the selected timeline", async ({
  page,
  context,
}) => {
  const journal = await openJournal(page);
  await page.locator(".snapshot.diaper").tap();
  await expect(page.locator(".event-row")).toHaveCount(18);
  await context.setOffline(true);
  await expect(page.getByText(/Offline\. Reconnect/)).toBeVisible();
  await expect(page.locator(".event-row")).toHaveCount(18);
  await context.setOffline(false);
  await expect(page.getByText(/Offline\. Reconnect/)).toBeHidden();
  await expect(page.locator(".timeline-controls [aria-pressed=true]")).toContainText("Diaper");
  journal.verify();
});

test("timeline entry press covers the padded row and opens the editor", async ({
  page,
}, testInfo) => {
  const journal = await openJournal(page);
  await page.getByRole("button", { name: "Timeline", exact: true }).tap();
  const row = page.locator(".event-row").nth(1);
  await expect(row).toBeVisible();
  await page.locator(".timeline").evaluate((list) => list.scrollIntoView());
  await page.screenshot({ path: testInfo.outputPath("timeline.png"), animations: "disabled" });
  const simple = page.locator(".event-row").last();
  await expect(simple.locator(".event-content")).toBeHidden();
  expect(await simple.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(simple.locator(".event-time")).toBeVisible();
  await expect(row.locator("strong")).toHaveText("Edit Diaper · Pee");
  await expect(row.locator(".event-content p")).toHaveText([
    "Spare clothes",
    "35m since last diaper",
  ]);
  const icon = await row.locator(".category-icon").boundingBox();
  const time = await row.locator(".event-time").boundingBox();
  const title = await row.locator("strong").boundingBox();
  const detail = await row.locator(".event-content p").first().boundingBox();
  if (!icon || !time || !title || !detail) throw new Error("Missing timeline content");
  expect(Math.abs(icon.y + icon.height / 2 - (title.y + title.height / 2))).toBeLessThan(1);
  expect(Math.abs(icon.y + icon.height / 2 - (time.y + time.height / 2))).toBeLessThan(1);
  expect(title.x + title.width).toBeLessThan(time.x);
  expect(detail.x).toBe(title.x);
  expect(detail.y).toBeGreaterThan(icon.y + icon.height);
  const bounds = await row.boundingBox();
  if (!bounds) throw new Error("Missing entry");
  const highlight = await page
    .getByRole("button", { name: "Settings", exact: true })
    .evaluate((badge) => getComputedStyle(badge).backgroundColor);
  const background = () =>
    row.evaluate((entry) => getComputedStyle(entry, "::after").backgroundColor);
  expect(await background()).not.toBe(highlight);
  await page.mouse.move(bounds.x + 5, bounds.y + 12);
  await page.mouse.down();
  await expect.poll(background).toBe(highlight);
  await page.screenshot({
    path: testInfo.outputPath("timeline-pressed.png"),
    animations: "disabled",
  });
  await page.mouse.up();
  await expect(page.getByRole("dialog")).toBeVisible();
  journal.verify();
});

test("Timeline groups entries across midnight and pins the current day", async ({ page }) => {
  const now = Date.parse("2026-12-16T05:00:00Z");
  await page.clock.setFixedTime(now);
  const journal = await openJournal(page, undefined, now);
  await page.getByRole("button", { name: "Timeline", exact: true }).tap();
  const days = page.locator(".day-heading");
  await expect(days).toHaveText(["Today · Dec 16", "Yesterday · Dec 15"]);
  await expect(page.locator(".event-time").filter({ hasText: "Dec" })).toHaveCount(0);
  await page
    .locator(".event-row")
    .nth(3)
    .evaluate((row) => row.scrollIntoView());
  await expect.poll(() => days.first().evaluate((day) => day.getBoundingClientRect().top)).toBe(0);
  await page
    .locator(".event-row")
    .nth(11)
    .evaluate((row) => row.scrollIntoView());
  await expect(days.first()).not.toBeInViewport();
  await expect.poll(() => days.last().evaluate((day) => day.getBoundingClientRect().top)).toBe(0);
  journal.verify();
});

test("Home totals follow the selected timeframe without changing the latest measurements", async ({
  page,
}, testInfo) => {
  const journal = await openJournal(page, "month");
  const selector = page.getByRole("group", { name: "Summary timeframe" });
  const weight = await page.locator(".snapshot.weight").innerText();
  await expect(selector.getByRole("button", { pressed: true })).toHaveText("24H");
  for (const [label, count, milk, sleep, interval] of [
    ["1W", 19, "120 mL", "1h 0m", "1h 59m"],
    ["1M", 20, "240 mL", "2h 0m", "12h 37m"],
    ["24H", 18, "No volume", "0m", "35m"],
  ] as const) {
    await selector.getByRole("button", { name: label }).tap();
    await expect(selector.getByRole("button", { pressed: true })).toHaveText(label);
    await expect(page.locator(".snapshot.sleep [data-testid=metric]")).toContainText(sleep);
    await expect(page.locator(".snapshot.food [data-testid=metric]")).toContainText(milk);
    await expect(page.locator(".snapshot.diaper [data-testid=metric] > span")).toHaveText(
      `${count} pee · 0 poo`,
    );
    await expect(page.locator(".snapshot.diaper [data-testid=metric] small")).toHaveText(
      `Avg ${interval} apart`,
    );
    await expect(page.locator(".snapshot.height")).toContainText("53 cm");
    await expect(page.locator(".snapshot.weight")).toHaveText(weight, { useInnerText: true });
    if (count === 20)
      await page.screenshot({ path: testInfo.outputPath("month.png"), animations: "disabled" });
  }
  journal.verify();
});

for (const day of ["2026-01-01", "2026-01-02"]) {
  test(`Weight trend keeps years separate on ${day}`, async ({ page }, testInfo) => {
    const now = new Date(day + "T12:00:00Z");
    await page.clock.setFixedTime(now);
    const journal = await openJournal(page, "weight", now.getTime());
    await page.locator(".snapshot.weight").tap();
    const trend = page.locator(".trend");
    const labels = trend.locator(".summary-title");
    const crossesYear = day === "2026-01-01";
    await expect(labels.first().locator("span")).toHaveText(
      crossesYear ? ["Dec 31 · 3300 g", "Jan 1 · 3280 g"] : ["Jan 1 · 3300 g", "Jan 2 · 3280 g"],
    );
    await expect(labels).toHaveCount(crossesYear ? 2 : 1);
    if (crossesYear) await expect(labels.last().locator("span")).toHaveText(["2025", "2026"]);
    await expect(trend).not.toContainText("since");
    await trend.screenshot({ path: testInfo.outputPath("weight.png") });
    journal.verify();
  });
}

test("Food trends show daily averages without footer text", async ({ page }, testInfo) => {
  const journal = await openJournal(page, "awake");
  await page.locator(".snapshot.food").tap();
  const trend = page.locator(".trend");
  await expect(trend.getByRole("rowheader")).toHaveText(["Last 24h", "Today", "Yesterday"]);
  await expect(trend).not.toContainText("periods ending");
  await expect(trend).toContainText("Avg feed to next wake · 1h 59m");
  await expect(page.getByText("1h 59m until next wake", { exact: false })).toBeVisible();
  await trend.screenshot({ path: testInfo.outputPath("feeding.png") });
  await expect(trend.locator(":scope > p")).toHaveCount(0);
  await trend.getByRole("button", { name: "Show 4 days" }).tap();
  const week = trend.locator(".feeding-week");
  await expect(week.getByRole("rowheader")).toHaveCount(5);
  expect(await week.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  journal.verify();
});

test("reopens an encrypted journal with an authenticated incremental read", async ({ page }) => {
  const journal = await openJournal(page);
  await expect
    .poll(() => page.evaluate(() => !!localStorage.getItem("moonberry-journal-v1")))
    .toBe(true);
  const next = page.waitForRequest((request) => request.url().includes("/api/events?"));
  await page.reload();
  const params = new URL((await next).url()).searchParams;
  expect(params.has("snapshot")).toBe(false);
  expect(Number(params.get("cursor"))).toBeGreaterThan(0);
  await page.locator(".snapshot.diaper").tap();
  await expect(page.locator(".event-row")).toHaveCount(18);
  journal.verify();
});

test("the age guide keeps its table and references inside the sheet", async ({ page }) => {
  const journal = await openJournal(page);
  await page.getByRole("button", { name: /Age guide/ }).tap();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("table")).toBeVisible();
  await expect(sheet.getByRole("link").first()).toBeVisible();
  expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  journal.verify();
});

test("Trends aligns care events in a combined chart", async ({ page }, testInfo) => {
  await openJournal(page, "awake");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Trends").click();
  await expect(page.getByText("3h 4m")).toBeVisible();
  await expect(page.getByRole("group", { name: "Trend range" }).getByRole("button")).toHaveText([
    "24H",
    "1W",
    "1M",
    "3M",
  ]);
  await expect(page.getByText("Last 24 hours", { exact: true })).toHaveCount(0);
  for (const lane of await page.locator(".trend-lane").all()) {
    const label = (await lane.locator(".lane-name").boundingBox())!;
    const track = (await lane.locator(".lane-track").boundingBox())!;
    expect(label.y + label.height).toBeLessThanOrEqual(track.y + 1);
    expect(track.width).toBeCloseTo(label.width, 0);
  }
  const scrub = page.locator(".trend-scrub");
  const box = (await scrub.boundingBox())!;
  const x = box.x + box.width * (1 - 149 / 1440);
  const y = box.y + (box.height * 1.5) / 4;
  await page.mouse.move(x, y);
  await expect(page.locator(".trend-caption")).toContainText("90 mL");
  await page.mouse.move(0, 0);
  await expect(page.getByText("3h 4m")).toBeVisible();
  await page.touchscreen.tap(x, y);
  await expect(page.locator(".trend-cursor")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("trends-touch.png"), animations: "disabled" });
  await button("Clear selection").tap();
  await page.screenshot({ path: testInfo.outputPath("trends.png"), animations: "disabled" });
  await expect(page.getByText("Event details")).toHaveCount(0);
  await expect(page.getByText("Total", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Trend category" })).toHaveCount(0);
  await expect(page.locator(".trend-lane")).toHaveCount(2);
  await expect(page.locator(".sleep-bands span")).toHaveCount(2);
  await button("1W").click();
  await page.screenshot({ path: testInfo.outputPath("trends-week.png"), animations: "disabled" });
  await button("Previous day").click();
  await expect(page.getByRole("slider")).toHaveValue("5");
  await button("3M").click();
  await expect(page.getByRole("slider")).toHaveValue("14");
  await button("Timeline").click();
  await button("Home").click();
  await expect(button("Home")).toHaveAttribute("aria-current", "page");
});

test("dragging across the sleep chart previews and pins a day", async ({ page }, testInfo) => {
  await openJournal(page, "week", Date.now());
  await page.getByRole("button", { name: "Trends" }).tap();
  await page.getByRole("button", { name: "1W" }).tap();
  await expect(page.locator(".sleep-bands span").first()).toBeVisible();
  const slider = page.getByRole("slider");
  const box = (await page.locator(".trend-scrub:visible").boundingBox())!;
  const client = await page.context().newCDPSession(page);
  const touch = (day: number) => [
    { x: box.x + (box.width * (day + 0.5)) / 7, y: box.y + box.height / 2 },
  ];
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: touch(1) });
  await expect(slider).toHaveValue("1");
  await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: touch(1.25) });
  const line = (await page.locator(".trend-cursor").boundingBox())!;
  expect(Math.abs(line.x - touch(1.25)[0]!.x)).toBeLessThan(1);
  await expect(page.locator(".cursor-time")).toHaveText(/^(5:59|6:00) PM$/);
  await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: touch(4) });
  await expect(slider).toHaveValue("4");
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(slider).toHaveValue("4");
  await page.screenshot({ path: testInfo.outputPath("trends-drag.png"), animations: "disabled" });
  await slider.press("ArrowLeft");
  await expect(slider).toHaveValue("3");
  await slider.press("Escape");
  await expect(page.locator(".trend-cursor")).toHaveCount(0);
});

test("measured milk follows sleep timing and mixed changes appear in both dot rows", async ({
  page,
}, testInfo) => {
  const now = new Date("2026-12-16T23:59:00Z");
  await page.clock.setFixedTime(now);
  await openJournal(page, "milk", now.getTime());
  await page.getByRole("button", { name: "Trends" }).tap();
  await expect(page.locator(".milk-point")).toHaveCount(7);
  for (const lane of ["Weight", "Height"]) {
    const overlay = page.locator(`.measurement-line[data-measurement="${lane}"]`);
    await expect(overlay.locator("line")).toHaveAttribute("x2", "100");
    await expect(overlay.locator(".measurement-point")).toHaveCount(1);
    await expect(overlay.locator("polyline")).toHaveAttribute("points", /^0,\S+ \S+$/);
  }
  await expect(page.locator(".milk-line path")).toHaveAttribute("d", /M.*L/);
  await expect(page.locator('[data-lane="Pee"] .lane-point')).toHaveCount(7);
  await expect(page.locator('[data-lane="Poo"] .lane-point')).toHaveCount(3);
  await page.screenshot({ path: testInfo.outputPath("milk.png"), animations: "disabled" });
  await page.getByRole("button", { name: "1W" }).tap();
  await expect(page.locator(".milk-point")).toHaveCount(7);
  await expect(
    page.locator('.measurement-line[data-measurement="Weight"] .measurement-point'),
  ).toHaveCount(2);
  await expect(
    page.locator('.measurement-line[data-measurement="Weight"] polyline'),
  ).toHaveAttribute("points", /^\S+ \S+$/);
  const height = page.locator('.measurement-line[data-measurement="Height"]');
  await expect(height.locator(".measurement-point")).toHaveCount(2);
  await expect(height.locator("polyline")).toHaveAttribute("points", /^\S+ \S+$/);
  await expect(page.locator(".milk-value").last()).toHaveText("104");
  await page.screenshot({ path: testInfo.outputPath("milk-week.png"), animations: "disabled" });
  await page.getByRole("button", { name: "1M" }).tap();
  await expect(page.locator(".milk-point")).toHaveCount(15);
  await page.screenshot({ path: testInfo.outputPath("milk-month.png"), animations: "disabled" });
  for (const value of await page.locator(".milk-value").all()) {
    expect((await value.boundingBox())!.height).toBeLessThan(20);
  }
  await page.getByRole("button", { name: "Previous period" }).tap();
  await expect(page.locator(".trend-caption")).toContainText("mL per feed");
  await expect(page.locator(".trend-caption")).not.toContainText(/kg|cm/);
  await page.getByRole("button", { name: "Previous period" }).tap();
  await expect(page.locator(".trend-caption")).toContainText("3.28 kg");
  await expect(page.locator(".trend-caption")).toContainText("51 cm");
  await page.screenshot({ path: testInfo.outputPath("milk-period.png"), animations: "disabled" });
});

test("mixed feed portions appear newest first under one session", async ({ page }, testInfo) => {
  await openJournal(page, "mixed");
  await page.getByRole("button", { name: "Timeline", exact: true }).tap();
  await page.getByRole("button", { name: /Feed session · 60 mL \+ nursing/ }).tap();
  const portions = page.getByRole("group", { name: "Feed portions" });
  await expect(portions.locator(".event-open")).toHaveText([
    /Formula · 20 mL/,
    /Nursing/,
    /Breast milk · 40 mL/,
  ]);
  await page.screenshot({ path: testInfo.outputPath("mixed.png"), fullPage: true });
});

test("milk sessions expand, split, regroup and switch to individual trends", async ({ page }) => {
  const journal = await openJournal(page, "sessions");
  await page.getByRole("button", { name: "Timeline", exact: true }).tap();
  const session = page.getByRole("button", { name: /Feed session · 60 mL/ });
  await expect(page.locator(".timeline .event-open").first()).toContainText("Feed session");
  await session.tap();
  const portions = page.getByRole("group", { name: "Feed portions" });
  await expect(portions.locator(".event-open")).toHaveText([/Formula · 20 mL/, /Formula · 40 mL/]);
  await expect(portions.locator(".category-icon")).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("feed-session.png") });
  await page.getByRole("button", { name: "Split session here" }).tap();
  await expect(session).toHaveCount(0);
  expect(journal.edited()?.feedLink?.join).toBe(false);
  await page.getByRole("button", { name: /Group with/ }).tap();
  await expect(session).toBeVisible();
  expect(journal.edited()?.feedLink?.join).toBe(true);
  await page.getByRole("button", { name: "Trends" }).tap();
  await expect(page.locator(".milk-point")).toHaveCount(1);
  await page.getByRole("button", { name: "Individual feeds" }).tap();
  await expect(page.locator(".milk-point")).toHaveCount(2);
  journal.verify();
});

test("household shows permissions and confirms removal", async ({ page }, testInfo) => {
  await openJournal(page);
  await page.getByRole("button", { name: "Settings", exact: true }).tap();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: /Household/ }).tap();
  await expect(sheet.getByLabel("Journal access")).toHaveValue("viewer");
  await page.screenshot({ path: testInfo.outputPath("household.png") });
  await sheet.getByRole("button", { name: /Sam/ }).tap();
  await sheet.getByLabel("Journal access").selectOption("editor");
  await sheet.getByRole("button", { name: "Remove caregiver" }).tap();
  await expect(sheet.getByRole("button", { name: "Confirm removal" })).toBeVisible();
  await sheet.getByRole("button", { name: "Cancel", exact: true }).tap();
  await expect(sheet.getByLabel("Journal access")).toHaveValue("viewer");
});
test("viewer can browse without write controls", async ({ page }) => {
  await openJournal(page, undefined, Date.now(), "viewer");
  await expect(page.locator(".add-trigger, .sleep-banner button")).toHaveCount(0);
  await page.locator(".snapshot.diaper").tap();
  await expect(page.locator(".event-open").first()).toBeDisabled();
});

for (const kind of ["sleep", "food", "diaper"]) {
  test(
    kind + " history scrolls past a week and collapses from the footer",
    async ({ page }, testInfo) => {
      const now = new Date("2026-12-16T12:00:00Z");
      await page.clock.setFixedTime(now);
      await openJournal(page, "milk", now.getTime());
      await page.locator(".snapshot." + kind).tap();
      const toggle = page.locator(".trend > .trend-history:last-child");
      await toggle.tap();
      const list = page.locator(".trend-days");
      if (kind === "sleep") {
        const strip = list.locator(".sleep-period").nth(1).locator(".sleep-strip");
        const box = (await strip.boundingBox())!;
        await page.mouse.move(box.x + box.width * 0.4, box.y + 3);
        await page.mouse.down();
        await expect(page.locator(".cursor-time")).toHaveText(/9:3[0-6] AM/);
        await page.mouse.up();
        await expect(page.locator(".cursor-time")).toHaveCount(0);
      }
      if (kind === "food") {
        await expect(list).toContainText("Avg feed to next wake");
        const visibleDays = () =>
          list.evaluate((el) => {
            const rows = Array.from(el.querySelectorAll("tbody"));
            const top = rows.shift()!.getBoundingClientRect().bottom;
            const bottom = el.getBoundingClientRect().bottom;
            return rows.filter(
              (row) =>
                row.getBoundingClientRect().top >= top - 1 &&
                row.getBoundingClientRect().bottom <= bottom + 1,
            ).length;
          });
        await expect.poll(visibleDays).toBe(7);
        await page.locator(".trend").screenshot({ path: testInfo.outputPath("feeding-week.png") });
      }
      await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
      await expect(list).toContainText(kind === "food" ? "Nov 26" : "Dec 3");
      await toggle.tap();
      await expect(list).toHaveCount(0);
    },
  );
}

test("milestones share one journal note across checks", async ({ page }, testInfo) => {
  const journal = await openJournal(page);
  await page.getByRole("button", { name: /Age guide/ }).tap();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Milestones" }).tap();
  const skill = sheet.getByRole("checkbox", { name: "Looks at your face" });
  await skill.check();
  await expect(sheet.getByText("1 of 11 seen")).toBeVisible();
  const id = journal.edited()?.id;
  expect(journal.edited()).toMatchObject({ kind: "note", tags: ["milestone"], revision: 1 });
  await page.screenshot({ path: testInfo.outputPath("milestones.png") });
  await sheet.getByRole("button", { name: "12 months" }).tap();
  await expect(sheet.getByText("0 of 10 seen")).toBeVisible();
  await sheet.getByRole("button", { name: "2 months", exact: true }).tap();
  await expect(skill).toBeChecked();
  await skill.uncheck();
  await expect(sheet.getByText("0 of 11 seen")).toBeVisible();
  expect(journal.edited()).toMatchObject({ id, deleted: true, revision: 2 });
  await skill.check();
  await expect(sheet.getByText("1 of 11 seen")).toBeVisible();
  expect(journal.edited()).toMatchObject({ id, deleted: false, revision: 3 });
  journal.verify();
});

test("viewers can browse milestones without changing them", async ({ page }) => {
  const journal = await openJournal(page, undefined, Date.now(), "viewer");
  await page.getByRole("button", { name: /Age guide/ }).tap();
  await page.getByRole("button", { name: "Milestones" }).tap();
  await expect(page.getByRole("checkbox").first()).toBeDisabled();
  journal.verify();
});

test("a failed milestone save restores the checkbox", async ({ page }) => {
  const journal = await openJournal(page);
  await page.route("**/api/events*", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 409, json: { error: "Please try again." } })
      : route.fallback(),
  );
  await page.getByRole("button", { name: /Age guide/ }).tap();
  await page.getByRole("button", { name: "Milestones" }).tap();
  const skill = page.getByRole("checkbox").first();
  await skill.tap();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("Please try again.");
  await expect(skill).not.toBeChecked();
  journal.verify();
});
