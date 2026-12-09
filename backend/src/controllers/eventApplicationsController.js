import { resolveSportsRecipients } from '../services/sportsRecipients.js';
import { sendAnnouncementEmail } from '../services/emailService.js';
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

export async function getEventReviewSchedule(req, res, next) {
    try {
        const [[schedule]] = await pool.execute(`
            SELECT DATE_FORMAT(r.department_review_deadline, '%Y-%m-%dT%H:%i') AS department,
                   DATE_FORMAT(r.leadership_review_deadline, '%Y-%m-%dT%H:%i') AS leadership,
                   DATE_FORMAT(r.final_approval_deadline, '%Y-%m-%dT%H:%i') AS finalApproval,
                   DATE_FORMAT(e.reg_deadline, '%Y-%m-%dT%H:%i') AS registration
            FROM events e LEFT JOIN event_review_schedules r ON r.event_id = e.event_id
            WHERE e.event_id = ?
        `, [req.params.id]);
        if (!schedule) throw fail('Event not found.', 404);
        return res.json({ success: true, data: schedule });
    } catch (error) { next(error); }
}

function validDeadline(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
    const date = new Date(`${value}:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 16) === value;
}

export async function saveEventReviewSchedule(req, res, next) {
    try {
        const { department, leadership, finalApproval } = req.body;
        if ([department, leadership, finalApproval].every((value) => value === '')) {
            await pool.execute('DELETE FROM event_review_schedules WHERE event_id = ?', [req.params.id]);
            return res.json({ success: true });
        }
        if (![department, leadership, finalApproval].every(validDeadline) ||
            !(department < leadership && leadership < finalApproval)) {
            throw fail('Enter three review deadlines in workflow order.', 400);
        }
        const [result] = await pool.execute(`
            INSERT INTO event_review_schedules
                (event_id, department_review_deadline, leadership_review_deadline, final_approval_deadline)
            SELECT event_id, ?, ?, ? FROM events
            WHERE event_id = ? AND reg_deadline < ?
            ON DUPLICATE KEY UPDATE department_review_deadline = ?, leadership_review_deadline = ?, final_approval_deadline = ?
        `, [department, leadership, finalApproval, req.params.id, department, department, leadership, finalApproval]);
        if (!result.affectedRows) {
            const [[event]] = await pool.execute('SELECT event_id FROM events WHERE event_id = ? AND reg_deadline < ?', [req.params.id, department]);
            if (!event) throw fail('Set a registration deadline before the department review deadline.', 400);
        }
        return res.json({ success: true });
    } catch (error) { next(error); }
}

export async function emailEventInvitation(req, res, next) {
    try {
        const [[event]] = await pool.execute(`
            SELECT e.name, e.sport_id, t.name AS tournament,
                   DATE_FORMAT(e.reg_deadline, '%d %b %Y at %H:%i') AS deadline,
                   e.reg_deadline > NOW() AS registration_pending
            FROM events e JOIN tournaments t ON t.tournament_id = e.tournament_id
            WHERE e.event_id = ? AND t.is_public = 1
                AND t.status NOT IN ('Draft', 'Completed', 'Cancelled')
                AND e.event_status = 'Scheduled' AND e.registration_status = 'Open'
        `, [req.params.id]);
        if (!event || !event.registration_pending) {
            throw fail('Publish the tournament and open event registration with a future deadline first.', 409);
        }
        const recipients = await resolveSportsRecipients({ email_scope: 'sport', email_sport_id: event.sport_id });
        if (req.body.preview === true) {
            return res.json({ success: true, data: { recipientCount: recipients.length } });
        }

        const instructions = typeof req.body.instructions === 'string' ? req.body.instructions.trim() : '';
        if (!instructions || instructions.length > 2000) throw fail('Enter registration instructions of up to 2,000 characters.', 400);
        const delivery = await sendAnnouncementEmail({
            recipients,
            title: `Registration invitation: ${event.name}`,
            content: `Tournament: ${event.tournament}\nRegistration deadline: ${event.deadline} IST\n\n${instructions}`,
            category: 'Tournament',
            targetAudience: 'Students interested in this sport'
        });
        return res.json({ success: true, data: { recipientCount: recipients.length, ...delivery } });
    } catch (error) { next(error); }
}
