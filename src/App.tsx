import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  Users,
  FolderKanban,
  Building2,
  FileText,
  ShieldCheck,
  Activity,
  FileClock,
  ChevronDown,
  LogOut,
  Plus,
  RefreshCw,
  Sun,
  Moon,
  Gavel,
} from "lucide-react";

import "./App.css";
import Database from "./Database";
import StaffDirectory from "./StaffDirectory";
import Departments from "./Departments";
import Projects from "./Projects";
import Applications from "./Applications";
import Requests from "./Requests";
import DisciplinaryRecords from "./DisciplinaryRecords";
import Reports from "./Reports";
import Policies from "./Policies";
import PublicApplication from "./PublicApplication";
import LoadingIntro from "./LoadingIntro";
import { useInactivityLogout } from "./useInactivityLogout";

import {
  onAuthStateChanged,
  signOut,
  type User,
} from "firebase/auth";

import { auth } from "./firebase";
import Login from "./Login";
import ChangePassword from "./ChangePassword";

type Theme = "dark" | "light";

const mainNavigation = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "Projects", icon: FolderKanban },
  { name: "Departments", icon: Building2 },
];

const managementNavigation = [
  { name: "Staff Directory", icon: Users },
  { name: "Applications", icon: FileText },
  { name: "Requests", icon: FileClock },
  { name: "Disciplinary Records", icon: Gavel },
  { name: "Policies", icon: ShieldCheck },
  { name: "Reports", icon: Activity },
];

interface DashboardPermissions {
  isAdministrator: boolean;
  isDirector: boolean;
  isExecutiveOffice: boolean;
  isHumanResources: boolean;
  canViewOrganizationProjects: boolean;
  canViewOrganizationStats: boolean;
  canViewManagementMetrics: boolean;
  canSubmitRequests: boolean;
}

interface DashboardEmployee {
  employeeId: string;
  username: string;
  fullName: string;
  role: string;
  department: string;
}

interface DashboardProject {
  projectId: string;
  projectName: string;
  description: string;
  status: string;
  startDate: string;
  targetDate: string;
  assignedEmployees: {
    employeeId: string;
    username: string;
    fullName: string;
    departmentId: string;
  }[];
}

interface DashboardRequest {
  requestId: string;
  requestType: string;
  subject: string;
  description: string;
  status: string;
  submittedAt: string;
  reviewedAt: string;
  reviewNotes: string;
}

interface DashboardStats {
  totalStaff?: number;
  totalDepartments?: number;
  activeProjects?: number;
  pendingApplications?: number;
  pendingRequests?: number;
}

interface DepartmentProjectCount {
  departmentId: string;
  department: string;
  projectCount: number;
}

interface DashboardData {
  success: boolean;
  employee: DashboardEmployee;
  permissions: DashboardPermissions;
  stats: DashboardStats;
  projects: DashboardProject[];
  requests: DashboardRequest[];
  departmentProjectCounts: DepartmentProjectCount[];
}

function formatDate(value: string) {
  if (!value) return "Not specified";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString();
}

function getStatusClass(status: string) {
  const normalized = status.toLowerCase();

  if (
    normalized === "approved" ||
    normalized === "completed" ||
    normalized === "released"
  ) {
    return "status-approved";
  }

  if (
    normalized === "rejected" ||
    normalized === "denied" ||
    normalized === "cancelled" ||
    normalized === "canceled"
  ) {
    return "status-rejected";
  }

  if (
    normalized.includes("pending") ||
    normalized === "submitted" ||
    normalized === "under review"
  ) {
    return "status-pending";
  }

  return "status-default";
}

function getSavedTheme(): Theme {
  try {
    const savedTheme = localStorage.getItem("royal-pixel-theme");

    if (savedTheme === "light" || savedTheme === "dark") {
      return savedTheme;
    }
  } catch {
    // Use the default theme if local storage is unavailable.
  }

  return "dark";
}

function App() {
  const [activePage, setActivePage] = useState("Dashboard");
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passwordChangeRequired, setPasswordChangeRequired] = useState(false);
  const [authError, setAuthError] = useState("");

  const [theme, setTheme] = useState<Theme>(getSavedTheme);

  const [introVisible, setIntroVisible] = useState(
    () => window.location.pathname.replace(/\/+$/, "") !== "/apply"
  );

  const [introExiting, setIntroExiting] = useState(false);

  const [dashboardData, setDashboardData] =
    useState<DashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState("");

  // Director-only disciplinary navigation check.
  const [hasAssignedFormalReviews, setHasAssignedFormalReviews] =
    useState(false);

  const navigationRef = useRef<HTMLElement>(null);

  useInactivityLogout(currentUser);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;

    try {
      localStorage.setItem("royal-pixel-theme", theme);
    } catch {
      // The theme still works for the current session.
    }
  }, [theme]);

  function toggleTheme() {
    setTheme((currentTheme) =>
      currentTheme === "dark" ? "light" : "dark"
    );
  }

  useEffect(() => {
    if (!introVisible) return;

    const exitTimer = window.setTimeout(() => {
      setIntroExiting(true);
    }, 3500);

    const hideTimer = window.setTimeout(() => {
      setIntroVisible(false);
    }, 4100);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(hideTimer);
    };
  }, [introVisible]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthLoading(true);
      setAuthError("");

      if (!user) {
        setCurrentUser(null);
        setPasswordChangeRequired(false);
        setDashboardData(null);
        setDashboardError("");
        setHasAssignedFormalReviews(false);
        setAuthLoading(false);
        return;
      }

      setCurrentUser(user);

      try {
        const tokenResult = await user.getIdTokenResult(true);

        setPasswordChangeRequired(
          tokenResult.claims.mustChangePassword === true
        );
      } catch (error) {
        console.error("Account verification failed:", error);

        setAuthError(
          "Unable to verify your account requirements. Please sign in again."
        );
      } finally {
        setAuthLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (
      window.location.pathname.replace(/\/+$/, "") === "/apply" ||
      !currentUser ||
      passwordChangeRequired
    ) {
      setDashboardData(null);
      return;
    }

    const controller = new AbortController();

    async function loadDashboard() {
      setDashboardLoading(true);
      setDashboardError("");

      try {
        const token = await currentUser!.getIdToken();

        const response = await fetch(
          "/.netlify/functions/get-dashboard",
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
          }
        );

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.error || "Unable to load Dashboard information."
          );
        }

        if (!result.success) {
          throw new Error("The Dashboard returned an invalid response.");
        }

        setDashboardData(result as DashboardData);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }

        console.error("Dashboard loading failed:", error);

        setDashboardError(
          error instanceof Error
            ? error.message
            : "Unable to load Dashboard information."
        );
      } finally {
        if (!controller.signal.aborted) {
          setDashboardLoading(false);
        }
      }
    }

    void loadDashboard();

    return () => controller.abort();
  }, [currentUser, passwordChangeRequired]);

  // Check whether a Director has an assigned Formal Employment Review.
  // The backend returns only reviews assigned to that Director.
  useEffect(() => {
    const permissions = dashboardData?.permissions;

    const hasFullAccess =
      permissions?.isAdministrator === true ||
      permissions?.isExecutiveOffice === true ||
      permissions?.isHumanResources === true;

    if (hasFullAccess) {
      setHasAssignedFormalReviews(false);
      return;
    }

    if (!permissions?.isDirector || !currentUser) {
      setHasAssignedFormalReviews(false);
      return;
    }

    const controller = new AbortController();

    async function checkAssignedReviews() {
      try {
        const token = await currentUser!.getIdToken();

        const response = await fetch(
          "/.netlify/functions/get-disciplinary-records",
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
          }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.error || "Unable to verify disciplinary access."
          );
        }

        const assignedReviews =
          result.records?.investigationRegister;

        setHasAssignedFormalReviews(
          result.accessLevel === "assigned_reviews_only" &&
          Array.isArray(assignedReviews) &&
          assignedReviews.length > 0
        );
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }

        console.error(
          "Assigned disciplinary review check failed:",
          error
        );

        setHasAssignedFormalReviews(false);
      }
    }

    void checkAssignedReviews();

    return () => controller.abort();
  }, [dashboardData, currentUser]);

  async function handlePasswordChangeComplete() {
    const user = auth.currentUser;

    if (!user) {
      setCurrentUser(null);
      setPasswordChangeRequired(false);
      return;
    }

    try {
      const tokenResult = await user.getIdTokenResult(true);

      if (tokenResult.claims.mustChangePassword === true) {
        setAuthError(
          "Your password change could not be verified. Please try again."
        );
        return;
      }

      setPasswordChangeRequired(false);
      setAuthError("");
    } catch (error) {
      console.error("Password verification failed:", error);

      setAuthError(
        "Unable to verify your password change. Please try again."
      );
    }
  }

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        navigationRef.current &&
        !navigationRef.current.contains(event.target as Node)
      ) {
        setActiveDropdown(null);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setActiveDropdown(null);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  if (window.location.pathname.replace(/\/+$/, "") === "/apply") {
    return <PublicApplication />;
  }

  if (introVisible) {
    return <LoadingIntro isExiting={introExiting} />;
  }

  if (authLoading) {
    return (
      <div className="login-page">
        <p>Loading Royal Pixel Central...</p>
      </div>
    );
  }

  if (!currentUser) {
    return <Login />;
  }

  if (authError && !passwordChangeRequired) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h2>Account Verification</h2>
          <p className="login-error">{authError}</p>
          <button
            type="button"
            className="login-submit"
            onClick={() => {
              void signOut(auth);
            }}
          >
            Return to Login
          </button>
        </div>
      </div>
    );
  }

  if (passwordChangeRequired) {
    return (
      <ChangePassword onComplete={handlePasswordChangeComplete} />
    );
  }

  const permissions = dashboardData?.permissions;
  const stats = dashboardData?.stats;

  const canAccessApplications =
    permissions?.isAdministrator === true ||
    permissions?.isDirector === true ||
    permissions?.isExecutiveOffice === true ||
    permissions?.isHumanResources === true;

  const canViewAllDisciplinaryRecords =
    permissions?.isAdministrator === true ||
    permissions?.isExecutiveOffice === true ||
    permissions?.isHumanResources === true;

  const canAccessDisciplinaryRecords =
    canViewAllDisciplinaryRecords ||
    (permissions?.isDirector === true && hasAssignedFormalReviews);

  // Directors retain Reports access, while their Disciplinary Records view
  // remains limited to formal reviews specifically assigned to them.
  const canAccessReports =
    permissions?.isAdministrator === true ||
    permissions?.isDirector === true ||
    permissions?.isExecutiveOffice === true ||
    permissions?.isHumanResources === true;

  const isManagementUser =
    permissions?.canViewManagementMetrics === true;

  const isOrganizationProjectViewer =
    permissions?.canViewOrganizationProjects === true;

  const isOrganizationStatsViewer =
    permissions?.canViewOrganizationStats === true;

  const isManagementPage = managementNavigation.some(
    (item) => item.name === activePage
  );

  function renderDashboard() {
    if (dashboardLoading && !dashboardData) {
      return (
        <section className="panel">
          <div className="empty-state">
            <RefreshCw size={24} />
            <strong>Loading Dashboard...</strong>
            <span>Retrieving your authorized company information.</span>
          </div>
        </section>
      );
    }

    if (dashboardError && !dashboardData) {
      return (
        <section className="panel">
          <div className="empty-state">
            <ShieldCheck size={25} />
            <strong>Dashboard unavailable</strong>
            <span>{dashboardError}</span>

            <button
              type="button"
              className="primary-button"
              onClick={() => {
                const user = auth.currentUser;

                if (!user) {
                  setDashboardError(
                    "Your session has expired. Please sign in again."
                  );
                  setDashboardLoading(false);
                  return;
                }

                setDashboardData(null);
                setDashboardError("");
                setDashboardLoading(true);

                void user
                  .getIdToken()
                  .then((token) => {
                    return fetch("/.netlify/functions/get-dashboard", {
                      headers: {
                        Authorization: `Bearer ${token}`,
                      },
                    });
                  })
                  .then(async (response) => {
                    const result = await response.json();

                    if (!response.ok || !result.success) {
                      throw new Error(
                        result.error || "Unable to load Dashboard."
                      );
                    }

                    setDashboardData(result as DashboardData);
                  })
                  .catch((error) => {
                    setDashboardError(
                      error instanceof Error
                        ? error.message
                        : "Unable to load Dashboard."
                    );
                  })
                  .finally(() => {
                    setDashboardLoading(false);
                  });
              }}
            >
              <RefreshCw size={16} />
              Try Again
            </button>
          </div>
        </section>
      );
    }

    if (!dashboardData || !permissions) {
      return null;
    }

    const totalStaffCard = isManagementUser
      ? {
          label: "Total Staff",
          value: stats?.totalStaff ?? 0,
          description: "Active employee accounts",
        }
      : null;

    const statCards = [];

    if (isManagementUser) {
      statCards.push({
        label: "Pending Requests",
        value: stats?.pendingRequests ?? 0,
        icon: FileClock,
        description: "Requests awaiting review",
      });

      statCards.push({
        label: "Pending Applications",
        value: stats?.pendingApplications ?? 0,
        icon: FileText,
        description: "Applications awaiting review",
      });
    }

    if (isOrganizationStatsViewer) {
      statCards.push({
        label: "Active Projects",
        value: stats?.activeProjects ?? 0,
        icon: FolderKanban,
        description: "Projects currently in progress",
      });

      statCards.push({
        label: "Departments",
        value: stats?.totalDepartments ?? 0,
        icon: Building2,
        description: "Registered departments",
      });
    }

    return (
      <>
        <div className="welcome-row">
          <div>
            <div className="eyebrow">
              {isManagementUser
                ? "COMPANY WORKSPACE"
                : "PERSONAL WORKSPACE"}
            </div>

            <h1>Overview</h1>

            <p>
              Welcome back,{" "}
              {dashboardData.employee.fullName ||
                dashboardData.employee.username}
              . Here's your Dashboard.
            </p>
          </div>

          <button
            type="button"
            className="primary-button"
            onClick={() => setActivePage("Requests")}
          >
            <FileClock size={17} />
            Submit a Request
          </button>
        </div>

        {dashboardError && (
          <div className="panel">
            <p className="login-error">{dashboardError}</p>
          </div>
        )}

        {totalStaffCard && (
          <div
            className="stat-grid"
            style={{
              gridTemplateColumns: "minmax(0, 380px)",
              justifyContent: "center",
              marginBottom: "16px",
            }}
          >
            <div
              className="stat-card"
              key={totalStaffCard.label}
              style={{ textAlign: "center" }}
            >
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  textAlign: "center",
                  padding: "0 25px",
                  boxSizing: "border-box",
                }}
              >
                <span>{totalStaffCard.label}</span>

                <div
                  style={{
                    position: "absolute",
                    right: "0",
                    top: "50%",
                    transform: "translateY(-50%)",
                  }}
                >
                  <Users size={19} />
                </div>
              </div>

              <strong className="stat-number">
                {totalStaffCard.value}
              </strong>

              <span className="stat-description">
                {totalStaffCard.description}
              </span>
            </div>
          </div>
        )}

        {statCards.length > 0 && (
          <div
            className="stat-grid"
            style={{
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            }}
          >
            {statCards.map((stat) => {
              const Icon = stat.icon;

              return (
                <div className="stat-card" key={stat.label}>
                  <div className="stat-top">
                    <span>{stat.label}</span>
                    <Icon size={19} />
                  </div>

                  <strong className="stat-number">
                    {stat.value}
                  </strong>

                  <span className="stat-description">
                    {stat.description}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <section className="panel activity-panel dashboard-wide-panel">
          <div className="panel-heading dashboard-panel-heading">
            <div>
              <h2>
                {isOrganizationProjectViewer
                  ? "Organization Projects"
                  : "My Assigned Projects"}
              </h2>

              <p>
                {isOrganizationProjectViewer
                  ? "Projects across the organization"
                  : "Projects assigned to you"}
              </p>
            </div>
          </div>

          {dashboardData.projects.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">
                <FolderKanban size={23} />
              </div>

              <strong>No assigned projects</strong>

              <span>
                Projects assigned to you will appear here.
              </span>
            </div>
          ) : (
            <div className="dashboard-record-list">
              {dashboardData.projects.map((project) => (
                <div
                  className="dashboard-record"
                  key={project.projectId}
                >
                  <div className="dashboard-record-icon">
                    <FolderKanban size={19} />
                  </div>

                  <div className="dashboard-record-content">
                    <strong>{project.projectName}</strong>

                    <span>
                      {project.description || "No description provided."}
                    </span>

                    <small>
                      {isOrganizationProjectViewer
                        ? `${project.assignedEmployees.length} assigned employee(s)`
                        : `Target date: ${formatDate(project.targetDate)}`}
                    </small>
                  </div>

                  <span
                    className={`status-label ${getStatusClass(
                      project.status
                    )}`}
                  >
                    {project.status || "Unspecified"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel quick-panel dashboard-wide-panel">
          <div className="panel-heading dashboard-panel-heading">
            <div>
              <h2>My Requests</h2>
              <p>Track your submitted requests</p>
            </div>
          </div>

          {dashboardData.requests.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">
                <FileClock size={23} />
              </div>

              <strong>No requests yet</strong>

              <span>
                Your submitted requests will appear here.
              </span>
            </div>
          ) : (
            <div className="dashboard-record-list">
              {dashboardData.requests.slice(0, 5).map((request) => (
                <div
                  className="dashboard-record"
                  key={request.requestId}
                >
                  <div className="dashboard-record-icon">
                    <FileClock size={19} />
                  </div>

                  <div className="dashboard-record-content">
                    <strong>
                      {request.subject || request.requestType}
                    </strong>

                    <span>{request.requestType}</span>

                    <small>
                      Submitted: {formatDate(request.submittedAt)}
                    </small>
                  </div>

                  <span
                    className={`status-label ${getStatusClass(
                      request.status
                    )}`}
                  >
                    {request.status || "Unspecified"}
                  </span>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            className="quick-link"
            onClick={() => setActivePage("Requests")}
          >
            <Plus size={17} />
            <span>Submit a new request</span>
            <span className="quick-arrow">→</span>
          </button>
        </section>

        {isOrganizationProjectViewer &&
          dashboardData.departmentProjectCounts.length > 0 && (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Department Project Overview</h2>
                  <p>
                    Projects assigned to employees in each department
                  </p>
                </div>
              </div>

              <div className="dashboard-record-list">
                {dashboardData.departmentProjectCounts.map(
                  (department) => (
                    <div
                      className="dashboard-record"
                      key={department.departmentId}
                    >
                      <div className="dashboard-record-icon">
                        <Building2 size={19} />
                      </div>

                      <div className="dashboard-record-content">
                        <strong>{department.department}</strong>
                      </div>

                      <span className="status-label status-default">
                        {department.projectCount} project(s)
                      </span>
                    </div>
                  )
                )}
              </div>
            </section>
          )}

        <section className="panel getting-started">
          <div className="getting-icon">
            <ShieldCheck size={23} />
          </div>

          <div>
            <h2>Your Royal Pixel workspace</h2>

            <p>
              {isManagementUser
                ? "Your management Dashboard provides authorized organizational information and employee activity."
                : "Your personal Dashboard provides access to your assigned projects and your own requests."}
            </p>
          </div>
        </section>
      </>
    );
  }

  return (
    <div className="app-shell" data-theme={theme}>
      <header className="site-header">
        <div className="brand">
          <img
            src="/royal-pixel-logo.png"
            alt="Royal Pixel"
            className="brand-logo"
          />
        </div>

        <nav className="top-navigation" ref={navigationRef}>
          <div className="top-nav-groups">
            {mainNavigation.map((item) => {
              const Icon = item.icon;

              return (
                <div className="top-nav-group" key={item.name}>
                  <button
                    type="button"
                    className={`top-nav-heading ${
                      activePage === item.name ? "open" : ""
                    }`}
                    onClick={() => {
                      setActivePage(item.name);
                      setActiveDropdown(null);
                    }}
                  >
                    <Icon size={15} />
                    {item.name}
                  </button>
                </div>
              );
            })}

            <div className="top-nav-group">
              <button
                type="button"
                className={`top-nav-heading ${
                  activeDropdown === "Management" ? "open" : ""
                }`}
                onClick={() =>
                  setActiveDropdown(
                    activeDropdown === "Management" ? null : "Management"
                  )
                }
                aria-expanded={activeDropdown === "Management"}
              >
                Management
                <ChevronDown size={14} />
              </button>

              {activeDropdown === "Management" && (
                <div className="nav-dropdown">
                  {managementNavigation
                    .filter((item) => {
                      if (
                        item.name === "Applications" &&
                        !canAccessApplications
                      ) {
                        return false;
                      }

                      if (
                        item.name === "Disciplinary Records" &&
                        !canAccessDisciplinaryRecords
                      ) {
                        return false;
                      }

                      if (
                        item.name === "Reports" &&
                        !canAccessReports
                      ) {
                        return false;
                      }

                      return true;
                    })
                    .map((item) => {
                      const Icon = item.icon;

                      return (
                        <button
                          type="button"
                          key={item.name}
                          className={`nav-dropdown-item ${
                            activePage === item.name ? "active" : ""
                          }`}
                          onClick={() => {
                            setActivePage(item.name);
                            setActiveDropdown(null);
                          }}
                        >
                          <Icon size={16} />
                          <span>{item.name}</span>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            className="theme-toggle-button"
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            onClick={toggleTheme}
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            <span>{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
          </button>

          <button
            type="button"
            className="logout-button"
            aria-label="Logout"
            title="Logout"
            onClick={() => {
              void signOut(auth);
            }}
          >
            <LogOut size={16} />
          </button>
        </nav>
      </header>

      <main className="main-area">
        <div className="page-topbar">
          <div className="breadcrumb">
            <span>
              {isManagementPage
                ? "Management"
                : "Main Navigation"}
            </span>

            <span className="breadcrumb-divider">/</span>

            <strong>{activePage}</strong>
          </div>
        </div>

        <div className="page-content">
          {activePage === "Dashboard" ? (
            renderDashboard()
          ) : activePage === "Projects" ? (
            <>
              <div className="welcome-row">
                <div>
                  <div className="eyebrow">COMPANY WORKSPACE</div>
                  <h1>Projects</h1>
                  <p>
                    View and manage company projects and employee assignments.
                  </p>
                </div>
              </div>

              <Projects />
            </>
          ) : activePage === "Staff Directory" ? (
            <StaffDirectory onAddStaff={() => {}} />
          ) : activePage === "Departments" ? (
            <>
              <div className="welcome-row">
                <div>
                  <div className="eyebrow">COMPANY WORKSPACE</div>
                  <h1>Departments</h1>
                  <p>
                    Manage organizational departments, leadership, and
                    personnel.
                  </p>
                </div>
              </div>

              <Departments />
            </>
          ) : activePage === "Applications" ? (
            canAccessApplications ? (
              <>
                <div className="welcome-row">
                  <div>
                    <div className="eyebrow">COMPANY WORKSPACE</div>
                    <h1>Applications</h1>
                    <p>
                      Review and manage submitted staff applications.
                    </p>
                  </div>
                </div>

                <Applications />
              </>
            ) : (
              <section className="panel">
                <div className="empty-state">
                  <ShieldCheck size={25} />
                  <strong>Access Restricted</strong>
                  <span>
                    You do not have permission to access Applications.
                  </span>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setActivePage("Dashboard")}
                  >
                    Return to Dashboard
                  </button>
                </div>
              </section>
            )
          ) : activePage === "Disciplinary Records" ? (
            canAccessDisciplinaryRecords ? (
              <>
                <div className="welcome-row">
                  <div>
                    <div className="eyebrow">CONFIDENTIAL MANAGEMENT</div>
                    <h1>Disciplinary Records</h1>
                    <p>
                      Review authorized disciplinary records, investigations,
                      formal reviews, and employment actions.
                    </p>
                  </div>
                </div>

                <DisciplinaryRecords />
              </>
            ) : (
              <section className="panel">
                <div className="empty-state">
                  <ShieldCheck size={25} />
                  <strong>Access Restricted</strong>
                  <span>
                    You do not have permission to access Disciplinary Records.
                  </span>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setActivePage("Dashboard")}
                  >
                    Return to Dashboard
                  </button>
                </div>
              </section>
            )
          ) : activePage === "Reports" ? (
            canAccessReports ? (
              <Reports />
            ) : (
              <section className="panel">
                <div className="empty-state">
                  <ShieldCheck size={25} />
                  <strong>Access Restricted</strong>
                  <span>
                    You do not have permission to access Reports.
                  </span>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setActivePage("Dashboard")}
                  >
                    Return to Dashboard
                  </button>
                </div>
              </section>
            )
          ) : activePage === "Policies" ? (
            <Policies />
          ) : activePage === "Requests" ? (
            <>
              <div className="welcome-row">
                <div>
                  <div className="eyebrow">EMPLOYEE SERVICES</div>
                  <h1>Requests</h1>
                  <p>
                    Submit requests, track their progress, and manage employee
                    submissions.
                  </p>
                </div>
              </div>

              <Requests />
            </>
          ) : activePage === "Database" ? (
            <>
              <div className="welcome-row">
                <div>
                  <div className="eyebrow">COMPANY WORKSPACE</div>
                  <h1>Database</h1>
                  <p>
                    Manage your organization's information in one place.
                  </p>
                </div>
              </div>

              <Database />
            </>
          ) : (
            <>
              <div className="welcome-row">
                <div>
                  <div className="eyebrow">COMPANY WORKSPACE</div>
                  <h1>{activePage}</h1>
                  <p>
                    Welcome to Royal Pixel Central. This section will
                    contain your authorized {activePage.toLowerCase()}
                    {" "}information and tools.
                  </p>
                </div>
              </div>

              <section className="panel placeholder-panel">
                <div className="empty-icon">
                  <LayoutDashboard size={23} />
                </div>

                <h2>{activePage}</h2>

                <p>
                  This section is part of your workspace structure.
                  We'll build its functionality in a later development
                  stage.
                </p>
              </section>
            </>
          )}

          <footer className="page-footer">
            <span>ROYAL PIXEL MANAGEMENT GROUP LLC</span>
            <span>INTERNAL MANAGEMENT PLATFORM</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;