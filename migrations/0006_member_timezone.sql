-- NULL follows the current device timezone.
ALTER TABLE members ADD COLUMN timezone TEXT;

DROP TRIGGER initialize_owner;
CREATE TRIGGER initialize_owner AFTER INSERT ON user WHEN new.id='admin'
BEGIN
  INSERT INTO members(user_id,household_id,role,label) VALUES ('admin','original','owner',new.name);
END;
