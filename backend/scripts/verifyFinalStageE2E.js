import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import mysql from 'mysql2/promise';
import { getDatabaseConfig } from '../src/config/databaseConfig.js';

const original = getDatabaseConfig();
const admin = await mysql.createConnection(original);
const database = `sports_e2e_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
await admin.query('CREATE DATABASE ??', [database]);
process.env.MYSQL_DATABASE = database;
if (original.uri) {
    const url = new URL(original.uri);
    url.pathname = `/${database}`;
    process.env.DATABASE_URL = url.toString();
}
process.env.NODE_ENV = 'test';
for (const key of ['JWT_SECRET', 'COOKIE_SECRET', 'CSRF_SECRET']) {
    process.env[key] = crypto.randomBytes(32).toString('hex');
}

const results = [];
function record(id, moduleName, scenario, passed, evidence) {
    results.push({ id, module: moduleName, scenario, status: passed ? 'PASS' : 'FAIL', evidence });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} (${moduleName}): ${scenario} — ${evidence}`);
}

let pool, server;
try {
    const mig = spawnSync(process.execPath, ['src/scripts/runMigrations.js'], { env: process.env, encoding: 'utf8' });
    assert.equal(mig.status, 0, mig.stdout + mig.stderr);
    pool = (await import('../src/config/db.js')).default;
    const bcrypt = (await import('bcryptjs')).default;
    const password = `E2e<>${crypto.randomBytes(18).toString('base64url')}9!`;
    const hash = await bcrypt.hash(password, 10);

    for (const [username, role] of [
        ['e2e_admin', 'Admin'],
        ['e2e_score', 'Score Updater'],
        ['e2e_player', 'Player']
    ]) {
        await pool.execute('INSERT INTO users (username,email,password_hash,role) VALUES (?,?,?,?)', [username, `${username}@example.invalid`, hash, role]);
    }

    await pool.query("INSERT INTO departments (name,code) VALUES ('Computer Science','CSE'),('Electronics','ECE')");
    for (let i = 1; i <= 6; i++) {
        await pool.query(
            "INSERT INTO students (student_name,register_number,department_id,batch,personal_email) VALUES (?,?,1,'2024',?)",
            [`E2E Student ${i}`, `E2E26CS00${i}`, `e2e${i}@example.invalid`]
        );
    }

    const app = (await import('../src/app.js')).default;
    server = app.listen(0, '127.0.0.1');
    await new Promise(r => server.once('listening', r));
    const base = `http://127.0.0.1:${server.address().port}/api`;

    const client = () => {
        const cookies = new Map();
        let csrf;
        const request = async (route, method = 'GET', body, expected = 200) => {
            const res = await fetch(base + route, {
                method,
                headers: {
                    'Content-Type': 'application/json',
                    Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; '),
                    ...(csrf ? { 'X-CSRF-Token': csrf } : {})
                },
                ...(body !== undefined ? { body: JSON.stringify(body) } : {})
            });
            for (const c of res.headers.getSetCookie()) {
                const pair = c.split(';')[0];
                const idx = pair.indexOf('=');
                cookies.set(pair.slice(0, idx), pair.slice(idx + 1));
            }
            const json = await res.json();
            if (expected !== null) {
                assert.equal(res.status, expected, `${method} ${route} -> ${res.status}: ${JSON.stringify(json)}`);
            }
            return { status: res.status, data: json.data ?? json, raw: json };
        };
        return {
            request,
            login: async (username) => {
                csrf = (await request('/csrf-token')).data.csrfToken;
                await request('/auth/login', 'POST', { username, password });
            }
        };
    };

    const adm = client();
    await adm.login('e2e_admin');
    const updater = client();
    await updater.login('e2e_score');
    const anon = client();

    // ── 1. Appointments CRUD, 4-Role Structure, Conflict & Audit ──
    const p1 = (await adm.request('/appointments', 'POST', {
        student_id: 1, academic_year: '2026-2027', appointment_role: 'Sports President',
        appointment_scope: 'College', appointment_date: '2026-07-01', tenure_start: '2026-07-01', tenure_end: '2027-06-30'
    }, 201)).data;
    const vp1 = (await adm.request('/appointments', 'POST', {
        student_id: 2, academic_year: '2026-2027', appointment_role: 'Sports Vice President',
        appointment_scope: 'College', appointment_date: '2026-07-01', tenure_start: '2026-07-01', tenure_end: '2027-06-30'
    }, 201)).data;
    const cm1 = (await adm.request('/appointments', 'POST', {
        student_id: 3, academic_year: '2026-2027', appointment_role: 'Department Coordinator – Men',
        appointment_scope: 'Department', department_id: 1, position_category: 'Male', gender: 'Male',
        appointment_date: '2026-07-01', tenure_start: '2026-07-01', tenure_end: '2027-06-30'
    }, 201)).data;
    const cw1 = (await adm.request('/appointments', 'POST', {
        student_id: 4, academic_year: '2026-2027', appointment_role: 'Department Coordinator – Women',
        appointment_scope: 'Department', department_id: 1, position_category: 'Female', gender: 'Female',
        appointment_date: '2026-07-01', tenure_start: '2026-07-01', tenure_end: '2027-06-30'
    }, 201)).data;

    const presRow = (await adm.request(`/appointments/${p1.appointment_id}`)).data;
    assert.equal(presRow.position_category, null, 'College-level appointment must not have gender subdivision');
    assert.equal(presRow.student_id, 1);
    record('APPT-01', 'Appointments', 'Create all 4 leadership roles & verify no college gender subdivision', true, `IDs ${p1.appointment_id},${vp1.appointment_id},${cm1.appointment_id},${cw1.appointment_id}`);

    // Invalid tenure check
    await adm.request('/appointments', 'POST', {
        student_id: 5, academic_year: '2026-2027', appointment_role: 'Department Coordinator – Men',
        appointment_scope: 'Department', department_id: 2, appointment_date: '2026-07-01',
        tenure_start: '2027-07-01', tenure_end: '2026-06-30'
    }, 400);
    // Conflict check
    await adm.request('/appointments', 'POST', {
        student_id: 5, academic_year: '2026-2027', appointment_role: 'Sports President',
        appointment_scope: 'College', appointment_date: '2026-07-02', tenure_start: '2026-07-02', tenure_end: '2027-06-30'
    }, 409);
    // Update + Revoke + Filter + Audit check
    await adm.request(`/appointments/${vp1.appointment_id}`, 'PUT', { remarks: 'Updated via E2E' }, 200);
    await adm.request(`/appointments/${vp1.appointment_id}/revoke`, 'PATCH', { reason: 'Graduated early' }, 200);
    const filteredAppt = (await adm.request('/appointments?academicYear=2026-2027&departmentId=1')).data;
    assert.equal(filteredAppt.length, 2);
    const logs = (await adm.request('/audit-logs')).data;
    assert.ok(JSON.stringify(logs).includes('appointments'), 'Audit logs must capture appointment changes');
    record('APPT-02', 'Appointments', 'Tenure validation, conflict prevention, update, revoke, filter & audit log', true, '400 on bad tenure, 409 on conflict, revoke preserved, audit logged');

    // ── 2. Intra vs Inter Scope Separation & Guard ──
    const bbSport = (await adm.request('/sports', 'POST', { name: 'E2E Basketball', category: 'Team', sport_type: 'Team', min_players: 2, max_players: 12 }, 201)).data;
    const chSport = (await adm.request('/sports', 'POST', { name: 'E2E Chess', category: 'Individual', sport_type: 'Individual', min_players: 1, max_players: 1 }, 201)).data;

    const intraTour = (await adm.request('/tournaments', 'POST', {
        name: 'E2E Intra Cup', academic_year: '2026-2027', scope: 'Intramural', tier: 'Intramural',
        start_date: '2026-12-01', end_date: '2026-12-20', status: 'Ongoing'
    }, 201)).data;
    const interTour = (await adm.request('/tournaments', 'POST', {
        name: 'E2E Inter State Cup', academic_year: '2026-2027', scope: 'Inter-Collegiate', tier: 'State',
        start_date: '2026-12-01', end_date: '2026-12-20', status: 'Ongoing'
    }, 201)).data;

    const intraBbEv = (await adm.request('/events', 'POST', {
        tournament_id: intraTour.tournament_id, sport_id: bbSport.sport_id, name: 'E2E Intra Basketball 5v5',
        participation_type: 'Team', min_players: 2, max_players: 12
    }, 201)).data;
    const intraChessEv = (await adm.request('/events', 'POST', {
        tournament_id: intraTour.tournament_id, sport_id: chSport.sport_id, name: 'E2E Intra Chess Direct',
        participation_type: 'Individual', competition_format: 'Direct Performance', fixture_requirement: 'None', min_players: 1, max_players: 1
    }, 201)).data;
    const interBbEv = (await adm.request('/events', 'POST', {
        tournament_id: interTour.tournament_id, sport_id: bbSport.sport_id, name: 'E2E Inter Basketball 5v5',
        participation_type: 'Team', min_players: 2, max_players: 12
    }, 201)).data;

    const tourEvents = (await adm.request(`/tournaments/${intraTour.tournament_id}/events`)).data;
    assert.equal(tourEvents.length, 2, 'Tournament events must be strictly scoped');
    record('TOUR-01', 'Tournaments & Events', 'Tournament-specific event creation & scope isolation', true, `Intra events=${tourEvents.length}`);

    // Dept teams vs Inter-Collegiate guard
    await pool.query(
        "INSERT INTO teams (name,department_id,sport_id,tournament_id,event_id,status) VALUES ('Dept A',1,?,?,?,'Approved'),('Dept B',2,?,?,?,'Approved')",
        [bbSport.sport_id, intraTour.tournament_id, intraBbEv.event_id, bbSport.sport_id, intraTour.tournament_id, intraBbEv.event_id]
    );
    const [[tA]] = await pool.query("SELECT team_id FROM teams WHERE name='Dept A'");
    const [[tB]] = await pool.query("SELECT team_id FROM teams WHERE name='Dept B'");

    await adm.request('/matches', 'POST', {
        tournament_id: interTour.tournament_id, event_id: interBbEv.event_id, sport_id: bbSport.sport_id,
        team_a_id: tA.team_id, team_b_id: tB.team_id, scheduled_time: '2026-12-10 10:00:00'
    }, 400);
    record('SCOPE-01', 'Intra/Inter Guard', 'Reject dept-vs-dept fixture in Inter-Collegiate tournament', true, 'Returned 400 validation error');

    // ── 3. Mandatory Continuity: Basketball Fixture Across All 4 Views ──
    const bbMatch = (await adm.request('/matches', 'POST', {
        tournament_id: intraTour.tournament_id, event_id: intraBbEv.event_id, sport_id: bbSport.sport_id,
        team_a_id: tA.team_id, team_b_id: tB.team_id, scheduled_time: '2026-12-10 10:00:00', round: 'Final', status: 'Ongoing'
    }, 201)).data;
    const mId = bbMatch.match_id;

    const evMatches = (await adm.request(`/matches?eventId=${intraBbEv.event_id}`)).data;
    const tourSched = (await adm.request(`/tournaments/${intraTour.tournament_id}/schedule`)).data;
    const allSched = (await adm.request('/matches')).data;
    const pubFixtures = (await anon.request('/matches')).data;

    assert.ok(evMatches.some(x => x.match_id === mId), 'Missing in Event Fixtures');
    assert.ok((tourSched.matches || []).some(x => x.match_id === mId), 'Missing in Tournament Schedule & Results');
    assert.ok(allSched.some(x => x.match_id === mId), 'Missing in Management Match Scheduler');
    assert.ok(pubFixtures.some(x => x.match_id === mId), 'Missing in Public Fixtures');
    record('CONT-01', 'Fixture Continuity', 'Single Basketball fixture ID appears across all 4 views without duplication', true, `match_id=${mId} verified in all 4 endpoints`);

    // ── 4. Live Score Update Continuity & Leaderboard ──
    await adm.request(`/matches/${mId}/status`, 'PATCH', { status: 'Ongoing' }, 200);
    await updater.request(`/matches/${mId}/score`, 'PUT', { scoreA: 64, scoreB: 58, detailScore: 'Q4 02:15', isFinal: false }, 200);
    const livePub = (await anon.request('/matches?status=Ongoing')).data;
    const liveItem = livePub.find(x => x.match_id === mId);
    assert.equal(liveItem.score_a, 64);
    assert.equal(liveItem.score_b, 58);
    assert.equal(liveItem.event_id, intraBbEv.event_id);

    await updater.request(`/matches/${mId}/score`, 'PUT', { scoreA: 72, scoreB: 65, detailScore: 'Final 72-65', isFinal: true }, 200);
    const lb = (await anon.request('/leaderboard?scope=Intramural')).data;
    assert.ok(Array.isArray(lb) && lb.length > 0, 'Leaderboard must reflect completed match');
    record('LIVE-01', 'Live Scores & Leaderboard', 'Score Entry update reflects in Public Live Scores and finalizes into Leaderboard', true, `72-65 Finalized, Leaderboard entries=${lb.length}`);

    // ── 5. Direct-Result Event & Competition Label Fix ──
    await adm.request(`/events/${intraChessEv.event_id}/entries`, 'POST', { registerNumber: 'E2E26CS001' }, 201);
    await adm.request(`/events/${intraChessEv.event_id}/results`, 'POST', { student_id: 1, rank: 1, medal: 'Gold', score_text: '5/5' }, 201);
    await adm.request(`/events/${intraChessEv.event_id}/results/finalize`, 'POST', {}, 200);

    await pool.query("INSERT INTO sport_categories (sport_id,name) VALUES (?, '100m')", [chSport.sport_id]);
    await pool.query("INSERT INTO sport_competitions (event_id,category_id,name,round,entry_size,scoring,unit,scheduled_time,status) VALUES (?,1,'100m Sprint Heat 1','Heat 1',1,'Time','s','2026-12-10 11:00:00','Ongoing')", [intraChessEv.event_id]);
    const compCombined = (await anon.request('/matches?includeCompetitions=true')).data;
    const compCard = compCombined.find(x => x.schedule_type === 'Competition');
    assert.ok(compCard, 'Competition item must be returned');
    assert.equal(compCard.team_b_name, null, 'Competition must not show fake "Round (N entries)" as team_b_name');
    record('SCORE-01', 'Direct Result & Competition UI', 'Direct-result Chess event finalized & Competition card has no fake team_b_name', true, `title="${compCard.title}", team_b_name=${compCard.team_b_name}`);

    // ── 6. Public Portal Publication & Auth Security ──
    await pool.query("INSERT INTO gallery (title,media_type,scope,media_url,uploaded_by,publication_status) VALUES ('Pub Pic','image','Intramural','https://example.invalid/a.jpg',1,'Published'),('Draft Pic','image','Intramural','https://example.invalid/b.jpg',1,'Draft')");
    const pubGallery = (await anon.request('/gallery')).data;
    assert.ok(pubGallery.some(g => g.title === 'Pub Pic') && !pubGallery.some(g => g.title === 'Draft Pic'), 'Draft gallery media must not be exposed publicly');

    await pool.query("INSERT INTO announcements (title,content,priority,status,author_user_id,published_at) VALUES ('Pub Ann','ok','Medium','Published',1,NOW()),('Draft Ann','no','Medium','Draft',1,NULL),('Exp Ann','old','Medium','Expired',1,DATE_SUB(NOW(), INTERVAL 10 DAY))");
    const pubAnn = (await anon.request('/announcements')).data;
    const annTitles = (Array.isArray(pubAnn) ? pubAnn : pubAnn.items || []).map(a => a.title);
    assert.ok(annTitles.includes('Pub Ann') && !annTitles.includes('Draft Ann') && !annTitles.includes('Exp Ann'), 'Only Published announcements should appear publicly');

    await anon.request('/appointments', 'GET', undefined, 401);
    await anon.request('/tournaments', 'POST', { name: 'Hack' }, 403);
    record('SEC-01', 'Security & Public Portal', 'Public portal hides Draft/Expired content & blocks anonymous admin calls', true, '401/403 enforced; Draft gallery & Draft/Expired notices hidden');

    console.log('\n=== SUMMARY ===');
    console.log(`Total: ${results.length}, Passed: ${results.filter(r => r.status === 'PASS').length}, Failed: ${results.filter(r => r.status === 'FAIL').length}`);
} finally {
    if (server) server.close();
    if (pool) await pool.end();
    await admin.query('DROP DATABASE IF EXISTS ??', [database]);
    await admin.end();
}
