import CompetitionWorkspace from "./pages/admin/CompetitionWorkspace";
import React, { useState, useEffect } from "react";
import { AuthProvider, useAuth, ROLES } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import AppShell from "./components/layout/AppShell";
import ProtectedRoute from "./components/common/ProtectedRoute";
import ErrorBoundary from "./components/common/ErrorBoundary";
import SessionTimeoutBanner from "./components/security/SessionTimeoutBanner";
import TranslationLoadingBar from "./components/security/TranslationLoadingBar";

// Settings Page
import SettingsPage from "./pages/settings/SettingsPage";

// Public Pages
import PublicHome from "./pages/public/PublicHome";
import PublicTournaments from "./pages/public/PublicTournaments";
import PublicLiveScores from "./pages/public/PublicLiveScores";
import PublicFixtures from "./pages/public/PublicFixtures";
import PublicLeaderboard from "./pages/public/PublicLeaderboard";
import PublicGallery from "./pages/public/PublicGallery";
import PublicAnnouncements from "./pages/public/PublicAnnouncements";

// Admin / Sports Administrator Pages
import AdminDashboard from "./pages/admin/AdminDashboard";
import SportsCatalog from "./pages/admin/SportsCatalog";
import TournamentsManager from "./pages/admin/TournamentsManager";
import CompetitionLevelsManager from "./pages/admin/CompetitionLevelsManager";
import EventsManager from "./pages/admin/EventsManager";
import TeamsManager from "./pages/admin/TeamsManager";
import MatchesManager from "./pages/admin/MatchesManager";
import ReportsManager from "./pages/admin/ReportsManager";
import AnnouncementsManager from "./pages/admin/AnnouncementsManager";
import AuditLog from "./pages/admin/AuditLog";
import StudentManager from "./pages/admin/StudentManager";
import AppointmentsManager from "./pages/admin/AppointmentsManager";
import GalleryManager from "./pages/admin/GalleryManager";
import ODManager from "./pages/admin/ODManager";

import ScoreEntry from "./pages/coordinator/ScoreEntry";
import ScoreSheet from "./pages/coordinator/ScoreSheet";

import PlayerNotifications from "./pages/player/PlayerNotifications";

import TeamProfile from "./pages/shared/TeamProfile";
import CollegeTeamBuilder from "./pages/admin/CollegeTeamBuilder";

// Auth Pages
import LoginPage from "./pages/auth/LoginPage";

const ADMIN_LOGIN_PATH = "/admin/login";
const isAdminLoginPath = () => window.location.pathname.replace(/\/$/, "") === ADMIN_LOGIN_PATH
  || (window.location.pathname.replace(/\/$/, "") === "/admin" && window.location.hash === "#/login");

function MainApp() {
  const { currentUser } = useAuth();
  const getDefaultNav = (role) => role === ROLES.ADMIN ? "admin_dash" : "public_home";

  const [activeNav, setActiveNavState] = useState(() => {
    if (isAdminLoginPath()) return "login";
    try {
      const savedNav = sessionStorage.getItem("nec_sports_active_nav");
      if (currentUser?.role === ROLES.ADMIN && savedNav && !["login", "public_od_list"].includes(savedNav)) return savedNav;
    } catch { }
    return getDefaultNav(currentUser?.role);
  });

  const setActiveNav = (nav) => {
    if (nav === "login" && window.location.pathname !== ADMIN_LOGIN_PATH) {
      window.history.pushState(null, "", ADMIN_LOGIN_PATH);
    } else if (nav !== "login" && isAdminLoginPath()) {
      window.history.replaceState(null, "", "/");
    }
    setActiveNavState(nav);
    try {
      sessionStorage.setItem("nec_sports_active_nav", nav);
    } catch { }
  };

  useEffect(() => {
    if (isAdminLoginPath() && window.location.pathname !== ADMIN_LOGIN_PATH) {
      window.history.replaceState(null, "", ADMIN_LOGIN_PATH);
    }

    const handleHistory = () => setActiveNavState(isAdminLoginPath() ? "login" : "public_home");
    window.addEventListener("popstate", handleHistory);
    return () => window.removeEventListener("popstate", handleHistory);
  }, []);

  useEffect(() => {
    const isPublicPage = activeNav.startsWith("public_") || activeNav.startsWith("team_");
    if (isPublicPage || activeNav === "login") return;

    if (currentUser?.role !== ROLES.ADMIN) {
      setActiveNav("public_home");
      return;
    }

    if (["coord_score_entry", "coord_score_sheet"].includes(activeNav)) {
      setActiveNav(activeNav.replace("coord_", "admin_"));
      return;
    }

    const isAdminPage = activeNav.startsWith("admin_")
      || ["college_teams", "event_competitions", "notifications", "settings"].includes(activeNav);
    if (!isAdminPage) setActiveNav("admin_dash");
  }, [currentUser?.role, activeNav]);

  const renderContent = () => {
    const defaultNav = getDefaultNav(currentUser?.role);
    const redirectNav = () => setActiveNav(defaultNav);

    if (activeNav === "login") {
      return (
        <LoginPage
          onLoginSuccess={(userObj) => {
            const role = userObj?.role || currentUser?.role;
            setActiveNav(getDefaultNav(role));
          }}
          onNavigate={(nav) => setActiveNav(nav)}
        />
      );
    }

    switch (activeNav) {
      // Public Portal Routes (Open Access)
      case "public_home":
        return <PublicHome onNavigate={(nav) => setActiveNav(nav)} />;
      case "public_tournaments":
        return <PublicTournaments onNavigate={(nav) => setActiveNav(nav)} />;
      case "public_live":
        return <PublicLiveScores onNavigate={(nav) => setActiveNav(nav)} />;
      case "public_fixtures":
        return <PublicFixtures onNavigate={(nav) => setActiveNav(nav)} />;
      case "public_leaderboard":
        return <PublicLeaderboard onNavigate={(nav) => setActiveNav(nav)} />;
      case "public_gallery":
        return <PublicGallery onNavigate={(nav) => setActiveNav(nav)} />;
      case "public_announcements":
        return <PublicAnnouncements onNavigate={(nav) => setActiveNav(nav)} />;

      // Protected Admin / Director of Physical Education Routes
      case "admin_college_teams":
      case "admin_college_team_builder":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <CollegeTeamBuilder />
          </ProtectedRoute>
        );
      case "admin_dash":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <AdminDashboard onNavigate={(nav) => setActiveNav(nav)} />
          </ProtectedRoute>
        );
      case "admin_sports":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <SportsCatalog />
          </ProtectedRoute>
        );
      case "admin_tournaments":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <TournamentsManager />
          </ProtectedRoute>
        );
      case "admin_competition_levels":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <CompetitionLevelsManager />
          </ProtectedRoute>
        );
      case "admin_events":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <EventsManager />
          </ProtectedRoute>
        );
      case "admin_teams":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <TeamsManager />
          </ProtectedRoute>
        );

      case "admin_levels":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav} routeId="admin_levels">
            <CompetitionLevelsManager />
          </ProtectedRoute>
        );

      case "admin_students":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav} routeId="admin_students">
            <StudentManager />
          </ProtectedRoute>
        );

      case "admin_staff":
      case "admin_appointments":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav} routeId="admin_appointments">
            <AppointmentsManager />
          </ProtectedRoute>
        );
      case "admin_depts":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav} routeId="admin_teams">
            <TeamsManager />
          </ProtectedRoute>
        );
      case "admin_matches":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav} routeId="admin_matches">
            <MatchesManager />
          </ProtectedRoute>
        );
      case "admin_venues":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav} routeId="admin_matches">
            <MatchesManager />
          </ProtectedRoute>
        );
      case "admin_announcements":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <AnnouncementsManager />
          </ProtectedRoute>
        );
      case "admin_gallery":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <GalleryManager />
          </ProtectedRoute>
        );
      case "admin_reports":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <ReportsManager />
          </ProtectedRoute>
        );
      case "admin_od":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav} routeId="admin_od">
            <ODManager />
          </ProtectedRoute>
        );

      case "event_competitions":
        return <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}><CompetitionWorkspace /></ProtectedRoute>;
      case "college_teams":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <CollegeTeamBuilder />
          </ProtectedRoute>
        );

      case "admin_score_entry":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <ScoreEntry onNavigate={(nav) => setActiveNav(nav)} />
          </ProtectedRoute>
        );
      case "admin_score_sheet":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <ScoreSheet onNavigate={(nav) => setActiveNav(nav)} />
          </ProtectedRoute>
        );
      case "notifications":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <PlayerNotifications />
          </ProtectedRoute>
        );

      case "admin_audit":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav} routeId="admin_audit">
            <AuditLog />
          </ProtectedRoute>
        );

      case "settings":
        return (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]} onRedirectPublic={redirectNav}>
            <SettingsPage onNavigate={(nav) => setActiveNav(nav)} />
          </ProtectedRoute>
        );

      default:
        if (activeNav.startsWith("team_profile_")) {
          const teamId = activeNav.replace("team_profile_", "");
          return <TeamProfile teamId={teamId} onNavigate={(nav) => setActiveNav(nav)} />;
        }
        return <PublicHome onNavigate={(nav) => setActiveNav(nav)} />;
    }
  };

  return (
    <AppShell activeNav={activeNav} onSelectNav={(navId) => setActiveNav(navId)}>
      <TranslationLoadingBar />
      <SessionTimeoutBanner />
      <ErrorBoundary onNavigate={() => setActiveNav(getDefaultNav(currentUser?.role))}>
        {renderContent()}
      </ErrorBoundary>
    </AppShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <MainApp />
      </AuthProvider>
    </ToastProvider>
  );
}
