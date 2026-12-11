import { useEffect, useState } from "react";
import { Modal } from "../../components/common/Modal";
import Button from "../../components/common/Button";
import { eventsApi, matchesApi, tournamentsApi } from "../../services/api/apiServices";
import { formatScope } from "../../utils/scopeLabels";

const rounds = [
  ["League", "Group stage"],
  ["Quarter-Final", "Quarterfinal"],
  ["Semi-Final", "Semifinal"],
  ["Third Place", "Third place"],
  ["Final", "Final"]
];

export default function InterCollegeResultForm({ onClose, onSaved }) {
  const [tournaments, setTournaments] = useState([]);
  const [events, setEvents] = useState([]);
  const [teams, setTeams] = useState([]);
  const [tournament, setTournament] = useState("");
  const [event, setEvent] = useState("");
  const [teamA, setTeamA] = useState("");
  const [teamB, setTeamB] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const request = event
      ? eventsApi.getEventTeams(event)
      : tournament
        ? tournamentsApi.getTournamentEvents(tournament)
        : tournamentsApi.getTournaments({ scope: "Inter-Collegiate" });
    request.then(data => {
      if (!active) return;
      if (event) setTeams((data?.teams || []).filter(team => team.status === "Approved"));
      else if (tournament) setEvents((Array.isArray(data) ? data : data?.events || []).filter(item => item.participation_type !== "Individual"));
      else setTournaments((Array.isArray(data) ? data : data?.tournaments || []).filter(item => formatScope(item.scope) === "Inter College"));
    }).catch(err => {
      if (active) setError(err.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [tournament, event]);

  function selectEvent(value) {
    setEvent(value);
    setTeams([]);
    setTeamA("");
    setTeamB("");
    setError("");
    setLoading(true);
  }

  async function save(e) {
    e.preventDefault();
    if (saving) return;
    const fields = new FormData(e.currentTarget);
    setError("");
    setSaving(true);
    try {
      await matchesApi.recordInterCollegeResult({
        event_id: Number(event),
        team_a_id: Number(teamA),
        team_b_id: Number(teamB),
        score_a: Number(fields.get("scoreA")),
        score_b: Number(fields.get("scoreB")),
        played_at: fields.get("playedAt"),
        round: fields.get("round")
      });
      onSaved();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  function teamOptions(opponent) {
    return teams.filter(team => String(team.team_id) !== opponent).map(team =>
      <option key={team.team_id} value={team.team_id}>{team.name || team.team_name}</option>
    );
  }

  return (
    <Modal isOpen onClose={() => { if (!saving) onClose(); }} title="Record Inter College Result"
      footer={<>
        <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button type="submit" form="inter-college-result" disabled={!teamA || !teamB || loading || saving}>
          {saving ? "Saving…" : "Save Result"}
        </Button>
      </>}>
      <form id="inter-college-result" onSubmit={save}>
        <div className="nec-sports-workflow-filters">
          <label>Tournament
            <select className="nec-form-input" aria-label="Tournament" value={tournament} required onChange={e => {
              setTournament(e.target.value);
              setEvents([]);
              selectEvent("");
            }}>
              <option value="">Select tournament</option>
              {tournaments.map(item => <option key={item.tournament_id} value={item.tournament_id}>{item.name || item.title || item.tournament_name}</option>)}
            </select>
          </label>
          <label>Event
            <select className="nec-form-input" aria-label="Event" value={event} onChange={e => selectEvent(e.target.value)} disabled={!tournament || !events.length} required>
              <option value="">Select event</option>
              {events.map(item => <option key={item.event_id} value={item.event_id}>{item.name || item.event_name}</option>)}
            </select>
          </label>
          <label>Team A
            <select className="nec-form-input" aria-label="Team A" value={teamA} required disabled={teams.length < 2} onChange={e => setTeamA(e.target.value)}>
              <option value="">Select team</option>{teamOptions(teamB)}
            </select>
          </label>
          <label>Team B
            <select className="nec-form-input" aria-label="Team B" value={teamB} required disabled={teams.length < 2} onChange={e => setTeamB(e.target.value)}>
              <option value="">Select team</option>{teamOptions(teamA)}
            </select>
          </label>
          <label>Team A score <input className="nec-form-input" type="number" name="scoreA" min="0" max="9999" required /></label>
          <label>Team B score <input className="nec-form-input" type="number" name="scoreB" min="0" max="9999" required /></label>
          <label>Played at (IST) <input className="nec-form-input" type="datetime-local" name="playedAt" required /></label>
          <label>Round
            <select className="nec-form-input" name="round" defaultValue="Final">
              {rounds.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        {loading && <p role="status">Loading options…</p>}
        {!loading && !error && tournament && !events.length && <p>No team events are available for this tournament.</p>}
        {!loading && !error && event && teams.length < 2 && <p>This event needs at least two approved teams.</p>}
        {error && <p role="alert">{error}</p>}
      </form>
    </Modal>
  );
}
