ALTER TABLE children ADD COLUMN birthdate TEXT;
ALTER TABLE children ADD COLUMN gender TEXT CHECK(gender IN ('Girl','Boy','Other'));
