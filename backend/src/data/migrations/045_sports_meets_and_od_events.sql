ALTER TABLE tournaments ADD COLUMN is_sports_meet BOOLEAN NOT NULL DEFAULT FALSE;

-- The canonical schema already has event_id, while older installations may not.
SET @od_event_exists = (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'od_requests' AND COLUMN_NAME = 'event_id'
);
SET @od_event_ddl = IF(@od_event_exists = 0,
    'ALTER TABLE od_requests ADD COLUMN event_id INT NULL, ADD CONSTRAINT fk_od_requests_event FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE RESTRICT',
    'SELECT 1');
PREPARE od_event_stmt FROM @od_event_ddl;
EXECUTE od_event_stmt;
DEALLOCATE PREPARE od_event_stmt;

UPDATE od_requests o JOIN matches m ON m.match_id = o.match_id
SET o.event_id = m.event_id
WHERE o.event_id IS NULL AND o.tournament_id = m.tournament_id AND m.event_id IS NOT NULL;
