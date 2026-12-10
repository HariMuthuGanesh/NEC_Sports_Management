import { useCallback, useMemo, useState } from "react";
import { Calendar, MapPin } from "lucide-react";
import { matchesApi } from "../../services/api/apiServices";
import Table from "../../components/common/Table";
import Badge from "../../components/common/Badge";
import Button from "../../components/common/Button";
import { Card } from "../../components/common/Card";
import SkeletonLoader from "../../components/common/SkeletonLoader";
import { useAutoRefresh } from "../../hooks/useAutoRefresh";
import "./PublicPortal.css";
import "./PublicFixtures.css";

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric"
});
const timeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit"
});
const dayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });

const sportOf = match => match.sport_name || match.sport || "";
const isLive = match => ["Ongoing", "Live"].includes(match.status);
const tournamentOf = match => match.tournament_name || match.tournamentName || "Tournament";
const eventOf = match => match.event_name || match.eventName;
const isSession = match => match.schedule_type === "Competition" || match.is_competition;
const optionValues = values => [...new Set(values.filter(Boolean))].sort();

function scheduledDate(match) {
  const value = match.scheduled_time;
  if (!value || /^d{4}-d{2}-d{2}$/.test(value)) return null;
  const local = value.replace(" ", "T");
  const instant = new Date(/(?:Z|[+-]d{2}:?d{2})$/i.test(local) ? local : local + "+05:30");
  return Number.isNaN(instant.getTime()) ? null : instant;
}

function fixtureDay(match) {
  const instant = scheduledDate(match);
  return instant ? dayFormatter.format(instant) : (match.date || match.scheduled_time || "").slice(0, 10);
}

function roundOf(match) {
  const round = match.round || (isSession(match) ? "Session" : "League");
  if (/quarter/i.test(round)) return { label: "Quarterfinals", order: 30, knockout: true };
  if (/semi/i.test(round)) return { label: "Semifinals", order: 40, knockout: true };
  if (/third|3rd|bronze/i.test(round)) return { label: "Third-place playoff", order: 45, knockout: true };
  if (/final/i.test(round)) return { label: "Finals", order: 50, knockout: true };
  if (/league|group|round robin/i.test(round)) return { label: "Group stage", order: 0, knockout: false };
  return { label: round, order: Number(match.bracket_round) || 10, knockout: Boolean(match.bracket_round) || /knockout|round of|qualifier|eliminator|playoff|preliminary/i.test(round) };
}

function Participants({ match }) {
  if (isSession(match)) return <strong>{match.title || match.name || "Competition session"}</strong>;
  return (
    <div className="public-fixtures-participants">
      <span>{match.team_a_name || match.teamA || match.placeholder_a || "To be decided"}</span>
      <span className="public-fixtures-meta">vs</span>
      <span>{match.team_b_name || match.teamB || match.placeholder_b || "To be decided"}</span>
    </div>
  );
}

function FixtureStatus({ match }) {
  const live = isLive(match);
  const completed = match.status === "Completed";
  const showScore = (live || completed) && match.score_a != null && match.score_b != null;
  return (
    <div className="public-fixtures-stack">
      <Badge variant={completed ? "success" : live ? "danger" : "default"}>{live ? "Live" : match.status || "Scheduled"}</Badge>
      {showScore && <strong>{match.score_a} - {match.score_b}</strong>}
      {completed && match.winner_name && <span className="public-fixtures-meta">{match.winner_name} won</span>}
    </div>
  );
}

const columns = [
  {
    key: "scheduled_time", label: "Date and time", render: (_, match) => {
      const instant = scheduledDate(match);
      return <div className="public-fixtures-stack">
        <strong>{instant ? dateFormatter.format(instant) : match.date || "To be scheduled"}</strong>
        {(instant || match.time) && <span className="public-fixtures-meta">{instant ? timeFormatter.format(instant) : match.time}</span>}
      </div>;
    }
  },
  {
    key: "tournament_name", label: "Tournament and event", render: (_, match) =>
      <div className="public-fixtures-stack"><strong>{tournamentOf(match)}</strong><span className="public-fixtures-meta">{eventOf(match)}</span></div>
  },
  {
    key: "sport_name", label: "Sport and stage", render: (_, match) =>
      <div className="public-fixtures-stack"><strong>{sportOf(match)}</strong><span className="public-fixtures-meta">
        {roundOf(match).label}{roundOf(match).order === 0 && match.pool ? " / " + match.pool : ""}
      </span></div>
  },
  { key: "matchup", label: "Participants", render: (_, match) => <Participants match={match} /> },
  { key: "venue_name", label: "Venue", render: (_, match) => <span className="public-fixtures-venue"><MapPin size={14} />{match.venue_name || match.venue || "To be confirmed"}</span> },
  { key: "status", label: "Status and score", render: (_, match) => <FixtureStatus match={match} /> }
];

function KnockoutBrackets({ matches }) {
  const events = new Map();
  for (const match of matches) {
    const stage = roundOf(match);
    if (!stage.knockout) continue;
    const key = JSON.stringify([match.tournament_id || match.tournamentId || tournamentOf(match), match.event_id || match.eventId || eventOf(match), sportOf(match)]);
    if (!events.has(key)) events.set(key, { match, stages: new Map() });
    const { stages } = events.get(key);
    if (!stages.has(stage.label)) stages.set(stage.label, { ...stage, fixtures: [] });
    stages.get(stage.label).fixtures.push(match);
  }
  if (!events.size) return <Card>No knockout fixtures match the selected filters.</Card>;
  return [...events].map(([key, { match, stages }]) => (
    <section className="public-fixtures-bracket" key={key}>
      <h3>{eventOf(match) || sportOf(match)}</h3>
      <p className="public-fixtures-meta">{tournamentOf(match)}</p>
      <div className="public-fixtures-rounds">
        {[...stages.values()].sort((a, b) => a.order - b.order).map(stage => (
          <div className="public-fixtures-round" key={stage.label}>
            <h4>{stage.label}</h4>
            {stage.fixtures.map(fixture => (
              <div className="public-fixtures-match" key={fixture.unified_id || fixture.id}>
                <Participants match={fixture} />
                <FixtureStatus match={fixture} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  ));
}

export default function PublicFixtures({ departmentCode, onNavigate }) {
  const [status, setStatus] = useState("all");
  const [view, setView] = useState("schedule");
  const [year, setYear] = useState("");
  const [sport, setSport] = useState("");
  const fetchMatches = useCallback(() => matchesApi.getMatches({ scope: "Intramural", includeCompetitions: true }), []);
  const { data, loading, error, lastUpdated, refetch } = useAutoRefresh(fetchMatches, { interval: 15000 });

  const fixtures = useMemo(() => (Array.isArray(data) ? data : []).filter(match =>
    ![match.scope, match.tournament_scope].some(scope => scope && scope !== "Intramural") &&
    (!departmentCode || departmentCode === "All" ||
      [match.deptA, match.deptB, match.dept_a_code, match.dept_b_code].includes(departmentCode))
  ), [data, departmentCode]);

  const years = optionValues(fixtures.map(match => match.academic_year)).reverse();
  const yearFixtures = fixtures.filter(match => !year || match.academic_year === year);
  const sports = optionValues(yearFixtures.map(sportOf));
  const filtered = yearFixtures.filter(match => !sport || sportOf(match) === sport);
  const today = dayFormatter.format(new Date());
  const statuses = [
    ["all", "All fixtures", () => true],
    ["upcoming", "Upcoming", match => match.status === "Scheduled"],
    ["today", "Today", match => fixtureDay(match) === today],
    ["live", "Live", isLive],
    ["completed", "Completed", match => match.status === "Completed"]
  ];
  const visible = filtered.filter(statuses.find(([key]) => key === status)[2])
    .sort((a, b) => (scheduledDate(a)?.getTime() ?? Infinity) - (scheduledDate(b)?.getTime() ?? Infinity));
  return (
    <div className="nec-portal-page public-fixtures">
      <header className="nec-page-header">
        <h2 className="nec-page-title">{departmentCode && departmentCode !== "All" ? departmentCode + " Fixtures" : "Intra College Fixtures"}</h2>
        <p className="nec-page-desc">Schedules, results, and knockout rounds for college competitions.</p>
      </header>

      <div className="public-fixtures-controls">
        <div className="public-fixtures-filters">
          <label>Academic year
            <select className="nec-fixture-select" value={year} onChange={event => {
              const next = event.target.value;
              setYear(next);
              if (sport && !fixtures.some(match => (!next || match.academic_year === next) && sportOf(match) === sport)) setSport("");
            }}>
              <option value="">All academic years</option>
              {years.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label>Sport
            <select className="nec-fixture-select" value={sport} onChange={event => setSport(event.target.value)}>
              <option value="">All sports</option>
              {sports.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          {(year || sport) && <Button variant="ghost" size="sm" onClick={() => { setYear(""); setSport(""); }}>Clear filters</Button>}
        </div>
        <div className="public-fixtures-toggle" role="group" aria-label="Fixture view">
          {[["schedule", "Schedule"], ["bracket", "Knockout bracket"]].map(([key, label]) =>
            <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}
        </div>
      </div>

      <div className="public-fixtures-status-bar">
        <div className="public-fixtures-toggle" role="group" aria-label="Fixture status">
          {statuses.map(([key, label, matches]) => <button key={key} type="button" aria-pressed={status === key}
            onClick={() => setStatus(key)}>{label} ({filtered.filter(matches).length})</button>)}
        </div>
        {lastUpdated && <small className="public-fixtures-meta">Updated {timeFormatter.format(lastUpdated)} IST</small>}
      </div>

      {error && <div className="public-fixtures-error" role="status">
        <span>{data ? "Unable to refresh. Showing the last loaded fixtures." : "Unable to load fixtures."}</span>
        <Button size="sm" variant="outline" onClick={refetch}>Retry</Button>
      </div>}
      {loading && !data ? <SkeletonLoader rows={6} /> : !data && error ? null : !visible.length ? (
        <Card className="public-fixtures-empty">
          <Calendar size={26} />
          <h3>No fixtures found</h3>
          <p>Try another academic year, sport, or match status.</p>
          {onNavigate && <Button variant="outline" onClick={() => onNavigate("public_tournaments")}>Browse tournaments</Button>}
        </Card>
      ) : view === "bracket" ? <KnockoutBrackets matches={visible} /> : (
        <Table columns={columns} data={visible} searchable={false} />
      )}
    </div>
  );
}
