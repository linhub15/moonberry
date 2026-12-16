CREATE INDEX journal_visible_start
ON journal_events(child_id, json_extract(document, '$.start'))
WHERE deleted = 0;
