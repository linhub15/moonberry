import { randomBytes } from "node:crypto";
import { chmodSync, readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";

import { runMain } from "cf";

import { hashPassword } from "../src/lib/password.ts";
import { databaseArgs } from "./cloudflare.mjs";

const [email, target, mode] = process.argv.slice(2);
if (!/^[a-z0-9_.+-]+@[a-z0-9.-]+\.[a-z]+$/.test(email) || !["--local", "--remote"].includes(target))
  throw new Error("Supply a lowercase email and --local or --remote");
const username = email.split("@")[0];
if (!/^[a-z0-9_.]{3,30}$/.test(username) || username === "admin")
  throw new Error("Choose an email with a valid username.");
if (mode && mode !== "--new-household") throw new Error("Unknown setup mode");
const newHousehold = mode === "--new-household";
const key = target === "--remote" ? "PARENT_PASSWORD" : "LOCAL_PARENT_PASSWORD";
const original = readFileSync(".env", "utf8");
const config = parseEnv(original);
if (!newHousehold && config.PARENT_EMAIL && config.PARENT_EMAIL !== email)
  throw new Error("Parent already configured.");
const password = (!newHousehold && config[key]) || randomBytes(24).toString("base64url");
const hash = await hashPassword(password);
chmodSync(".env", 0o600);
if (!newHousehold && (!config.PARENT_EMAIL || !config[key]))
  writeFileSync(
    ".env",
    original +
      "\n" +
      (config.PARENT_EMAIL ? "" : 'PARENT_EMAIL="' + email + '"\n') +
      key +
      '="' +
      password +
      '"\n',
  );
// Keep the historic primary key so existing entries and pending device changes retain attribution.
// The legacy email guard makes repeated runs harmless once the parent has chosen a password.
const now = Date.now();
const id = crypto.randomUUID();
const sql = newHousehold
  ? `
INSERT INTO user(id,name,email,email_verified,username,display_username,created_at,updated_at)
VALUES('${id}','${username}','${email}',0,'${username}','${username}',${now},${now});
INSERT INTO households(id) VALUES('${id}');
INSERT INTO members(user_id,household_id,role,label) VALUES('${id}','${id}','owner','${username}');
INSERT INTO children(id,household_id,name) VALUES('${crypto.randomUUID()}','${id}','Baby');
INSERT INTO account(id,account_id,provider_id,user_id,password,created_at,updated_at)
VALUES('${crypto.randomUUID()}','${id}','credential','${id}','${hash}',${now},${now});
`
  : `
INSERT OR IGNORE INTO user(id,name,email,email_verified,username,display_username,created_at,updated_at)
VALUES('admin','Admin','admin@moonberry.invalid',0,'admin','admin',${now},${now});
DELETE FROM session WHERE user_id='admin' AND EXISTS(SELECT 1 FROM user WHERE id='admin' AND email='admin@moonberry.invalid');
DELETE FROM verification WHERE value='admin' AND EXISTS(SELECT 1 FROM user WHERE id='admin' AND email='admin@moonberry.invalid');
UPDATE households SET invite_hash=NULL,invite_email=NULL,expires=NULL WHERE id='original' AND EXISTS(SELECT 1 FROM user WHERE id='admin' AND email='admin@moonberry.invalid');
INSERT INTO account(id,account_id,provider_id,user_id,password,created_at,updated_at)
SELECT 'admin-credential',id,'credential',id,'${hash}',${now},${now} FROM user WHERE id='admin' AND email='admin@moonberry.invalid'
ON CONFLICT(id) DO UPDATE SET password=excluded.password,updated_at=excluded.updated_at;
UPDATE members SET label='${username}' WHERE user_id='admin' AND label='Admin' AND EXISTS(SELECT 1 FROM user WHERE id='admin' AND email='admin@moonberry.invalid');
UPDATE user SET username='${username}',display_username='${username}',name='${username}',email='${email}',email_verified=0,updated_at=${now} WHERE id='admin' AND email='admin@moonberry.invalid';
`;
await runMain(["d1", "raw", ...databaseArgs(target), "--sql", sql, "--quiet"]);
if (newHousehold) {
  const path = join(mkdtempSync(join(tmpdir(), "moonberry-credentials-")), "password");
  writeFileSync(path, password, { mode: 0o600 });
  console.log("New household created. Temporary password saved at", path);
} else console.log("Parent setup completed. Existing personal accounts are preserved.");
