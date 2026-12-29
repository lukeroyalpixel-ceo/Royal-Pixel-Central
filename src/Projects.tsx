import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  FolderKanban,
  Search,
  Users,
  UserRound,
  RefreshCw,
  Plus,
  CalendarDays,
  Pencil,
  X,
  UserPlus,
  Trash2,
  Clock,
  CheckCircle2,
} from "lucide-react";
import { auth } from "./firebase";

type AssignedEmployee = {
  employeeId: string;
  username: string;
  fullName: string;
  departmentId: string;
  department: string;
  position: string;
};

type ProjectRecord = {
  projectId: string;
  projectName: string;
  description: string;
  status: string;
  startDate: string;
  targetDate: string;
  createdAt: string;
  updatedAt: string;
  assignedEmployees: AssignedEmployee[];
  assignedEmployeeCount: number;
};

type EmployeeOption = AssignedEmployee;

type ProjectsResponse = {
  success: boolean;
  employee?: {
    employeeId: string;
    username: string;
    fullName: string;
    role: string;
    department: string;
  };
  permissions?: {
    isAdministrator: boolean;
    isDirector: boolean;
    isExecutiveOffice: boolean;
    canManageProjects: boolean;
    canViewOrganizationProjects: boolean;
  };
  projects?: ProjectRecord[];
  employeeOptions?: EmployeeOption[];
  error?: string;
};

type ProjectForm = {
  projectName: string;
  description: string;
  status: string;
  startDate: string;
  targetDate: string;
};

type Urgency = {
  label: string;
  color: string;
  background: string;
};

const PROJECT_STATUSES = [
  "Planning",
  "In Development",
  "Testing",
  "On Hold",
  "Released",
  "Completed",
  "Cancelled",
];

const EMPTY_FORM: ProjectForm = {
  projectName: "",
  description: "",
  status: "Planning",
  startDate: "",
  targetDate: "",
};

const FORM_INPUT_STYLE: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "11px 12px",
  borderRadius: "8px",
  border: "1px solid var(--border-color, #444)",
  background: "var(--surface-secondary, transparent)",
  color: "inherit",
  font: "inherit",
};

function formatDate(value: string): string {
  if (!value) return "Not scheduled";

  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);

  if (match) {
    const date = new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3])
    );

    return date.toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function getDateInputValue(value: string): string {
  if (!value) return "";

  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);

  if (match) return match[1];

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function getOverdueDays(targetDate: string): number {
  const normalizedDate = getDateInputValue(targetDate);

  if (!normalizedDate) return 0;

  const [year, month, day] = normalizedDate.split("-").map(Number);

  const target = Date.UTC(year, month - 1, day);

  const now = new Date();

  const today = Date.UTC(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  const difference = Math.round(
    (today - target) / 86400000
  );

  return difference > 0 ? difference : 0;
}

function getTargetUrgency(targetDate: string): Urgency {
  if (!targetDate || !getDateInputValue(targetDate)) {
    return {
      label: "No target date",
      color: "#94a3b8",
      background: "rgba(148, 163, 184, 0.12)",
    };
  }

  const normalizedDate = getDateInputValue(targetDate);
  const [year, month, day] = normalizedDate.split("-").map(Number);

  const target = Date.UTC(year, month - 1, day);

  const now = new Date();

  const today = Date.UTC(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  const daysRemaining = Math.round(
    (target - today) / 86400000
  );

  if (daysRemaining < 0) {
    const overdueDays = Math.abs(daysRemaining);

    return {
      label: `${overdueDays} ${
        overdueDays === 1 ? "day" : "days"
      } overdue`,
      color: "#ef4444",
      background: "rgba(239, 68, 68, 0.12)",
    };
  }

  if (daysRemaining <= 7) {
    return {
      label:
        daysRemaining === 0
          ? "Due today"
          : `${daysRemaining} days remaining`,
      color: "#ef4444",
      background: "rgba(239, 68, 68, 0.12)",
    };
  }

  if (daysRemaining <= 14) {
    return {
      label: `${daysRemaining} days remaining`,
      color: "#f97316",
      background: "rgba(249, 115, 22, 0.12)",
    };
  }

  if (daysRemaining <= 30) {
    return {
      label: `${daysRemaining} days remaining`,
      color: "#eab308",
      background: "rgba(234, 179, 8, 0.12)",
    };
  }

  return {
    label: `${daysRemaining} days remaining`,
    color: "#22c55e",
    background: "rgba(34, 197, 94, 0.12)",
  };
}

function getStatusClass(status: string): string {
  switch (status.toLowerCase()) {
    case "planning":
      return "planning";
    case "in development":
      return "in-development";
    case "testing":
      return "testing";
    case "on hold":
      return "on-hold";
    case "released":
      return "released";
    case "completed":
      return "completed";
    case "cancelled":
      return "cancelled";
    default:
      return "";
  }
}

function renderProjectWarningIcon(targetDate: string) {
  const hasNoTargetDate =
    !targetDate || !getDateInputValue(targetDate);

  const overdueDays = getOverdueDays(targetDate);
  const isOverdue = overdueDays > 0;

  if (!hasNoTargetDate && !isOverdue) {
    return null;
  }

  return (
    <span
      aria-label={
        hasNoTargetDate ? "No target date" : "Overdue project"
      }
title={
  hasNoTargetDate
    ? "No target date on file."
    : `${overdueDays} ${
        overdueDays === 1 ? "day" : "days"
      } past due.`
}
      style={{
        position: "absolute",
        top: "-15px",
        right: "-12px",
        fontSize: "32px",
        lineHeight: 1,
        zIndex: 10,
        transform: "rotate(12deg)",
        pointerEvents: "auto",
        cursor: "default",
      }}
    >
      {hasNoTargetDate ? "🚩" : "⚠️"}
    </span>
  );
}

export default function Projects() {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [employeeOptions, setEmployeeOptions] = useState<EmployeeOption[]>([]);
  const [canManageProjects, setCanManageProjects] = useState(false);
  const [currentEmployee, setCurrentEmployee] =
    useState<ProjectsResponse["employee"]>(undefined);

  const [search, setSearch] = useState("");
  const [selectedProject, setSelectedProject] =
    useState<ProjectRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [showProjectForm, setShowProjectForm] = useState(false);
  const [editingProject, setEditingProject] =
    useState<ProjectRecord | null>(null);
  const [projectForm, setProjectForm] =
    useState<ProjectForm>(EMPTY_FORM);

  const [savingProject, setSavingProject] = useState(false);
  const [formError, setFormError] = useState("");

  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [assigningEmployee, setAssigningEmployee] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");

  const [currentTime, setCurrentTime] = useState(Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => {
      setCurrentTime(Date.now());
    }, 60000);

    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadProjects() {
      setLoading(true);
      setError("");

      try {
        const user = auth.currentUser;

        if (!user) {
          throw new Error("You must be signed in to view projects.");
        }

        const token = await user.getIdToken();

        const response = await fetch(
          "/.netlify/functions/get-projects",
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          }
        );

        const data = (await response.json()) as ProjectsResponse;

        if (!response.ok || !data.success) {
          throw new Error(
            data.error || "Unable to retrieve projects."
          );
        }

        if (!cancelled) {
          setProjects(data.projects || []);
          setEmployeeOptions(data.employeeOptions || []);
          setCanManageProjects(
            data.permissions?.canManageProjects === true
          );
          setCurrentEmployee(data.employee);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to retrieve projects."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadProjects();

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const filteredProjects = useMemo(() => {
    const searchText = search.toLowerCase();

    return projects.filter((project) => {
      const searchable = [
        project.projectName,
        project.description,
        project.status,
        ...project.assignedEmployees.map(
          (employee) => employee.fullName
        ),
      ]
        .join(" ")
        .toLowerCase();

      return searchable.includes(searchText);
    });
  }, [projects, search, currentTime]);

  const activeProjects = projects.filter((project) =>
    ["planning", "in development", "testing"].includes(
      project.status.toLowerCase()
    )
  ).length;

  const completedProjects = projects.filter(
    (project) =>
      project.status.toLowerCase() === "completed" ||
      project.status.toLowerCase() === "released"
  ).length;

  const totalAssignments = projects.reduce(
    (total, project) =>
      total + project.assignedEmployeeCount,
    0
  );

  const refreshedSelectedProject = selectedProject
    ? projects.find(
        (project) =>
          project.projectId === selectedProject.projectId
      ) || selectedProject
    : null;

  function refreshProjects() {
    setReloadKey((value) => value + 1);
  }

  function openCreateForm() {
    setEditingProject(null);
    setProjectForm(EMPTY_FORM);
    setFormError("");
    setShowProjectForm(true);
  }

  function openEditForm(project: ProjectRecord) {
    setEditingProject(project);

    setProjectForm({
      projectName: project.projectName,
      description: project.description,
      status: project.status,
      startDate: getDateInputValue(project.startDate),
      targetDate: getDateInputValue(project.targetDate),
    });

    setFormError("");
    setShowProjectForm(true);
  }

  function closeProjectForm() {
    if (savingProject) return;

    setShowProjectForm(false);
    setEditingProject(null);
    setProjectForm(EMPTY_FORM);
    setFormError("");
  }

  function updateProjectForm(
    field: keyof ProjectForm,
    value: string
  ) {
    setProjectForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  async function saveProject() {
    setFormError("");

    if (!projectForm.projectName.trim()) {
      setFormError("Project name is required.");
      return;
    }

    setSavingProject(true);

    try {
      const user = auth.currentUser;

      if (!user) {
        throw new Error("You must be signed in.");
      }

      const token = await user.getIdToken();
      const isEditing = Boolean(editingProject);

      const endpoint = isEditing
        ? "/.netlify/functions/update-project"
        : "/.netlify/functions/create-project";

      const response = await fetch(endpoint, {
        method: isEditing ? "PUT" : "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...(isEditing
            ? { projectId: editingProject?.projectId }
            : {}),
          projectName: projectForm.projectName.trim(),
          description: projectForm.description.trim(),
          status: projectForm.status,
          startDate: projectForm.startDate,
          targetDate: projectForm.targetDate,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || "Unable to save the project."
        );
      }

      setShowProjectForm(false);
      setEditingProject(null);
      setProjectForm(EMPTY_FORM);
      setFormError("");

      refreshProjects();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Unable to save the project."
      );
    } finally {
      setSavingProject(false);
    }
  }

  async function assignEmployee() {
    if (!selectedProject || !selectedEmployeeId) return;

    setActionError("");
    setActionSuccess("");
    setAssigningEmployee(true);

    try {
      const user = auth.currentUser;

      if (!user) {
        throw new Error("You must be signed in.");
      }

      const token = await user.getIdToken();

      const response = await fetch(
        "/.netlify/functions/assign-project",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            projectId: selectedProject.projectId,
            employeeId: selectedEmployeeId,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || "Unable to assign employee."
        );
      }

      setActionSuccess("Employee assigned successfully.");
      setSelectedEmployeeId("");
      refreshProjects();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Unable to assign employee."
      );
    } finally {
      setAssigningEmployee(false);
    }
  }

  async function removeEmployee(employee: AssignedEmployee) {
    if (!selectedProject) return;

    const confirmed = window.confirm(
      `Remove ${employee.fullName} from ${selectedProject.projectName}?`
    );

    if (!confirmed) return;

    setActionError("");
    setActionSuccess("");

    try {
      const user = auth.currentUser;

      if (!user) {
        throw new Error("You must be signed in.");
      }

      const token = await user.getIdToken();

      const response = await fetch(
        "/.netlify/functions/remove-project-assignment",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            projectId: selectedProject.projectId,
            employeeId: employee.employeeId,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || "Unable to remove employee."
        );
      }

      setActionSuccess("Employee removed from the project.");
      refreshProjects();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Unable to remove employee."
      );
    }
  }

  function openProject(project: ProjectRecord) {
    setSelectedProject(project);
    setActionError("");
    setActionSuccess("");
    setSelectedEmployeeId("");
  }

  function returnToOverview() {
    setSelectedProject(null);
    setActionError("");
    setActionSuccess("");
  }

  function renderUrgencyBadge(targetDate: string) {
    const urgency = getTargetUrgency(targetDate);

    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          width: "fit-content",
          padding: "7px 13px",
          borderRadius: "7px",
          fontSize: "12px",
          fontWeight: 600,
          color: urgency.color,
          background: urgency.background,
          marginTop: "5px",
        }}
      >
        {urgency.label}
      </span>
    );
  }

  function renderProjectModal() {
    return (
      <div
        role="presentation"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            closeProjectForm();
          }
        }}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 1000,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "20px",
          background: "rgba(0,0,0,0.65)",
          overflowY: "auto",
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-form-title"
          style={{
            width: "100%",
            maxWidth: "600px",
            padding: "26px",
            borderRadius: "14px",
            background: "var(--surface-color, #1c1c1c)",
            border: "1px solid var(--border-color, #444)",
            boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
              marginBottom: "22px",
            }}
          >
            <div>
              <h2 id="project-form-title" style={{ margin: 0 }}>
                {editingProject ? "Edit Project" : "Create Project"}
              </h2>
              <p
                style={{
                  margin: "6px 0 0",
                  fontSize: "13px",
                  opacity: 0.7,
                }}
              >
                {editingProject
                  ? "Update the project's information."
                  : "Add a new project to your organization."}
              </p>
            </div>

            <button
              type="button"
              className="secondary-button"
              onClick={closeProjectForm}
              disabled={savingProject}
              aria-label="Close project form"
            >
              <X size={18} />
            </button>
          </div>

          <div style={{ display: "grid", gap: "16px" }}>
            <label style={{ display: "grid", gap: "7px" }}>
              <strong style={{ fontSize: "13px" }}>
                Project Name *
              </strong>
              <input
                type="text"
                maxLength={150}
                value={projectForm.projectName}
                onChange={(event) =>
                  updateProjectForm("projectName", event.target.value)
                }
                placeholder="Enter project name"
                style={FORM_INPUT_STYLE}
              />
            </label>

            <label style={{ display: "grid", gap: "7px" }}>
              <strong style={{ fontSize: "13px" }}>
                Description
              </strong>
              <textarea
                maxLength={5000}
                rows={4}
                value={projectForm.description}
                onChange={(event) =>
                  updateProjectForm("description", event.target.value)
                }
                placeholder="Describe the project..."
                style={{
                  ...FORM_INPUT_STYLE,
                  resize: "vertical",
                }}
              />
            </label>

            <label style={{ display: "grid", gap: "7px" }}>
              <strong style={{ fontSize: "13px" }}>
                Project Status
              </strong>
              <select
                value={projectForm.status}
                onChange={(event) =>
                  updateProjectForm("status", event.target.value)
                }
                style={FORM_INPUT_STYLE}
              >
                {PROJECT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>

            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(180px, 1fr))",
                gap: "12px",
              }}
            >
              <label style={{ display: "grid", gap: "7px" }}>
                <strong style={{ fontSize: "13px" }}>
                  Start Date
                </strong>
                <input
                  type="date"
                  value={projectForm.startDate}
                  onChange={(event) =>
                    updateProjectForm("startDate", event.target.value)
                  }
                  style={FORM_INPUT_STYLE}
                />
              </label>

              <label style={{ display: "grid", gap: "7px" }}>
                <strong style={{ fontSize: "13px" }}>
                  Target Date
                </strong>
                <input
                  type="date"
                  value={projectForm.targetDate}
                  onChange={(event) =>
                    updateProjectForm("targetDate", event.target.value)
                  }
                  style={FORM_INPUT_STYLE}
                />
              </label>
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              style={{
                color: "#ef4444",
                fontSize: "13px",
                marginTop: "16px",
              }}
            >
              {formError}
            </p>
          )}

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: "10px",
              marginTop: "24px",
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              className="secondary-button"
              onClick={closeProjectForm}
              disabled={savingProject}
            >
              Cancel
            </button>

            <button
              type="button"
              className="primary-button"
              onClick={saveProject}
              disabled={savingProject}
            >
              {savingProject
                ? "Saving..."
                : editingProject
                  ? "Save Changes"
                  : "Create Project"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (refreshedSelectedProject) {
    const project = refreshedSelectedProject;

    const availableEmployees = employeeOptions.filter(
      (employee) =>
        !project.assignedEmployees.some(
          (assigned) =>
            assigned.employeeId === employee.employeeId
        )
    );

    return (
      <div className="departments-page">
        <button
          type="button"
          className="secondary-button"
          onClick={returnToOverview}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            marginBottom: "22px",
          }}
        >
          <ArrowLeft size={17} />
          Back to Projects
        </button>

        <div
          className="department-card"
          style={{
            maxWidth: "900px",
            width: "100%",
            margin: "0 auto",
            padding: "28px",
            cursor: "default",
            position: "relative",
            overflow: "visible",
          }}
        >
          {renderProjectWarningIcon(project.targetDate)}

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: "16px",
              flexWrap: "wrap",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "14px",
              }}
            >
              <div className="department-icon">
                <FolderKanban size={25} />
              </div>

              <div>
                <h2 style={{ margin: 0 }}>
                  {project.projectName}
                </h2>
                <span style={{ fontSize: "13px", opacity: 0.7 }}>
                  Project Profile
                </span>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                flexWrap: "wrap",
              }}
            >
              <span
                className={`department-status ${getStatusClass(
                  project.status
                )}`}
              >
                {project.status}
              </span>

              {canManageProjects && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => openEditForm(project)}
                >
                  <Pencil size={15} />
                  Edit Project
                </button>
              )}
            </div>
          </div>

          {project.description && (
            <p
              style={{
                marginTop: "22px",
                lineHeight: 1.7,
                whiteSpace: "pre-wrap",
              }}
            >
              {project.description}
            </p>
          )}

          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "12px",
              marginTop: "24px",
            }}
          >
            <div
              style={{
                padding: "15px",
                borderRadius: "10px",
                background:
                  "var(--surface-secondary, rgba(128,128,128,0.08))",
              }}
            >
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "7px",
                  fontSize: "13px",
                  opacity: 0.7,
                }}
              >
                <CalendarDays size={15} />
                Start Date
              </span>
              <strong style={{ display: "block", marginTop: "8px" }}>
                {formatDate(project.startDate)}
              </strong>
            </div>

            <div
              style={{
                padding: "15px",
                borderRadius: "10px",
                background:
                  "var(--surface-secondary, rgba(128,128,128,0.08))",
              }}
            >
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "7px",
                  fontSize: "13px",
                  opacity: 0.7,
                }}
              >
                <Clock size={15} />
                Target Date
              </span>

              <strong style={{ display: "block", marginTop: "8px" }}>
                {formatDate(project.targetDate)}
              </strong>

              <div style={{ marginTop: "9px" }}>
                {renderUrgencyBadge(project.targetDate)}
              </div>
            </div>

            <div
              style={{
                padding: "15px",
                borderRadius: "10px",
                background:
                  "var(--surface-secondary, rgba(128,128,128,0.08))",
              }}
            >
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "7px",
                  fontSize: "13px",
                  opacity: 0.7,
                }}
              >
                <Users size={15} />
                Assigned Employees
              </span>
              <strong style={{ display: "block", marginTop: "8px" }}>
                {project.assignedEmployeeCount}
              </strong>
            </div>
          </div>

          <div
            style={{
              borderTop: "1px solid var(--border-color, #333)",
              marginTop: "26px",
              paddingTop: "22px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                marginBottom: "16px",
              }}
            >
              <h3
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "9px",
                  margin: 0,
                }}
              >
                <Users size={19} />
                Project Team
              </h3>

              <span style={{ fontSize: "13px", opacity: 0.7 }}>
                {project.assignedEmployeeCount} Assigned
              </span>
            </div>

            {canManageProjects && (
              <div
                style={{
                  display: "flex",
                  gap: "10px",
                  flexWrap: "wrap",
                  marginBottom: "18px",
                }}
              >
                <select
                  value={selectedEmployeeId}
                  onChange={(event) =>
                    setSelectedEmployeeId(event.target.value)
                  }
                  style={{
                    flex: "1 1 220px",
                    minWidth: 0,
                    padding: "11px 12px",
                    borderRadius: "8px",
                    border: "1px solid var(--border-color, #444)",
                    background: "var(--surface-secondary, transparent)",
                    color: "inherit",
                  }}
                >
                  <option value="">Select an employee...</option>

                  {availableEmployees.map((employee) => (
                    <option
                      key={employee.employeeId}
                      value={employee.employeeId}
                    >
                      {employee.fullName} — {employee.department}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className="primary-button"
                  onClick={assignEmployee}
                  disabled={
                    !selectedEmployeeId || assigningEmployee
                  }
                >
                  <UserPlus size={16} />
                  {assigningEmployee ? "Assigning..." : "Assign Employee"}
                </button>
              </div>
            )}

            {actionError && (
              <p role="alert" style={{ color: "#ef4444", fontSize: "13px" }}>
                {actionError}
              </p>
            )}

            {actionSuccess && (
              <p role="status" style={{ color: "#22c55e", fontSize: "13px" }}>
                {actionSuccess}
              </p>
            )}

            {project.assignedEmployees.length > 0 ? (
              <div style={{ display: "grid", gap: "10px" }}>
                {project.assignedEmployees.map((employee) => (
                  <div
                    key={employee.employeeId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                      padding: "13px",
                      borderRadius: "10px",
                      background:
                        "var(--surface-secondary, rgba(128,128,128,0.08))",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                      }}
                    >
                      <UserRound size={19} />

                      <div>
                        <strong>
                          {employee.fullName || "Unnamed Employee"}
                        </strong>
                        <p
                          style={{
                            margin: "4px 0 0",
                            fontSize: "13px",
                            opacity: 0.7,
                          }}
                        >
                          {employee.position || "No Position Assigned"}
                          {employee.department
                            ? ` • ${employee.department}`
                            : ""}
                        </p>
                      </div>
                    </div>

                    {canManageProjects && (
                      <button
                        type="button"
                        className="secondary-button"
                        title="Remove employee from project"
                        onClick={() => removeEmployee(employee)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                        }}
                      >
                        <Trash2 size={15} />
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="department-empty-state">
                <Users size={26} />
                <strong>No Assigned Employees</strong>
                <span>
                  No employees are currently assigned to this project.
                </span>
              </div>
            )}
          </div>

          <div
            style={{
              borderTop: "1px solid var(--border-color, #333)",
              marginTop: "24px",
              paddingTop: "18px",
              display: "flex",
              justifyContent: "space-between",
              gap: "12px",
              flexWrap: "wrap",
              fontSize: "12px",
              opacity: 0.65,
            }}
          >
            <span>Created: {formatDate(project.createdAt)}</span>
            <span>Last Updated: {formatDate(project.updatedAt)}</span>
          </div>
        </div>

        {showProjectForm && renderProjectModal()}
      </div>
    );
  }

  return (
    <div className="departments-page">
      <div
        className="departments-toolbar"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "16px",
          flexWrap: "wrap",
        }}
      >
        <div className="departments-stats">
          <div className="department-stat">
            <FolderKanban size={19} />
            <div>
              <strong>{projects.length}</strong>
              <span>Total Projects</span>
            </div>
          </div>

          <div className="department-stat">
            <Clock size={19} />
            <div>
              <strong>{activeProjects}</strong>
              <span>Active Projects</span>
            </div>
          </div>

          <div className="department-stat">
            <CheckCircle2 size={19} />
            <div>
              <strong>{completedProjects}</strong>
              <span>Completed / Released</span>
            </div>
          </div>

          <div className="department-stat">
            <Users size={19} />
            <div>
              <strong>{totalAssignments}</strong>
              <span>Project Assignments</span>
            </div>
          </div>
        </div>

        {canManageProjects && (
          <button
            type="button"
            className="primary-button"
            onClick={openCreateForm}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <Plus size={17} />
            Create Project
          </button>
        )}
      </div>

      <div className="departments-search">
        <Search size={17} />
        <input
          type="text"
          placeholder="Search projects, descriptions, or employees..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      <div className="departments-results-heading">
        <div>
          <h2>Organization Projects</h2>
          <p>
            {canManageProjects
              ? "Manage projects, timelines, and employee assignments."
              : `Projects assigned to ${currentEmployee?.fullName || "you"}.`}
          </p>
        </div>

        <span>{filteredProjects.length} projects</span>
      </div>

      {loading ? (
        <div className="department-empty-state">
          <RefreshCw size={26} />
          <strong>Loading Projects</strong>
          <span>
            Retrieving project information from Google Sheets.
          </span>
        </div>
      ) : error ? (
        <div className="department-empty-state">
          <FolderKanban size={30} />
          <strong>Unable to Load Projects</strong>
          <span>{error}</span>

          <button
            type="button"
            className="primary-button"
            onClick={refreshProjects}
            style={{ marginTop: "12px" }}
          >
            <RefreshCw size={16} />
            Try Again
          </button>
        </div>
      ) : filteredProjects.length > 0 ? (
        <div className="department-card-grid">
          {filteredProjects.map((project) => (
            <div
              className="department-card"
              key={project.projectId}
              role="button"
              tabIndex={0}
              onClick={() => openProject(project)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  openProject(project);
                }
              }}
              style={{
                cursor: "pointer",
                position: "relative",
                overflow: "visible",
              }}
            >
              {renderProjectWarningIcon(project.targetDate)}

              <div className="department-card-top">
                <div className="department-icon">
                  <FolderKanban size={22} />
                </div>

                <span
                  className={`department-status ${getStatusClass(
                    project.status
                  )}`}
                >
                  {project.status}
                </span>
              </div>

              <h3>{project.projectName || "Unnamed Project"}</h3>

              {project.description && (
                <p
                  style={{
                    fontSize: "13px",
                    opacity: 0.7,
                    lineHeight: 1.5,
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                  }}
                >
                  {project.description}
                </p>
              )}

              <div
                style={{
                  display: "grid",
                  gap: "9px",
                  marginTop: "14px",
                  fontSize: "13px",
                }}
              >
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "7px",
                    opacity: 0.75,
                  }}
                >
                  <CalendarDays size={15} />
                  Target: {formatDate(project.targetDate)}
                </span>

                {renderUrgencyBadge(project.targetDate)}
              </div>

              <div className="department-card-footer">
                <span>
                  <Users size={15} />
                  {project.assignedEmployeeCount} Employees
                </span>

                <span style={{ fontSize: "13px", opacity: 0.7 }}>
                  View Project →
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="department-empty-state">
          <FolderKanban size={30} />
          <strong>
            {search ? "No Projects Found" : "No Projects Available"}
          </strong>
          <span>
            {search
              ? "Try a different search."
              : canManageProjects
                ? "Create a project to get started."
                : "You have not been assigned to any projects yet."}
          </span>
        </div>
      )}

      {showProjectForm && renderProjectModal()}
    </div>
  );
}
