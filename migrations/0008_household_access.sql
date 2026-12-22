-- Preserve pending parent invitations and existing app grants during the table rebuild.
ALTER TABLE households ADD COLUMN invite_role TEXT NOT NULL DEFAULT 'partner'
  CHECK(invite_role IN ('partner','viewer','editor'));
CREATE TABLE saved_connections AS SELECT * FROM mcp_connections;
DROP TABLE mcp_connections;
DROP TRIGGER initialize_owner;
ALTER TABLE members RENAME TO old_members;
CREATE TABLE members (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  household_id TEXT NOT NULL REFERENCES households(id),
  role TEXT NOT NULL CHECK(role IN ('owner','partner','editor','viewer')),
  label TEXT NOT NULL,
  timezone TEXT
);
INSERT INTO members SELECT user_id,household_id,role,label,timezone FROM old_members;
DROP TABLE old_members;
CREATE UNIQUE INDEX household_parents ON members(household_id,role) WHERE role IN ('owner','partner');
CREATE INDEX household_members ON members(household_id);
CREATE TRIGGER household_limit BEFORE INSERT ON members
WHEN (SELECT count(*) FROM members WHERE household_id=new.household_id)>=4
BEGIN
  SELECT RAISE(ABORT,'Household is full');
END;
CREATE TRIGGER initialize_owner AFTER INSERT ON user WHEN new.id='admin'
BEGIN
  INSERT INTO members(user_id,household_id,role,label) VALUES ('admin','original','owner',new.name);
END;
-- Require a live connection in D1 even when OAuth token data is cached in KV.
CREATE TABLE mcp_connections (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  can_write INTEGER NOT NULL CHECK(can_write IN (0,1)),
  expires INTEGER NOT NULL
);
CREATE INDEX mcp_expiry ON mcp_connections(expires);
INSERT INTO mcp_connections SELECT * FROM saved_connections;
DROP TABLE saved_connections;
