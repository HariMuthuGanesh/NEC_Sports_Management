import pool from '../config/db.js';
import { buildCollegeEmail } from './emailService.js';

const invalid = (message) => Object.assign(new Error(message), { statusCode: 400 });

function ids(values, label) {
    if (!Array.isArray(values) || values.length === 0 || values.length > 100) {
        throw invalid(`Select a valid ${label}.`);
    }
    const selected = [...new Set(values.map(Number))];
    if (selected.some((id) => !Number.isSafeInteger(id) || id <= 0)) throw invalid(`Select a valid ${label}.`);
    return selected;
}

export async function resolveSportsRecipients(options) {
    const scope = options.email_scope ?? 'none';
    if (scope === 'none' || options.send_email === false) return [];

    let condition;
    let params = [];
    if (scope === 'all' || scope === 'sport') {
        const sportFilter = scope === 'sport' ? 'AND i.sport_id = ?' : '';
        if (scope === 'sport') params = ids([options.email_sport_id], 'sport');
        condition = `EXISTS (
            SELECT 1 FROM student_sport_interests i
            WHERE i.student_id = s.student_id AND i.interest_status <> 'Inactive' ${sportFilter}
        )`;
    } else if (scope === 'event') {
        params = ids([options.event_id], 'event');
        params.push(params[0]);
        condition = `(
            EXISTS (SELECT 1 FROM event_applications a WHERE a.student_id = s.student_id AND a.event_id = ? AND a.status <> 'Declined')
            OR EXISTS (SELECT 1 FROM event_entries e WHERE e.student_id = s.student_id AND e.event_id = ?)
        )`;
    } else if (scope === 'department') {
        params = ids(options.email_department_ids ?? [options.email_department_id], 'department');
        condition = `s.department_id IN (${params.map(() => '?').join(',')})`;
    } else if (scope === 'custom') {
        if (!Array.isArray(options.email_register_numbers)) throw invalid('Select at least one student.');
        params = [...new Set(options.email_register_numbers.map((number) => String(number).trim()).filter(Boolean))];
        if (!params.length || params.length > 100) throw invalid('Select between 1 and 100 students.');
        condition = `s.register_number IN (${params.map(() => '?').join(',')})`;
    } else {
        throw invalid('Select a supported email audience.');
    }

    const [students] = await pool.execute(`
        SELECT s.register_number, u.email
        FROM students s LEFT JOIN users u ON u.id = s.user_id
        WHERE ${condition}
    `, params);
    return [...new Set(students.map(({ register_number, email }) =>
        (buildCollegeEmail(register_number) || email || '').trim().toLowerCase()
    ).filter(Boolean))];
}
