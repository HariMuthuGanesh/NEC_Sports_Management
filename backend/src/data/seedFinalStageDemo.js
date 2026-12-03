import 'dotenv/config';
import pool from '../config/db.js';

const DEMO_PREFIX = '[DEMO]';
const DEMO_REG_PREFIX = 'DEMO26';

async function cleanupDemoData(conn) {
    console.log('================================================================');
    console.log('[Demo Seed] Cleaning up [DEMO] / DEMO26* development records...');
    console.log('================================================================');

    await conn.beginTransaction();
    try {
        const [demoTours] = await conn.execute('SELECT tournament_id FROM tournaments WHERE name LIKE ?', [`${DEMO_PREFIX}%`]);
        const tourIds = demoTours.map(t => t.tournament_id);

        if (tourIds.length > 0) {
            const ph = tourIds.map(() => '?').join(',');
            const [demoEvents] = await conn.execute(`SELECT event_id FROM events WHERE tournament_id IN (${ph})`, tourIds);
            const evIds = demoEvents.map(e => e.event_id);

            if (evIds.length > 0) {
                const evPh = evIds.map(() => '?').join(',');
                const [demoComps] = await conn.execute(`SELECT competition_id FROM sport_competitions WHERE event_id IN (${evPh})`, evIds);
                const compIds = demoComps.map(c => c.competition_id);
                if (compIds.length > 0) {
                    const cPh = compIds.map(() => '?').join(',');
                    await conn.execute(`DELETE FROM competition_entry_members WHERE entry_id IN (SELECT entry_id FROM competition_entries WHERE competition_id IN (${cPh}))`, compIds).catch(() => {});
                    await conn.execute(`DELETE FROM competition_entries WHERE competition_id IN (${cPh})`, compIds);
                    await conn.execute(`DELETE FROM sport_competitions WHERE competition_id IN (${cPh})`, compIds);
                }
                await conn.execute(`DELETE FROM event_results WHERE event_id IN (${evPh})`, evIds);
                await conn.execute(`DELETE FROM event_entries WHERE event_id IN (${evPh})`, evIds);
            }

            await conn.execute(`DELETE FROM matches WHERE tournament_id IN (${ph})`, tourIds);
            await conn.execute(`DELETE FROM team_members WHERE team_id IN (SELECT team_id FROM teams WHERE tournament_id IN (${ph}))`, tourIds);
            await conn.execute(`DELETE FROM teams WHERE tournament_id IN (${ph})`, tourIds);
            await conn.execute(`DELETE FROM gallery WHERE tournament_id IN (${ph}) OR title LIKE ?`, [...tourIds, `${DEMO_PREFIX}%`]);
            await conn.execute(`DELETE FROM announcements WHERE tournament_id IN (${ph}) OR title LIKE ?`, [...tourIds, `${DEMO_PREFIX}%`]);
            await conn.execute(`DELETE FROM events WHERE tournament_id IN (${ph})`, tourIds);
            await conn.execute(`DELETE FROM tournaments WHERE tournament_id IN (${ph})`, tourIds);
        } else {
            await conn.execute('DELETE FROM gallery WHERE title LIKE ?', [`${DEMO_PREFIX}%`]);
            await conn.execute('DELETE FROM announcements WHERE title LIKE ?', [`${DEMO_PREFIX}%`]);
        }

        await conn.execute('DELETE FROM student_appointments WHERE remarks LIKE ? OR student_id IN (SELECT student_id FROM students WHERE register_number LIKE ?)', [`%${DEMO_PREFIX}%`, `${DEMO_REG_PREFIX}%`]);
        await conn.execute('DELETE FROM students WHERE register_number LIKE ?', [`${DEMO_REG_PREFIX}%`]);

        await conn.commit();
        console.log('[Demo Seed] Cleanup complete. Existing institutional records preserved.');
    } catch (err) {
        await conn.rollback();
        throw err;
    }
}

async function runDemoSeed() {
    const conn = await pool.getConnection();
    const isCleanup = process.argv.includes('--cleanup');
    try {
        if (isCleanup) {
            await cleanupDemoData(conn);
            return;
        }

        console.log('================================================================');
        console.log('[Demo Seed] Running Idempotent Comprehensive Development Seed...');
        console.log('================================================================');

        // Load existing reference tables (do NOT overwrite existing records)
        const [deptRows] = await conn.execute('SELECT id, code, name FROM departments ORDER BY id ASC');
        const depts = deptRows.filter(d => String(d.code || '').toUpperCase() !== 'DPE');
        if (depts.length < 4) throw new Error('At least 4 academic departments are required before seeding demo data.');

        const [sportRows] = await conn.execute('SELECT sport_id, name, sport_type, min_players, max_players FROM sports');
        const sportByName = Object.fromEntries(sportRows.map(s => [s.name.toLowerCase(), s]));

        const [venueRows] = await conn.execute('SELECT venue_id, name FROM venues ORDER BY venue_id ASC');
        const venueIds = venueRows.map(v => v.venue_id);

        const [levelRows] = await conn.execute('SELECT id, name, code FROM competition_levels');
        const levelByCode = Object.fromEntries(levelRows.map(l => [String(l.code || '').toUpperCase(), l.id]));

        // 1. 90 Synthetic Students (DEMO26...)
        console.log('[1/7] Ensuring 90 synthetic [DEMO] students...');
        const studentIdsByDept = {};
        const allDemoStudents = [];
        for (let dIdx = 0; dIdx < depts.length; dIdx++) {
            const dept = depts[dIdx];
            studentIdsByDept[dept.id] = [];
            for (let i = 1; i <= 10; i++) {
                const reg = `${DEMO_REG_PREFIX}${String(dept.code).replace(/[^A-Z0-9]/gi, '').slice(0, 4).toUpperCase()}${String(i).padStart(3, '0')}`;
                const sName = `[DEMO] ${dept.code} Athlete ${i}`;
                const email = `${reg.toLowerCase()}@demo.nec.invalid`;
                const [existing] = await conn.execute('SELECT student_id FROM students WHERE register_number = ? LIMIT 1', [reg]);
                let sid;
                if (existing.length > 0) {
                    sid = existing[0].student_id;
                } else {
                    const [ins] = await conn.execute(
                        `INSERT INTO students (student_name, register_number, department_id, batch, section, personal_email, interested_in_sports)
                         VALUES (?, ?, ?, '2024', 'A', ?, 1)`,
                        [sName, reg, dept.id, email]
                    );
                    sid = ins.insertId;
                }
                studentIdsByDept[dept.id].push(sid);
                allDemoStudents.push({ student_id: sid, dept_id: dept.id, reg, name: sName });
            }
        }

        // 2. 8 Tournaments across Intra & Inter College, academic years & statuses
        console.log('[2/7] Ensuring 8 [DEMO] Tournaments (Intra & Inter College)...');
        const tourSpecs = [
            { name: `${DEMO_PREFIX} NEC Intra-College Winter Fest 2025`, academic_year: '2025-2026', scope: 'Intramural', tier: 'Intramural', levelCode: 'INTRA', start: '2025-11-10', end: '2025-11-22', status: 'Completed' },
            { name: `${DEMO_PREFIX} NEC Intra-Department Championship 2026`, academic_year: '2026-2027', scope: 'Intramural', tier: 'Intramural', levelCode: 'INTRA', start: '2026-11-25', end: '2026-12-18', status: 'Ongoing' },
            { name: `${DEMO_PREFIX} NEC Freshers Intra-College Meet 2026`, academic_year: '2026-2027', scope: 'Intramural', tier: 'Intramural', levelCode: 'INTRA', start: '2027-01-12', end: '2027-01-24', status: 'Upcoming' },
            { name: `${DEMO_PREFIX} NEC Monsoon Intra-College Cup 2026`, academic_year: '2026-2027', scope: 'Intramural', tier: 'Intramural', levelCode: 'INTRA', start: '2026-08-05', end: '2026-08-12', status: 'Cancelled' },
            { name: `${DEMO_PREFIX} Anna University Zonal Inter-College Meet 2025`, academic_year: '2025-2026', scope: 'Inter-Collegiate', tier: 'Zonal', levelCode: 'ZONE', start: '2025-10-14', end: '2025-10-25', status: 'Completed' },
            { name: `${DEMO_PREFIX} NEC State-Level Inter-College Trophy 2026`, academic_year: '2026-2027', scope: 'Inter-Collegiate', tier: 'State', levelCode: 'STATE', start: '2026-11-28', end: '2026-12-20', status: 'Ongoing' },
            { name: `${DEMO_PREFIX} South Zone Inter-College Invitational 2026`, academic_year: '2026-2027', scope: 'Inter-Collegiate', tier: 'South Zone', levelCode: 'SZ', start: '2027-02-02', end: '2027-02-14', status: 'Upcoming' },
            { name: `${DEMO_PREFIX} District Inter-College Monsoon Cup 2026`, academic_year: '2026-2027', scope: 'Inter-Collegiate', tier: 'District', levelCode: 'DIST', start: '2026-07-15', end: '2026-07-22', status: 'Cancelled' }
        ];

        const tourMap = {};
        for (const t of tourSpecs) {
            const [existing] = await conn.execute('SELECT tournament_id FROM tournaments WHERE name = ? AND academic_year = ? LIMIT 1', [t.name, t.academic_year]);
            let tid;
            const lvlId = levelByCode[t.levelCode] || null;
            if (existing.length > 0) {
                tid = existing[0].tournament_id;
            } else {
                const [ins] = await conn.execute(
                    `INSERT INTO tournaments (name, academic_year, tier, scope, competition_level_id, start_date, end_date, status, organizer, description, rules, is_public)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Physical Education Department & Sports Directorate', ?, 'Standard institutional sports rules apply.', 1)`,
                    [t.name, t.academic_year, t.tier, t.scope, lvlId, t.start, t.end, t.status, `${DEMO_PREFIX} Synthetic verification tournament (${t.scope}).`]
                );
                tid = ins.insertId;
            }
            tourMap[t.name] = { ...t, tournament_id: tid };
        }

        // 3. 34 Events across formats & sports
        console.log('[3/7] Ensuring 34 [DEMO] Events across sports & formats...');
        const eventTemplates = [
            { tourIdx: 0, sport: 'football', name: '[DEMO] Men Football League & Knockout', part: 'Team', fmt: 'Team Match', stage: 'League + Knockout', gender: 'Men', status: 'Completed' },
            { tourIdx: 0, sport: 'cricket', name: '[DEMO] Men Cricket T20 Cup', part: 'Team', fmt: 'Team Match', stage: 'Knockout', gender: 'Men', status: 'Completed' },
            { tourIdx: 0, sport: 'basketball', name: '[DEMO] Men Basketball 5v5', part: 'Team', fmt: 'Team Match', stage: 'Semifinals & Finals', gender: 'Men', status: 'Completed' },
            { tourIdx: 0, sport: 'volleyball', name: '[DEMO] Women Volleyball Championship', part: 'Team', fmt: 'Team Match', stage: 'Knockout', gender: 'Women', status: 'Completed' },
            { tourIdx: 0, sport: 'badminton', name: '[DEMO] Badminton Singles Open', part: 'Individual', fmt: 'Individual', stage: 'Head-to-Head', gender: 'Open', status: 'Completed' },
            { tourIdx: 0, sport: 'chess', name: '[DEMO] Rapid Chess Direct Final', part: 'Individual', fmt: 'Direct Performance', stage: 'Single Final', gender: 'Open', status: 'Completed', fixReq: 'None' },

            { tourIdx: 1, sport: 'football', name: '[DEMO] Intra Football Group & Knockout', part: 'Team', fmt: 'Team Match', stage: 'Group Stage', gender: 'Men', status: 'Ongoing' },
            { tourIdx: 1, sport: 'cricket', name: '[DEMO] Intra Cricket Super League', part: 'Team', fmt: 'Team Match', stage: 'League', gender: 'Men', status: 'Ongoing' },
            { tourIdx: 1, sport: 'basketball', name: '[DEMO] Intra Basketball Semifinals', part: 'Team', fmt: 'Team Match', stage: 'Semifinals & Finals', gender: 'Men', status: 'Ongoing' },
            { tourIdx: 1, sport: 'volleyball', name: '[DEMO] Intra Volleyball Smash Cup', part: 'Team', fmt: 'Team Match', stage: 'Knockout', gender: 'Men', status: 'Ongoing' },
            { tourIdx: 1, sport: 'kabaddi', name: '[DEMO] Intra Kabaddi Pro Mat', part: 'Team', fmt: 'Team Match', stage: 'Knockout', gender: 'Men', status: 'Ongoing' },
            { tourIdx: 1, sport: 'badminton', name: '[DEMO] Intra Badminton Singles', part: 'Individual', fmt: 'Individual', stage: 'Knockout', gender: 'Women', status: 'Ongoing' },
            { tourIdx: 1, sport: 'table tennis', name: '[DEMO] Intra Table Tennis Singles', part: 'Individual', fmt: 'Individual', stage: 'Knockout', gender: 'Open', status: 'Ongoing' },
            { tourIdx: 1, sport: 'athletics', name: '[DEMO] Intra 100m Sprint Heats & Final', part: 'Individual', fmt: 'Timed Race / Heats', stage: 'Heats + Final', gender: 'Men', status: 'Ongoing' },
            { tourIdx: 1, sport: 'athletics', name: '[DEMO] Intra Long Jump Trials', part: 'Individual', fmt: 'Distance / Attempts', stage: 'Direct Final', gender: 'Women', status: 'Ongoing' },
            { tourIdx: 1, sport: 'chess', name: '[DEMO] Intra Chess Swiss Open', part: 'Individual', fmt: 'Direct Performance', stage: 'Direct Result', gender: 'Open', status: 'Ongoing', fixReq: 'None' },

            { tourIdx: 2, sport: 'football', name: '[DEMO] Freshers 7s Football', part: 'Team', fmt: 'Team Match', stage: 'Knockout', gender: 'Men', status: 'Scheduled' },
            { tourIdx: 2, sport: 'basketball', name: '[DEMO] Freshers 3x3 Basketball', part: 'Team', fmt: 'Team Match', stage: 'Group Stage', gender: 'Mixed', status: 'Scheduled' },
            { tourIdx: 2, sport: 'athletics', name: '[DEMO] Freshers 400m Track', part: 'Individual', fmt: 'Timed Race / Heats', stage: 'Heats', gender: 'Open', status: 'Scheduled' },
            { tourIdx: 3, sport: 'cricket', name: '[DEMO] Monsoon Cricket Cancelled', part: 'Team', fmt: 'Team Match', stage: 'League', gender: 'Men', status: 'Cancelled' },

            { tourIdx: 4, sport: 'football', name: '[DEMO] Zonal Inter-College Football', part: 'Team', fmt: 'Team Match', stage: 'Knockout', gender: 'Men', status: 'Completed' },
            { tourIdx: 4, sport: 'basketball', name: '[DEMO] Zonal Inter-College Basketball', part: 'Team', fmt: 'Team Match', stage: 'Semifinals & Finals', gender: 'Men', status: 'Completed' },
            { tourIdx: 4, sport: 'athletics', name: '[DEMO] Zonal 200m Sprint Championship', part: 'Individual', fmt: 'Timed Race / Heats', stage: 'Heats + Final', gender: 'Men', status: 'Completed' },
            { tourIdx: 4, sport: 'chess', name: '[DEMO] Zonal Inter-College Chess', part: 'Individual', fmt: 'Direct Performance', stage: 'Single Final', gender: 'Open', status: 'Completed', fixReq: 'None' },

            { tourIdx: 5, sport: 'football', name: '[DEMO] State Inter-College Football', part: 'Team', fmt: 'Team Match', stage: 'Knockout', gender: 'Men', status: 'Ongoing' },
            { tourIdx: 5, sport: 'cricket', name: '[DEMO] State Inter-College Cricket', part: 'Team', fmt: 'Team Match', stage: 'League', gender: 'Men', status: 'Ongoing' },
            { tourIdx: 5, sport: 'basketball', name: '[DEMO] State Inter-College Basketball', part: 'Team', fmt: 'Team Match', stage: 'Semifinals & Finals', gender: 'Men', status: 'Ongoing' },
            { tourIdx: 5, sport: 'volleyball', name: '[DEMO] State Inter-College Volleyball', part: 'Team', fmt: 'Team Match', stage: 'Knockout', gender: 'Women', status: 'Ongoing' },
            { tourIdx: 5, sport: 'kabaddi', name: '[DEMO] State Inter-College Kabaddi', part: 'Team', fmt: 'Team Match', stage: 'Knockout', gender: 'Men', status: 'Ongoing' },
            { tourIdx: 5, sport: 'badminton', name: '[DEMO] State Inter-College Badminton', part: 'Individual', fmt: 'Individual', stage: 'Head-to-Head', gender: 'Open', status: 'Ongoing' },
            { tourIdx: 5, sport: 'athletics', name: '[DEMO] State 100m & Long Jump Meet', part: 'Individual', fmt: 'Timed Race / Heats', stage: 'Heats + Final', gender: 'Open', status: 'Ongoing' },

            { tourIdx: 6, sport: 'football', name: '[DEMO] South Zone Football Qualifier', part: 'Team', fmt: 'Team Match', stage: 'Knockout', gender: 'Men', status: 'Scheduled' },
            { tourIdx: 6, sport: 'table tennis', name: '[DEMO] South Zone Table Tennis', part: 'Individual', fmt: 'Individual', stage: 'Knockout', gender: 'Women', status: 'Scheduled' },
            { tourIdx: 7, sport: 'volleyball', name: '[DEMO] District Monsoon Volleyball Cancelled', part: 'Team', fmt: 'Team Match', stage: 'Knockout', gender: 'Men', status: 'Cancelled' }
        ];

        const eventList = [];
        for (const tpl of eventTemplates) {
            const tour = tourMap[tourSpecs[tpl.tourIdx].name];
            const sp = sportByName[tpl.sport] || sportRows[0];
            const [existing] = await conn.execute('SELECT event_id FROM events WHERE tournament_id = ? AND name = ? LIMIT 1', [tour.tournament_id, tpl.name]);
            let eid;
            if (existing.length > 0) {
                eid = existing[0].event_id;
            } else {
                const isInd = tpl.part === 'Individual';
                const [ins] = await conn.execute(
                    `INSERT INTO events (tournament_id, sport_id, name, category, gender_category, event_category, participation_type, competition_format, format_stage, fixture_requirement, registration_status, event_status, min_players, max_players, max_teams, is_public)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 16, 1)`,
                    [
                        tour.tournament_id, sp.sport_id, tpl.name, tpl.gender, tpl.gender,
                        tour.scope === 'Inter-Collegiate' ? 'Inter-Collegiate' : 'Inter-Department',
                        tpl.part, tpl.fmt, tpl.stage, tpl.fixReq || 'Required',
                        tpl.status === 'Completed' || tpl.status === 'Cancelled' ? 'Closed' : 'Open',
                        tpl.status,
                        isInd ? 1 : (sp.min_players || 5),
                        isInd ? 1 : (sp.max_players || 15)
                    ]
                );
                eid = ins.insertId;
            }
            eventList.push({ ...tpl, event_id: eid, tournament_id: tour.tournament_id, scope: tour.scope, sport_id: sp.sport_id });
        }

        // 4. Teams (24+ Department & College Teams)
        console.log('[4/7] Ensuring [DEMO] Department & College Teams...');
        const ongoingIntraTour = tourMap[tourSpecs[1].name];
        const completedIntraTour = tourMap[tourSpecs[0].name];
        const ongoingInterTour = tourMap[tourSpecs[5].name];
        const completedInterTour = tourMap[tourSpecs[4].name];

        const intraFbEvent = eventList.find(e => e.tournament_id === ongoingIntraTour.tournament_id && e.sport === 'football');
        const intraCrEvent = eventList.find(e => e.tournament_id === ongoingIntraTour.tournament_id && e.sport === 'cricket');
        const intraBbEvent = eventList.find(e => e.tournament_id === ongoingIntraTour.tournament_id && e.sport === 'basketball');
        const compIntraFbEvent = eventList.find(e => e.tournament_id === completedIntraTour.tournament_id && e.sport === 'football');

        const interFbEvent = eventList.find(e => e.tournament_id === ongoingInterTour.tournament_id && e.sport === 'football');
        const interCrEvent = eventList.find(e => e.tournament_id === ongoingInterTour.tournament_id && e.sport === 'cricket');
        const interBbEvent = eventList.find(e => e.tournament_id === ongoingInterTour.tournament_id && e.sport === 'basketball');
        const compInterFbEvent = eventList.find(e => e.tournament_id === completedInterTour.tournament_id && e.sport === 'football');

        async function ensureTeam({ name, deptId, sportId, tourId, eventId, teamType, institutionName }) {
            const [ex] = await conn.execute('SELECT team_id FROM teams WHERE name = ? AND tournament_id = ? LIMIT 1', [name, tourId]);
            if (ex.length > 0) return ex[0].team_id;
            const [ins] = await conn.execute(
                `INSERT INTO teams (name, department_id, sport_id, tournament_id, event_id, status, team_type, institution_name)
                 VALUES (?, ?, ?, ?, ?, 'Approved', ?, ?)`,
                [name, deptId, sportId, tourId, eventId, teamType, institutionName]
            );
            const tid = ins.insertId;
            const poolStudents = studentIdsByDept[deptId || depts[0].id] || [];
            for (let idx = 0; idx < Math.min(5, poolStudents.length); idx++) {
                await conn.execute(
                    'INSERT IGNORE INTO team_members (team_id, student_id, role) VALUES (?, ?, ?)',
                    [tid, poolStudents[idx], idx === 0 ? 'Captain' : 'Player']
                );
            }
            return tid;
        }

        const intraTeams = [];
        for (let i = 0; i < 4; i++) {
            const d = depts[i];
            intraTeams.push(await ensureTeam({ name: `[DEMO] ${d.code} Strikers FC`, deptId: d.id, sportId: intraFbEvent.sport_id, tourId: ongoingIntraTour.tournament_id, eventId: intraFbEvent.event_id, teamType: 'Department', institutionName: null }));
            await ensureTeam({ name: `[DEMO] ${d.code} Royal XI`, deptId: d.id, sportId: intraCrEvent.sport_id, tourId: ongoingIntraTour.tournament_id, eventId: intraCrEvent.event_id, teamType: 'Department', institutionName: null });
            await ensureTeam({ name: `[DEMO] ${d.code} Hoops`, deptId: d.id, sportId: intraBbEvent.sport_id, tourId: ongoingIntraTour.tournament_id, eventId: intraBbEvent.event_id, teamType: 'Department', institutionName: null });
            await ensureTeam({ name: `[DEMO] ${d.code} Winter FC`, deptId: d.id, sportId: compIntraFbEvent.sport_id, tourId: completedIntraTour.tournament_id, eventId: compIntraFbEvent.event_id, teamType: 'Department', institutionName: null });
        }

        const externalColleges = ['NEC Kovilpatti', 'PSG Tech Coimbatore', 'CEG Anna University', 'TCE Madurai'];
        const interTeams = [];
        for (let i = 0; i < externalColleges.length; i++) {
            const col = externalColleges[i];
            const dId = i === 0 ? depts[0].id : null;
            interTeams.push(await ensureTeam({ name: `[DEMO] ${col} FC`, deptId: dId, sportId: interFbEvent.sport_id, tourId: ongoingInterTour.tournament_id, eventId: interFbEvent.event_id, teamType: 'College', institutionName: col }));
            await ensureTeam({ name: `[DEMO] ${col} Cricket XI`, deptId: dId, sportId: interCrEvent.sport_id, tourId: ongoingInterTour.tournament_id, eventId: interCrEvent.event_id, teamType: 'College', institutionName: col });
            await ensureTeam({ name: `[DEMO] ${col} Varsity 5`, deptId: dId, sportId: interBbEvent.sport_id, tourId: ongoingInterTour.tournament_id, eventId: interBbEvent.event_id, teamType: 'College', institutionName: col });
            await ensureTeam({ name: `[DEMO] ${col} Zonal FC`, deptId: dId, sportId: compInterFbEvent.sport_id, tourId: completedInterTour.tournament_id, eventId: compInterFbEvent.event_id, teamType: 'College', institutionName: col });
        }

        // 5. Fixtures & Heats (50+ across valid states + explicit [DEMO LIVE] fixture)
        console.log('[5/7] Ensuring 50+ [DEMO] Fixtures & Heats across valid states...');
        const [[existingDemoMatches]] = await conn.execute(
            'SELECT COUNT(*) AS cnt FROM matches WHERE tournament_id IN (?, ?, ?, ?)',
            [ongoingIntraTour.tournament_id, completedIntraTour.tournament_id, ongoingInterTour.tournament_id, completedInterTour.tournament_id]
        );

        if (existingDemoMatches.cnt === 0) {
            const v1 = venueIds[0] || 1;
            const v2 = venueIds[1] || v1;
            const insertMatch = async (tourId, evId, spId, tA, tB, dt, round, status, sA, sB, winId, detail = null, poolName = null) => {
                await conn.execute(
                    `INSERT INTO matches (tournament_id, event_id, sport_id, team_a_id, team_b_id, venue_id, scheduled_time, round, status, score_a, score_b, winner_team_id, detail_score, pool, manual_status_override)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                    [tourId, evId, spId, tA, tB, v1, dt, round, status, sA, sB, winId, detail, poolName]
                );
            };

            // Explicit [DEMO LIVE] ongoing fixtures for live-score testing
            await insertMatch(ongoingIntraTour.tournament_id, intraFbEvent.event_id, intraFbEvent.sport_id, intraTeams[0], intraTeams[1], '2026-12-03 14:00:00', '[DEMO LIVE] Semi-Final 1', 'Ongoing', 2, 1, null, '68\' Second Half', 'Pool A');
            await insertMatch(ongoingInterTour.tournament_id, interFbEvent.event_id, interFbEvent.sport_id, interTeams[0], interTeams[1], '2026-12-03 16:00:00', '[DEMO LIVE] Inter-College Final', 'Ongoing', 1, 1, null, 'Extra Time', 'Main Bracket');

            // Scheduled, Completed, Postponed, Cancelled fixtures
            const states = ['Scheduled', 'Scheduled', 'Completed', 'Completed', 'Postponed', 'Cancelled'];
            for (let k = 0; k < 24; k++) {
                const st = states[k % states.length];
                const isComp = st === 'Completed';
                const day = String(10 + (k % 15)).padStart(2, '0');
                await insertMatch(
                    ongoingIntraTour.tournament_id, intraFbEvent.event_id, intraFbEvent.sport_id,
                    intraTeams[k % 2], intraTeams[2 + (k % 2)], `2026-12-${day} 10:00:00`,
                    `League Match ${k + 1}`, st, isComp ? 3 : 0, isComp ? 1 : 0, isComp ? intraTeams[k % 2] : null,
                    isComp ? 'Full Time 3-1' : null, 'Group A'
                );
                await insertMatch(
                    ongoingInterTour.tournament_id, interFbEvent.event_id, interFbEvent.sport_id,
                    interTeams[k % 2], interTeams[2 + (k % 2)], `2026-12-${day} 15:00:00`,
                    `Knockout R${(k % 3) + 1}`, st, isComp ? 2 : 0, isComp ? 0 : 0, isComp ? interTeams[k % 2] : null,
                    isComp ? 'Full Time 2-0' : null, 'Knockout'
                );
            }

            // Completed historical tournament matches
            for (let k = 0; k < 4; k++) {
                await insertMatch(
                    completedIntraTour.tournament_id, compIntraFbEvent.event_id, compIntraFbEvent.sport_id,
                    intraTeams[0], intraTeams[1], `2025-11-${12 + k} 09:30:00`,
                    k === 3 ? 'Final' : `Round ${k + 1}`, 'Completed', 2, 1, intraTeams[0], 'Final 2-1'
                );
                await insertMatch(
                    completedInterTour.tournament_id, compInterFbEvent.event_id, compInterFbEvent.sport_id,
                    interTeams[0], interTeams[1], `2025-10-${16 + k} 11:00:00`,
                    k === 3 ? 'Final' : `Round ${k + 1}`, 'Completed', 3, 2, interTeams[0], 'Final 3-2'
                );
            }

            // Athletics Heats & Direct Performance Competitions (independently idempotent)
        }
        const [[existingDemoComps]] = await conn.execute('SELECT COUNT(*) AS cnt FROM sport_competitions WHERE name LIKE ?', [`${DEMO_PREFIX}%`]);
        if (existingDemoComps.cnt === 0) {
            const athEvent = eventList.find(e => e.tournament_id === ongoingIntraTour.tournament_id && e.name.includes('100m'));
            const ljEvent = eventList.find(e => e.tournament_id === ongoingIntraTour.tournament_id && e.name.includes('Long Jump'));
            const [catRows] = await conn.execute('SELECT category_id FROM sport_categories ORDER BY category_id ASC LIMIT 1');
            let defaultCatId = catRows[0]?.category_id;
            if (!defaultCatId && athEvent) {
                const [catIns] = await conn.execute('INSERT INTO sport_categories (sport_id, name, gender) VALUES (?, ?, ?)', [athEvent.sport_id, '100m Sprint', 'Men']);
                defaultCatId = catIns.insertId;
            }
            if (athEvent && defaultCatId) {
                for (const [cName, cRound, cStatus] of [
                    ['[DEMO] Men 100m Heat 1', 'Heat 1', 'Completed'],
                    ['[DEMO] Men 100m Heat 2', 'Heat 2', 'Ongoing'],
                    ['[DEMO] Men 100m Championship Final', 'Final', 'Scheduled']
                ]) {
                    const [cIns] = await conn.execute(
                        `INSERT INTO sport_competitions (event_id, category_id, name, round, entry_size, scoring, unit, scheduled_time, status, competition_format, venue)
                         VALUES (?, ?, ?, ?, 1, 'Time', 's', '2026-12-03 10:30:00', ?, 'Timed Race / Heats', 'Football Arena & Athletic Track')`,
                        [athEvent.event_id, defaultCatId, cName, cRound, cStatus]
                    );
                    for (let s = 0; s < 3; s++) {
                        const stu = allDemoStudents[s];
                        const [ceIns] = await conn.execute(
                            `INSERT INTO competition_entries (competition_id, department_id, name, result_value, result_status)
                             VALUES (?, ?, ?, ?, ?)`,
                            [cIns.insertId, stu.dept_id, stu.name, cStatus === 'Completed' ? (10.95 + s * 0.2).toFixed(2) : null, cStatus === 'Completed' ? 'Finished' : 'Pending']
                        );
                        await conn.execute('INSERT IGNORE INTO competition_entry_members (entry_id, student_id) VALUES (?, ?)', [ceIns.insertId, stu.student_id]).catch(() => {});
                    }
                }
            }
            if (ljEvent && defaultCatId) {
                const [ljIns] = await conn.execute(
                    `INSERT INTO sport_competitions (event_id, category_id, name, round, entry_size, scoring, unit, scheduled_time, status, competition_format, venue)
                     VALUES (?, ?, '[DEMO] Women Long Jump Final', 'Final', 1, 'Distance', 'm', '2026-12-04 09:00:00', 'Scheduled', 'Distance / Attempts', 'Football Arena & Athletic Track')`,
                    [ljEvent.event_id, defaultCatId]
                );
                for (let s = 3; s < 6; s++) {
                    const stu = allDemoStudents[s];
                    const [ceIns] = await conn.execute(
                        'INSERT INTO competition_entries (competition_id, department_id, name, result_status) VALUES (?, ?, ?, ?)',
                        [ljIns.insertId, stu.dept_id, stu.name, 'Pending']
                    );
                    await conn.execute('INSERT IGNORE INTO competition_entry_members (entry_id, student_id) VALUES (?, ?)', [ceIns.insertId, stu.student_id]).catch(() => {});
                }
            }
        }

        // 6. Leadership Appointments (all 4 roles across 2025-2026 & 2026-2027)
        console.log('[6/7] Ensuring [DEMO] Leadership Appointments (all 4 roles)...');
        const apptSpecs = [
            { student: allDemoStudents[0], year: '2025-2026', role: 'Sports President', code: 'SPORTS_PRESIDENT', scope: 'College', deptId: null, cat: null, gen: null, appDate: '2025-07-01', start: '2025-07-01', end: '2026-06-30', status: 'Completed' },
            { student: allDemoStudents[1], year: '2025-2026', role: 'Sports Vice President', code: 'SPORTS_VICE_PRESIDENT', scope: 'College', deptId: null, cat: null, gen: null, appDate: '2025-07-01', start: '2025-07-01', end: '2026-06-30', status: 'Completed' },
            { student: allDemoStudents[2], year: '2025-2026', role: 'Department Coordinator – Men', code: 'DEPT_COORD_MEN', scope: 'Department', deptId: depts[0].id, cat: 'Male', gen: 'Male', appDate: '2025-07-05', start: '2025-07-05', end: '2026-06-30', status: 'Completed' },
            { student: allDemoStudents[3], year: '2025-2026', role: 'Department Coordinator – Women', code: 'DEPT_COORD_WOMEN', scope: 'Department', deptId: depts[0].id, cat: 'Female', gen: 'Female', appDate: '2025-07-05', start: '2025-07-05', end: '2026-06-30', status: 'Completed' },
            { student: allDemoStudents[4], year: '2026-2027', role: 'Sports President', code: 'SPORTS_PRESIDENT', scope: 'College', deptId: null, cat: null, gen: null, appDate: '2026-07-01', start: '2026-07-01', end: '2027-06-30', status: 'Active' },
            { student: allDemoStudents[5], year: '2026-2027', role: 'Sports Vice President', code: 'SPORTS_VICE_PRESIDENT', scope: 'College', deptId: null, cat: null, gen: null, appDate: '2026-07-01', start: '2026-07-01', end: '2027-06-30', status: 'Active' },
            { student: allDemoStudents[10], year: '2026-2027', role: 'Department Coordinator – Men', code: 'DEPT_COORD_MEN', scope: 'Department', deptId: depts[1].id, cat: 'Male', gen: 'Male', appDate: '2026-07-05', start: '2026-07-05', end: '2027-06-30', status: 'Active' },
            { student: allDemoStudents[11], year: '2026-2027', role: 'Department Coordinator – Women', code: 'DEPT_COORD_WOMEN', scope: 'Department', deptId: depts[1].id, cat: 'Female', gen: 'Female', appDate: '2026-07-05', start: '2026-07-05', end: '2027-06-30', status: 'Active' }
        ];
        for (const a of apptSpecs) {
            const [ex] = await conn.execute(
                'SELECT appointment_id FROM student_appointments WHERE student_id = ? AND academic_year = ? AND appointment_role = ? LIMIT 1',
                [a.student.student_id, a.year, a.role]
            );
            if (ex.length === 0) {
                await conn.execute(
                    `INSERT INTO student_appointments (student_id, academic_year, appointment_role, role_code, position_category, gender, appointment_scope, department_id, appointment_date, tenure_start, tenure_end, status, remarks, ims_sync_status)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'LocalOnly')`,
                    [a.student.student_id, a.year, a.role, a.code, a.cat, a.gen, a.scope, a.deptId, a.appDate, a.start, a.end, a.status, `${DEMO_PREFIX} Synthetic leadership appointment`]
                );
            }
        }

        // 7. Gallery & Announcements (Draft, Scheduled, Published, Expired)
        console.log('[7/7] Ensuring [DEMO] Gallery Media & Announcements...');
        const [uRows] = await conn.execute('SELECT id FROM users ORDER BY id ASC LIMIT 1');
        const uploaderId = uRows[0]?.id || 1;
        const sampleImages = [
            'https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?auto=format&fit=crop&w=1200&q=80',
            'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?auto=format&fit=crop&w=1200&q=80',
            'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=1200&q=80'
        ];
        const galleryItems = [
            { title: `${DEMO_PREFIX} Intra Football Highlight`, tour: ongoingIntraTour, scope: 'Intramural', status: 'Published', url: sampleImages[1] },
            { title: `${DEMO_PREFIX} State Inter-College Kickoff`, tour: ongoingInterTour, scope: 'Inter-Collegiate', status: 'Published', url: sampleImages[0] },
            { title: `${DEMO_PREFIX} Athletics Track Draft`, tour: ongoingIntraTour, scope: 'Intramural', status: 'Draft', url: sampleImages[2] }
        ];
        for (const g of galleryItems) {
            const [ex] = await conn.execute('SELECT gallery_id FROM gallery WHERE title = ? LIMIT 1', [g.title]);
            if (ex.length === 0) {
                await conn.execute(
                    `INSERT INTO gallery (title, caption, media_type, scope, media_url, uploaded_by, tournament_id, academic_year, publication_status)
                     VALUES (?, ?, 'image', ?, ?, ?, ?, '2026-2027', ?)`,
                    [g.title, `${DEMO_PREFIX} Sample media asset`, g.scope, g.url, uploaderId, g.tour.tournament_id, g.status]
                );
            }
        }

        const annItems = [
            { title: `${DEMO_PREFIX} Intra Championship Schedule Published`, status: 'Published', cat: 'Intramural', pubAt: '2026-12-01 09:00:00', schedAt: null, expAt: '2027-01-30 23:59:59', tourId: ongoingIntraTour.tournament_id },
            { title: `${DEMO_PREFIX} State Inter-College Fixtures Notice`, status: 'Published', cat: 'Inter-Collegiate', pubAt: '2026-12-01 10:00:00', schedAt: null, expAt: '2027-02-28 23:59:59', tourId: ongoingInterTour.tournament_id },
            { title: `${DEMO_PREFIX} Upcoming Freshers Meet Draft`, status: 'Draft', cat: 'Intramural', pubAt: null, schedAt: null, expAt: null, tourId: tourMap[tourSpecs[2].name].tournament_id },
            { title: `${DEMO_PREFIX} Scheduled South Zone Briefing`, status: 'Scheduled', cat: 'Inter-Collegiate', pubAt: null, schedAt: '2027-01-15 09:00:00', expAt: '2027-02-15 23:59:59', tourId: tourMap[tourSpecs[6].name].tournament_id },
            { title: `${DEMO_PREFIX} Expired Winter Fest Notice`, status: 'Expired', cat: 'Intramural', pubAt: '2025-11-01 09:00:00', schedAt: null, expAt: '2025-11-30 23:59:59', tourId: completedIntraTour.tournament_id }
        ];
        for (const a of annItems) {
            const [ex] = await conn.execute('SELECT announcement_id FROM announcements WHERE title = ? LIMIT 1', [a.title]);
            if (ex.length === 0) {
                await conn.execute(
                    `INSERT INTO announcements (title, content, priority, category, tournament_id, academic_year, target_audience, scheduled_publish_time, published_at, expires_at, status, author_user_id)
                     VALUES (?, ?, 'Medium', ?, ?, '2026-2027', 'All', ?, ?, ?, ?, ?)`,
                    [a.title, `${DEMO_PREFIX} Verification notice for ${a.status} state.`, a.cat, a.tourId, a.schedAt, a.pubAt, a.expAt, a.status, uploaderId]
                );
            }
        }

        console.log('[Demo Seed] Complete! All [DEMO] records seeded idempotently.');
    } finally {
        conn.release();
        await pool.end();
    }
}

runDemoSeed().catch((err) => {
    console.error('[Demo Seed] Error:', err);
    process.exit(1);
});
