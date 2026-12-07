import pool from '../config/db.js';
import { applicationsOpenSql } from '../services/eventWorkflow.js';

const fail = (message, statusCode) => Object.assign(new Error(message), { statusCode });

export async function getEventApplications(req, res, next) {
    try {
        const [data] = await pool.execute(`
            SELECT a.student_id, s.student_name, s.register_number, a.status, a.applied_at
            FROM event_applications a JOIN students s ON s.student_id = a.student_id
            WHERE a.event_id = ? ORDER BY a.applied_at, a.student_id
        `, [req.params.id]);
        res.json({ success: true, data });
    } catch (error) { next(error); }
}

export async function getMyEventApplication(req, res, next) {
    try {
        const [[data]] = await pool.execute(`
            SELECT a.status FROM event_applications a JOIN students s ON s.student_id = a.student_id
            WHERE a.event_id = ? AND s.user_id = ?
        `, [req.params.id, req.user.id]);
        res.json({ success: true, data: data || null });
    } catch (error) { next(error); }
}

export async function applyToEvent(req, res, next) {
    try {
        const [result] = await pool.execute(`
            INSERT INTO event_applications (event_id, student_id)
            SELECT e.event_id, s.student_id FROM events e
            JOIN tournaments t ON t.tournament_id = e.tournament_id
            JOIN students s ON s.user_id = ?
            WHERE e.event_id = ? AND (${applicationsOpenSql})
        `, [req.user.id, req.params.id]);
        if (!result.affectedRows) throw fail('Enrollment is closed or your account has no student profile.', 409);
        res.status(201).json({ success: true, data: { status: 'Pending' } });
    } catch (error) {
        next(error.code === 'ER_DUP_ENTRY' ? fail('You already applied to this event.', 409) : error);
    }
}

export async function reviewEventApplication(req, res, next) {
    let connection;
    try {
        const { status } = req.body;
        if (!['Confirmed', 'Declined'].includes(status)) throw fail('Select Confirmed or Declined.', 400);
        connection = await pool.getConnection();
        await connection.beginTransaction();
        const [[event]] = await connection.execute(`
            SELECT participation_type, max_teams FROM events WHERE event_id = ? FOR UPDATE
        `, [req.params.id]);
        if (!event) throw fail('Event not found.', 404);
        const [result] = await connection.execute(`
            UPDATE event_applications SET status = ?
            WHERE event_id = ? AND student_id = ? AND status = 'Pending'
        `, [status, req.params.id, req.params.studentId]);
        if (!result.affectedRows) throw fail('This application has already been reviewed or does not exist.', 409);
        if (status === 'Confirmed' && event.participation_type === 'Individual') {
            const [[existing]] = await connection.execute(
                'SELECT entry_id FROM event_entries WHERE event_id = ? AND student_id = ? LIMIT 1',
                [req.params.id, req.params.studentId]
            );
            if (!existing) {
                const [[{ count }]] = await connection.execute(
                    'SELECT COUNT(*) AS count FROM event_entries WHERE event_id = ?', [req.params.id]
                );
                if (event.max_teams && count >= event.max_teams) throw fail('Event capacity has been reached.', 409);
                await connection.execute(
                    'INSERT INTO event_entries (event_id, student_id) VALUES (?, ?)',
                    [req.params.id, req.params.studentId]
                );
            }
        }
        await connection.commit();
        res.json({ success: true, data: { status } });
    } catch (error) {
        if (connection) await connection.rollback();
        next(error);
    } finally {
        connection?.release();
    }
}

export async function saveEventWorkflow(req, res, next) {
    try {
        const { applicationsEnabled, hostScheduleUrl } = req.body;
        if (typeof applicationsEnabled !== 'boolean') throw fail('Select whether student applications are enabled.', 400);
        const url = String(hostScheduleUrl ?? '').trim();
        if (url) {
            const parsed = URL.canParse(url) && new URL(url);
            if (url.length > 2048 || !parsed || !['http:', 'https:'].includes(parsed.protocol)) {
                throw fail('Enter a valid HTTP or HTTPS host schedule link.', 400);
            }
        }
        const [result] = await pool.execute(`
            UPDATE events e JOIN tournaments t ON t.tournament_id = e.tournament_id
            SET e.student_applications_enabled = ?, e.host_schedule_url = ?
            WHERE e.event_id = ? AND (? = '' OR t.scope = 'Inter-Collegiate')
        `, [applicationsEnabled, url || null, req.params.id, url]);
        if (!result.affectedRows) throw fail('Event not found or host schedules are unavailable for this event.', 400);
        res.json({ success: true, data: { applicationsEnabled, hostScheduleUrl: url || null } });
    } catch (error) { next(error); }
}
