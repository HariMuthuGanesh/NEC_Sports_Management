import pool from '../config/db.js';

export const applicationsOpenSql = `
    e.student_applications_enabled = 1 AND e.registration_status = 'Open'
    AND e.event_status = 'Scheduled' AND (e.reg_deadline IS NULL OR e.reg_deadline >= NOW())
    AND t.is_public = 1 AND t.status NOT IN ('Draft', 'Completed', 'Cancelled')
`;

export async function assertIntraFixtures(tournamentId, eventId) {
    if (eventId) {
        const [[event]] = await pool.execute(
            'SELECT tournament_id FROM events WHERE event_id = ?', [eventId]
        );
        if (!event || (tournamentId && Number(tournamentId) !== event.tournament_id)) {
            throw Object.assign(new Error('Select an event belonging to this tournament.'), { statusCode: 400 });
        }
        tournamentId = event.tournament_id;
    }
    if (!tournamentId) return;
    const [[tournament]] = await pool.execute('SELECT scope FROM tournaments WHERE tournament_id = ?', [tournamentId]);
    if (tournament?.scope === 'Inter-Collegiate') {
        throw Object.assign(new Error('Inter College fixtures are managed by the host. Add the host schedule to the event.'), { statusCode: 409 });
    }
}
