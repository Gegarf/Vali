ALTER TABLE projects ADD COLUMN share_started INTEGER NOT NULL DEFAULT 0 CHECK(share_started IN (0,1));
UPDATE projects SET share_started=1;
