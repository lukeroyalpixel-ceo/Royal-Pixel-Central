
import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  Users,
  FolderKanban,
  Building2,
  FileText,
  Settings,
  ShieldCheck,
  Plus,
  Activity,
  LockKeyhole,
  ClipboardList,
  FileClock,
  Database as DatabaseIcon,
  ChevronDown,
  LogOut,
} from "lucide-react";

import "./App.css";
import Database from "./Database";
import StaffDirectory from "./StaffDirectory";
import Departments from "./Departments";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { auth } from "./firebase";
import Login from "./Login";

const navigation = [
  {
    heading: "Workspace",
    items: [
      { name: "Dashboard", icon: LayoutDashboard },
      { name: "Directory", icon: Users },
      { name: "Departments", icon: Building2 },
      { name: "Projects", icon: FolderKanban },
    ],
  },
  {
    heading: "Management",
    items: [
      { name: "Applications", icon: FileText },
      { name: "Policies", icon: ShieldCheck },
      { name: "Complaints", icon: ClipboardList },
      { name: "Reports", icon: Activity },
    ],
  },
  {
    heading: "Administration",
    items: [
      { name: "Users", icon: Users },
      { name: "Roles & Permissions", icon: LockKeyhole },
      { name: "Audit Logs", icon: FileClock },
      { name: "Settings", icon: Settings },
    ],
  },
];

function getTotalStaff() {
  try {
    const tables = JSON.parse(
      localStorage.getItem("royal-pixel-central-database-v1") || "[]"
    ) as { id: string; records?: unknown[] }[];

    const staffTable = tables.find((table) => table.id === "staff");

    return staffTable?.records?.length ?? 0;
  } catch {
    return 0;
  }
}

function getActiveProjects() {
  try {
    const tables = JSON.parse(
      localStorage.getItem("royal-pixel-central-database-v1") || "[]"
    ) as {
      id: string;
      records?: { status?: string }[];
    }[];

    const projects = tables.find((table) => table.id === "projects");

    return (
      projects?.records?.filter((project) =>
        ["Planning", "In Development", "Testing"].includes(
          project.status || ""
        )
      ).length ?? 0
    );
  } catch {
    return 0;
  }
}

function getTotalDepartments() {
  try {
    const tables = JSON.parse(
      localStorage.getItem("royal-pixel-central-database-v1") || "[]"
    ) as { id: string; records?: unknown[] }[];

    const departments = tables.find(
      (table) => table.id === "departments"
    );

    return departments?.records?.length ?? 0;
  } catch {
    return 0;
  }
}

function App() {
  const [activePage, setActivePage] = useState("Dashboard");
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const navigationRef = useRef<HTMLElement>(null);

  // Monitor Firebase authentication
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Close dropdowns when clicking outside or pressing Escape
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

  // Show loading screen while Firebase checks authentication
  if (authLoading) {
    return (
      <div className="login-page">
        <p>Loading Royal Pixel Central...</p>
      </div>
    );
  }

  // Require authentication before displaying the dashboard
  if (!currentUser) {
    return <Login />;
  }

  return (
    <div className="app-shell">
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
            {navigation.map((group) => (
              <div className="top-nav-group" key={group.heading}>
                <button
                  type="button"
                  className={`top-nav-heading ${
                    activeDropdown === group.heading ? "open" : ""
                  }`}
                  onClick={() =>
                    setActiveDropdown(
                      activeDropdown === group.heading ? null : group.heading
                    )
                  }
                  aria-expanded={activeDropdown === group.heading}
                >
                  {group.heading}
                  <ChevronDown size={14} />
                </button>

                {activeDropdown === group.heading && (
                  <div className="nav-dropdown">
                    {group.items.map((item) => {
                      const Icon = item.icon;

                      return (
                        <button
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
            ))}
          </div>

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

        <div className="header-profile">
          <div className="user-avatar">
            {(currentUser.email?.split("@")[0] || "U")
              .slice(0, 2)
              .toUpperCase()}
          </div>

          <div className="user-info">
            <strong>
              {currentUser.email?.split("@")[0] || "User"}
            </strong>
            <span>Authenticated User</span>
          </div>

          <ChevronDown size={15} />
        </div>
      </header>

      <main className="main-area">
        <div className="page-topbar">
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-divider">/</span>
            <strong>{activePage}</strong>
          </div>
        </div>

        <div className="page-content">
          {activePage === "Directory" ? (
            <StaffDirectory />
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
                  <div className="eyebrow">EXECUTIVE WORKSPACE</div>
                  <h1>
                    {activePage === "Dashboard" ? "Overview" : activePage}
                  </h1>
                  <p>
                    Welcome to Royal Pixel Central. Here's what's happening
                    across your organization.
                  </p>
                </div>

                <button className="primary-button">
                  <Plus size={17} />
                  Create New
                </button>
              </div>

              {activePage === "Dashboard" ? (
                <>
                  <div className="stat-grid">
                    {[
                      { label: "Total Staff", icon: Users },
                      { label: "Active Projects", icon: FolderKanban },
                      { label: "Departments", icon: Building2 },
                      { label: "Pending Applications", icon: FileText },
                    ].map((stat) => {
                      const Icon = stat.icon;

                      return (
                        <div className="stat-card" key={stat.label}>
                          <div className="stat-top">
                            <span>{stat.label}</span>
                            <Icon size={19} />
                          </div>

                          <strong className="stat-number">
                            {stat.label === "Total Staff"
                              ? getTotalStaff()
                              : stat.label === "Active Projects"
                                ? getActiveProjects()
                                : stat.label === "Departments"
                                  ? getTotalDepartments()
                                  : 0}
                          </strong>

                          <span className="stat-description">
                            {stat.label === "Total Staff"
                              ? `${getTotalStaff()} staff members registered`
                              : stat.label === "Active Projects"
                                ? `${getActiveProjects()} active projects`
                                : stat.label === "Departments"
                                  ? `${getTotalDepartments()} departments registered`
                                  : "No records added yet"}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="dashboard-grid">
                    <section className="panel activity-panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Recent Activity</h2>
                          <p>Latest updates across your organization</p>
                        </div>
                      </div>

                      <div className="empty-state">
                        <div className="empty-icon">
                          <Activity size={23} />
                        </div>
                        <strong>No activity yet</strong>
                        <span>
                          Organization activity will appear here as your team
                          begins using the platform.
                        </span>
                      </div>
                    </section>

                    <section className="panel quick-panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Quick Access</h2>
                          <p>Frequently used areas</p>
                        </div>
                      </div>

                      <div className="quick-links">
                        {[
                          { label: "Directory", icon: Users },
                          { label: "Projects", icon: FolderKanban },
                          { label: "Departments", icon: Building2 },
                          { label: "Database", icon: DatabaseIcon },
                        ].map((link) => {
                          const Icon = link.icon;

                          return (
                            <button
                              className="quick-link"
                              key={link.label}
                              onClick={() => setActivePage(link.label)}
                            >
                              <Icon size={18} />
                              <span>{link.label}</span>
                              <span className="quick-arrow">→</span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  </div>

                  <section className="panel getting-started">
                    <div className="getting-icon">
                      <ShieldCheck size={23} />
                    </div>
                    <div>
                      <h2>Your central workspace is ready to build</h2>
                      <p>
                        Next we'll configure data fields, linked records, user
                        accounts, and department permissions.
                      </p>
                    </div>
                  </section>
                </>
              ) : (
                <section className="panel placeholder-panel">
                  <div className="empty-icon">
                    <LayoutDashboard size={23} />
                  </div>
                  <h2>{activePage}</h2>
                  <p>
                    This section is part of your workspace structure. We'll
                    build its functionality in a later development stage.
                  </p>
                </section>
              )}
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
