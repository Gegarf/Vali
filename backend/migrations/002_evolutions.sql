ALTER TABLE projects ADD COLUMN share_started INTEGER NOT NULL DEFAULT 0 CHECK(share_started IN (0,1));
UPDATE projects SET share_started=1;
CREATE INDEX idx_notifications_document ON notifications(document_id,id);
ALTER TABLE projects ADD COLUMN art INTEGER CHECK(art BETWEEN 0 AND 15);
