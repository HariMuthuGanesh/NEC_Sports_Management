import React, { useEffect, useState } from "react";
import { teamsApi, playersApi, sportsApi, tournamentsApi, eventsApi } from "../../services/api/apiServices";
import { formatScope } from "../../utils/scopeLabels";
import Table from "../../components/common/Table";
import Badge from "../../components/common/Badge";
import Button from "../../components/common/Button";
import { Modal } from "../../components/common/Modal";
import ErrorState from "../../components/common/ErrorState";
import { Users, Plus, Eye, CheckCircle2, AlertCircle, Trash2, Ban, Crown } from "lucide-react";
import "./AdminPortal.css";
import "./TeamsManager.css";

export default function TeamsManager() {
  const [teams, setTeams] = useState([]);
  // Merged page: one catalog with status tabs (replaces the separate Team Approvals page).
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [departments, setDepartments] = useState([]);
  const [sports, setSports] = useState([]);
  const [tournaments, setTournaments] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Tournament and Event Filters
  const [scope, setScope] = useState("Intramural");
  const [sportFilter, setSportFilter] = useState("ALL");
  const [selectedTournamentFilter, setSelectedTournamentFilter] = useState("ALL");
  const [selectedEventFilter, setSelectedEventFilter] = useState("ALL");

  // Rejection Modal
  const [rejectingTeamId, setRejectingTeamId] = useState(null);
  const [rejectionReasonText, setRejectionReasonText] = useState("");

  // Roster Modal
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [teamRoster, setTeamRoster] = useState([]);
  const [rosterModalOpen, setRosterModalOpen] = useState(false);
  const [settingCaptain, setSettingCaptain] = useState(false);
  const [selectedCaptainId, setSelectedCaptainId] = useState("");
  const [captainFeedback, setCaptainFeedback] = useState(null);

  // Register Team Modal
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);
  const [formSuccess, setFormSuccess] = useState(null);

  // Filter State
  const [selectedDeptFilter, setSelectedDeptFilter] = useState("ALL");

  const initialFormState = {
    name: "",
    department: "",
    sport_id: "",
    tournament_id: "",
    event_id: "",
    team_type: "Inter-Department",
    coachName: "",
    jerseyColor: "",
    status: "Pending"
  };
  const [formData, setFormData] = useState(initialFormState);

  const loadTeams = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      teamsApi.getTeams ? teamsApi.getTeams() : Promise.resolve([]),
      sportsApi.getDepartments ? sportsApi.getDepartments() : Promise.resolve([]),
      sportsApi.getSports ? sportsApi.getSports() : Promise.resolve([]),
      tournamentsApi.getTournaments ? tournamentsApi.getTournaments().catch(() => []) : Promise.resolve([]),
      eventsApi.getEvents ? eventsApi.getEvents().catch(() => []) : Promise.resolve([])
    ])
      .then(([teamsData, deptsData, sportsData, toursData, eventsData]) => {
        setTeams(Array.isArray(teamsData) ? teamsData : []);
        setDepartments(Array.isArray(deptsData) ? deptsData : []);
        setSports(Array.isArray(sportsData) ? sportsData : []);
        setTournaments(Array.isArray(toursData) ? toursData : []);
        setEvents(Array.isArray(eventsData) ? eventsData : []);

        if (Array.isArray(deptsData) && deptsData.length > 0 && !formData.department) {
          setFormData(prev => ({
            ...prev,
            department: deptsData[0].code || "CSE",
            sport_id: sportsData[0]?.sport_id || "",
            tournament_id: toursData[0]?.id || toursData[0]?.tournament_id || ""
          }));
        }
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setError(err.message || "Failed to load teams");
        setLoading(false);
      });
  };

  useEffect(() => {
    loadTeams();
  }, []);

  const handleDeleteTeam = async (teamId) => {
    if (!window.confirm("Delete this team? Teams that already have fixtures are disqualified instead, to keep match history.")) return;
    try {
      const res = await teamsApi.deleteTeam(teamId);
      if (res?.softDeleted) alert(res.message);
      loadTeams();
      window.dispatchEvent(new CustomEvent("nec-data-updated"));
    } catch (err) {
      alert("Failed to delete team: " + err.message);
    }
  };

  const handleOpenRegisterModal = () => {
    setFormError(null);
    setFormSuccess(null);
    setFormData({
      ...initialFormState,
      department: departments[0]?.code || "CSE",
      tournament_id: selectedTournamentFilter === "ALL" ? "" : selectedTournamentFilter,
      event_id: selectedEventFilter === "ALL" ? "" : selectedEventFilter,
      sport_id: eventById.get(selectedEventFilter)?.sport_id || eventById.get(selectedEventFilter)?.sportId || ""
    });
    setIsRegisterModalOpen(true);
  };

  const handleInputChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (formError) setFormError(null);
  };

  const handleSubmitTeam = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setFormError("Team name is required.");
      return;
    }

    const event = events.find(item => String(item.event_id || item.id) === String(formData.event_id));
    if (!event || String(event.tournament_id || event.tournamentId) !== String(formData.tournament_id)) {
      setFormError("Select a tournament and one of its events.");
      return;
    }

    setSubmitting(true);
    setFormError(null);

    try {
      await teamsApi.registerTeam({
        name: formData.name.trim(),
        department: formData.department || "CSE",
        deptCode: formData.department || "CSE",
        sport_id: event.sport_id || event.sportId,
        tournament_id: formData.tournament_id ? Number(formData.tournament_id) : null,
        event_id: formData.event_id ? Number(formData.event_id) : null,
        team_type: formData.team_type || "Inter-Department",
        coach_name: formData.coachName.trim() || null,
        jersey_color: formData.jerseyColor.trim() || null,
        status: formData.status || "Pending"
      });

      setFormSuccess("Team registered successfully.");
      setTimeout(() => {
        setIsRegisterModalOpen(false);
        setFormSuccess(null);
        loadTeams();
      }, 750);
    } catch (err) {
      console.error(err);
      setFormError(err.message || "Failed to register team.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewRoster = (team) => {
    setSelectedTeam(team);
    setCaptainFeedback(null);
    setSelectedCaptainId("");
    playersApi.getPlayersByTeam(team.team_id || team.id).then(players => {
      setTeamRoster(players);
      const currentCap = players.find(p => p.role === "Captain");
      if (currentCap) {
        setSelectedCaptainId(String(currentCap.student_id || currentCap.studentId || currentCap.member_id));
      }
      setRosterModalOpen(true);
    }).catch(err => {
      console.error(err);
      alert("Failed to load roster: " + err.message);
    });
  };

  const handleSetCaptain = async (studentIdToSet = null) => {
    if (!selectedTeam) return;
    const teamId = selectedTeam.team_id || selectedTeam.id;
    const targetStudentId = studentIdToSet !== null 
      ? studentIdToSet 
      : (selectedCaptainId === "" || selectedCaptainId === "UNASSIGN" ? null : selectedCaptainId);

    try {
      setSettingCaptain(true);
      setCaptainFeedback(null);
      const res = await teamsApi.setTeamCaptain(teamId, targetStudentId);
      
      const updatedRoster = await playersApi.getPlayersByTeam(teamId);
      setTeamRoster(updatedRoster);

      // Refresh the team catalog
      loadTeams();

      const newCaptain = updatedRoster.find(p => p.role === "Captain");
      if (newCaptain) {
        setSelectedCaptainId(String(newCaptain.student_id || newCaptain.studentId || newCaptain.member_id));
        setCaptainFeedback({
          type: "success",
          message: res.message || `${newCaptain.name || newCaptain.student_name} is now designated as Captain.`
        });
      } else {
        setSelectedCaptainId("");
        setCaptainFeedback({
          type: "info",
          message: res.message || "Team captain has been unassigned."
        });
      }
    } catch (err) {
      console.error(err);
      setCaptainFeedback({
        type: "error",
        message: err.message || "Failed to update captain."
      });
    } finally {
      setSettingCaptain(false);
    }
  };

  const [approvalNotice, setApprovalNotice] = useState("");

  const handleUpdateStatus = (teamId, status, rejectionReason = null) => {
    setApprovalNotice("");
    teamsApi.updateTeamStatus(teamId, status, rejectionReason).then(result => {
      if (status === "Approved") {
        const delivery = result?.delivery;
        if (result?.alreadyApproved) setApprovalNotice("This team was already approved.");
        else if (delivery?.reason === "EMAIL_NOT_CONFIGURED") setApprovalNotice("Team approved. Configure SMTP to send approval emails.");
        else if (delivery && !delivery.success) setApprovalNotice("Team approved. Email delivery was incomplete.");
        else setApprovalNotice(delivery?.sentCount ? `Team approved. Email sent to ${delivery.sentCount} students.` : "Team approved. No email recipients were available.");
      }
      loadTeams();
      setRejectingTeamId(null);
      setRejectionReasonText("");
      window.dispatchEvent(new CustomEvent("nec-data-updated"));
    }).catch(err => {
      alert("Failed to update status: " + err.message);
    });
  };

  const scopedTournaments = tournaments.filter(tournament =>
    formatScope(tournament.scope || tournament.tournament_scope) === formatScope(scope));
  const tournamentById = new Map(scopedTournaments.map(tournament =>
    [String(tournament.tournament_id || tournament.id), tournament]));
  const availableEvents = events.filter(event => String(event.tournament_id || event.tournamentId) === selectedTournamentFilter);
  const eventById = new Map(events.map(event => [String(event.event_id || event.id), event]));
  const filteredRequests = teams.filter(team =>
    tournamentById.has(String(team.tournamentId || team.tournament_id)) &&
    (selectedTournamentFilter === "ALL" || String(team.tournamentId || team.tournament_id) === selectedTournamentFilter) &&
    (selectedEventFilter === "ALL" || String(team.eventId || team.event_id) === selectedEventFilter) &&
    (sportFilter === "ALL" || String(team.sportId || team.sport_id) === sportFilter) &&
    (selectedDeptFilter === "ALL" || (team.deptCode || "").toUpperCase() === selectedDeptFilter.toUpperCase())
  );
  const displayedTeams = filteredRequests.filter(team => statusFilter === "ALL" || team.status === statusFilter);

  function clearFilters() {
    setSelectedTournamentFilter("ALL");
    setSelectedEventFilter("ALL");
    setSportFilter("ALL");
    setSelectedDeptFilter("ALL");
  }

  const columns = [
    {
      key: "name",
      label: "Team",
      render: (name, row) => (
        <div className="nec-team-request-context">
          <strong>{name || row.team_name}</strong>
          <small>{row.deptCode || row.deptName || "College Team"}</small>
          {row.rejectionReason && <small>Reason: {row.rejectionReason}</small>}
        </div>
      )
    },
    {
      key: "tournamentName",
      label: "Tournament and event",
      render: (name, row) => (
        <div className="nec-team-request-context">
          <strong>{name || tournamentById.get(String(row.tournamentId || row.tournament_id))?.name}</strong>
          <small>Event: {row.eventName || eventById.get(String(row.eventId || row.event_id))?.name || "Unassigned"}</small>
        </div>
      )
    },
    { key: "sportName", label: "Sport", render: name => name || "Unassigned" },
    {
      key: "captainName",
      label: "Leadership",
      render: (val, row) => (
        <div>
          <strong style={{ fontSize: "0.875rem" }}>{val || "Unassigned"}</strong>
          {row.coach_name && (
            <div style={{ fontSize: "0.75rem", color: "var(--nec-text-muted)" }}>
              Coach: {row.coach_name}
            </div>
          )}
        </div>
      )
    },
    {
      key: "status",
      label: "Status",
      width: "120px",
      render: (val) => (
        <Badge status={val === "Approved" ? "success" : val === "Disqualified" || val === "Rejected" ? "danger" : "warning"}>
          {val === "Approved" ? "Approved" : val === "Disqualified" ? "Disqualified" : val === "Rejected" ? "Rejected" : "Pending"}
        </Badge>
      )
    },
    {
      key: "memberCount",
      label: "Team Size",
      width: "145px",
      render: (val, row) => {
        const count = Number(val ?? row.memberCount ?? 0);
        const minReq = row.minTeamSize || 1;
        const belowMin = count < minReq;
        return (
          <div
            style={{ cursor: "pointer" }}
            onClick={() => handleViewRoster(row)}
            title="Click to view team roster"
          >
            {count === 0 ? (
              <span style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "3px 8px",
                borderRadius: "12px",
                fontSize: "0.78rem",
                fontWeight: 700,
                background: "#fee2e2",
                color: "#dc2626",
                border: "1px solid #fecaca"
              }}>
                <AlertCircle size={12} /> 0 Players
              </span>
            ) : belowMin ? (
              <span style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "3px 8px",
                borderRadius: "12px",
                fontSize: "0.78rem",
                fontWeight: 700,
                background: "#fef3c7",
                color: "#d97706",
                border: "1px solid #fde68a"
              }}>
                <Users size={12} /> {count} / {minReq} Min
              </span>
            ) : (
              <span style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "4px 10px",
                borderRadius: "12px",
                fontSize: "0.825rem",
                fontWeight: 700,
                background: "rgba(30, 58, 138, 0.08)",
                color: "var(--nec-navy, #1e3a8a)",
                border: "1px solid rgba(30, 58, 138, 0.15)"
              }}>
                <Users size={13} />
                {count} {count === 1 ? "Player" : "Players"}
              </span>
            )}
          </div>
        );
      }
    },
    {
      key: "actions",
      label: "Actions",
      width: "220px",
      sortable: false,
      render: (_, row) => {
        const count = Number(row.memberCount ?? 0);
        const minReq = row.minTeamSize || 1;
        const canApprove = count >= minReq && count > 0;
        return (
          <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
            {row.status !== "Approved" && (
              <Button
                variant="outline"
                size="sm"
                icon={CheckCircle2}
                aria-label="Approve team"
                title={
                  count === 0
                    ? "Cannot approve: 0 players registered"
                    : count < minReq
                    ? `Cannot approve: only ${count} of min ${minReq} players registered`
                    : "Approve team registration"
                }
                disabled={!canApprove}
                onClick={() => handleUpdateStatus(row.team_id || row.id, "Approved")}
              >
                Approve
              </Button>
            )}
            {row.status !== "Rejected" && row.status !== "Disqualified" && (
              <Button
                variant="ghost"
                size="sm"
                icon={Ban}
                onClick={() => {
                  setRejectingTeamId(row.team_id || row.id);
                  setRejectionReasonText("");
                }}
                aria-label="Reject team"
                title="Reject team"
              >
                Reject
              </Button>
            )}
            <Button variant="ghost" size="sm" icon={Eye} onClick={() => handleViewRoster(row)}>
              Roster
            </Button>
            <Button
              variant="danger"
              size="sm"
              icon={Trash2}
              onClick={() => handleDeleteTeam(row.team_id || row.id)}
              title="Delete Team"
            >
              Delete
            </Button>
          </div>
        );
      }
    }
  ];

  // ── Coordinator Helpers & Columns ──
  return (
    <div className="nec-portal-page">
      {approvalNotice && <p className="nec-admin-notice" role="status">{approvalNotice}</p>}
      <div className="nec-page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h1 className="nec-page-title" style={{ fontSize: "1.75rem" }}>Team Approvals &amp; Catalog</h1>
        </div>
        <Button variant="primary" icon={Plus} onClick={handleOpenRegisterModal}>Register Team</Button>
      </div>

      <div role="group" aria-label="Competition scope" className="nec-team-request-tabs">
        {["Intramural", "Inter-Collegiate"].map(value => (
          <Button key={value} aria-pressed={scope === value} variant={scope === value ? "primary" : "outline"}
            onClick={() => { setScope(value); clearFilters(); setStatusFilter("ALL"); }}>
            {formatScope(value)}
          </Button>
        ))}
      </div>

      <div className="nec-team-request-filters" aria-label="Filter team registrations">
        <label>Tournament
          <select className="nec-form-input" value={selectedTournamentFilter}
            onChange={event => { setSelectedTournamentFilter(event.target.value); setSelectedEventFilter("ALL"); }}>
            <option value="ALL">All tournaments</option>
            {scopedTournaments.map(tournament => <option key={tournament.tournament_id || tournament.id} value={tournament.tournament_id || tournament.id}>{tournament.name}</option>)}
          </select>
        </label>
        {selectedTournamentFilter !== "ALL" && (
          <label>Event
            <select className="nec-form-input" value={selectedEventFilter} onChange={event => setSelectedEventFilter(event.target.value)}>
              <option value="ALL">All events in this tournament</option>
              {availableEvents.map(event => <option key={event.event_id || event.id} value={event.event_id || event.id}>{event.name || event.title}</option>)}
            </select>
          </label>
        )}
        <label>Sport
          <select className="nec-form-input" value={sportFilter} onChange={event => setSportFilter(event.target.value)}>
            <option value="ALL">All sports</option>
            {sports.map(sport => <option key={sport.sport_id || sport.id} value={sport.sport_id || sport.id}>{sport.name}</option>)}
          </select>
        </label>
        <label>Department
          <select className="nec-form-input" value={selectedDeptFilter} onChange={event => setSelectedDeptFilter(event.target.value)}>
            <option value="ALL">All departments</option>
            {departments.map(department => <option key={department.id || department.code} value={department.code}>{department.name}</option>)}
          </select>
        </label>
        {[selectedTournamentFilter, selectedEventFilter, sportFilter, selectedDeptFilter].some(value => value !== "ALL") &&
          <Button size="sm" variant="ghost" onClick={clearFilters}>Clear filters</Button>}
      </div>

      <div role="group" aria-label="Registration status" className="nec-team-request-tabs">
        {["ALL", "Pending", "Approved", "Rejected", "Disqualified"].map(value => (
          <Button key={value} variant={statusFilter === value ? "primary" : "outline"} size="sm"
            aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>
            {value === "ALL" ? "All" : value} ({value === "ALL" ? filteredRequests.length : filteredRequests.filter(team => team.status === value).length})
          </Button>
        ))}
      </div>

      {error ? <ErrorState onRetry={loadTeams} /> : (
        <Table columns={columns} data={displayedTeams} loading={loading}
          searchPlaceholder="Search by team, tournament, event, or sport"
          emptyMessage="No team registrations match these filters." />
      )}

      {/* ── Register Team Modal ── */}
      <Modal
        isOpen={isRegisterModalOpen}
        onClose={() => setIsRegisterModalOpen(false)}
        title="Register New Sports Team"
      >
        <form onSubmit={handleSubmitTeam} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {formError && (
            <div style={{
              background: "var(--nec-danger-bg, #fef2f2)",
              color: "var(--nec-danger, #ef4444)",
              padding: "10px 14px",
              borderRadius: "6px",
              fontSize: "0.85rem",
              display: "flex",
              alignItems: "center",
              gap: "8px"
            }}>
              <AlertCircle size={16} />
              <span>{formError}</span>
            </div>
          )}

          {formSuccess && (
            <div style={{
              background: "#ecfdf5",
              color: "#10b981",
              padding: "10px 14px",
              borderRadius: "6px",
              fontSize: "0.85rem",
              display: "flex",
              alignItems: "center",
              gap: "8px"
            }}>
              <CheckCircle2 size={16} />
              <span>{formSuccess}</span>
            </div>
          )}

          <div>
            <label style={{ display: "block", fontSize: "0.825rem", fontWeight: "600", marginBottom: "4px" }}>
              Team Name *
            </label>
            <input
              type="text"
              required
              className="nec-form-control"
              placeholder="e.g. CS Warriors / ECE Hawks"
              value={formData.name}
              onChange={(e) => handleInputChange("name", e.target.value)}
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.825rem", fontWeight: "600", marginBottom: "4px" }}>
                Tournament *
              </label>
              <select
                className="nec-form-control"
                required
                value={formData.tournament_id}
                onChange={event => setFormData(previous => ({ ...previous, tournament_id: event.target.value, event_id: "", sport_id: "" }))}
              >
                <option value="">Select a tournament</option>
                {scopedTournaments.map(t => (
                  <option key={t.id || t.tournament_id} value={t.id || t.tournament_id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.825rem", fontWeight: "600", marginBottom: "4px" }}>
                Event *
              </label>
              <select
                className="nec-form-control"
                required
                disabled={!formData.tournament_id}
                value={formData.event_id}
                onChange={(e) => {
                  const evId = e.target.value;
                  handleInputChange("event_id", evId);
                  if (evId) {
                    const ev = events.find(x => String(x.event_id || x.id) === String(evId));
                    handleInputChange("sport_id", ev?.sport_id || ev?.sportId || "");
                  }
                }}
              >
                <option value="">Select an event</option>
                {events
                  .filter(ev => String(ev.tournament_id || ev.tournamentId) === String(formData.tournament_id))
                  .map(ev => (
                    <option key={ev.event_id || ev.id} value={ev.event_id || ev.id}>
                      {ev.name || ev.title} ({ev.sport_name || ev.sport || "Sport"})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.825rem", fontWeight: "600", marginBottom: "4px" }}>
                Department *
              </label>
              <select
                className="nec-form-control"
                value={formData.department}
                onChange={(e) => handleInputChange("department", e.target.value)}
              >
                {departments.map(d => (
                  <option key={d.id || d.code} value={d.code}>
                    {d.code} - {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.825rem", fontWeight: "600", marginBottom: "4px" }}>
                Sport Discipline *
              </label>
              <select
                className="nec-form-control"
                value={formData.sport_id}
                disabled
              >
                <option value="">Select an event first</option>
                {sports.map(s => (
                  <option key={s.sport_id} value={s.sport_id}>
                    {s.name} ({s.category || "Outdoor"})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.825rem", fontWeight: "600", marginBottom: "4px" }}>
                Staff Coach / In-Charge
              </label>
              <input
                type="text"
                className="nec-form-control"
                placeholder="e.g. Prof. R. Ramanathan"
                value={formData.coachName}
                onChange={(e) => handleInputChange("coachName", e.target.value)}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.825rem", fontWeight: "600", marginBottom: "4px" }}>
                Jersey Color
              </label>
              <input
                type="text"
                className="nec-form-control"
                placeholder="e.g. Navy Blue / Gold"
                value={formData.jerseyColor}
                onChange={(e) => handleInputChange("jerseyColor", e.target.value)}
              />
            </div>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.825rem", fontWeight: "600", marginBottom: "4px" }}>
              Initial Status
            </label>
            <select
              className="nec-form-control"
              value={formData.status}
              onChange={(e) => handleInputChange("status", e.target.value)}
            >
              <option value="Approved">Approved (Active immediately)</option>
              <option value="Pending">Pending (Requires review)</option>
            </select>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "12px" }}>
            <Button variant="outline" type="button" onClick={() => setIsRegisterModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={submitting}>
              {submitting ? "Registering…" : "Create Team"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ── View Roster Modal ── */}
      <Modal
        isOpen={rosterModalOpen}
        onClose={() => {
          setRosterModalOpen(false);
          setCaptainFeedback(null);
        }}
        title={`Roster Details: ${selectedTeam?.name || ""}`}
        size="lg"
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* Header Info */}
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px",
            paddingBottom: "12px",
            borderBottom: "1px solid var(--nec-border, #e2e8f0)"
          }}>
            <div style={{ fontSize: "0.875rem", color: "var(--nec-text-muted)" }}>
              Department: <strong style={{ color: "var(--nec-text-main, #0f172a)" }}>{selectedTeam?.deptCode || selectedTeam?.deptName}</strong>
              <span style={{ margin: "0 8px" }}>•</span>
              Sport: <strong style={{ color: "var(--nec-text-main, #0f172a)" }}>{selectedTeam?.sportName}</strong>
              {selectedTeam?.coach_name && (
                <>
                  <span style={{ margin: "0 8px" }}>•</span>
                  Coach: <strong style={{ color: "var(--nec-text-main, #0f172a)" }}>{selectedTeam.coach_name}</strong>
                </>
              )}
            </div>
            <div style={{
              fontSize: "0.82rem",
              background: "var(--nec-surface-raised, #f1f5f9)",
              padding: "4px 10px",
              borderRadius: "6px",
              fontWeight: 600,
              color: "var(--nec-text-muted)"
            }}>
              Squad Size: {teamRoster.length} Players
            </div>
          </div>

          {/* Captain Selection / Quick Changer Banner */}
          <div style={{
            background: "linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(251, 191, 36, 0.04) 100%)",
            border: "1px solid rgba(245, 158, 11, 0.25)",
            borderRadius: "10px",
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            gap: "10px"
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{
                  width: "32px",
                  height: "32px",
                  borderRadius: "8px",
                  background: "#fef3c7",
                  color: "#d97706",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0
                }}>
                  <Crown size={18} />
                </div>
                <div>
                  <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#92400e" }}>
                    Select Team Captain
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "#b45309" }}>
                    {(() => {
                      const currentCap = teamRoster.find(p => p.role === "Captain");
                      return currentCap
                        ? `Current Captain: ${currentCap.name || currentCap.student_name} (${currentCap.rollNo || currentCap.register_number || currentCap.studentId})`
                        : "No captain currently assigned to this team.";
                    })()}
                  </div>
                </div>
              </div>

              {/* Action Dropdown & Button */}
              {teamRoster.length > 0 && (
                <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                  <select
                    className="nec-form-input"
                    value={selectedCaptainId}
                    onChange={(e) => setSelectedCaptainId(e.target.value)}
                    style={{
                      padding: "6px 12px",
                      fontSize: "0.85rem",
                      minWidth: "220px",
                      borderColor: "rgba(245, 158, 11, 0.4)",
                      borderRadius: "6px",
                      background: "#ffffff"
                    }}
                    disabled={settingCaptain}
                  >
                    <option value="">-- Choose player from roster --</option>
                    {teamRoster.map(p => {
                      const pid = String(p.student_id || p.studentId || p.member_id);
                      const isCap = p.role === "Captain";
                      return (
                        <option key={pid} value={pid}>
                          {p.name || p.student_name} ({p.rollNo || p.register_number}) {isCap ? "👑 (Current Captain)" : ""}
                        </option>
                      );
                    })}
                    {teamRoster.some(p => p.role === "Captain") && (
                      <option value="UNASSIGN">❌ Unassign / Remove Captain</option>
                    )}
                  </select>

                  <Button
                    variant="primary"
                    size="sm"
                    icon={Crown}
                    disabled={
                      settingCaptain ||
                      !selectedCaptainId ||
                      (selectedCaptainId !== "UNASSIGN" && teamRoster.find(p => String(p.student_id || p.studentId || p.member_id) === selectedCaptainId)?.role === "Captain")
                    }
                    onClick={() => handleSetCaptain(null)}
                    style={{
                      background: "#d97706",
                      borderColor: "#b45309",
                      color: "#ffffff"
                    }}
                  >
                    {settingCaptain ? "Updating…" : selectedCaptainId === "UNASSIGN" ? "Remove Captain" : "Set as Captain"}
                  </Button>
                </div>
              )}
            </div>

            {/* Feedback message */}
            {captainFeedback && (
              <div style={{
                padding: "8px 12px",
                borderRadius: "6px",
                fontSize: "0.825rem",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                background: captainFeedback.type === "success" ? "#ecfdf5" : captainFeedback.type === "error" ? "#fef2f2" : "#eff6ff",
                color: captainFeedback.type === "success" ? "#065f46" : captainFeedback.type === "error" ? "#991b1b" : "#1e40af",
                border: `1px solid ${captainFeedback.type === "success" ? "#a7f3d0" : captainFeedback.type === "error" ? "#fecaca" : "#bfdbfe"}`
              }}>
                {captainFeedback.type === "success" ? <CheckCircle2 size={15} /> : captainFeedback.type === "error" ? <AlertCircle size={15} /> : <Crown size={15} />}
                <span>{captainFeedback.message}</span>
              </div>
            )}
          </div>

          {/* Roster Table */}
          {teamRoster.length === 0 ? (
            <div style={{ textAlign: "center", padding: "30px 20px", color: "var(--nec-text-muted)" }}>
              <p>No players added to this team roster yet.</p>
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="nec-table" style={{ width: "100%" }}>
                <thead>
                  <tr>
                    <th>Roll / Student ID</th>
                    <th>Student Name</th>
                    <th>Role / Position</th>
                    <th>Jersey #</th>
                    <th style={{ textAlign: "right" }}>Captain Action</th>
                  </tr>
                </thead>
                <tbody>
                  {teamRoster.map(p => {
                    const isCaptain = p.role === "Captain";
                    const pStudentId = p.student_id || p.studentId || p.member_id;
                    return (
                      <tr
                        key={p.id || p.member_id || pStudentId}
                        style={{
                          background: isCaptain ? "rgba(245, 158, 11, 0.08)" : undefined,
                          transition: "background 0.2s ease"
                        }}
                      >
                        <td>
                          <span style={{ fontFamily: "monospace", fontWeight: 600 }}>
                            {p.rollNo || p.register_number || p.studentId}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            <strong>{p.name || p.student_name}</strong>
                            {isCaptain && (
                              <span style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "3px",
                                background: "#fef3c7",
                                color: "#b45309",
                                border: "1px solid #fde68a",
                                padding: "2px 7px",
                                borderRadius: "12px",
                                fontSize: "0.72rem",
                                fontWeight: 700
                              }}>
                                <Crown size={11} /> Captain
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span style={{
                            display: "inline-block",
                            padding: "2px 8px",
                            borderRadius: "4px",
                            fontSize: "0.78rem",
                            background: isCaptain ? "#fef3c7" : "var(--nec-surface-raised, #f1f5f9)",
                            color: isCaptain ? "#92400e" : "var(--nec-text-main, #334155)",
                            fontWeight: isCaptain ? 700 : 500
                          }}>
                            {p.role || "Player"}
                          </span>
                        </td>
                        <td>
                          {p.jersey_number || p.jerseyNo ? (
                            <span style={{ fontWeight: 600 }}>#{p.jersey_number || p.jerseyNo}</span>
                          ) : (
                            <span style={{ color: "var(--nec-text-muted)" }}>—</span>
                          )}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          {isCaptain ? (
                            <span style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                              fontSize: "0.8rem",
                              fontWeight: 700,
                              color: "#b45309",
                              padding: "4px 8px"
                            }}>
                              <Crown size={13} /> Active Captain
                            </span>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              icon={Crown}
                              disabled={settingCaptain}
                              onClick={() => handleSetCaptain(pStudentId)}
                              title={`Designate ${p.name || p.student_name} as Captain`}
                              style={{
                                borderColor: "#f59e0b",
                                color: "#d97706",
                                fontSize: "0.78rem",
                                padding: "4px 10px"
                              }}
                            >
                              Make Captain
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Modal>

      {/* ── Reject Team Modal ── */}
      <Modal
        isOpen={Boolean(rejectingTeamId)}
        onClose={() => {
          setRejectingTeamId(null);
          setRejectionReasonText("");
        }}
        title="Reject Team Registration"
        size="sm"
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <p style={{ fontSize: "0.85rem", color: "var(--nec-text-muted)", margin: 0 }}>
            Specify the operational reason for rejecting this team registration:
          </p>
          <div className="nec-form-group">
            <label className="nec-form-label">Rejection Reason *</label>
            <textarea
              className="nec-table-search-input"
              style={{ width: "100%", minHeight: "80px", resize: "vertical", boxSizing: "border-box" }}
              placeholder="e.g. Incomplete roster, ineligible department students, or medical clearance missing..."
              value={rejectionReasonText}
              onChange={(e) => setRejectionReasonText(e.target.value)}
              required
            />
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
            <Button variant="outline" type="button" onClick={() => setRejectingTeamId(null)}>Cancel</Button>
            <Button
              variant="danger"
              type="button"
              disabled={!rejectionReasonText.trim()}
              onClick={() => handleUpdateStatus(rejectingTeamId, "Rejected", rejectionReasonText.trim())}
            >
              Confirm Rejection
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
