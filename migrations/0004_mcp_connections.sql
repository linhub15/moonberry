-- Require a live connection in D1 even when OAuth token data is cached in KV.
CREATE TABLE mcp_connections (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  can_write INTEGER NOT NULL CHECK(can_write IN (0,1)),
  expires INTEGER NOT NULL
);
CREATE INDEX mcp_expiry ON mcp_connections(expires);
