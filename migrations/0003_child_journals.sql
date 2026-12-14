-- Preserve the original family, pending invitation, revisions and sync order.
CREATE TABLE households (
  id TEXT PRIMARY KEY NOT NULL,
  invite_hash TEXT UNIQUE, invite_email TEXT, expires INTEGER, issued INTEGER
);
INSERT INTO households SELECT 'original', invite_hash, invite_email, expires, issued FROM household;
CREATE TABLE members (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  household_id TEXT NOT NULL REFERENCES households(id),
  role TEXT NOT NULL CHECK(role IN ('owner','partner')),
  label TEXT NOT NULL,
  UNIQUE(household_id,role)
);
INSERT INTO members SELECT user_id,'original',role,label FROM parents;
CREATE TABLE children (
  id TEXT PRIMARY KEY NOT NULL,
  household_id TEXT NOT NULL REFERENCES households(id),
  name TEXT NOT NULL,
  UNIQUE(household_id,name COLLATE NOCASE)
);
INSERT INTO children SELECT 'original','original',child FROM household;
DROP TRIGGER initialize_owner;
DROP TABLE parents;
DROP TABLE household;
CREATE TRIGGER initialize_owner AFTER INSERT ON user WHEN new.id='admin'
BEGIN
  INSERT INTO members VALUES ('admin','original','owner',new.name);
END;

CREATE TABLE journal_events (
  child_id TEXT NOT NULL REFERENCES children(id),
  id TEXT NOT NULL, document TEXT NOT NULL, revision INTEGER NOT NULL, deleted INTEGER NOT NULL,
  PRIMARY KEY(child_id,id)
);
CREATE TABLE journal_changes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  child_id TEXT NOT NULL REFERENCES children(id),
  event_id TEXT NOT NULL, document TEXT NOT NULL
);
INSERT INTO journal_events SELECT 'original',id,document,revision,deleted FROM events;
INSERT INTO journal_changes SELECT seq,'original',event_id,document FROM changes;
DROP TABLE events;
DROP TABLE changes;
CREATE INDEX child_sequence ON journal_changes(child_id,seq);
CREATE INDEX child_mutation ON journal_changes(child_id,event_id,json_extract(document,'$.mutationId'));
CREATE TRIGGER journal_created AFTER INSERT ON journal_events BEGIN
  INSERT INTO journal_changes(child_id,event_id,document) VALUES(new.child_id,new.id,new.document);
END;
CREATE TRIGGER journal_updated AFTER UPDATE ON journal_events BEGIN
  INSERT INTO journal_changes(child_id,event_id,document) VALUES(new.child_id,new.id,new.document);
END;
