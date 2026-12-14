-- This private deployment serves exactly one household and its existing journal.
CREATE TABLE household (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  child TEXT NOT NULL DEFAULT 'Baby',
  invite_hash TEXT UNIQUE,
  invite_email TEXT,
  expires INTEGER,
  issued INTEGER
);
INSERT INTO household(id) VALUES (1);

CREATE TABLE parents (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  household_id INTEGER NOT NULL DEFAULT 1 REFERENCES household(id),
  role TEXT NOT NULL UNIQUE CHECK (role IN ('owner','partner')),
  label TEXT NOT NULL
);
INSERT INTO parents(user_id,role,label) SELECT id,'owner',name FROM user WHERE id='admin';
CREATE TRIGGER initialize_owner AFTER INSERT ON user WHEN new.id='admin'
BEGIN
  INSERT INTO parents(user_id,role,label) VALUES ('admin','owner',new.name);
END;
