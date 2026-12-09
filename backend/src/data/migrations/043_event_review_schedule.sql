CREATE TABLE IF NOT EXISTS event_review_schedules (
    event_id INT NOT NULL PRIMARY KEY,
    department_review_deadline DATETIME NOT NULL,
    leadership_review_deadline DATETIME NOT NULL,
    final_approval_deadline DATETIME NOT NULL,
    FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE
);
