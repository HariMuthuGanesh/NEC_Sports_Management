import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { apiFetch, matchesApi, eventsApi, eventResultsApi } from '../../services/api/apiServices';
import { HostSchedule, ManageEventEnrollment, isInterCollege } from '../../components/common/EventEnrollment';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/common/Button';
import Table from '../../components/common/Table';
import Badge from '../../components/common/Badge';
import { Modal } from '../../components/common/Modal';
import {
  Trophy,
  ArrowLeft,
  Play,
  Check,
  Plus,
  Calendar,
  Clock,
  Activity,
  Medal,
  AlertCircle,
  Users,
  Award,
  Edit2,
  Trash2,
  CalendarDays,
  MapPin,
  CheckCircle2,
  Shield,
  Layers
} from 'lucide-react';
import './CompetitionWorkspace.css';

export default function CompetitionWorkspace({ tournamentId, defaultEventId, onClose }) {
  const { currentUser } = useAuth();
  const manager = ['Admin', 'Sports President'].includes(currentUser.role);
  const scorer = manager || currentUser.role === 'Score Updater';

  const rawEvId = defaultEventId ? Number(String(defaultEventId).replace('ev_', '')) : null;
  const isEventScoped = Boolean(rawEvId);

  // Competitions & General State
  const [competitions, setCompetitions] = useState([]);
  const [events, setEvents] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selected, setSelected] = useState(null);
  const [details, setDetails] = useState(null);
  const [creating, setCreating] = useState(false);
  const [editingComp, setEditingComp] = useState(null);
  const [editCategories, setEditCategories] = useState([]);
  const [deletingComp, setDeletingComp] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState('All');
  const [participantNumber, setParticipantNumber] = useState("");
  const [parentRegistrations, setParentRegistrations] = useState({ entries: [], teams: [] });

  // Event-Scoped Fixture State
  const [eventData, setEventData] = useState(null);
  const [matches, setMatches] = useState([]);
  const [eventTeams, setEventTeams] = useState([]);
  const [venues, setVenues] = useState([]);
  const [eventTab, setEventTab] = useState('matches'); // 'matches' | 'competitions' | 'performances' | 'results' | 'entries'
  const [matchStatusFilter, setMatchStatusFilter] = useState('All');
  const [eventResults, setEventResults] = useState([]);
  const [recordingAttempt, setRecordingAttempt] = useState(false);
  const [finalizingResults, setFinalizingResults] = useState(false);
  const [attemptForm, setAttemptForm] = useState({
    studentId: '',
    participantName: '',
    departmentId: '',
    teamId: '',
    attempt1: '',
    foul1: false,
    attempt2: '',
    foul2: false,
    attempt3: '',
    foul3: false,
    unit: 'm',
    remarks: ''
  });

  // Match Score Modal
  const [scoringMatch, setScoringMatch] = useState(null);
  const [matchScoreForm, setMatchScoreForm] = useState({
    scoreA: 0,
    scoreB: 0,
    detailScore: '',
    winnerTeamId: '',
    isFinal: false
  });

  // Match Delete Modal
  const [deletingMatch, setDeletingMatch] = useState(null);

  // Fixture Creation State
  const [fixtureKind, setFixtureKind] = useState('match'); // 'match' | 'competition'
  const [matchForm, setMatchForm] = useState({
    teamAId: '',
    teamBId: '',
    round: 'League',
    scheduledTime: '',
    venueId: '',
    venueName: ''
  });

  // Competition Creation Form
  const [form, setForm] = useState({
    eventId: rawEvId ? String(rawEvId) : '',
    categoryId: '',
    name: '',
    round: 'Final',
    entrySize: 1,
    scoring: 'Time',
    unit: 'seconds',
    scheduledTime: ''
  });

  const [editForm, setEditForm] = useState({
    id: '',
    name: '',
    round: 'Final',
    entrySize: 1,
    scoring: 'Time',
    unit: 'seconds',
    scheduledTime: '',
    categoryId: ''
  });

  const [entry, setEntry] = useState({ name: '', registers: '' });
  const [results, setResults] = useState({});

  // ── Load All Data ───────────────────────────────────────────
  const load = useCallback(async () => {
    try {
      if (isEventScoped) {
        // Load event-specific fixtures, matches, teams, venues, and results
        const [evRes, matchesRes, teamsRes, entriesRes, venuesRes, resultsRes] = await Promise.all([
          apiFetch(`/events/${rawEvId}`).catch(() => null),
          matchesApi.getMatches({ eventId: rawEvId }).catch(() => []),
          apiFetch(`/events/${rawEvId}/teams`).catch(() => null),
          apiFetch(`/events/${rawEvId}/entries`).catch(() => []),
          apiFetch('/venues').catch(() => []),
          apiFetch(`/events/${rawEvId}/results`).catch(() => [])
        ]);

        if (evRes) {
          setEventData(evRes);
          const compFmt = evRes.competition_format || evRes.competitionFormat || (evRes.participation_type === 'Individual' ? 'Timed Race / Heats' : 'Team Match');
          const fixReq = evRes.fixture_requirement || evRes.fixtureRequirement || (compFmt === 'Measured Performance' ? 'None' : 'Required');
          
          if (isInterCollege(evRes)) {
            setEventTab('results');
          } else if (compFmt === 'Measured Performance' || fixReq === 'None') {
            setEventTab('performances');
            setFixtureKind('competition');
          } else if (compFmt === 'Timed Race / Heats' || evRes.participation_type === 'Individual') {
            setEventTab('competitions');
            setFixtureKind('competition');
          } else {
            setEventTab('matches');
            setFixtureKind('match');
          }
        }

        const mList = Array.isArray(matchesRes) ? matchesRes : (matchesRes?.data || []);
        setMatches(mList);

        const tList = teamsRes?.teams || (Array.isArray(teamsRes) ? teamsRes : []);
        setEventTeams(tList);

        const eList = Array.isArray(entriesRes) ? entriesRes : (entriesRes?.items || []);
        setParentRegistrations({ entries: eList, teams: tList });

        setVenues(Array.isArray(venuesRes) ? venuesRes : []);
        setEventResults(Array.isArray(resultsRes) ? resultsRes : []);
      }

      // Load competitions for event or tournament
      const qParams = [];
      if (tournamentId) qParams.push(`tournamentId=${encodeURIComponent(tournamentId)}`);
      if (rawEvId) qParams.push(`eventId=${encodeURIComponent(rawEvId)}`);
      const qs = qParams.length ? `?${qParams.join('&')}` : '';
      const rows = await apiFetch(`/competitions${qs}`);
      setCompetitions(Array.isArray(rows) ? rows : []);

      if (selected) {
        const data = await apiFetch(`/competitions/${selected}`);
        setDetails(data);
        if (data?.entries) {
          setResults(
            Object.fromEntries(
              data.entries.map((e) => [
                e.entry_id,
                {
                  resultValue: e.result_value ?? '',
                  resultStatus: e.result_status === 'Pending' ? 'Finished' : e.result_status
                }
              ])
            )
          );
        }
      }
    } catch (e) {
      setError(e.message || 'Unable to connect to competitions service.');
    }
  }, [selected, tournamentId, rawEvId, isEventScoped]);

  useEffect(() => {
    load();
  }, [load]);

  // Load events list for global competition creation
  useEffect(() => {
    if (manager && !isEventScoped) {
      apiFetch('/events')
        .then((rows) => {
          const list = Array.isArray(rows) ? rows : [];
          const filtered = list.filter((e) => !tournamentId || Number(e.tournament_id || e.tournamentId) === Number(tournamentId));
          setEvents(filtered);
        })
        .catch((e) => setError(e.message));
    }
  }, [manager, tournamentId, isEventScoped]);

  // Load categories when event is selected in competition form
  const selectEvent = async (id) => {
    setForm((prev) => ({ ...prev, eventId: id, categoryId: '' }));
    setCategories([]);
    const event = events.find((e) => String(e.event_id || e.id).replace('ev_', '') === id);
    const sportIdToUse = event ? (event.sport_id || event.sportId) : (eventData?.sport_id || eventData?.sportId);
    if (sportIdToUse) {
      try {
        const cats = await apiFetch(`/sports/${sportIdToUse}/categories`);
        if (Array.isArray(cats) && cats.length > 0) {
          setCategories(cats);
        } else {
          setCategories([{ category_id: 1, name: 'Open' }]);
        }
      } catch (e) {
        setCategories([{ category_id: 1, name: 'Open' }]);
      }
    }
  };

  useEffect(() => {
    if (isEventScoped && eventData?.sport_id) {
      apiFetch(`/sports/${eventData.sport_id}/categories`)
        .then((cats) => {
          if (Array.isArray(cats) && cats.length > 0) {
            setCategories(cats);
            setForm((prev) => ({ ...prev, categoryId: String(cats[0].category_id) }));
          } else {
            setCategories([{ category_id: 1, name: 'Open' }]);
            setForm((prev) => ({ ...prev, categoryId: '1' }));
          }
        })
        .catch(() => {
          setCategories([{ category_id: 1, name: 'Open' }]);
          setForm((prev) => ({ ...prev, categoryId: '1' }));
        });
    }
  }, [isEventScoped, eventData?.sport_id]);

  const run = async (operation) => {
    setError('');
    setBusy(true);
    try {
      await operation();
      await load();
    } catch (e) {
      setError(e.message || 'Operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const field = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const editField = (key, value) => setEditForm((prev) => ({ ...prev, [key]: value }));

  // ── Match Handlers ──────────────────────────────────────────
  const handleCreateMatchSubmit = async (e) => {
    e.preventDefault();
    if (!matchForm.teamAId || !matchForm.teamBId) {
      setError('Please select both Team A and Team B');
      return;
    }
    if (String(matchForm.teamAId) === String(matchForm.teamBId)) {
      setError('Team A and Team B cannot be the same team');
      return;
    }
    await run(async () => {
      const selectedVenue = venues.find((v) => String(v.venue_id || v.id) === String(matchForm.venueId));
      await matchesApi.createMatch({
        event_id: rawEvId,
        tournament_id: eventData?.tournament_id || Number(tournamentId),
        sport_id: eventData?.sport_id,
        team_a_id: Number(matchForm.teamAId),
        team_b_id: Number(matchForm.teamBId),
        round: matchForm.round,
        scheduled_time: matchForm.scheduledTime,
        venue_id: matchForm.venueId ? Number(matchForm.venueId) : undefined,
        venue_name: selectedVenue?.name || matchForm.venueName || undefined
      });
      setCreating(false);
      setMatchForm({
        teamAId: '',
        teamBId: '',
        round: 'League',
        scheduledTime: '',
        venueId: '',
        venueName: ''
      });
    });
  };

  const openScoreModal = (match) => {
    setScoringMatch(match);
    setMatchScoreForm({
      scoreA: match.score_a ?? match.scoreA ?? 0,
      scoreB: match.score_b ?? match.scoreB ?? 0,
      detailScore: match.detail_score || match.detailScore || '',
      winnerTeamId: match.winner_team_id ? String(match.winner_team_id) : '',
      isFinal: match.status === 'Completed'
    });
  };

  const handleSaveMatchScore = async (e) => {
    e.preventDefault();
    if (!scoringMatch) return;
    await run(async () => {
      const mId = scoringMatch.match_id || scoringMatch.id;
      await matchesApi.updateScore(
        mId,
        Number(matchScoreForm.scoreA),
        Number(matchScoreForm.scoreB),
        matchScoreForm.detailScore,
        matchScoreForm.isFinal
      );
      if (matchScoreForm.isFinal) {
        await matchesApi.updateMatchStatus(mId, 'Completed');
      } else if (scoringMatch.status === 'Scheduled') {
        await matchesApi.updateMatchStatus(mId, 'Ongoing');
      }
      setScoringMatch(null);
    });
  };

  const handleToggleMatchStatus = async (match, newStatus) => {
    await run(async () => {
      const mId = match.match_id || match.id;
      await matchesApi.updateMatchStatus(mId, newStatus);
    });
  };

  const handleDeleteMatchConfirm = async () => {
    if (!deletingMatch) return;
    await run(async () => {
      const mId = deletingMatch.match_id || deletingMatch.id;
      await matchesApi.deleteMatch(mId);
      setDeletingMatch(null);
    });
  };

  // ── Competition Handlers ────────────────────────────────────
  const handleCreateCompSubmit = async (e) => {
    e.preventDefault();
    await run(async () => {
      const payload = {
        ...form,
        eventId: isEventScoped ? String(rawEvId) : form.eventId
      };
      await apiFetch('/competitions', 'POST', payload);
      setCreating(false);
      setForm({
        eventId: isEventScoped ? String(rawEvId) : '',
        categoryId: categories[0]?.category_id ? String(categories[0].category_id) : '',
        name: '',
        round: 'Final',
        entrySize: 1,
        scoring: 'Time',
        unit: 'seconds',
        scheduledTime: ''
      });
    });
  };

  const openEditModal = async (comp) => {
    let formattedTime = '';
    if (comp.scheduled_time) {
      try {
        const d = new Date(comp.scheduled_time);
        formattedTime = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      } catch {
        formattedTime = '';
      }
    }
    setEditForm({
      id: comp.competition_id,
      name: comp.name || '',
      round: comp.round || 'Final',
      entrySize: comp.entry_size || 1,
      scoring: comp.scoring || 'Time',
      unit: comp.unit || 'seconds',
      scheduledTime: formattedTime,
      categoryId: String(comp.category_id || '')
    });
    setEditingComp(comp);

    const sId = comp.sport_id || eventData?.sport_id;
    if (sId) {
      try {
        const cats = await apiFetch(`/sports/${sId}/categories`);
        setEditCategories(Array.isArray(cats) && cats.length > 0 ? cats : [{ category_id: 1, name: 'Open' }]);
      } catch {
        setEditCategories([{ category_id: 1, name: 'Open' }]);
      }
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    await run(async () => {
      await apiFetch(`/competitions/${editForm.id}`, 'PATCH', {
        name: editForm.name,
        round: editForm.round,
        entrySize: Number(editForm.entrySize),
        scoring: editForm.scoring,
        unit: editForm.unit,
        scheduledTime: editForm.scheduledTime,
        categoryId: editForm.categoryId ? Number(editForm.categoryId) : undefined
      });
      setEditingComp(null);
    });
  };

  const handleDeleteCompConfirm = async () => {
    if (!deletingComp) return;
    await run(async () => {
      await apiFetch(`/competitions/${deletingComp.competition_id}`, 'DELETE');
      if (selected === deletingComp.competition_id) {
        setSelected(null);
        setDetails(null);
      }
      setDeletingComp(null);
    });
  };

  // ── Direct Event Results & Attempt Handlers ─────────────────
  async function registerParticipant(event) {
    event.preventDefault();
    const registerNumber = participantNumber.trim();
    if (!registerNumber) return;
    setBusy(true);
    setError('');
    try {
      await eventsApi.addEventEntry(rawEvId, { registerNumber });
      const entries = await eventsApi.getEventEntries(rawEvId);
      setParentRegistrations(previous => ({ ...previous, entries: Array.isArray(entries) ? entries : [] }));
      setParticipantNumber('');
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  const handleSaveAttempts = async (e) => {
    if (e) e.preventDefault();
    if (!attemptForm.studentId && (singleResult || !attemptForm.participantName)) {
      setError('Please select or specify a registered participant.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/events/${rawEvId}/results${singleResult ? '' : '/attempts'}`, 'POST', {
        student_id: attemptForm.studentId ? Number(attemptForm.studentId) : null,
        participant_name: attemptForm.participantName,
        department_id: attemptForm.departmentId ? Number(attemptForm.departmentId) : null,
        team_id: attemptForm.teamId ? Number(attemptForm.teamId) : null,
        ...(singleResult ? {
          performance_value: Number(attemptForm.attempt1),
          unit: cumulativePoints ? 'pts' : compFormat === 'Timed Race / Heats' ? 's' : 'm'
        } : { attempts: [
          { attemptNumber: 1, value: attemptForm.attempt1 !== '' ? Number(attemptForm.attempt1) : null, isFoul: Boolean(attemptForm.foul1) },
          { attemptNumber: 2, value: attemptForm.attempt2 !== '' ? Number(attemptForm.attempt2) : null, isFoul: Boolean(attemptForm.foul2) },
          { attemptNumber: 3, value: attemptForm.attempt3 !== '' ? Number(attemptForm.attempt3) : null, isFoul: Boolean(attemptForm.foul3) }
        ], unit: attemptForm.unit || 'm' }),
        remarks: attemptForm.remarks || null
      });
      const res = await apiFetch(`/events/${rawEvId}/results`).catch(() => []);
      setEventResults(Array.isArray(res) ? res : []);
      setRecordingAttempt(false);
      setAttemptForm({
        studentId: '',
        participantName: '',
        departmentId: '',
        teamId: '',
        attempt1: '',
        foul1: false,
        attempt2: '',
        foul2: false,
        attempt3: '',
        foul3: false,
        unit: attemptForm.unit || 'm',
        remarks: ''
      });
    } catch (err) {
      setError(err.message || 'Failed to record attempts.');
    } finally {
      setBusy(false);
    }
  };

  const handleFinalizeResults = async () => {
    if (!window.confirm('Finalize and officially publish results for this event? This will lock rankings and update tournament progress.')) {
      return;
    }
    setFinalizingResults(true);
    try {
      await apiFetch(`/events/${rawEvId}/results/finalize`, 'POST');
      const res = await apiFetch(`/events/${rawEvId}/results`).catch(() => []);
      setEventResults(Array.isArray(res) ? res : []);
      const evRes = await apiFetch(`/events/${rawEvId}`).catch(() => null);
      if (evRes) setEventData(evRes);
    } catch (err) {
      setError(err.message || 'Failed to finalize results.');
    } finally {
      setFinalizingResults(false);
    }
  };

  const handleDeleteResult = async (resultId) => {
    if (!window.confirm('Delete this recorded result entry?')) return;
    try {
      await apiFetch(`/events/${rawEvId}/results/${resultId}`, 'DELETE');
      setEventResults((prev) => prev.filter((r) => (r.result_id || r.resultId) !== resultId));
    } catch (err) {
      setError(err.message || 'Failed to delete result.');
    }
  };

  // ── Stats Calculations ──────────────────────────────────────
  const compCounts = useMemo(() => {
    const list = Array.isArray(competitions) ? competitions : [];
    return {
      all: list.length,
      scheduled: list.filter((c) => c.status === 'Scheduled').length,
      ongoing: list.filter((c) => c.status === 'Ongoing').length,
      completed: list.filter((c) => c.status === 'Completed').length
    };
  }, [competitions]);

  const matchCounts = useMemo(() => {
    const list = Array.isArray(matches) ? matches : [];
    return {
      all: list.length,
      scheduled: list.filter((m) => m.status === 'Scheduled').length,
      ongoing: list.filter((m) => m.status === 'Ongoing').length,
      completed: list.filter((m) => m.status === 'Completed').length
    };
  }, [matches]);

  const filteredCompetitions = useMemo(() => {
    if (statusFilter === 'All') return competitions;
    return competitions.filter((c) => c.status === statusFilter);
  }, [competitions, statusFilter]);

  const filteredMatches = useMemo(() => {
    if (matchStatusFilter === 'All') return matches;
    return matches.filter((m) => m.status === matchStatusFilter);
  }, [matches, matchStatusFilter]);

  const formatDateTime = (val) => {
    if (!val) return '-';
    try {
      const d = new Date(val);
      return d.toLocaleDateString('en-IN', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return String(val);
    }
  };

  const getStatusBadge = (status) => {
    if (status === 'Ongoing' || status === 'Live') return <Badge status="warning">Live / Ongoing</Badge>;
    if (status === 'Completed') return <Badge status="success">Completed</Badge>;
    if (status === 'Cancelled') return <Badge status="danger">Cancelled</Badge>;
    return <Badge status="info">Scheduled</Badge>;
  };

  // ── Matches Table Columns ───────────────────────────────────
  const matchTableColumns = [
    {
      key: 'round',
      label: 'Fixture / Round',
      sortable: true,
      render: (v, row) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <strong style={{ fontSize: '0.94rem', color: 'var(--nec-text-primary)' }}>{v || 'Round'}</strong>
          <span style={{ fontSize: '0.78rem', color: 'var(--nec-text-muted)' }}>
            {row.pool ? `Pool: ${row.pool}` : 'Match Fixture'}
          </span>
        </div>
      )
    },
    {
      key: 'matchup',
      label: 'Teams & Score',
      sortable: false,
      render: (_, row) => {
        const teamAName = row.teamA || row.team_a_name || 'Team A';
        const teamBName = row.teamB || row.team_b_name || 'Team B';
        const deptA = row.deptA || row.dept_a_code;
        const deptB = row.deptB || row.dept_b_code;
        const scoreA = row.scoreA ?? row.score_a;
        const scoreB = row.scoreB ?? row.score_b;
        const hasScore = scoreA !== null && scoreA !== undefined && scoreB !== null && scoreB !== undefined;
        const isCompleted = row.status === 'Completed';

        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', minWidth: '100px' }}>
              <span style={{ fontWeight: 700, fontSize: '0.9rem', color: isCompleted && scoreA > scoreB ? '#16a34a' : 'inherit' }}>
                {teamAName}
              </span>
              {deptA && <span style={{ fontSize: '0.72rem', color: 'var(--nec-text-muted)' }}>Dept: {deptA}</span>}
            </div>

            <div style={{ padding: '4px 10px', background: 'var(--nec-border-light, #f1f5f9)', borderRadius: '6px', fontWeight: 800, fontSize: '0.95rem' }}>
              {hasScore ? `${scoreA} - ${scoreB}` : 'VS'}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', minWidth: '100px' }}>
              <span style={{ fontWeight: 700, fontSize: '0.9rem', color: isCompleted && scoreB > scoreA ? '#16a34a' : 'inherit' }}>
                {teamBName}
              </span>
              {deptB && <span style={{ fontSize: '0.72rem', color: 'var(--nec-text-muted)' }}>Dept: {deptB}</span>}
            </div>
          </div>
        );
      }
    },
    {
      key: 'scheduled_time',
      label: 'Schedule & Venue',
      sortable: true,
      render: (v, row) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.84rem' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Calendar size={13} style={{ opacity: 0.6 }} /> {formatDateTime(v || row.date)}
          </span>
          {(row.venue || row.venue_name) && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--nec-text-muted)' }}>
              <MapPin size={12} style={{ opacity: 0.6 }} /> {row.venue || row.venue_name}
            </span>
          )}
        </div>
      )
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (v) => getStatusBadge(v)
    },
    {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      render: (_, row) => {
        const mId = row.match_id || row.id;
        return (
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
            {scorer && (
              <Button
                size="sm"
                variant="primary"
                title="Enter or update match score"
                onClick={() => openScoreModal(row)}
              >
                Score / Result
              </Button>
            )}
            {manager && row.status === 'Scheduled' && (
              <Button
                size="sm"
                variant="secondary"
                icon={Play}
                title="Start Match"
                onClick={() => handleToggleMatchStatus(row, 'Ongoing')}
              >
                Start
              </Button>
            )}
            {manager && row.status === 'Ongoing' && (
              <Button
                size="sm"
                variant="success"
                icon={Check}
                title="Complete Match"
                onClick={() => handleToggleMatchStatus(row, 'Completed')}
              >
                Complete
              </Button>
            )}
            {manager && (
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                title="Delete Fixture"
                onClick={() => setDeletingMatch(row)}
              >
                Delete
              </Button>
            )}
          </div>
        );
      }
    }
  ];

  // ── Competitions Table Columns ──────────────────────────────
  const compTableColumns = [
    {
      key: 'name',
      label: 'Competition',
      sortable: true,
      render: (v, row) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <strong style={{ fontSize: '0.94rem', color: 'var(--nec-text-primary)' }}>{v}</strong>
          <span style={{ fontSize: '0.78rem', color: 'var(--nec-text-muted)' }}>
            {row.round || 'Round'} · {row.scoring} ({row.unit})
          </span>
        </div>
      )
    },
    ...(!isEventScoped ? [
      {
        key: 'sport_name',
        label: 'Sport & Event',
        sortable: true,
        render: (v, row) => (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <span>{v || 'Athletics'}</span>
            {row.event_name && (
              <span style={{ fontSize: '0.78rem', color: 'var(--nec-text-muted)' }}>
                {row.event_name}
              </span>
            )}
          </div>
        )
      }
    ] : []),
    {
      key: 'category_name',
      label: 'Category',
      sortable: true,
      render: (v) => <span className="nec-comp-pill">{v || 'Open'}</span>
    },
    {
      key: 'scheduled_time',
      label: 'Scheduled Time',
      sortable: true,
      render: (v) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem' }}>
          <Calendar size={13} style={{ opacity: 0.6 }} /> {formatDateTime(v)}
        </span>
      )
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (v) => getStatusBadge(v)
    },
    {
      key: 'competition_id',
      label: 'Actions',
      sortable: false,
      render: (id, row) => (
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', justifyContent: 'flex-end' }}>
          <Button
            size="sm"
            variant="outline"
            title="View participants & record scores"
            onClick={() => {
              setDetails(null);
              setSelected(id);
            }}
          >
            Manage Heat
          </Button>
          {manager && row.status === 'Scheduled' && (
            <Button
              size="sm"
              variant="secondary"
              icon={Edit2}
              title="Edit"
              onClick={() => openEditModal(row)}
            >
              Edit
            </Button>
          )}
          {manager && row.status === 'Scheduled' && (
            <Button
              size="sm"
              variant="danger"
              icon={Trash2}
              title="Delete"
              onClick={() => setDeletingComp(row)}
            >
              Delete
            </Button>
          )}
        </div>
      )
    }
  ];

  const partType = eventData?.participation_type || eventData?.participationType;
  const isBoth = partType === 'Both';
  const compFormat = eventData?.competition_format || eventData?.competitionFormat || (partType === 'Individual' ? 'Timed Race / Heats' : 'Team Match');
  const fixtureReq = eventData?.fixture_requirement || eventData?.fixtureRequirement || (compFormat === 'Measured Performance' ? 'None' : 'Required');
  const cumulativePoints = compFormat === 'Points-Based Competition' && fixtureReq === 'None';
  const finalMark = ['Timed Race / Heats', 'Measured Performance'].includes(compFormat)
    && fixtureReq === 'None' && eventData?.format_stage === 'Direct Final';
  const singleResult = cumulativePoints || finalMark;
  const resultLabel = cumulativePoints ? 'Cumulative points' : compFormat === 'Timed Race / Heats' ? 'Final time (seconds)' : 'Final mark (metres)';
  const isDirectPerformance = compFormat === 'Measured Performance' || fixtureReq === 'None';
  const isHeatsRounds = compFormat === 'Timed Race / Heats';
  const isFinalized = eventResults.some((r) => r.is_finalized || r.isFinalized) || eventData?.event_status === 'Completed';

  const showPerformancesView = isEventScoped && (eventTab === 'performances' || (!['matches', 'competitions', 'results', 'entries'].includes(eventTab) && isDirectPerformance));
  const showResultsView = isEventScoped && eventTab === 'results';
  const showEntriesView = isEventScoped && eventTab === 'entries';
  const showMatchView = isEventScoped ? eventTab === 'matches' : false;
  const showCompView = isEventScoped ? eventTab === 'competitions' : true;
  const interEvent = isInterCollege(eventData);

  return (
    <section className="nec-comp-workspace">
      {/* ── Top Header ────────────────────────────────────────── */}
      <div className="nec-comp-header">
        <div className="nec-comp-header-title-wrap">
          {onClose && !selected && (
            <Button
              variant="ghost"
              icon={ArrowLeft}
              title="Close Workspace"
              ariaLabel="Close Workspace"
              onClick={onClose}
            >
              Back
            </Button>
          )}
          {selected && (
            <Button
              variant="ghost"
              icon={ArrowLeft}
              title="Back"
              ariaLabel="Back"
              onClick={() => {
                setSelected(null);
                setDetails(null);
              }}
            >
              Back to Fixtures
            </Button>
          )}
          <div className="nec-comp-icon-badge">
            {isDirectPerformance ? <Medal size={24} /> : isEventScoped ? <CalendarDays size={24} /> : <Trophy size={24} />}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h2 className="nec-comp-title">
                {selected
                  ? details?.name || 'Heat Details'
                  : isEventScoped
                  ? `${eventData?.name || 'Event'} · ${compFormat}`
                  : 'Event Competitions'}
              </h2>
              {isEventScoped && (
                <>
                  <Badge status={compFormat === 'Measured Performance' ? 'warning' : compFormat === 'Timed Race / Heats' ? 'live' : 'primary'}>
                    {compFormat}
                  </Badge>
                  {isFinalized && <Badge status="success">Results Finalized</Badge>}
                </>
              )}
            </div>
            <p className="nec-comp-subtitle">
              {isEventScoped
                ? `${eventData?.sport_name || 'Sport'} · ${eventData?.tournament_name || 'Tournament'} · Format: ${compFormat} (${eventData?.format_stage || 'Direct Final'})`
                : 'Track multi-event athletic competitions, heats, timed trials, and ranked results'}
            </p>
          </div>
        </div>

        <div className="nec-comp-header-actions">
          {onClose && (
            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          )}
          {manager && !selected && (
            <>
              {eventTab === 'performances' && (
                <Button
                  variant="primary"
                  icon={Plus}
                  onClick={() => setRecordingAttempt(true)}
                  title="Record Athlete Performance & Attempts"
                >
                  {singleResult ? 'Enter Result' : 'Record Attempt'}
                </Button>
              )}
              {eventTab === 'results' && !isFinalized && eventResults.length > 0 && (
                <Button
                  variant="primary"
                  icon={CheckCircle2}
                  loading={finalizingResults}
                  onClick={handleFinalizeResults}
                  title="Finalize & Publish Official Event Results"
                >
                  Finalize Results
                </Button>
              )}
              {eventTab === 'matches' && !interEvent && (
                <Button
                  variant="primary"
                  icon={Plus}
                  title="Schedule Match Fixture"
                  onClick={() => {
                    setError('');
                    setFixtureKind('match');
                    setCreating(true);
                  }}
                >
                  Create Match Fixture
                </Button>
              )}
              {eventTab === 'competitions' && !interEvent && (
                <Button
                  variant="primary"
                  icon={Plus}
                  title="Schedule Heat / Round"
                  onClick={() => {
                    setError('');
                    setFixtureKind('competition');
                    setCreating(true);
                  }}
                >
                  Create Heat / Round
                </Button>
              )}
              {!['performances', 'results', 'matches', 'competitions', 'entries'].includes(eventTab) && (
                <Button
                  variant="primary"
                  icon={Plus}
                  onClick={() => {
                    if (isDirectPerformance) {
                      setRecordingAttempt(true);
                    } else {
                      setFixtureKind(partType === 'Individual' ? 'competition' : 'match');
                      setCreating(true);
                    }
                  }}
                >
                  {singleResult ? 'Enter Result' : isDirectPerformance ? 'Record Performance' : 'Create Fixture'}
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── Error Notification Banner ─────────────────────────── */}
      {error && (
        <div className="nec-comp-alert" role="alert">
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {/* ── Dynamic Navigation Tabs for Event Workspace ────────── */}
      {isEventScoped && !selected && interEvent && <HostSchedule url={eventData.host_schedule_url} />}
      {isEventScoped && !selected && eventData && manager && (
        <details>
          <summary>{interEvent ? 'NEC squad and host schedule' : 'Student enrollment'}</summary>
          <ManageEventEnrollment key={eventData.event_id} event={eventData} onSaved={load} />
        </details>
      )}
      {isEventScoped && !selected && (
        <div style={{ display: 'flex', gap: '8px', borderBottom: '2px solid var(--nec-border, #e2e8f0)', paddingBottom: '8px', flexWrap: 'wrap' }}>
          {/* Direct Performance / Attempts Tab */}
          {(isDirectPerformance || eventResults.length > 0) && (
            <button
              type="button"
              className={`nec-comp-tab-btn ${showPerformancesView ? 'active' : ''}`}
              onClick={() => setEventTab('performances')}
              style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '8px 16px' }}
            >
              <Activity size={16} /> Performances & Attempts ({eventResults.length})
            </button>
          )}

          {/* Matches Tab */}
          {(!isDirectPerformance || matches.length > 0) && (
            <button
              type="button"
              className={`nec-comp-tab-btn ${eventTab === 'matches' ? 'active' : ''}`}
              onClick={() => setEventTab('matches')}
              style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '8px 16px' }}
            >
              <Calendar size={16} /> Team Matches ({matches.length})
            </button>
          )}

          {/* Heats & Rounds Tab */}
          {(isHeatsRounds || competitions.length > 0) && (
            <button
              type="button"
              className={`nec-comp-tab-btn ${eventTab === 'competitions' ? 'active' : ''}`}
              onClick={() => setEventTab('competitions')}
              style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '8px 16px' }}
            >
              <Trophy size={16} /> Heats & Contests ({competitions.length})
            </button>
          )}

          {/* Results & Podium Tab */}
          <button
            type="button"
            className={`nec-comp-tab-btn ${eventTab === 'results' ? 'active' : ''}`}
            onClick={() => setEventTab('results')}
            style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '8px 16px' }}
          >
            <Medal size={16} /> Podium & Results {isFinalized ? '✓' : ''}
          </button>

          {/* Registered Athletes / Entries Tab */}
          <button
            type="button"
            className={`nec-comp-tab-btn ${eventTab === 'entries' ? 'active' : ''}`}
            onClick={() => setEventTab('entries')}
            style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '8px 16px' }}
          >
            <Users size={16} /> Registered Entries ({parentRegistrations.entries.length || parentRegistrations.teams.length})
          </button>
        </div>
      )}

      {/* ── Main View (No Single Competition Selected) ─────────── */}
      {!selected && (
        <>
          {/* VIEW: Direct Performances & Attempts */}
          {showPerformancesView && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* KPI Metrics */}
              <div className="nec-comp-stats-grid">
                <div className="nec-comp-stat-card">
                  <div className="nec-comp-stat-icon total">
                    <Users size={20} />
                  </div>
                  <div>
                    <div className="nec-comp-stat-val">{parentRegistrations.entries.length}</div>
                    <div className="nec-comp-stat-lbl">Registered Athletes</div>
                  </div>
                </div>

                <div className="nec-comp-stat-card">
                  <div className="nec-comp-stat-icon ongoing">
                    <Activity size={20} />
                  </div>
                  <div>
                    <div className="nec-comp-stat-val">{eventResults.length}</div>
                    <div className="nec-comp-stat-lbl">Recorded Marks</div>
                  </div>
                </div>

                <div className="nec-comp-stat-card">
                  <div className="nec-comp-stat-icon scheduled">
                    <Trophy size={20} />
                  </div>
                  <div>
                    <div className="nec-comp-stat-val" style={{ fontSize: '1.15rem' }}>
                      {eventResults[0]?.participant_name || 'TBD'}
                    </div>
                    <div className="nec-comp-stat-lbl">
                      Leader {eventResults[0]?.performance_value ? `(${eventResults[0].performance_value} ${eventResults[0].unit || 'm'})` : ''}
                    </div>
                  </div>
                </div>

                <div className="nec-comp-stat-card">
                  <div className="nec-comp-stat-icon completed">
                    <CheckCircle2 size={20} />
                  </div>
                  <div>
                    <div className="nec-comp-stat-val" style={{ fontSize: '1.05rem', color: isFinalized ? '#16a34a' : '#0274be' }}>
                      {isFinalized ? 'Official' : 'Draft / Live'}
                    </div>
                    <div className="nec-comp-stat-lbl">{isFinalized ? 'Results Finalized' : 'Accepting Marks'}</div>
                  </div>
                </div>
              </div>

              {/* Toolbar */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontWeight: 800, fontSize: '1.1rem', color: 'var(--nec-text-primary)' }}>
                    Participant Attempt Records
                  </span>
                  <Badge status={isFinalized ? 'success' : 'warning'}>
                    {isFinalized ? 'Official & Finalized' : 'Unfinalized / Draft'}
                  </Badge>
                </div>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  {manager && !isFinalized && (
                    <Button
                      variant="primary"
                      icon={Plus}
                      onClick={() => setRecordingAttempt(true)}
                    >
                      {singleResult ? 'Enter Result' : 'Record Athlete Attempts'}
                    </Button>
                  )}
                  {manager && !isFinalized && eventResults.length > 0 && (
                    <Button
                      variant="success"
                      icon={CheckCircle2}
                      loading={finalizingResults}
                      onClick={handleFinalizeResults}
                    >
                      Finalize & Publish Podium
                    </Button>
                  )}
                </div>
              </div>

              {/* Performances Table or Empty State */}
              {eventResults.length === 0 ? (
                <div className="nec-comp-empty-state">
                  <div className="nec-comp-empty-icon">
                    <Activity size={28} />
                  </div>
                  <h3 className="nec-comp-empty-title">No Performance Attempts Recorded Yet</h3>
                  <p className="nec-comp-empty-desc">
                    {cumulativePoints
                      ? 'Update each participant total after every round. The standings recalculate after each save.'
                      : finalMark
                        ? 'Enter the final time or mark for each participant, then finalize to publish the results.'
                        : 'Record participant attempts directly for this event.'}
                  </p>
                  {manager && (
                    <Button
                      variant="primary"
                      icon={Plus}
                      onClick={() => setRecordingAttempt(true)}
                    >
                      Record First Performance
                    </Button>
                  )}
                </div>
              ) : (
                <div style={{ background: 'var(--nec-surface)', borderRadius: 14, border: '1px solid var(--nec-border)', padding: 14 }}>
                  <Table
                    data={eventResults}
                    columns={[
                      {
                        key: 'rank',
                        label: 'Rank',
                        width: '90px',
                        render: (val, row, idx) => {
                          const r = val || row.rank || idx + 1;
                          const bg = r === 1 ? '#fef3c7' : r === 2 ? '#f1f5f9' : r === 3 ? '#ffedd5' : '#f8fafc';
                          const color = r === 1 ? '#92400e' : r === 2 ? '#475569' : r === 3 ? '#9a3412' : '#64748b';
                          const border = r === 1 ? '#fde68a' : r === 2 ? '#cbd5e1' : r === 3 ? '#fed7aa' : '#e2e8f0';
                          return (
                            <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '36px', height: '36px', borderRadius: '50%', fontWeight: 800, fontSize: '0.9rem', background: bg, color: color, border: `1px solid ${border}` }}>
                              {r}
                            </span>
                          );
                        }
                      },
                      {
                        key: 'participant_name',
                        label: 'Athlete & Department',
                        minWidth: '220px',
                        render: (val, row) => (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <strong style={{ fontSize: '0.92rem' }}>{val || row.student_name || 'Participant'}</strong>
                            <span style={{ fontSize: '0.78rem', color: 'var(--nec-text-muted)' }}>
                              {row.department_name || row.dept_name || row.department_code || 'General Entry'}
                              {row.register_number ? ` · ${row.register_number}` : ''}
                            </span>
                          </div>
                        )
                      },
                      {
                        key: 'attempt1',
                        label: 'Attempt 1',
                        minWidth: '100px',
                        render: (_, row) => {
                          const att = row.attempts?.[0];
                          if (!att) return <span style={{ color: '#94a3b8' }}>-</span>;
                          return (
                            <span className={`nec-attempt-pill ${att.isFoul ? 'nec-attempt-foul' : ''}`}>
                              {att.isFoul ? 'FOUL' : `${att.value ?? '-'} ${row.unit || ''}`}
                            </span>
                          );
                        }
                      },
                      {
                        key: 'attempt2',
                        label: 'Attempt 2',
                        minWidth: '100px',
                        render: (_, row) => {
                          const att = row.attempts?.[1];
                          if (!att) return <span style={{ color: '#94a3b8' }}>-</span>;
                          return (
                            <span className={`nec-attempt-pill ${att.isFoul ? 'nec-attempt-foul' : ''}`}>
                              {att.isFoul ? 'FOUL' : `${att.value ?? '-'} ${row.unit || ''}`}
                            </span>
                          );
                        }
                      },
                      {
                        key: 'attempt3',
                        label: 'Attempt 3',
                        minWidth: '100px',
                        render: (_, row) => {
                          const att = row.attempts?.[2];
                          if (!att) return <span style={{ color: '#94a3b8' }}>-</span>;
                          return (
                            <span className={`nec-attempt-pill ${att.isFoul ? 'nec-attempt-foul' : ''}`}>
                              {att.isFoul ? 'FOUL' : `${att.value ?? '-'} ${row.unit || ''}`}
                            </span>
                          );
                        }
                      },
                      {
                        key: 'performance_value',
                        label: 'Best Mark',
                        minWidth: '120px',
                        render: (val, row) => (
                          <span className="nec-best-pill">
                            {val != null ? `${val} ${row.unit || 'm'}` : 'No Mark'}
                          </span>
                        )
                      },
                      {
                        key: 'result_status',
                        label: 'Status',
                        width: '100px',
                        render: (val) => (
                          <Badge status={val === 'Valid' ? 'success' : val === 'Foul' ? 'danger' : 'neutral'}>
                            {val || 'Valid'}
                          </Badge>
                        )
                      },
                      {
                        key: 'remarks',
                        label: 'Remarks',
                        minWidth: '130px',
                        render: (val) => (
                          <span style={{ fontSize: '0.8rem', color: 'var(--nec-text-muted)' }}>
                            {val || '-'}
                          </span>
                        )
                      },
                      {
                        key: 'result_id',
                        label: 'Actions',
                        width: '90px',
                        render: (id, row) =>
                          manager && !isFinalized ? (
                            <Button
                              size="sm"
                              variant="danger"
                              icon={Trash2}
                              title="Delete result entry"
                              onClick={() => handleDeleteResult(id || row.resultId)}
                            />
                          ) : null
                      }
                    ]}
                    pageSize={15}
                    searchPlaceholder="Search athlete name, department, or mark..."
                  />
                </div>
              )}
            </div>
          )}

          {/* VIEW: Podium & Official Results */}
          {showResultsView && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Podium Showcase */}
              {eventResults.length > 0 ? (
                <>
                  <div className="nec-podium-grid">
                    {/* 1st Place Gold */}
                    {eventResults[0] && (
                      <div className="nec-podium-card nec-podium-gold">
                        <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: '#fbbf24', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '10px', boxShadow: '0 4px 10px rgba(245, 158, 11, 0.4)' }}>
                          <Trophy size={26} color="#78350f" />
                        </div>
                        <Badge status="warning">1st Place · Gold</Badge>
                        <h4 style={{ margin: '10px 0 2px', fontSize: '1.15rem', fontWeight: 800, color: 'var(--nec-text-primary)' }}>
                          {eventResults[0].participant_name}
                        </h4>
                        <span style={{ fontSize: '0.8rem', color: 'var(--nec-text-muted)', marginBottom: '8px' }}>
                          {eventResults[0].department_name || eventResults[0].dept_name || 'National Engineering College'}
                        </span>
                        <div className="nec-best-pill" style={{ fontSize: '1rem', padding: '4px 14px' }}>
                          {eventResults[0].performance_value != null ? `${eventResults[0].performance_value} ${eventResults[0].unit || ''}` : 'Winner'}
                        </div>
                      </div>
                    )}

                    {/* 2nd Place Silver */}
                    {eventResults[1] && (
                      <div className="nec-podium-card nec-podium-silver">
                        <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: '#94a3b8', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '10px', boxShadow: '0 4px 10px rgba(148, 163, 184, 0.4)' }}>
                          <Medal size={26} color="#1e293b" />
                        </div>
                        <Badge status="neutral">2nd Place · Silver</Badge>
                        <h4 style={{ margin: '10px 0 2px', fontSize: '1.15rem', fontWeight: 800, color: 'var(--nec-text-primary)' }}>
                          {eventResults[1].participant_name}
                        </h4>
                        <span style={{ fontSize: '0.8rem', color: 'var(--nec-text-muted)', marginBottom: '8px' }}>
                          {eventResults[1].department_name || eventResults[1].dept_name || 'National Engineering College'}
                        </span>
                        <div className="nec-best-pill" style={{ fontSize: '1rem', padding: '4px 14px' }}>
                          {eventResults[1].performance_value != null ? `${eventResults[1].performance_value} ${eventResults[1].unit || ''}` : 'Runner-Up'}
                        </div>
                      </div>
                    )}

                    {/* 3rd Place Bronze */}
                    {eventResults[2] && (
                      <div className="nec-podium-card nec-podium-bronze">
                        <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '10px', boxShadow: '0 4px 10px rgba(217, 119, 6, 0.4)' }}>
                          <Award size={26} color="#451a03" />
                        </div>
                        <Badge status="danger">3rd Place · Bronze</Badge>
                        <h4 style={{ margin: '10px 0 2px', fontSize: '1.15rem', fontWeight: 800, color: 'var(--nec-text-primary)' }}>
                          {eventResults[2].participant_name}
                        </h4>
                        <span style={{ fontSize: '0.8rem', color: 'var(--nec-text-muted)', marginBottom: '8px' }}>
                          {eventResults[2].department_name || eventResults[2].dept_name || 'National Engineering College'}
                        </span>
                        <div className="nec-best-pill" style={{ fontSize: '1rem', padding: '4px 14px' }}>
                          {eventResults[2].performance_value != null ? `${eventResults[2].performance_value} ${eventResults[2].unit || ''}` : '3rd Place'}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Complete Standings Table */}
                  <div style={{ background: 'var(--nec-surface)', borderRadius: 14, border: '1px solid var(--nec-border)', padding: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                      <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>Complete Event Standings</h4>
                      {manager && !isFinalized && (
                        <Button
                          variant="success"
                          size="sm"
                          icon={CheckCircle2}
                          loading={finalizingResults}
                          onClick={handleFinalizeResults}
                        >
                          Publish Official Results
                        </Button>
                      )}
                    </div>
                    <Table
                      data={eventResults}
                      columns={[
                        {
                          key: 'rank',
                          label: 'Rank',
                          width: '80px',
                          render: (val, _, idx) => `#${val || idx + 1}`
                        },
                        {
                          key: 'participant_name',
                          label: 'Participant / Squad',
                          render: (val, row) => (
                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                              <strong>{val}</strong>
                              <span style={{ fontSize: '0.75rem', color: 'var(--nec-text-muted)' }}>
                                {row.department_name || row.dept_name || 'General Entry'}
                              </span>
                            </div>
                          )
                        },
                        {
                          key: 'performance_value',
                          label: 'Official Mark / Score',
                          render: (val, row) => `${val ?? '-'} ${row.unit || ''}`
                        },
                        {
                          key: 'result_status',
                          label: 'Status',
                          render: (val) => <Badge status={val === 'Valid' ? 'success' : 'neutral'}>{val || 'Valid'}</Badge>
                        },
                        {
                          key: 'remarks',
                          label: 'Notes / Remarks',
                          render: (val) => val || '-'
                        }
                      ]}
                      pageSize={10}
                    />
                  </div>
                </>
              ) : (
                <div className="nec-comp-empty-state">
                  <div className="nec-comp-empty-icon">
                    <Trophy size={28} />
                  </div>
                  <h3 className="nec-comp-empty-title">No Official Results Finalized Yet</h3>
                  <p className="nec-comp-empty-desc">
                    Record participant performance attempts or score match fixtures first, then finalize results to publish the official podium rankings.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* VIEW: Registered Entries */}
          {showEntriesView && (
            <div style={{ background: 'var(--nec-surface)', borderRadius: 14, border: '1px solid var(--nec-border)', padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                    Registered {parentRegistrations.entries.length > 0 ? 'Athletes' : 'Teams'}
                  </h4>
                  <span style={{ fontSize: '0.8rem', color: 'var(--nec-text-muted)' }}>
                    Total entries enrolled for {eventData?.name || 'this event'}
                  </span>
                </div>
              </div>
              {manager && singleResult && !isFinalized && (
                <form onSubmit={registerParticipant} style={{ display: 'flex', gap: '8px', alignItems: 'end', marginBottom: '12px' }}>
                  <label>
                    Student register number
                    <input className="nec-comp-input" value={participantNumber} required
                      onChange={event => setParticipantNumber(event.target.value)} />
                  </label>
                  <Button type="submit" loading={busy}>Register participant</Button>
                </form>
              )}
              <Table
                data={parentRegistrations.entries.length > 0 ? parentRegistrations.entries : parentRegistrations.teams}
                columns={[
                  {
                    key: 'name',
                    label: 'Name / Athlete',
                    render: (_, row) => (
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        <strong>{row.student_name || row.team_name || row.name || 'Participant'}</strong>
                        <span style={{ fontSize: '0.75rem', color: 'var(--nec-text-muted)' }}>
                          {row.register_number ? `Reg: ${row.register_number}` : (row.deptCode || '')}
                        </span>
                      </div>
                    )
                  },
                  {
                    key: 'department_name',
                    label: 'Department',
                    render: (_, row) => row.department_name || row.dept_name || row.department_code || '-'
                  },
                  {
                    key: 'year_of_study',
                    label: 'Year / Category',
                    render: (_, row) => row.year_of_study ? `Year ${row.year_of_study}` : (row.category_name || '-')
                  },
                  {
                    key: 'created_at',
                    label: 'Registered On',
                    render: (val) => (val ? new Date(val).toLocaleDateString('en-IN') : '-')
                  }
                ]}
                pageSize={10}
                searchPlaceholder="Search registered entries..."
              />
            </div>
          )}

          {/* VIEW A: Team Matches Fixtures */}
          {showMatchView && (
            <>
              {/* Match KPI Metrics */}
              <div className="nec-comp-stats-grid">
                <div className="nec-comp-stat-card">
                  <div className="nec-comp-stat-icon total">
                    <Calendar size={20} />
                  </div>
                  <div>
                    <div className="nec-comp-stat-val">{matchCounts.all}</div>
                    <div className="nec-comp-stat-lbl">Total Fixtures</div>
                  </div>
                </div>
                <div className="nec-comp-stat-card">
                  <div className="nec-comp-stat-icon scheduled">
                    <Clock size={20} />
                  </div>
                  <div>
                    <div className="nec-comp-stat-val">{matchCounts.scheduled}</div>
                    <div className="nec-comp-stat-lbl">Scheduled</div>
                  </div>
                </div>
                <div className="nec-comp-stat-card">
                  <div className="nec-comp-stat-icon ongoing">
                    <Activity size={20} />
                  </div>
                  <div>
                    <div className="nec-comp-stat-val">{matchCounts.ongoing}</div>
                    <div className="nec-comp-stat-lbl">Live / Ongoing</div>
                  </div>
                </div>
                <div className="nec-comp-stat-card">
                  <div className="nec-comp-stat-icon completed">
                    <Check size={20} />
                  </div>
                  <div>
                    <div className="nec-comp-stat-val">{matchCounts.completed}</div>
                    <div className="nec-comp-stat-lbl">Completed</div>
                  </div>
                </div>
              </div>

              {/* Match Filtering Toolbar */}
              <div className="nec-comp-toolbar">
                <div className="nec-comp-filter-tabs">
                  <button
                    type="button"
                    className={`nec-comp-tab-btn ${matchStatusFilter === 'All' ? 'active' : ''}`}
                    onClick={() => setMatchStatusFilter('All')}
                  >
                    All <span className="nec-comp-tab-count">{matchCounts.all}</span>
                  </button>
                  <button
                    type="button"
                    className={`nec-comp-tab-btn ${matchStatusFilter === 'Scheduled' ? 'active' : ''}`}
                    onClick={() => setMatchStatusFilter('Scheduled')}
                  >
                    Scheduled <span className="nec-comp-tab-count">{matchCounts.scheduled}</span>
                  </button>
                  <button
                    type="button"
                    className={`nec-comp-tab-btn ${matchStatusFilter === 'Ongoing' ? 'active' : ''}`}
                    onClick={() => setMatchStatusFilter('Ongoing')}
                  >
                    Ongoing <span className="nec-comp-tab-count">{matchCounts.ongoing}</span>
                  </button>
                  <button
                    type="button"
                    className={`nec-comp-tab-btn ${matchStatusFilter === 'Completed' ? 'active' : ''}`}
                    onClick={() => setMatchStatusFilter('Completed')}
                  >
                    Completed <span className="nec-comp-tab-count">{matchCounts.completed}</span>
                  </button>
                </div>
              </div>

              {/* Matches Table or Empty State */}
              {filteredMatches.length === 0 ? (
                <div className="nec-comp-empty-state">
                  <div className="nec-comp-empty-icon">
                    <CalendarDays size={28} />
                  </div>
                  <h3 className="nec-comp-empty-title">No Match Fixtures Found</h3>
                  <p className="nec-comp-empty-desc">
                    {interEvent ? 'Host schedules are shared above when available.' : matchStatusFilter === 'All'
                      ? 'There are currently no team fixtures scheduled for this event. Click "+ Create Fixture" to schedule a match between registered teams.'
                      : `No fixtures with status "${matchStatusFilter}".`}
                  </p>
                  {manager && !interEvent && matchStatusFilter === 'All' && (
                    <Button
                      variant="primary"
                      icon={Plus}
                      onClick={() => {
                        setFixtureKind('match');
                        setCreating(true);
                      }}
                    >
                      Create First Fixture
                    </Button>
                  )}
                </div>
              ) : (
                <div style={{ background: 'var(--nec-surface)', borderRadius: 14, border: '1px solid var(--nec-border)', padding: 14 }}>
                  <Table
                    data={filteredMatches}
                    columns={matchTableColumns}
                    pageSize={10}
                    searchPlaceholder="Search fixtures, teams, or rounds..."
                  />
                </div>
              )}
            </>
          )}

          {/* VIEW B: Athletic Heats / Competitions */}
          {showCompView && (
            <>
              {/* Competition KPI Metrics */}
              <div className="nec-comp-stats-grid">
                <div className="nec-comp-stat-card">
                  <div className="nec-comp-stat-icon total">
                    <Trophy size={20} />
                  </div>
                  <div>
                    <div className="nec-comp-stat-val">{compCounts.all}</div>
                    <div className="nec-comp-stat-lbl">Total Heats / Contests</div>
                  </div>
                </div>
                <div className="nec-comp-stat-card">
                  <div className="nec-comp-stat-icon scheduled">
                    <Clock size={20} />
                  </div>
                  <div>
                    <div className="nec-comp-stat-val">{compCounts.scheduled}</div>
                    <div className="nec-comp-stat-lbl">Scheduled</div>
                  </div>
                </div>
                <div className="nec-comp-stat-card">
                  <div className="nec-comp-stat-icon ongoing">
                    <Activity size={20} />
                  </div>
                  <div>
                    <div className="nec-comp-stat-val">{compCounts.ongoing}</div>
                    <div className="nec-comp-stat-lbl">Ongoing</div>
                  </div>
                </div>
                <div className="nec-comp-stat-card">
                  <div className="nec-comp-stat-icon completed">
                    <Check size={20} />
                  </div>
                  <div>
                    <div className="nec-comp-stat-val">{compCounts.completed}</div>
                    <div className="nec-comp-stat-lbl">Completed</div>
                  </div>
                </div>
              </div>

              {/* Competition Filtering Toolbar */}
              <div className="nec-comp-toolbar">
                <div className="nec-comp-filter-tabs">
                  <button
                    type="button"
                    className={`nec-comp-tab-btn ${statusFilter === 'All' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('All')}
                  >
                    All <span className="nec-comp-tab-count">{compCounts.all}</span>
                  </button>
                  <button
                    type="button"
                    className={`nec-comp-tab-btn ${statusFilter === 'Scheduled' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('Scheduled')}
                  >
                    Scheduled <span className="nec-comp-tab-count">{compCounts.scheduled}</span>
                  </button>
                  <button
                    type="button"
                    className={`nec-comp-tab-btn ${statusFilter === 'Ongoing' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('Ongoing')}
                  >
                    Ongoing <span className="nec-comp-tab-count">{compCounts.ongoing}</span>
                  </button>
                  <button
                    type="button"
                    className={`nec-comp-tab-btn ${statusFilter === 'Completed' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('Completed')}
                  >
                    Completed <span className="nec-comp-tab-count">{compCounts.completed}</span>
                  </button>
                </div>
              </div>

              {/* Table or Empty State */}
              {filteredCompetitions.length === 0 ? (
                <div className="nec-comp-empty-state">
                  <div className="nec-comp-empty-icon">
                    <Trophy size={28} />
                  </div>
                  <h3 className="nec-comp-empty-title">No Competitions / Heats Found</h3>
                  <p className="nec-comp-empty-desc">
                    {interEvent ? 'Host schedules are shared above when available.' : statusFilter === 'All'
                      ? 'There are currently no scheduled heats or competitions. Click "+ Create Fixture" to schedule a new track, field, or athletics event round.'
                      : `No competitions with status "${statusFilter}".`}
                  </p>
                  {manager && !interEvent && statusFilter === 'All' && (
                    <Button
                      variant="primary"
                      icon={Plus}
                      onClick={() => {
                        setFixtureKind('competition');
                        setCreating(true);
                      }}
                    >
                      Schedule Heat / Contest
                    </Button>
                  )}
                </div>
              ) : (
                <div style={{ background: 'var(--nec-surface)', borderRadius: 14, border: '1px solid var(--nec-border)', padding: 14 }}>
                  <Table
                    data={filteredCompetitions}
                    columns={compTableColumns}
                    pageSize={10}
                    searchPlaceholder="Search competitions, categories, or events..."
                  />
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ── Single Competition Detail View ────────────────────── */}
      {details && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Detail Hero Card */}
          <div className="nec-comp-detail-hero">
            <div className="nec-comp-detail-top">
              <div className="nec-comp-detail-title-group">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <h3 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800 }}>{details.name}</h3>
                  {getStatusBadge(details.status)}
                </div>
                <div className="nec-comp-detail-meta">
                  <span className="nec-comp-pill">{details.sport_name || 'Athletics'}</span>
                  <span className="nec-comp-pill">{details.category_name || 'Category'}</span>
                  <span className="nec-comp-pill">{details.round}</span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {manager && details.status === 'Scheduled' && (
                  <>
                    <Button
                      variant="secondary"
                      icon={Edit2}
                      onClick={() => openEditModal(details)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="danger"
                      icon={Trash2}
                      onClick={() => setDeletingComp(details)}
                    >
                      Delete
                    </Button>
                    <Button
                      variant="primary"
                      icon={Play}
                      loading={busy}
                      onClick={() =>
                        run(() =>
                          apiFetch(`/competitions/${selected}`, 'PATCH', {
                            status: 'Ongoing'
                          })
                        )
                      }
                    >
                      Start Competition
                    </Button>
                  </>
                )}

                {manager && details.status === 'Ongoing' && (
                  <Button
                    variant="success"
                    icon={Check}
                    loading={busy}
                    onClick={() =>
                      run(() =>
                        apiFetch(`/competitions/${selected}`, 'PATCH', {
                          status: 'Completed'
                        })
                      )
                    }
                  >
                    Finalize & Complete
                  </Button>
                )}
              </div>
            </div>

            {/* Metrics Row */}
            <div className="nec-comp-detail-metrics-grid">
              <div className="nec-comp-metric-item">
                <span className="nec-comp-metric-label">Scoring Metric</span>
                <span className="nec-comp-metric-val">
                  {details.scoring} ({details.unit})
                </span>
              </div>
              <div className="nec-comp-metric-item">
                <span className="nec-comp-metric-label">Entry Squad Size</span>
                <span className="nec-comp-metric-val">
                  {details.entry_size === 1 ? '1 Athlete (Individual)' : `${details.entry_size} Athletes (Relay)`}
                </span>
              </div>
              <div className="nec-comp-metric-item">
                <span className="nec-comp-metric-label">Scheduled Time</span>
                <span className="nec-comp-metric-val">{formatDateTime(details.scheduled_time)}</span>
              </div>
              <div className="nec-comp-metric-item">
                <span className="nec-comp-metric-label">Registered Entries</span>
                <span className="nec-comp-metric-val">{details.entries?.length || 0}</span>
              </div>
            </div>
          </div>

          {/* Entry Registration Form (if Scheduled) */}
          {details.status === 'Scheduled' && currentUser.role !== 'Score Updater' && (
            <div className="nec-comp-registration-card">
              <div className="nec-comp-reg-header">
                <Users size={18} style={{ color: 'var(--nec-primary)' }} />
                <h4 className="nec-comp-reg-title">Register Participant / Squad</h4>
              </div>

              {/* Quick Assign from Parent Event Registrations */}
              {parentRegistrations.entries?.length > 0 && (
                <div style={{ marginBottom: "14px", padding: "10px 14px", background: "var(--nec-accent-light, #f0f7ff)", borderRadius: "8px", border: "1px solid var(--nec-border, #e2e8f0)" }}>
                  <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--nec-accent, #0274be)", marginBottom: "6px" }}>
                    Select from Event Registrations ({parentRegistrations.entries.length} registered):
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {parentRegistrations.entries.map((reg) => {
                      const isAlreadyAdded = details.entries?.some(
                        (de) => de.name === reg.student_name || de.athletes?.includes(reg.register_number)
                      );
                      return (
                        <button
                          key={reg.entry_id || reg.register_number}
                          type="button"
                          disabled={isAlreadyAdded}
                          onClick={() => {
                            setEntry({
                              name: reg.student_name || reg.register_number,
                              registers: reg.register_number
                            });
                          }}
                          style={{
                            padding: "4px 8px",
                            fontSize: "0.75rem",
                            borderRadius: "6px",
                            border: isAlreadyAdded ? "1px solid #d1d5db" : "1px solid #93c5fd",
                            background: isAlreadyAdded ? "#f3f4f6" : "#fff",
                            color: isAlreadyAdded ? "#9ca3af" : "#1e40af",
                            cursor: isAlreadyAdded ? "not-allowed" : "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px"
                          }}
                        >
                          <span>{reg.student_name} ({reg.register_number})</span>
                          {isAlreadyAdded && <Check size={12} color="#10b981" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <form
                className="nec-comp-reg-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => {
                    await apiFetch(`/competitions/${selected}/entries`, 'POST', {
                      name: entry.name || (details.entry_size === 1 ? entry.registers.trim() : 'Squad Entry'),
                      registerNumbers: entry.registers.split(',').map((s) => s.trim())
                    });
                    setEntry({ name: '', registers: '' });
                  });
                }}
              >
                {details.entry_size > 1 && (
                  <div className="nec-comp-reg-field">
                    <label htmlFor="reg-entry-name" style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                      Entry / Squad Name <span className="required-star">*</span>
                    </label>
                    <input
                      id="reg-entry-name"
                      className="nec-comp-input"
                      required
                      placeholder="e.g. CSE Relay A"
                      value={entry.name}
                      onChange={(e) => setEntry({ ...entry, name: e.target.value })}
                    />
                  </div>
                )}

                <div className="nec-comp-reg-field">
                  <label htmlFor="reg-numbers" style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                    Register Numbers ({details.entry_size}) <span className="required-star">*</span>
                  </label>
                  <input
                    id="reg-numbers"
                    className="nec-comp-input"
                    required
                    placeholder={details.entry_size > 1 ? 'e.g. 2114001, 2114002, 2114003, 2114004' : 'e.g. 2114012'}
                    value={entry.registers}
                    onChange={(e) => setEntry({ ...entry, registers: e.target.value })}
                  />
                  <span style={{ fontSize: '0.72rem', color: 'var(--nec-text-muted)' }}>
                    Separate multiple roll numbers with commas
                  </span>
                </div>

                <Button type="submit" variant="primary" icon={Plus} loading={busy}>
                  Add Entry
                </Button>
              </form>
            </div>
          )}

          {/* Results / Entries Table */}
          <div style={{ background: 'var(--nec-surface)', borderRadius: 14, border: '1px solid var(--nec-border)', padding: 16 }}>
            <h4 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 700 }}>
              {details.status === 'Completed' ? 'Final Standings & Results' : 'Participants & Leaderboard'}
            </h4>

            <Table
              data={details.entries || []}
              searchable={false}
              pageSize={15}
              emptyTitle="No Participants Registered"
              emptyMessage="Use the form above to add eligible student athletes to this competition."
              columns={[
                {
                  key: 'rank',
                  label: 'Place',
                  render: (v) => {
                    if (v === 1) {
                      return (
                        <span className="nec-comp-place-badge winner">
                          <Medal size={14} /> Winner
                        </span>
                      );
                    }
                    if (v === 2) {
                      return (
                        <span className="nec-comp-place-badge runner-up">
                          <Award size={14} /> Runner-up
                        </span>
                      );
                    }
                    if (v === 3) {
                      return (
                        <span className="nec-comp-place-badge runner-up">
                          3rd Place
                        </span>
                      );
                    }
                    return v ? `#${v}` : '-';
                  }
                },
                {
                  key: 'name',
                  label: 'Entry / Squad',
                  render: (v, row) => (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <strong>{v}</strong>
                      {row.department_code && (
                        <span style={{ fontSize: '0.76rem', color: 'var(--nec-text-muted)' }}>
                          Dept: {row.department_code}
                        </span>
                      )}
                    </div>
                  )
                },
                {
                  key: 'athletes',
                  label: 'Athletes',
                  render: (v) => (
                    <span style={{ fontSize: '0.85rem' }}>{v || '-'}</span>
                  )
                },
                {
                  key: 'result_value',
                  label: `Result (${details.unit})`,
                  render: (v, row) =>
                    scorer && details.status === 'Ongoing' ? (
                      <input
                        aria-label={`Result for ${row.name}`}
                        type="number"
                        min="0"
                        step="0.0001"
                        className="nec-comp-input"
                        style={{ maxWidth: 120, height: 36 }}
                        value={results[row.entry_id]?.resultValue ?? ''}
                        onChange={(e) =>
                          setResults({
                            ...results,
                            [row.entry_id]: {
                              ...results[row.entry_id],
                              resultValue: e.target.value
                            }
                          })
                        }
                      />
                    ) : (
                      <strong>{v ? `${v} ${details.unit}` : '-'}</strong>
                    )
                },
                {
                  key: 'result_status',
                  label: 'Result Status',
                  render: (v, row) =>
                    scorer && details.status === 'Ongoing' ? (
                      <select
                        aria-label={`Status for ${row.name}`}
                        className="nec-comp-select"
                        style={{ maxWidth: 130, height: 36 }}
                        value={results[row.entry_id]?.resultStatus || 'Finished'}
                        onChange={(e) =>
                          setResults({
                            ...results,
                            [row.entry_id]: {
                              ...results[row.entry_id],
                              resultStatus: e.target.value
                            }
                          })
                        }
                      >
                        {['Finished', 'DNS', 'DNF', 'DQ'].map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Badge
                        status={
                          v === 'Finished'
                            ? 'success'
                            : v === 'Pending'
                            ? 'neutral'
                            : 'danger'
                        }
                      >
                        {v || 'Pending'}
                      </Badge>
                    )
                },
                {
                  key: 'entry_id',
                  label: 'Actions',
                  render: (id) =>
                    scorer && details.status === 'Ongoing' ? (
                      <Button
                        size="sm"
                        variant="primary"
                        loading={busy}
                        title="Save"
                        onClick={() =>
                          run(() =>
                            apiFetch(`/competitions/${selected}`, 'PATCH', {
                              entryId: id,
                              ...results[id]
                            })
                          )
                        }
                      >
                        Save
                      </Button>
                    ) : details.status === 'Scheduled' && currentUser.role !== 'Score Updater' ? (
                      <Button
                        size="sm"
                        variant="danger"
                        title="Remove"
                        onClick={() => {
                          if (window.confirm('Remove this entry?')) {
                            run(() => apiFetch(`/competitions/${selected}/entries/${id}`, 'DELETE'));
                          }
                        }}
                      >
                        Remove
                      </Button>
                    ) : null
                }
              ]}
            />
          </div>
        </div>
      )}

      {/* ── CREATE FIXTURE / COMPETITION MODAL ────────────────── */}
      <Modal
        isOpen={creating && !selected}
        onClose={() => setCreating(false)}
        title={isEventScoped ? `Schedule Fixture · ${eventData?.name || 'Event'}` : 'Schedule Event Competition'}
        maxWidth="720px"
      >
        {/* Toggle between Team Match and Heat if event is Both */}
        {isEventScoped && isBoth && (
          <div style={{ display: 'flex', gap: '10px', marginBottom: '16px', padding: '6px', background: 'var(--nec-border-light, #f1f5f9)', borderRadius: '8px' }}>
            <button
              type="button"
              className={`nec-comp-tab-btn ${fixtureKind === 'match' ? 'active' : ''}`}
              onClick={() => setFixtureKind('match')}
              style={{ flex: 1, padding: '8px', fontWeight: 700 }}
            >
              Team Match (Head-to-Head)
            </button>
            <button
              type="button"
              className={`nec-comp-tab-btn ${fixtureKind === 'competition' ? 'active' : ''}`}
              onClick={() => setFixtureKind('competition')}
              style={{ flex: 1, padding: '8px', fontWeight: 700 }}
            >
              Individual Heat / Contest
            </button>
          </div>
        )}

        {/* Form A: Team Match Scheduling */}
        {isEventScoped && fixtureKind === 'match' ? (
          <form onSubmit={handleCreateMatchSubmit}>
            <div className="nec-comp-form-grid">
              {/* Team A */}
              <div className="nec-comp-field">
                <label htmlFor="match-team-a">
                  Team A <span className="required-star">*</span>
                </label>
                <select
                  id="match-team-a"
                  className="nec-comp-select"
                  required
                  value={matchForm.teamAId}
                  onChange={(e) => setMatchForm({ ...matchForm, teamAId: e.target.value })}
                >
                  <option value="">Select Team A</option>
                  {eventTeams.map((t) => (
                    <option key={t.team_id || t.id} value={t.team_id || t.id}>
                      {t.name} {t.department_code ? `(${t.department_code})` : ''}
                    </option>
                  ))}
                </select>
                {eventTeams.length === 0 && (
                  <span className="field-hint" style={{ color: '#ef4444' }}>
                    No teams registered in this event yet.
                  </span>
                )}
              </div>

              {/* Team B */}
              <div className="nec-comp-field">
                <label htmlFor="match-team-b">
                  Team B <span className="required-star">*</span>
                </label>
                <select
                  id="match-team-b"
                  className="nec-comp-select"
                  required
                  value={matchForm.teamBId}
                  onChange={(e) => setMatchForm({ ...matchForm, teamBId: e.target.value })}
                >
                  <option value="">Select Team B</option>
                  {eventTeams
                    .filter((t) => String(t.team_id || t.id) !== String(matchForm.teamAId))
                    .map((t) => (
                      <option key={t.team_id || t.id} value={t.team_id || t.id}>
                        {t.name} {t.department_code ? `(${t.department_code})` : ''}
                      </option>
                    ))}
                </select>
              </div>

              {/* Round */}
              <div className="nec-comp-field">
                <label htmlFor="match-round">
                  Round / Stage <span className="required-star">*</span>
                </label>
                <select
                  id="match-round"
                  className="nec-comp-select"
                  value={matchForm.round}
                  onChange={(e) => setMatchForm({ ...matchForm, round: e.target.value })}
                >
                  {['League', 'Group Stage', 'Round of 16', 'Quarter-Final', 'Semi-Final', 'Final', '3rd Place Playoff'].map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              {/* Venue */}
              <div className="nec-comp-field">
                <label htmlFor="match-venue">
                  Venue / Ground
                </label>
                <select
                  id="match-venue"
                  className="nec-comp-select"
                  value={matchForm.venueId}
                  onChange={(e) => setMatchForm({ ...matchForm, venueId: e.target.value })}
                >
                  <option value="">Select Venue (optional)</option>
                  {venues.map((v) => (
                    <option key={v.venue_id || v.id} value={v.venue_id || v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Scheduled Time */}
              <div className="nec-comp-field full-span">
                <label htmlFor="match-scheduled">
                  Date and Time <span className="required-star">*</span>
                </label>
                <input
                  id="match-scheduled"
                  type="datetime-local"
                  className="nec-comp-input"
                  required
                  value={matchForm.scheduledTime}
                  onChange={(e) => setMatchForm({ ...matchForm, scheduledTime: e.target.value })}
                />
              </div>
            </div>

            <div className="nec-comp-modal-actions">
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={busy} disabled={eventTeams.length < 2}>
                Save Fixture
              </Button>
            </div>
          </form>
        ) : (
          /* Form B: Athletic Heat / Competition Scheduling */
          <form onSubmit={handleCreateCompSubmit}>
            <div className="nec-comp-form-grid">
              {/* Event Dropdown (only if not event-scoped) */}
              {!isEventScoped && (
                <div className="nec-comp-field">
                  <label htmlFor="comp-event">
                    Event <span className="required-star">*</span>
                  </label>
                  <select
                    id="comp-event"
                    name="Event"
                    aria-label="Event"
                    className="nec-comp-select"
                    required
                    value={form.eventId}
                    onChange={(e) => selectEvent(e.target.value)}
                  >
                    <option value="">Select event</option>
                    {events.filter((e) => !isInterCollege(e)).map((e) => (
                      <option key={e.event_id || e.id} value={String(e.event_id || e.id).replace('ev_', '')}>
                        {e.name || e.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Category Dropdown */}
              <div className="nec-comp-field">
                <label htmlFor="comp-category">
                  Category <span className="required-star">*</span>
                </label>
                <select
                  id="comp-category"
                  name="Category"
                  aria-label="Category"
                  className="nec-comp-select"
                  required
                  value={form.categoryId}
                  onChange={(e) => field('categoryId', e.target.value)}
                >
                  <option value="">Select category</option>
                  {categories.map((c) => (
                    <option key={c.category_id} value={c.category_id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Competition Name */}
              <div className="nec-comp-field full-span">
                <label htmlFor="comp-name">
                  Name <span className="required-star">*</span>
                </label>
                <input
                  id="comp-name"
                  name="Name"
                  aria-label="Name"
                  className="nec-comp-input"
                  required
                  maxLength={120}
                  placeholder="e.g. 100m Dash Heat 1 or 4x100m Relay Heats"
                  value={form.name}
                  onChange={(e) => field('name', e.target.value)}
                />
              </div>

              {/* Round */}
              <div className="nec-comp-field">
                <label htmlFor="comp-round">
                  Round <span className="required-star">*</span>
                </label>
                <select
                  id="comp-round"
                  name="Round"
                  aria-label="Round"
                  className="nec-comp-select"
                  value={form.round}
                  onChange={(e) => field('round', e.target.value)}
                >
                  {['Heat', 'Qualifier', 'Semi-Final', 'Final'].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              {/* Athletes per entry */}
              <div className="nec-comp-field">
                <label htmlFor="comp-entry-size">
                  Athletes per entry <span className="required-star">*</span>
                </label>
                <input
                  id="comp-entry-size"
                  name="Athletes per entry"
                  aria-label="Athletes per entry"
                  className="nec-comp-input"
                  type="number"
                  required
                  min="1"
                  max="30"
                  value={form.entrySize}
                  onChange={(e) => field('entrySize', Number(e.target.value))}
                />
                <span className="field-hint">Individual: 1 · Relay: squad size</span>
              </div>

              {/* Result / Scoring Type */}
              <div className="nec-comp-field">
                <label htmlFor="comp-scoring">
                  Result type <span className="required-star">*</span>
                </label>
                <select
                  id="comp-scoring"
                  name="Result type"
                  aria-label="Result type"
                  className="nec-comp-select"
                  value={form.scoring}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      scoring: e.target.value,
                      unit:
                        e.target.value === 'Time'
                          ? 'seconds'
                          : e.target.value === 'Distance'
                          ? 'metres'
                          : 'points'
                    }))
                  }
                >
                  {['Time', 'Distance', 'Points'].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              {/* Unit */}
              <div className="nec-comp-field">
                <label htmlFor="comp-unit">
                  Unit <span className="required-star">*</span>
                </label>
                <input
                  id="comp-unit"
                  name="Unit"
                  aria-label="Unit"
                  className="nec-comp-input"
                  required
                  maxLength={20}
                  placeholder="seconds, metres, points"
                  value={form.unit}
                  onChange={(e) => field('unit', e.target.value)}
                />
              </div>

              {/* Scheduled Date/Time */}
              <div className="nec-comp-field full-span">
                <label htmlFor="comp-scheduled">
                  Scheduled <span className="required-star">*</span>
                </label>
                <input
                  id="comp-scheduled"
                  name="Scheduled"
                  aria-label="Scheduled"
                  className="nec-comp-input"
                  type="datetime-local"
                  required
                  value={form.scheduledTime}
                  onChange={(e) => field('scheduledTime', e.target.value)}
                />
              </div>
            </div>

            <div className="nec-comp-modal-actions">
              <Button type="button" variant="ghost" title="Cancel" onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" title="Save" loading={busy}>
                Save
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ── MATCH SCORE ENTRY MODAL ───────────────────────────── */}
      <Modal
        isOpen={Boolean(scoringMatch)}
        onClose={() => setScoringMatch(null)}
        title="Enter Match Score & Result"
        size="sm"
      >
        {scoringMatch && (
          <form onSubmit={handleSaveMatchScore}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ textAlign: 'center', padding: '10px 0', borderBottom: '1px solid var(--nec-border, #e2e8f0)' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--nec-text-muted)' }}>
                  {scoringMatch.round} · {scoringMatch.pool || 'Fixture'}
                </span>
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '14px', marginTop: '6px' }}>
                  <span style={{ fontWeight: 800, fontSize: '1.05rem' }}>
                    {scoringMatch.teamA || scoringMatch.team_a_name}
                  </span>
                  <span style={{ opacity: 0.5, fontWeight: 700 }}>VS</span>
                  <span style={{ fontWeight: 800, fontSize: '1.05rem' }}>
                    {scoringMatch.teamB || scoringMatch.team_b_name}
                  </span>
                </div>
              </div>

              {/* Scores Row */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="nec-comp-field">
                  <label htmlFor="score-a">
                    {scoringMatch.teamA || 'Team A'} Score <span className="required-star">*</span>
                  </label>
                  <input
                    id="score-a"
                    type="number"
                    min="0"
                    max="9999"
                    className="nec-comp-input"
                    required
                    value={matchScoreForm.scoreA}
                    onChange={(e) => setMatchScoreForm({ ...matchScoreForm, scoreA: e.target.value })}
                  />
                </div>
                <div className="nec-comp-field">
                  <label htmlFor="score-b">
                    {scoringMatch.teamB || 'Team B'} Score <span className="required-star">*</span>
                  </label>
                  <input
                    id="score-b"
                    type="number"
                    min="0"
                    max="9999"
                    className="nec-comp-input"
                    required
                    value={matchScoreForm.scoreB}
                    onChange={(e) => setMatchScoreForm({ ...matchScoreForm, scoreB: e.target.value })}
                  />
                </div>
              </div>

              {/* Detail Score / Remarks */}
              <div className="nec-comp-field">
                <label htmlFor="score-details">Detail Score / Remarks</label>
                <input
                  id="score-details"
                  type="text"
                  className="nec-comp-input"
                  placeholder="e.g. Penalty Shootout 4-3, Half Time 1-0"
                  value={matchScoreForm.detailScore}
                  onChange={(e) => setMatchScoreForm({ ...matchScoreForm, detailScore: e.target.value })}
                />
              </div>

              {/* Finalize Checkbox */}
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.9rem', cursor: 'pointer', padding: '8px', background: 'var(--nec-accent-light, #f0f7ff)', borderRadius: '6px' }}>
                <input
                  type="checkbox"
                  checked={matchScoreForm.isFinal}
                  onChange={(e) => setMatchScoreForm({ ...matchScoreForm, isFinal: e.target.checked })}
                />
                <span style={{ fontWeight: 600 }}>Mark match as Completed (final result)</span>
              </label>

              <div className="nec-comp-modal-actions">
                <Button type="button" variant="ghost" onClick={() => setScoringMatch(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={busy}>
                  Save Score
                </Button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* ── MATCH DELETE MODAL ────────────────────────────────── */}
      <Modal
        isOpen={Boolean(deletingMatch)}
        onClose={() => setDeletingMatch(null)}
        title="Delete Fixture"
        size="sm"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p style={{ margin: 0, fontSize: '0.94rem', color: 'var(--nec-text-primary)' }}>
            Are you sure you want to delete fixture{' '}
            <strong>
              {deletingMatch?.teamA || deletingMatch?.team_a_name} vs {deletingMatch?.teamB || deletingMatch?.team_b_name}
            </strong>?
          </p>
          <span style={{ fontSize: '0.82rem', color: 'var(--nec-text-muted)' }}>
            This fixture will be permanently removed from this event and tournament schedule.
          </span>
          <div className="nec-comp-modal-actions">
            <Button type="button" variant="ghost" onClick={() => setDeletingMatch(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              icon={Trash2}
              loading={busy}
              onClick={handleDeleteMatchConfirm}
            >
              Delete Fixture
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── EDIT COMPETITION MODAL ────────────────────────────── */}
      <Modal
        isOpen={Boolean(editingComp)}
        onClose={() => setEditingComp(null)}
        title="Edit Competition"
        maxWidth="720px"
      >
        <form onSubmit={handleEditSubmit}>
          <div className="nec-comp-form-grid">
            {editCategories.length > 0 && (
              <div className="nec-comp-field full-span">
                <label htmlFor="edit-comp-category">Category</label>
                <select
                  id="edit-comp-category"
                  className="nec-comp-select"
                  value={editForm.categoryId}
                  onChange={(e) => editField('categoryId', e.target.value)}
                >
                  {editCategories.map((c) => (
                    <option key={c.category_id} value={c.category_id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="nec-comp-field full-span">
              <label htmlFor="edit-comp-name">
                Name <span className="required-star">*</span>
              </label>
              <input
                id="edit-comp-name"
                className="nec-comp-input"
                required
                maxLength={120}
                value={editForm.name}
                onChange={(e) => editField('name', e.target.value)}
              />
            </div>

            <div className="nec-comp-field">
              <label htmlFor="edit-comp-round">Round</label>
              <select
                id="edit-comp-round"
                className="nec-comp-select"
                value={editForm.round}
                onChange={(e) => editField('round', e.target.value)}
              >
                {['Heat', 'Qualifier', 'Semi-Final', 'Final'].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div className="nec-comp-field">
              <label htmlFor="edit-comp-entry-size">Athletes per entry</label>
              <input
                id="edit-comp-entry-size"
                className="nec-comp-input"
                type="number"
                required
                min="1"
                max="30"
                value={editForm.entrySize}
                onChange={(e) => editField('entrySize', Number(e.target.value))}
              />
            </div>

            <div className="nec-comp-field">
              <label htmlFor="edit-comp-scoring">Scoring Type</label>
              <select
                id="edit-comp-scoring"
                className="nec-comp-select"
                value={editForm.scoring}
                onChange={(e) =>
                  setEditForm((prev) => ({
                    ...prev,
                    scoring: e.target.value,
                    unit:
                      e.target.value === 'Time'
                        ? 'seconds'
                        : e.target.value === 'Distance'
                        ? 'metres'
                        : 'points'
                  }))
                }
              >
                {['Time', 'Distance', 'Points'].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div className="nec-comp-field">
              <label htmlFor="edit-comp-unit">Unit</label>
              <input
                id="edit-comp-unit"
                className="nec-comp-input"
                required
                maxLength={20}
                value={editForm.unit}
                onChange={(e) => editField('unit', e.target.value)}
              />
            </div>

            <div className="nec-comp-field full-span">
              <label htmlFor="edit-comp-scheduled">Scheduled Date and Time</label>
              <input
                id="edit-comp-scheduled"
                className="nec-comp-input"
                type="datetime-local"
                required
                value={editForm.scheduledTime}
                onChange={(e) => editField('scheduledTime', e.target.value)}
              />
            </div>
          </div>

          <div className="nec-comp-modal-actions">
            <Button type="button" variant="ghost" onClick={() => setEditingComp(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* ── DELETE COMPETITION MODAL ──────────────────────────── */}
      <Modal
        isOpen={Boolean(deletingComp)}
        onClose={() => setDeletingComp(null)}
        title="Confirm Deletion"
        size="sm"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p style={{ margin: 0, fontSize: '0.94rem', color: 'var(--nec-text-primary)' }}>
            Are you sure you want to delete <strong>{deletingComp?.name}</strong>?
          </p>
          <span style={{ fontSize: '0.82rem', color: 'var(--nec-text-muted)' }}>
            This action will permanently remove the competition and any registered participant entries.
          </span>
          <div className="nec-comp-modal-actions">
            <Button type="button" variant="ghost" onClick={() => setDeletingComp(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              icon={Trash2}
              loading={busy}
              onClick={handleDeleteCompConfirm}
            >
              Delete Competition
            </Button>
          </div>
        </div>
      </Modal>
      {/* ── RECORD ATTEMPTS MODAL ────────────────────────────── */}
      <Modal
        isOpen={recordingAttempt}
        onClose={() => setRecordingAttempt(false)}
        title={singleResult ? resultLabel : 'Record Athlete Performance'}
        maxWidth="620px"
      >
        <form onSubmit={handleSaveAttempts} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '6px' }}>
              Registered participant <span style={{ color: '#dc2626' }}>*</span>
            </label>
            {parentRegistrations.entries?.length > 0 ? (
              <select
                className="nec-comp-select"
                style={{ width: '100%', marginBottom: '8px' }}
                value={attemptForm.studentId}
                required={singleResult}
                onChange={(e) => {
                  const sId = e.target.value;
                  const reg = parentRegistrations.entries.find((r) => String(r.student_id || r.id) === sId);
                  setAttemptForm((prev) => ({
                    ...prev,
                    studentId: sId,
                    participantName: reg?.student_name || reg?.name || prev.participantName,
                    departmentId: reg?.department_id || reg?.dept_id || prev.departmentId,
                    ...(singleResult ? { attempt1: eventResults.find(row => String(row.student_id) === sId)?.performance_value ?? '' } : {})
                  }));
                }}
              >
                <option value="">Select a registered participant</option>
                {parentRegistrations.entries.map((r) => (
                  <option key={r.entry_id || r.student_id} value={String(r.student_id || r.id)}>
                    {r.student_name || r.name} ({r.register_number || 'ID'}) · {r.department_code || r.department_name || 'Dept'}
                  </option>
                ))}
              </select>
            ) : null}
            {!singleResult && (
            <input
              type="text"
              className="nec-comp-input"
              placeholder="Or enter participant / athlete full name..."
              value={attemptForm.participantName}
              onChange={(e) => setAttemptForm((prev) => ({ ...prev, participantName: e.target.value }))}
              required={!attemptForm.studentId}
            />
            )}
          </div>

          {singleResult ? (
            <label>
              {resultLabel}
              <input className="nec-comp-input" type="number" min={cumulativePoints ? 0 : 0.001}
                step="any" required value={attemptForm.attempt1}
                onChange={event => setAttemptForm(previous => ({ ...previous, attempt1: event.target.value }))} />
              {cumulativePoints && <span>Enter the participant total after the latest round.</span>}
            </label>
          ) : (
          <>
          {/* Unit Selection & Best preview */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '6px' }}>
                Measurement Unit
              </label>
              <select
                className="nec-comp-select"
                style={{ width: '100%' }}
                value={attemptForm.unit}
                onChange={(e) => setAttemptForm((prev) => ({ ...prev, unit: e.target.value }))}
              >
                <option value="m">Meters (m) — Jumps & Throws</option>
                <option value="cm">Centimeters (cm)</option>
                <option value="kg">Kilograms (kg) — Weightlifting</option>
                <option value="pts">Points (pts)</option>
                <option value="s">Seconds (s) — Timed trials</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '6px' }}>
                Calculated Best Mark
              </label>
              <div style={{ padding: '8px 12px', background: '#ecfdf5', borderRadius: '8px', border: '1px solid #a7f3d0', fontWeight: 800, color: '#065f46' }}>
                {(() => {
                  const val1 = !attemptForm.foul1 && attemptForm.attempt1 !== '' ? Number(attemptForm.attempt1) : null;
                  const val2 = !attemptForm.foul2 && attemptForm.attempt2 !== '' ? Number(attemptForm.attempt2) : null;
                  const val3 = !attemptForm.foul3 && attemptForm.attempt3 !== '' ? Number(attemptForm.attempt3) : null;
                  const valid = [val1, val2, val3].filter((v) => v !== null && !isNaN(v));
                  return valid.length > 0 ? `${Math.max(...valid)} ${attemptForm.unit}` : 'No Valid Mark Yet';
                })()}
              </div>
            </div>
          </div>

          {/* Attempts 1, 2, 3 Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
            <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '4px' }}>Attempt 1</label>
              <input
                type="number"
                step="any"
                className="nec-comp-input"
                placeholder={`Value (${attemptForm.unit})`}
                disabled={attemptForm.foul1}
                value={attemptForm.attempt1}
                onChange={(e) => setAttemptForm((prev) => ({ ...prev, attempt1: e.target.value }))}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', marginTop: '6px', color: '#dc2626', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={attemptForm.foul1}
                  onChange={(e) => setAttemptForm((prev) => ({ ...prev, foul1: e.target.checked }))}
                />
                Foul / Invalid
              </label>
            </div>

            <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '4px' }}>Attempt 2</label>
              <input
                type="number"
                step="any"
                className="nec-comp-input"
                placeholder={`Value (${attemptForm.unit})`}
                disabled={attemptForm.foul2}
                value={attemptForm.attempt2}
                onChange={(e) => setAttemptForm((prev) => ({ ...prev, attempt2: e.target.value }))}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', marginTop: '6px', color: '#dc2626', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={attemptForm.foul2}
                  onChange={(e) => setAttemptForm((prev) => ({ ...prev, foul2: e.target.checked }))}
                />
                Foul / Invalid
              </label>
            </div>

            <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '4px' }}>Attempt 3</label>
              <input
                type="number"
                step="any"
                className="nec-comp-input"
                placeholder={`Value (${attemptForm.unit})`}
                disabled={attemptForm.foul3}
                value={attemptForm.attempt3}
                onChange={(e) => setAttemptForm((prev) => ({ ...prev, attempt3: e.target.value }))}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', marginTop: '6px', color: '#dc2626', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={attemptForm.foul3}
                  onChange={(e) => setAttemptForm((prev) => ({ ...prev, foul3: e.target.checked }))}
                />
                Foul / Invalid
              </label>
            </div>
          </div>

          </>
          )}

          {/* Remarks */}
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '4px' }}>
              Remarks / Wind / Notes
            </label>
            <input
              type="text"
              className="nec-comp-input"
              placeholder="e.g. +1.4 m/s wind, new college record, personal best..."
              value={attemptForm.remarks}
              onChange={(e) => setAttemptForm((prev) => ({ ...prev, remarks: e.target.value }))}
            />
          </div>

          <div className="nec-comp-modal-actions">
            <Button type="button" variant="ghost" onClick={() => setRecordingAttempt(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              {singleResult ? 'Save Result' : 'Save Performance & Auto-Rank'}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
