import pool from '../../config/db.js';

/**
 * Create a scheduled match.
 * Accepts team_a_id/team_b_id (numeric) OR team_a_name/team_b_name (string lookups).
 * sport_id can be numeric or a sport name string.
 */
export const createMatch = async (data, connection = pool) => {
    const {
        tournament_id,
        sport_id,
        sport_name,
        team_a_id,
        team_b_id,
        team_a_name,
        team_b_name,
        venue_id,
        venue_name,
        scheduled_time,
        duration_minutes = 60,
        scheduled_end_time,
        round = 'League',
        pool: matchPool = 'Pool A',
        status = 'Scheduled',
        manual_status_override = 0,
        next_match_id = null,
        next_match_slot = null,
        loser_next_match_id = null,
        loser_next_match_slot = null,
        match_number = null,
        placeholder_a = null,
        placeholder_b = null,
        bracket_round = null,
        score_a = 0, score_b = 0, winner_team_id = null
    } = data;

    // Resolve sport_id if only a name was provided
    let resolvedSportId = sport_id;
    if (!resolvedSportId && sport_name) {
        const [[sport]] = await connection.execute('SELECT sport_id FROM sports WHERE name = ? LIMIT 1', [sport_name]);
        if (!sport) throw new Error(`Sport not found: ${sport_name}`);
        resolvedSportId = sport.sport_id;
    }

    // Resolve team_a_id if only a name was provided
    let resolvedTeamAId = team_a_id;
    if (!resolvedTeamAId && team_a_name) {
        const [[teamA]] = await connection.execute('SELECT team_id FROM teams WHERE name = ? LIMIT 1', [team_a_name]);
        if (!teamA) throw new Error(`Team not found: ${team_a_name}`);
        resolvedTeamAId = teamA.team_id;
    }

    // Resolve team_b_id if only a name was provided
    let resolvedTeamBId = team_b_id;
    if (!resolvedTeamBId && team_b_name) {
        const [[teamB]] = await connection.execute('SELECT team_id FROM teams WHERE name = ? LIMIT 1', [team_b_name]);
        if (!teamB) throw new Error(`Team not found: ${team_b_name}`);
        resolvedTeamBId = teamB.team_id;
    }

    // Resolve venue_id if only a name was provided
    let resolvedVenueId = venue_id || null;
    if (!resolvedVenueId && venue_name) {
        const [[venue]] = await connection.execute('SELECT venue_id FROM venues WHERE name = ? LIMIT 1', [venue_name]);
        if (venue) resolvedVenueId = venue.venue_id;
    }

    // Resolve event_id and auto-fill tournament/sport if needed
    let resolvedEventId = data.event_id || data.eventId || null;
    let resolvedTournamentId = tournament_id;
    if (resolvedEventId) {
        const [[ev]] = await connection.execute('SELECT tournament_id, sport_id FROM events WHERE event_id = ? LIMIT 1', [resolvedEventId]);
        if (ev) {
            if (!resolvedTournamentId) resolvedTournamentId = ev.tournament_id;
            if (!resolvedSportId) resolvedSportId = ev.sport_id;
        }
    }

    // Enforce Intra/Inter scope separation: prevent department-vs-department teams in Inter-Collegiate tournaments unless rules explicitly allow it
    if (resolvedTournamentId && resolvedTeamAId && resolvedTeamBId) {
        const [[tour]] = await connection.execute('SELECT scope, rules FROM tournaments WHERE tournament_id = ? LIMIT 1', [resolvedTournamentId]);
        if (tour && tour.scope === 'Inter-Collegiate') {
            const [teamRows] = await connection.execute(
                'SELECT team_id, team_type, institution_name, department_id FROM teams WHERE team_id IN (?, ?)',
                [resolvedTeamAId, resolvedTeamBId]
            );
            const bothDeptTeams = teamRows.length === 2 && teamRows.every(t =>
                (['Department', 'Inter-Department', 'Intramural'].includes(t.team_type) || (!t.team_type && !t.institution_name && t.department_id))
            );
            const rulesAllowDept = /department|intra/i.test(String(tour.rules || ''));
            if (bothDeptTeams && !rulesAllowDept) {
                throw Object.assign(
                    new Error('Department-vs-department teams cannot be scheduled in an Inter-Collegiate tournament unless tournament rules explicitly permit that arrangement.'),
                    { statusCode: 400 }
                );
            }
        }
    }

    const durationNum = parseInt(duration_minutes, 10) || 60;
    const computedEndTime = scheduled_end_time || null;

    const sql = `
        INSERT INTO matches (
            event_id, tournament_id, sport_id, team_a_id, team_b_id, venue_id, 
            scheduled_time, duration_minutes, scheduled_end_time, round, pool, status, manual_status_override,
            next_match_id, next_match_slot, loser_next_match_id, loser_next_match_slot, match_number, placeholder_a, placeholder_b, bracket_round, score_a, score_b, winner_team_id
        )
        VALUES (
            ?, ?, ?, ?, ?, ?, 
            ?, ?, COALESCE(?, DATE_ADD(?, INTERVAL ? MINUTE)), ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        )
    `;
    const [result] = await connection.execute(sql, [
        resolvedEventId,
        resolvedTournamentId,
        resolvedSportId,
        resolvedTeamAId,
        resolvedTeamBId,
        resolvedVenueId,
        scheduled_time,
        durationNum,
        computedEndTime,
        scheduled_time,
        durationNum,
        round,
        matchPool,
        status,
        manual_status_override ? 1 : 0,
        next_match_id || null,
        next_match_slot || null,
        loser_next_match_id || null,
        loser_next_match_slot || null,
        match_number || null,
        placeholder_a || null,
        placeholder_b || null,
        bracket_round || null,
        score_a, score_b, winner_team_id
    ]);
    return result.insertId;
};

export const deleteMatch = async (matchId) => {
    const [result] = await pool.execute('DELETE FROM matches WHERE match_id = ?', [matchId]);
    return result.affectedRows > 0;
};

export const getAllMatches = async (filters = {}) => {
    // Background auto-reconciliation: ensure matches whose end time passed 24h ago don't remain Ongoing
    try {
        await pool.execute(`
            UPDATE matches
            SET status = CASE 
                WHEN score_a > 0 OR score_b > 0 THEN 'Completed'
                ELSE 'Postponed'
            END
            WHERE status = 'Ongoing' 
              AND scheduled_time < DATE_SUB(NOW(), INTERVAL 24 HOUR)
              AND manual_status_override = 0
        `);
    } catch (_) {
        // Non-blocking maintenance
    }

    let whereClauses = [];
    let params = [];
    if (filters.eventId || filters.event_id) {
        whereClauses.push('m.event_id = ?');
        params.push(Number(filters.eventId || filters.event_id));
    }
    if (filters.tournamentId || filters.tournament_id) {
        whereClauses.push('m.tournament_id = ?');
        params.push(Number(filters.tournamentId || filters.tournament_id));
    }
    if (filters.sportId || filters.sport_id) {
        whereClauses.push('m.sport_id = ?');
        params.push(Number(filters.sportId || filters.sport_id));
    }
    if (filters.scope && filters.scope !== 'ALL') {
        const normScope = String(filters.scope).toLowerCase().includes('inter') ? 'Inter-Collegiate' : 'Intramural';
        whereClauses.push('(tour.scope = ? OR (? = "Intramural" AND tour.scope IS NULL))');
        params.push(normScope, normScope);
    }
    if (filters.status && filters.status !== 'ALL') {
        whereClauses.push('m.status = ?');
        params.push(filters.status);
    }
    if (filters.academicYear && filters.academicYear !== 'ALL') {
        whereClauses.push('tour.academic_year = ?');
        params.push(filters.academicYear);
    }
    if (filters.round && filters.round !== 'ALL') {
        whereClauses.push('m.round = ?');
        params.push(filters.round);
    }
    if (filters.date) {
        whereClauses.push('DATE(m.scheduled_time) = ?');
        params.push(filters.date);
    }
    const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const sql = `
        SELECT 
            m.match_id,
            m.match_id AS id,
            m.event_id,
            m.event_id AS eventId,
            ev.name AS event_name,
            ev.name AS eventName,
            m.tournament_id,
            m.tournament_id AS tournamentId,
            tour.name AS tournament_name,
            tour.name AS tournamentName,
            tour.academic_year,
            COALESCE(tour.scope, 'Intramural') AS tournament_scope,
            COALESCE(tour.scope, 'Intramural') AS scope,
            tour.tier AS competition_level,
            m.sport_id,
            m.sport_id AS sportId,
            m.team_a_id,
            m.team_b_id,
            m.scheduled_time,
            m.scheduled_time AS date,
            m.duration_minutes,
            m.duration_minutes AS durationMinutes,
            m.scheduled_end_time,
            m.scheduled_end_time AS scheduledEndTime,
            m.round,
            COALESCE(m.pool, 'Pool A') AS pool,
            m.score_a,
            m.score_a AS scoreA,
            m.score_b,
            m.score_b AS scoreB,
            m.status,
            m.status_updated_at AS statusUpdatedAt,
            m.manual_status_override AS manualStatusOverride,
            (m.status = 'Ongoing' AND COALESCE(m.scheduled_end_time, DATE_ADD(m.scheduled_time, INTERVAL m.duration_minutes MINUTE)) <= NOW()) AS awaitingFinalScore,
            m.detail_score,
            m.detail_score AS detailScore,
            m.scorers,
            m.winner_team_id,
            tw.name AS winner_team_name,
            m.next_match_id,
            m.next_match_slot,
            m.loser_next_match_id,
            m.loser_next_match_slot,
            m.match_number,
            m.placeholder_a,
            m.placeholder_b,
            m.bracket_round,
            CASE 
                WHEN m.status = 'Completed' AND tw.name IS NOT NULL THEN tw.name
                WHEN m.status = 'Completed' AND m.score_a IS NOT NULL AND m.score_b IS NOT NULL AND m.score_a > m.score_b THEN COALESCE(t1.name, m.placeholder_a, 'Team A')
                WHEN m.status = 'Completed' AND m.score_a IS NOT NULL AND m.score_b IS NOT NULL AND m.score_b > m.score_a THEN COALESCE(t2.name, m.placeholder_b, 'Team B')
                WHEN m.status = 'Completed' AND m.score_a IS NOT NULL AND m.score_b IS NOT NULL AND m.score_a = m.score_b THEN 'Match Drawn'
                ELSE NULL
            END AS winner_name,
            CASE 
                WHEN m.status = 'Completed' AND tw.name IS NOT NULL THEN tw.name
                WHEN m.status = 'Completed' AND m.score_a IS NOT NULL AND m.score_b IS NOT NULL AND m.score_a > m.score_b THEN COALESCE(t1.name, m.placeholder_a, 'Team A')
                WHEN m.status = 'Completed' AND m.score_a IS NOT NULL AND m.score_b IS NOT NULL AND m.score_b > m.score_a THEN COALESCE(t2.name, m.placeholder_b, 'Team B')
                WHEN m.status = 'Completed' AND m.score_a IS NOT NULL AND m.score_b IS NOT NULL AND m.score_a = m.score_b THEN 'Match Drawn'
                ELSE NULL
            END AS winner,
            COALESCE(t1.name, m.placeholder_a, 'TBD') AS team_a_name,
            COALESCE(t1.name, m.placeholder_a, 'TBD') AS teamA,
            t1.team_type AS team_a_type,
            COALESCE(t1.institution_name, 'National Engineering College') AS team_a_institution,
            d1.code AS dept_a_code,
            d1.code AS deptA,
            COALESCE(t2.name, m.placeholder_b, 'TBD') AS team_b_name,
            COALESCE(t2.name, m.placeholder_b, 'TBD') AS teamB,
            t2.team_type AS team_b_type,
            COALESCE(t2.institution_name, 'National Engineering College') AS team_b_institution,
            d2.code AS dept_b_code,
            d2.code AS deptB,
            v.name AS venue_name,
            v.name AS venue,
            COALESCE(v.college_name, 'National Engineering College') AS college_name,
            COALESCE(v.college_name, 'National Engineering College') AS ground,
            v.is_external,
            s.name AS sport_name,
            s.name AS sport
        FROM matches m
        LEFT JOIN teams t1 ON m.team_a_id = t1.team_id
        LEFT JOIN departments d1 ON t1.department_id = d1.id
        LEFT JOIN teams t2 ON m.team_b_id = t2.team_id
        LEFT JOIN departments d2 ON t2.department_id = d2.id
        LEFT JOIN teams tw ON m.winner_team_id = tw.team_id
        LEFT JOIN sports s ON m.sport_id = s.sport_id
        LEFT JOIN venues v ON m.venue_id = v.venue_id
        LEFT JOIN events ev ON m.event_id = ev.event_id
        LEFT JOIN tournaments tour ON m.tournament_id = tour.tournament_id
        ${whereSql}
        ORDER BY m.scheduled_time DESC
    `;
    const [rows] = await pool.execute(sql, params);
    return rows;
};

export const getMatchesByTournament = async (tournamentId) => {
    const sql = `
        SELECT 
            m.match_id,
            m.match_id AS id,
            m.tournament_id,
            m.tournament_id AS tournamentId,
            tour.name AS tournament_name,
            tour.academic_year,
            COALESCE(tour.scope, 'Intramural') AS tournament_scope,
            COALESCE(tour.scope, 'Intramural') AS scope,
            tour.tier AS competition_level,
            m.sport_id,
            m.sport_id AS sportId,
            m.team_a_id,
            m.team_b_id,
            m.scheduled_time,
            m.scheduled_time AS date,
            m.duration_minutes,
            m.duration_minutes AS durationMinutes,
            m.scheduled_end_time,
            m.scheduled_end_time AS scheduledEndTime,
            m.round,
            COALESCE(m.pool, 'Pool A') AS pool,
            m.score_a,
            m.score_a AS scoreA,
            m.score_b,
            m.score_b AS scoreB,
            m.status,
            m.status_updated_at AS statusUpdatedAt,
            m.manual_status_override AS manualStatusOverride,
            (m.status = 'Ongoing' AND COALESCE(m.scheduled_end_time, DATE_ADD(m.scheduled_time, INTERVAL m.duration_minutes MINUTE)) <= NOW()) AS awaitingFinalScore,
            m.detail_score,
            m.detail_score AS detailScore,
            m.scorers,
            m.winner_team_id,
            tw.name AS winner_team_name,
            m.next_match_id,
            m.next_match_slot,
            m.loser_next_match_id,
            m.loser_next_match_slot,
            m.match_number,
            m.placeholder_a,
            m.placeholder_b,
            m.bracket_round,
            CASE 
                WHEN m.status = 'Completed' AND tw.name IS NOT NULL THEN tw.name
                WHEN m.status = 'Completed' AND m.score_a IS NOT NULL AND m.score_b IS NOT NULL AND m.score_a > m.score_b THEN COALESCE(t1.name, m.placeholder_a, 'Team A')
                WHEN m.status = 'Completed' AND m.score_a IS NOT NULL AND m.score_b IS NOT NULL AND m.score_b > m.score_a THEN COALESCE(t2.name, m.placeholder_b, 'Team B')
                WHEN m.status = 'Completed' AND m.score_a IS NOT NULL AND m.score_b IS NOT NULL AND m.score_a = m.score_b THEN 'Match Drawn'
                ELSE NULL
            END AS winner_name,
            CASE 
                WHEN m.status = 'Completed' AND tw.name IS NOT NULL THEN tw.name
                WHEN m.status = 'Completed' AND m.score_a IS NOT NULL AND m.score_b IS NOT NULL AND m.score_a > m.score_b THEN COALESCE(t1.name, m.placeholder_a, 'Team A')
                WHEN m.status = 'Completed' AND m.score_a IS NOT NULL AND m.score_b IS NOT NULL AND m.score_b > m.score_a THEN COALESCE(t2.name, m.placeholder_b, 'Team B')
                WHEN m.status = 'Completed' AND m.score_a IS NOT NULL AND m.score_b IS NOT NULL AND m.score_a = m.score_b THEN 'Match Drawn'
                ELSE NULL
            END AS winner,
            COALESCE(t1.name, m.placeholder_a, 'TBD') AS team_a_name,
            COALESCE(t1.name, m.placeholder_a, 'TBD') AS teamA,
            t1.team_type AS team_a_type,
            COALESCE(t1.institution_name, 'National Engineering College') AS team_a_institution,
            d1.code AS dept_a_code,
            d1.code AS deptA,
            COALESCE(t2.name, m.placeholder_b, 'TBD') AS team_b_name,
            COALESCE(t2.name, m.placeholder_b, 'TBD') AS teamB,
            t2.team_type AS team_b_type,
            COALESCE(t2.institution_name, 'National Engineering College') AS team_b_institution,
            d2.code AS dept_b_code,
            d2.code AS deptB,
            v.name AS venue_name,
            v.name AS venue,
            COALESCE(v.college_name, 'National Engineering College') AS college_name,
            COALESCE(v.college_name, 'National Engineering College') AS ground,
            v.is_external,
            s.name AS sport_name,
            s.name AS sport
        FROM matches m
        LEFT JOIN teams t1 ON m.team_a_id = t1.team_id
        LEFT JOIN departments d1 ON t1.department_id = d1.id
        LEFT JOIN teams t2 ON m.team_b_id = t2.team_id
        LEFT JOIN departments d2 ON t2.department_id = d2.id
        LEFT JOIN teams tw ON m.winner_team_id = tw.team_id
        LEFT JOIN sports s ON m.sport_id = s.sport_id
        LEFT JOIN venues v ON m.venue_id = v.venue_id
        LEFT JOIN tournaments tour ON m.tournament_id = tour.tournament_id
        WHERE m.tournament_id = ?
        ORDER BY m.pool ASC, m.scheduled_time ASC
    `;
    const [rows] = await pool.execute(sql, [tournamentId]);
    return rows;
};

export const updateMatchScore = async ({ matchId, scoreA, scoreB, detailScore, scorers, status, winnerTeamId, updatedBy, recordedBy }) => {
    const isManualStatus = status === 'Completed' || status === 'Ongoing' || status === 'Postponed';
    const finalUpdatedBy = updatedBy || recordedBy || null;
    const sql = `
        UPDATE matches
        SET score_a = ?, score_b = ?, detail_score = ?, scorers = COALESCE(?, scorers), status = ?, winner_team_id = ?, updated_by = ?, 
            status_updated_at = NOW(), manual_status_override = ?
        WHERE match_id = ?
    `;
    const [result] = await pool.execute(sql, [
        scoreA, scoreB, detailScore, scorers || null, status, winnerTeamId, finalUpdatedBy, 
        isManualStatus ? 1 : 0, matchId
    ]);
    return result.affectedRows > 0;
};

/**
 * Unified schedule query combining:
 * 1. Head-to-head Matches (Team vs Team or Player vs Player)
 * 2. Competition Rounds & Heats (Track races, Athletics heats, Field sessions)
 */
export const getUnifiedSchedule = async (filters = {}) => {
    // 1. Fetch matches
    const matches = await getAllMatches(filters);
    const mappedMatches = matches.map(m => ({
        ...m,
        id: m.match_id || m.id,
        unified_id: `m_${m.match_id || m.id}`,
        schedule_type: 'Match',
        title: `${m.team_a_name || m.teamA || 'Team A'} vs ${m.team_b_name || m.teamB || 'Team B'}`,
        matchup: `${m.team_a_name || m.teamA || 'Team A'} (${m.dept_a_code || m.deptA || '-'}) vs ${m.team_b_name || m.teamB || 'Team B'} (${m.dept_b_code || m.deptB || '-'})`,
        participants_display: `${m.team_a_name || m.teamA || 'Team A'} vs ${m.team_b_name || m.teamB || 'Team B'}`,
        venue: m.venue_name || m.venue || 'TBD',
        venue_name: m.venue_name || m.venue || 'TBD',
        scheduled_time: m.scheduled_time || m.date,
        time: m.time,
        date: m.date,
        score_display: (m.score_a !== null && m.score_b !== null) ? `${m.score_a} - ${m.score_b}` : (m.status === 'Completed' ? 'Finished' : 'Upcoming')
    }));

    // 2. Fetch sport_competitions (Track Heats, Field Sessions, Single Finals)
    let compWhere = [];
    let compParams = [];

    if (filters.eventId || filters.event_id) {
        compWhere.push('c.event_id = ?');
        compParams.push(Number(filters.eventId || filters.event_id));
    }
    if (filters.tournamentId || filters.tournament_id) {
        compWhere.push('e.tournament_id = ?');
        compParams.push(Number(filters.tournamentId || filters.tournament_id));
    }
    if (filters.sportId || filters.sport_id) {
        compWhere.push('e.sport_id = ?');
        compParams.push(Number(filters.sportId || filters.sport_id));
    }
    if (filters.scope && filters.scope !== 'ALL') {
        const normScope = String(filters.scope).toLowerCase().includes('inter') ? 'Inter-Collegiate' : 'Intramural';
        compWhere.push('(tour.scope = ? OR (? = "Intramural" AND tour.scope IS NULL))');
        compParams.push(normScope, normScope);
    }
    if (filters.status && filters.status !== 'ALL') {
        compWhere.push('c.status = ?');
        compParams.push(filters.status);
    }
    if (filters.date) {
        compWhere.push('DATE(c.scheduled_time) = ?');
        compParams.push(filters.date);
    }

    const compWhereSql = compWhere.length ? `WHERE ${compWhere.join(' AND ')}` : '';
    const [compRows] = await pool.execute(`
        SELECT 
            c.competition_id,
            c.competition_id AS id,
            CONCAT('c_', c.competition_id) AS unified_id,
            'Competition' AS schedule_type,
            c.name,
            c.name AS title,
            c.event_id,
            c.event_id AS eventId,
            e.name AS event_name,
            e.name AS eventName,
            e.tournament_id,
            e.tournament_id AS tournamentId,
            tour.name AS tournament_name,
            tour.name AS tournamentName,
            tour.academic_year,
            COALESCE(tour.scope, 'Intramural') AS tournament_scope,
            COALESCE(tour.scope, 'Intramural') AS scope,
            e.sport_id,
            e.sport_id AS sportId,
            s.name AS sport_name,
            s.name AS sport,
            c.round,
            c.scoring,
            c.unit,
            c.status,
            c.scheduled_time,
            c.venue,
            COALESCE(c.venue, e.venue, 'TBD') AS venue_name,
            COALESCE(e.competition_format, 'Timed Race / Heats') AS competition_format,
            (SELECT COUNT(*) FROM competition_entries ce WHERE ce.competition_id = c.competition_id) AS total_entries,
            (SELECT COUNT(*) FROM competition_entries ce WHERE ce.competition_id = c.competition_id AND ce.result_status = 'Finished') AS finished_entries
        FROM sport_competitions c
        JOIN events e ON e.event_id = c.event_id
        JOIN sports s ON s.sport_id = e.sport_id
        JOIN tournaments tour ON tour.tournament_id = e.tournament_id
        ${compWhereSql}
        ORDER BY c.scheduled_time ASC, c.competition_id ASC
    `, compParams);

    const mappedComps = compRows.map(c => ({
        ...c,
        team_a_name: c.name || c.title,
        team_b_name: null,
        matchup: `${c.name || c.title} · ${c.round || 'Final'} (${c.total_entries || 0} Entries)`,
        participants_display: `${c.total_entries || 0} Entries (${c.scoring})`,
        score_display: c.status === 'Completed' ? `${c.finished_entries}/${c.total_entries} Finished` : `${c.scoring}${c.unit ? ` (${c.unit})` : ''}`,
        date: c.scheduled_time ? String(c.scheduled_time).slice(0, 10) : 'TBD',
        time: c.scheduled_time ? String(c.scheduled_time).slice(11, 16) : 'TBD'
    }));

    // Combine and sort chronologically
    const combined = [...mappedMatches, ...mappedComps].sort((a, b) => {
        const timeA = new Date(a.scheduled_time || a.date).getTime() || 0;
        const timeB = new Date(b.scheduled_time || b.date).getTime() || 0;
        return timeA - timeB;
    });

    return combined;
};

