ALTER TABLE events
    ADD COLUMN student_applications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN host_schedule_url VARCHAR(2048) NULL;

CREATE TABLE IF NOT EXISTS event_applications (
    event_id INT NOT NULL,
    student_id INT NOT NULL,
    status ENUM('Pending', 'Confirmed', 'Declined') NOT NULL DEFAULT 'Pending',
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (event_id, student_id),
    FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE
);
