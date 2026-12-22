import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { expect, it } from "vitest";

it("keeps the existing child, membership and change cursor when upgrading", () => {
  const db = new DatabaseSync(":memory:");
  const migrate = (file: string) => db.exec(readFileSync("migrations/" + file + ".sql", "utf8"));
  try {
    migrate("0001_initial");
    db.exec(`INSERT INTO user(id,name,email,created_at,updated_at) VALUES('admin','Owner','owner@example.com',1,1);
 INSERT INTO events VALUES('e','{"revision":1}',1,0);
 UPDATE events SET document='{"revision":2}',revision=2;`);
    migrate("0002_family");
    db.exec("UPDATE household SET child='Alex'");
    migrate("0003_child_journals");
    expect(
      db
        .prepare("SELECT name FROM children JOIN members USING(household_id) WHERE user_id='admin'")
        .get(),
    ).toMatchObject({ name: "Alex" });
    expect(
      db.prepare("SELECT seq FROM journal_changes WHERE child_id='original' ORDER BY seq").all(),
    ).toEqual([{ seq: 1 }, { seq: 2 }]);
    db.exec(
      "INSERT INTO children VALUES('sibling','original','Sam');INSERT INTO journal_events VALUES('sibling','e','{}',1,0)",
    );
    expect(db.prepare("SELECT child_id FROM journal_changes WHERE seq=3").get()).toMatchObject({
      child_id: "sibling",
    });
    migrate("0004_mcp_connections");
    migrate("0005_child_profile");
    migrate("0006_member_timezone");
    migrate("0007_journal_start");
    expect(db.prepare("SELECT timezone FROM members WHERE user_id='admin'").get()).toEqual({
      timezone: null,
    });
    expect(
      db.prepare("SELECT name,birthdate,gender FROM children WHERE id='original'").get(),
    ).toEqual({ name: "Alex", birthdate: null, gender: null });
    db.exec("UPDATE children SET birthdate='2026-02-01',gender='Girl' WHERE id='original'");
    expect(db.prepare("SELECT birthdate,gender FROM children WHERE id='sibling'").get()).toEqual({
      birthdate: null,
      gender: null,
    });
    db.exec(
      "INSERT INTO mcp_connections VALUES('conn','admin','original',1,100); UPDATE households SET invite_email='pending@example.com'",
    );
    migrate("0008_household_access");
    expect(db.prepare("SELECT user_id,can_write FROM mcp_connections").get()).toEqual({
      user_id: "admin",
      can_write: 1,
    });
    expect(
      db.prepare("SELECT invite_role FROM households WHERE invite_email IS NOT NULL").get()
        ?.invite_role,
    ).toBe("partner");
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});
