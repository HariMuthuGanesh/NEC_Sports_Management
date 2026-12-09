import React, { useMemo, useState, useCallback, useEffect } from "react";
import { matchesApi } from "../../services/api/apiServices";
import Table from "../../components/common/Table";
import Badge from "../../components/common/Badge";
import Button from "../../components/common/Button";
import { Card } from "../../components/common/Card";
import PublicInfoCard from "../../components/common/PublicInfoCard";
import SkeletonLoader from "../../components/common/SkeletonLoader";
import TournamentBracket from "../../components/common/TournamentBracket";
import {
  Calendar, Clock, MapPin, ArrowUpDown, Filter, Trophy,
  Radio, CheckCircle, Search, X, ChevronRight, Award
} from "lucide-react";
import { useAutoRefresh } from "../../hooks/useAutoRefresh";
import "./PublicPortal.css";

// Helper for formatting ISO date/time into clean separated strings
function formatDateTime(val) {
  if (!val) return { dateStr: "TBD", timeStr: "" };
  try {
    const d = new Date(val);
    if (isNaN(d.getTime())) return { dateStr: String(val), timeStr: "" };
    const dateStr = d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
    const timeStr = d.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    });
    return { dateStr, timeStr };
  } catch {
    return { dateStr: String(val), timeStr: "" };
  }
}

export default function PublicFixtures({ departmentCode, onNavigate }) {
  const [statusTab, setStatusTab] = useState("UPCOMING"); // 'UPCOMING', 'TODAY', 'LIVE', 'ALL'
  const [userSelectedTab, setUserSelectedTab] = useState(false);
  const [viewMode, setViewMode] = useState("table"); // 'table' | 'bracket'
  const [academicYear, setAcademicYear] = useState("ALL");
  const [selectedSport, setSelectedSport] = useState("ALL");

  // Fetch matches with scope filter and unified competitions inclusion
  const fetchMatches = useCallback(async () => {
    const params = {
      includeCompetitions: true,
      scope: "Intramural"
    };
    const res = await matchesApi.getMatches(params);
    return Array.isArray(res) ? res : [];
  }, []);

  const { data: rawMatches, loading, error, refetch } = useAutoRefresh(fetchMatches, {
    interval: 15000,
    deps: [departmentCode]
  });

  const allMatches = useMemo(() => rawMatches || [], [rawMatches]);
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Distinct available sports
  const availableSports = useMemo(() => {
    const set = new Set();
    allMatches.forEach(m => {
      const sp = m.sport_name || m.sport;
      if (sp) set.add(sp);
    });
    return Array.from(set).sort();
  }, [allMatches]);

  const academicYears = [...new Set(allMatches.map(match => match.academic_year).filter(Boolean))].sort().reverse();
  const sportMatches = useMemo(() => allMatches.filter(match =>
    (academicYear === "ALL" || match.academic_year === academicYear) &&
    (selectedSport === "ALL" || (match.sport_name || match.sport || "").toLowerCase() === selectedSport.toLowerCase()) &&
    (!departmentCode || departmentCode === "All" ||
      [match.deptA, match.deptB, match.dept_a_code, match.dept_b_code].includes(departmentCode))
  ), [allMatches, academicYear, selectedSport, departmentCode]);

  useEffect(() => {
    if (userSelectedTab || sportMatches.length === 0) return;
    const hasUpcoming = sportMatches.some(match => match.status === "Scheduled");
    const hasLive = sportMatches.some(match => match.status === "Ongoing" || match.status === "Live");
    setStatusTab(hasUpcoming ? "UPCOMING" : hasLive ? "LIVE" : "ALL");
  }, [sportMatches, userSelectedTab]);

  const tabFilteredMatches = useMemo(() => {
    const matches = sportMatches.filter(match => {
      if (statusTab === "UPCOMING") return match.status === "Scheduled";
      if (statusTab === "TODAY") return (match.scheduled_time || match.date || "").slice(0, 10) === todayStr;
      if (statusTab === "LIVE") return match.status === "Ongoing" || match.status === "Live";
      return true;
    });
    return matches.sort((a, b) =>
      new Date(a.scheduled_time || a.date || 0) - new Date(b.scheduled_time || b.date || 0)
    );
  }, [sportMatches, statusTab, todayStr]);

  const scheduledCount = useMemo(() => sportMatches.filter(m => m.status === "Scheduled").length, [sportMatches]);
  const liveCount = useMemo(() => sportMatches.filter(m => m.status === "Ongoing" || m.status === "Live").length, [sportMatches]);
  const todayCount = useMemo(() => sportMatches.filter(m => (m.scheduled_time || m.date || "").slice(0, 10) === todayStr).length, [sportMatches, todayStr]);

  const columns = [
    {
      key: "date",
      label: "Date & Time",
      render: (val, row) => {
        const { dateStr, timeStr } = formatDateTime(val || row.scheduled_time);
        return (
          <div className="nec-fixture-date-cell">
            <span className="nec-fixture-date" style={{ fontWeight: 700, color: "var(--nec-text-main)" }}>{dateStr}</span>
            {timeStr && (
              <span className="nec-fixture-time" style={{ fontSize: "0.78rem", color: "var(--nec-text-muted)" }}>
                <Clock size={12} /> {timeStr}
              </span>
            )}
          </div>
        );
      }
    },
    {
      key: "tournament",
      label: "Tournament & Event Details",
      render: (_, row) => {
        const isInter = (row.scope || row.tournament_scope) === "Inter-Collegiate";
        const eventTitle = row.event_name || row.eventName;
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
            <div style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--nec-text-main)" }}>
              {row.tournament_name || row.tournamentName || "Tournament"}
            </div>
            {eventTitle ? (
              <div style={{
                fontWeight: 600,
                fontSize: "0.82rem",
                color: "var(--nec-blue-accent, #0274be)",
                display: "inline-flex",
                alignItems: "center",
                gap: "5px"
              }}>
                <Trophy size={13} style={{ flexShrink: 0 }} />
                <span>{eventTitle}</span>
                {row.competition_format && (
                  <span style={{
                    fontSize: "0.68rem",
                    color: "var(--nec-text-muted)",
                    background: "var(--nec-surface-raised)",
                    padding: "1px 5px",
                    borderRadius: "4px"
                  }}>
                    {row.competition_format}
                  </span>
                )}
              </div>
            ) : (
              <span style={{ fontSize: "0.76rem", color: "var(--nec-text-muted)", fontStyle: "italic" }}>
                General Tournament Fixture
              </span>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "2px" }}>
              <Badge style={{
                background: isInter ? "#1e3a8a" : "#4338ca",
                color: "#fff",
                fontSize: "0.68rem",
                fontWeight: 700
              }}>
                {isInter ? "Inter College" : "Intra College"}
              </Badge>
              {row.competition_level && (
                <span style={{ fontSize: "0.72rem", color: "var(--nec-text-muted)" }}>
                  {row.competition_level}
                </span>
              )}
            </div>
          </div>
        );
      }
    },
    {
      key: "sport",
      label: "Sport & Round",
      render: (_, row) => (
        <div>
          <span className="nec-fixture-sport-name" style={{ fontWeight: 700, color: "var(--nec-text-main)" }}>
            {row.sport_name || row.sport}
          </span>
          <div style={{ fontSize: "0.75rem", color: "var(--nec-text-muted)" }}>
            {row.round || "League"} {row.pool ? `• ${row.pool}` : ""}
          </div>
        </div>
      )
    },
    {
      key: "matchup",
      label: "Match Contestants / Participants",
      render: (_, row) => {
        const isComp = row.schedule_type === "Competition" || row.is_competition;
        if (isComp) {
          return (
            <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{
                  background: "#fef3c7",
                  color: "#92400e",
                  padding: "2px 7px",
                  borderRadius: "5px",
                  fontSize: "0.72rem",
                  fontWeight: 800
                }}>
                  HEAT / SESSION
                </span>
                <strong style={{ fontSize: "0.9rem", color: "var(--nec-text-main)" }}>
                  {row.title || row.round || "Competitive Contest"}
                </strong>
              </div>
              <span style={{ fontSize: "0.75rem", color: "var(--nec-text-muted)" }}>
                {row.scoring ? `Evaluation: ${row.scoring} (${row.unit || ""})` : "Track / Field Event Session"}
              </span>
            </div>
          );
        }

        return (
          <div className="nec-fixture-matchup-cell" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <div className="nec-fixture-team" style={{ textAlign: "left" }}>
              <span className="nec-fixture-dept-tag" style={{
                display: "inline-block",
                background: "var(--nec-surface-raised)",
                padding: "2px 6px",
                borderRadius: "4px",
                fontSize: "0.72rem",
                fontWeight: 800
              }}>
                {row.dept_a_code || row.deptA || "TEAM"}
              </span>
              <div style={{ fontWeight: 700, fontSize: "0.92rem", color: "var(--nec-text-main)" }}>
                {row.team_a_name || row.teamA}
              </div>
            </div>

            <span className="nec-fixture-vs" style={{ color: "var(--nec-text-muted)", fontWeight: 800, fontSize: "0.75rem" }}>
              VS
            </span>

            <div className="nec-fixture-team" style={{ textAlign: "left" }}>
              <span className="nec-fixture-dept-tag" style={{
                display: "inline-block",
                background: "var(--nec-surface-raised)",
                padding: "2px 6px",
                borderRadius: "4px",
                fontSize: "0.72rem",
                fontWeight: 800
              }}>
                {row.dept_b_code || row.deptB || "TEAM"}
              </span>
              <div style={{ fontWeight: 700, fontSize: "0.92rem", color: "var(--nec-text-main)" }}>
                {row.team_b_name || row.teamB}
              </div>
            </div>
          </div>
        );
      }
    },
    {
      key: "venue",
      label: "Venue / Ground",
      render: (val, row) => (
        <span className="nec-fixture-venue" style={{ fontSize: "0.82rem", color: "var(--nec-text-muted)" }}>
          <MapPin size={13} style={{ color: "#e11d48", marginRight: "4px" }} />
          {val || row.venue_name || "Campus Ground"}
        </span>
      )
    },
    {
      key: "status",
      label: "Status / Result",
      render: (val, row) => {
        const isLive = val === "Ongoing" || val === "Live";
        const isComp = val === "Completed";
        const isScheduleComp = row.schedule_type === "Competition" || row.is_competition;

        if (isLive) {
          return (
            <Badge style={{ background: "#ef4444", color: "#fff", fontWeight: 800, fontSize: "0.72rem" }}>
              🔴 LIVE NOW
            </Badge>
          );
        }
        if (isComp) {
          if (isScheduleComp) {
            return (
              <div>
                <Badge variant="success" style={{ fontSize: "0.72rem", fontWeight: 700 }}>
                  🏁 Completed
                </Badge>
                {row.winner_name && (
                  <div style={{ fontSize: "0.72rem", color: "#16a34a", fontWeight: 700, marginTop: "2px" }}>
                    🥇 {row.winner_name}
                  </div>
                )}
              </div>
            );
          }
          return (
            <div>
              <Badge variant="default" style={{ fontSize: "0.72rem", fontWeight: 700 }}>
                {row.score_a ?? 0} - {row.score_b ?? 0}
              </Badge>
              {row.winner_name && (
                <div style={{ fontSize: "0.72rem", color: "#16a34a", fontWeight: 700, marginTop: "2px" }}>
                  🏆 {row.winner_name}
                </div>
              )}
            </div>
          );
        }
        return <Badge variant="primary" style={{ fontSize: "0.72rem" }}>Scheduled</Badge>;
      }
    }
  ];

  return (
    <div className="nec-portal-page nec-public-fixtures">
      {/* Header */}
      <div className="nec-page-header" style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "16px",
        paddingBottom: "16px"
      }}>
        <div>
          <h2 className="nec-page-title" style={{ margin: "0 0 4px" }}>
            {departmentCode ? `${departmentCode} Match Fixtures` : "Match Fixtures & Tournament Schedules"}
          </h2>
          <p className="nec-page-desc" style={{ margin: 0 }}>
            Intra College match schedules, results, and tournament brackets.
          </p>
        </div>

      </div>

      {/* Schedule Tabs & View Mode Switcher */}
      <div style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "12px",
        alignItems: "center",
        justifyContent: "space-between",
        borderBottom: "2px solid var(--nec-border)",
        paddingBottom: "12px"
      }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {[
            { id: "UPCOMING", label: `Upcoming Scheduled (${scheduledCount})` },
            { id: "TODAY", label: `Today's Matches (${todayCount})` },
            { id: "LIVE", label: `Live In Progress (${liveCount})` },
            { id: "ALL", label: `Complete Master Schedule (${sportMatches.length})` }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setUserSelectedTab(true);
                setStatusTab(tab.id);
              }}
              style={{
                padding: "8px 16px",
                borderRadius: "8px",
                border: "none",
                fontWeight: 700,
                fontSize: "0.85rem",
                cursor: "pointer",
                background: statusTab === tab.id ? "var(--nec-surface-raised)" : "transparent",
                color: statusTab === tab.id ? "var(--nec-blue-accent)" : "var(--nec-text-muted)",
                boxShadow: statusTab === tab.id ? "inset 0 -2px 0 var(--nec-blue-accent)" : "none"
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* View Mode Switcher: Table vs Bracket */}
        <div style={{ display: "inline-flex", background: "var(--nec-surface-raised)", padding: "3px", borderRadius: "8px", border: "1px solid var(--nec-border)", gap: "4px" }}>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            style={{
              padding: "5px 12px",
              border: "none",
              borderRadius: "6px",
              fontWeight: 700,
              fontSize: "0.8rem",
              cursor: "pointer",
              background: viewMode === "table" ? "var(--nec-blue-accent, #0274be)" : "transparent",
              color: viewMode === "table" ? "#fff" : "var(--nec-text-muted)"
            }}
          >
            📋 Table View
          </button>
          <button
            type="button"
            onClick={() => setViewMode("bracket")}
            style={{
              padding: "5px 12px",
              border: "none",
              borderRadius: "6px",
              fontWeight: 700,
              fontSize: "0.8rem",
              cursor: "pointer",
              background: viewMode === "bracket" ? "var(--nec-blue-accent, #0274be)" : "transparent",
              color: viewMode === "bracket" ? "#fff" : "var(--nec-text-muted)"
            }}
          >
            🏆 Bracket View
          </button>
        </div>
      </div>

      <div className="nec-fixture-filters">
        <label>
          Academic year
          <select className="nec-fixture-select" value={academicYear} onChange={event => setAcademicYear(event.target.value)}>
            <option value="ALL">All Academic Years</option>
            {academicYears.map(year => <option key={year} value={year}>{year}</option>)}
          </select>
        </label>
      <label>
        Sport
        <select className="nec-fixture-select" value={selectedSport} onChange={(event) => setSelectedSport(event.target.value)}>
          <option value="ALL">All Sports</option>
          {availableSports.map(sport => <option key={sport} value={sport}>{sport}</option>)}
        </select>
      </label>
      </div>

      {/* Table / Bracket / Empty State */}
      {loading ? (
        <SkeletonLoader rows={6} />
      ) : viewMode === "bracket" ? (
        <TournamentBracket
          matches={tabFilteredMatches}
          selectedSportProp={selectedSport !== "ALL" ? selectedSport : null}
        />
      ) : tabFilteredMatches.length === 0 ? (
        <Card style={{ padding: "48px 24px", textAlign: "center" }}>
          <Calendar size={48} style={{ color: "var(--nec-text-muted)", margin: "0 auto 16px" }} />
          <h3 style={{ margin: "0 0 8px", color: "var(--nec-text-main)" }}>
            {statusTab === "UPCOMING" ? "No Upcoming Matches Scheduled" : "No Matches Found for Current Filter"}
          </h3>
          <p style={{ margin: 0, color: "var(--nec-text-muted)", maxWidth: "560px", marginInline: "auto" }}>
            {statusTab === "UPCOMING"
              ? (liveCount > 0
                  ? `All upcoming fixtures have already commenced or concluded. There is currently ${liveCount} match live in progress and ${sportMatches.length} overall fixtures available in the continuous master schedule.`
                  : "All currently scheduled fixtures for this tournament have concluded. You can inspect all past results or browse active tournaments.")
              : "No fixtures match your current filter criteria. Try clearing your filters."}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", justifyContent: "center", marginTop: "20px" }}>
            {liveCount > 0 && statusTab !== "LIVE" && (
              <Button
                variant="danger"
                onClick={() => { setUserSelectedTab(true); setStatusTab("LIVE"); }}
                style={{ background: "#ef4444", color: "#fff", fontWeight: 700 }}
              >
                🔴 View Live In Progress ({liveCount})
              </Button>
            )}
            {statusTab !== "ALL" && (
              <Button variant="secondary" onClick={() => { setUserSelectedTab(true); setStatusTab("ALL"); }}>
                📋 View Complete Master Schedule ({allMatches.length})
              </Button>
            )}
            {(selectedSport !== "ALL" || academicYear !== "ALL") && (
              <Button variant="outline" onClick={() => { setSelectedSport("ALL"); setAcademicYear("ALL"); }}>
                Clear Filters
              </Button>
            )}
            {onNavigate && (
              <Button variant="primary" onClick={() => onNavigate("public_tournaments")}>
                Browse Tournaments
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <Table
          columns={columns}
          data={tabFilteredMatches}
          loading={loading}
          searchable={false}
        />
      )}
    </div>
  );
}
