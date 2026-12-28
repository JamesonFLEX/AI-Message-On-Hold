-- Every call and order is labeled with the company and store number. Voicemail is gone.
ALTER TABLE tenants ADD COLUMN store_number TEXT NOT NULL DEFAULT '';
UPDATE tenants SET overflow_action='message' WHERE overflow_action='voicemail';
UPDATE tenants SET closed_action='message' WHERE closed_action='voicemail';
DROP TABLE voicemails;
CREATE INDEX calls_started ON calls(started_at);
