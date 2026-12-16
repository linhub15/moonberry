import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import { expect, it, vi } from "vitest";

import { readToolEvents } from "./journal-read";

const db = new DatabaseSync(":memory:");
const plans: string[] = [];
vi.mock("cloudflare:workers", () => ({
  env: {
    DB: {
      prepare: (sql: string) => ({
        bind: (...params: SQLInputValue[]) => ({
          all: () => {
            plans.push(String(db.prepare("EXPLAIN QUERY PLAN " + sql).get(...params)?.detail));
            return { results: db.prepare(sql).all(...params) };
          },
        }),
      }),
    },
  },
}));

it("uses child and time indexes while retaining full sleep and legacy timezone context", async () => {
  try {
    db.exec(
      "CREATE TABLE journal_events(child_id TEXT, id TEXT, document TEXT, deleted INTEGER, PRIMARY KEY(child_id,id))",
    );
    db.exec(readFileSync("migrations/0007_journal_start.sql", "utf8"));
    const start = Date.parse("2026-01-01T00:00:00Z");
    const insert = db.prepare("INSERT INTO journal_events VALUES(?,?,?,?)");
    db.exec("BEGIN");
    for (let i = 0; i < 5000; i++) {
      insert.run(
        "one",
        String(i),
        JSON.stringify({
          id: String(i),
          kind: "food",
          start: start + i * 3600000,
          deleted: i === 2,
        }),
        Number(i === 2),
      );
    }
    insert.run("other", "1", JSON.stringify({ id: "private", kind: "food", start }), 0);
    db.exec("COMMIT");
    const range = { from: "2025-12-31T17:00", to: "2025-12-31T20:00" };
    const rows = await readToolEvents("list_events", "one", range, "America/Edmonton");
    expect(rows.map((e) => e.id)).toEqual(["1", "0"]);
    expect(plans.at(-1)).toContain("journal_visible_start");
    expect(await readToolEvents("get_feeding_report", "one", range, "America/Edmonton")).toEqual(
      rows,
    );
    expect(await readToolEvents("update_event", "one", { id: "1" }, "UTC")).toEqual(
      rows.slice(0, 1),
    );
    expect(plans.at(-1)).toContain("child_id=? AND id=?");
    const prior = plans.length;
    expect(await readToolEvents("log_event", "one", {}, "UTC")).toEqual([]);
    expect(plans).toHaveLength(prior);
    expect(await readToolEvents("get_sleep_report", "one", range, "UTC")).toHaveLength(5000);
    expect(await readToolEvents("list_events", "one", range, undefined)).toHaveLength(5000);
  } finally {
    db.close();
  }
});
