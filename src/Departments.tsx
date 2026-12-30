
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Search,
  Users,
  UserRound,
  RefreshCw,
} from "lucide-react";
import { auth } from "./firebase";
import PersonnelRequests from "./PersonnelRequests";

type DepartmentEmployee = {
  employeeId: string;
  firstName: string;
  lastName: string;
  fullName: string;
  position: string;
  role: string;
};

type DepartmentRecord = {
  departmentId: string;
  departmentName: string;
  description: string;
  isActive: boolean;
  director: DepartmentEmployee | null;
  members: DepartmentEmployee[];
  memberCount: number;
};

type DepartmentsResponse = {
  success: boolean;
  departments?: DepartmentRecord[];
  permissions?: {
    canEditDepartmentDetails?: boolean;
    canChangeDepartmentHeads?: boolean;
  };
  error?: string;
};

export default function Departments() {
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [search, setSearch] = useState("");
  const [selectedDepartment, setSelectedDepartment] =
    useState<DepartmentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [permissions, setPermissions] = useState({ canEditDepartmentDetails: false, canChangeDepartmentHeads: false });
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showHeadModal, setShowHeadModal] = useState(false);
  const [departmentForm, setDepartmentForm] = useState({ departmentName: "", description: "", isActive: true });
  const [headEmployeeId, setHeadEmployeeId] = useState("");
  const [savingDepartment, setSavingDepartment] = useState(false);
  const [departmentActionError, setDepartmentActionError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadDepartments() {
      setLoading(true);
      setError("");

      try {
        const user = auth.currentUser;

        if (!user) {
          throw new Error("You must be signed in to view departments.");
        }

        const token = await user.getIdToken();

        const response = await fetch(
          "/.netlify/functions/get-departments",
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          }
        );

        const data =
          (await response.json()) as DepartmentsResponse;

        if (!response.ok || !data.success) {
          throw new Error(
            data.error || "Unable to retrieve departments."
          );
        }

        if (!cancelled) {
          setDepartments(data.departments || []);
          setPermissions({
            canEditDepartmentDetails: data.permissions?.canEditDepartmentDetails === true,
            canChangeDepartmentHeads: data.permissions?.canChangeDepartmentHeads === true,
          });
          setSelectedDepartment((current) =>
            current
              ? (data.departments || []).find((item: DepartmentRecord) => item.departmentId === current.departmentId) || null
              : null
          );
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to retrieve departments."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadDepartments();

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const filteredDepartments = departments.filter((department) => {
    const searchText = [
      department.departmentName,
      department.description,
      department.director?.fullName || "",
    ]
      .join(" ")
      .toLowerCase();

    return searchText.includes(search.toLowerCase());
  });

  const activeCount = departments.filter(
    (department) => department.isActive
  ).length;

  const inactiveCount = departments.length - activeCount;

  async function saveDepartmentChange(action: "update-details" | "change-head") {
    setSavingDepartment(true);
    setDepartmentActionError("");
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("You must be signed in to perform this action.");
      const token = await user.getIdToken();
      const response = await fetch("/.netlify/functions/update-department", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          departmentId: selectedDepartment?.departmentId,
          ...(action === "update-details" ? departmentForm : { employeeId: headEmployeeId }),
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Unable to update the department.");
      setShowDetailsModal(false);
      setShowHeadModal(false);
      setReloadKey((value) => value + 1);
    } catch (err) {
      setDepartmentActionError(err instanceof Error ? err.message : "Unable to update the department.");
    } finally {
      setSavingDepartment(false);
    }
  }

  function openDepartment(department: DepartmentRecord) {
    setSelectedDepartment(department);
  }

  function returnToOverview() {
    setSelectedDepartment(null);
  }

  if (selectedDepartment) {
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
          Back to Departments
        </button>

        <div
          className="department-card"
          style={{
            maxWidth: "850px",
            width: "100%",
            margin: "0 auto",
            padding: "28px",
            cursor: "default",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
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
                <Building2 size={25} />
              </div>

              <div>
                <h2 style={{ margin: 0 }}>
                  {selectedDepartment.departmentName}
                </h2>
                <span style={{ fontSize: "13px", opacity: 0.7 }}>
                  Department Profile
                </span>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span
                className={`department-status ${
                  selectedDepartment.isActive ? "active" : "inactive"
                }`}
              >
                {selectedDepartment.isActive ? "Active" : "Inactive"}
              </span>
              {permissions.canEditDepartmentDetails && <button type="button" className="secondary-button" onClick={() => {
                setDepartmentForm({ departmentName: selectedDepartment.departmentName, description: selectedDepartment.description, isActive: selectedDepartment.isActive });
                setDepartmentActionError("");
                setShowDetailsModal(true);
              }}>Edit Department</button>}
              {permissions.canChangeDepartmentHeads && <button type="button" className="secondary-button" onClick={() => {
                setHeadEmployeeId(selectedDepartment.director?.employeeId || "");
                setDepartmentActionError("");
                setShowHeadModal(true);
              }}>Change Department Head</button>}
            </div>
          </div>

          {selectedDepartment.description && (
            <p
              style={{
                marginTop: "22px",
                lineHeight: 1.6,
              }}
            >
              {selectedDepartment.description}
            </p>
          )}

          <div
            style={{
              borderTop: "1px solid var(--border-color, #333)",
              marginTop: "24px",
              paddingTop: "22px",
            }}
          >
            <h3
              style={{
                display: "flex",
                alignItems: "center",
                gap: "9px",
                marginTop: 0,
              }}
            >
              <UserRound size={19} />
              Department Director
            </h3>

            {selectedDepartment.director ? (
              <div
                style={{
                  padding: "14px",
                  borderRadius: "10px",
                  background: "var(--surface-secondary, rgba(128,128,128,0.08))",
                }}
              >
                <strong>
                  {selectedDepartment.director.fullName ||
                    "Unnamed Employee"}
                </strong>
                <p style={{ margin: "5px 0 0", opacity: 0.7 }}>
                  {selectedDepartment.director.position}
                </p>
              </div>
            ) : (
              <p style={{ opacity: 0.7 }}>
                No Director Assigned
              </p>
            )}
          </div>

          <div
            style={{
              borderTop: "1px solid var(--border-color, #333)",
              marginTop: "24px",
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
                Department Members
              </h3>

              <span style={{ opacity: 0.7, fontSize: "13px" }}>
                {selectedDepartment.memberCount} Members
              </span>
            </div>

            {selectedDepartment.members.length > 0 ? (
              <div
                style={{
                  display: "grid",
                  gap: "10px",
                }}
              >
                {selectedDepartment.members.map((member) => (
                  <div
                    key={member.employeeId}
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
                          {member.fullName || "Unnamed Employee"}
                        </strong>
                        <p
                          style={{
                            margin: "4px 0 0",
                            fontSize: "13px",
                            opacity: 0.7,
                          }}
                        >
                          {member.position || "No Position Assigned"}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="department-empty-state">
                <Users size={26} />
                <strong>No Department Members</strong>
                <span>
                  There are currently no other active employees
                  assigned to this department.
                </span>
              </div>
            )}
          </div>
        </div>
        {showDetailsModal && <div className="staff-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingDepartment) setShowDetailsModal(false); }}>
          <div className="staff-management-modal" role="dialog" aria-modal="true">
            <div className="staff-modal-header"><div><div className="eyebrow">DEPARTMENT MANAGEMENT</div><h2>Edit Department</h2><p>Update department information.</p></div><button type="button" className="staff-modal-close" onClick={() => setShowDetailsModal(false)} disabled={savingDepartment}>×</button></div>
            {departmentActionError && <div className="staff-action-message error">{departmentActionError}</div>}
            <form onSubmit={(event) => { event.preventDefault(); void saveDepartmentChange("update-details"); }}>
              <div className="staff-form-grid">
                <label className="staff-form-full">Department Name<input required maxLength={150} value={departmentForm.departmentName} onChange={(event) => setDepartmentForm({ ...departmentForm, departmentName: event.target.value })} /></label>
                <label className="staff-form-full">Description<textarea maxLength={2000} value={departmentForm.description} onChange={(event) => setDepartmentForm({ ...departmentForm, description: event.target.value })} rows={5} /></label>
                <label className="staff-form-full">Department Status<select value={departmentForm.isActive ? "active" : "inactive"} onChange={(event) => setDepartmentForm({ ...departmentForm, isActive: event.target.value === "active" })}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
              </div>
              <div className="staff-modal-footer"><button type="button" className="secondary-button" onClick={() => setShowDetailsModal(false)} disabled={savingDepartment}>Cancel</button><button type="submit" className="primary-button" disabled={savingDepartment}>{savingDepartment ? "Saving..." : "Save Department"}</button></div>
            </form>
          </div>
        </div>}
        {showHeadModal && <div className="staff-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingDepartment) setShowHeadModal(false); }}>
          <div className="staff-management-modal" role="dialog" aria-modal="true">
            <div className="staff-modal-header"><div><div className="eyebrow">DEPARTMENT MANAGEMENT</div><h2>Change Department Head</h2><p>Select an active employee assigned to {selectedDepartment.departmentName}.</p></div><button type="button" className="staff-modal-close" onClick={() => setShowHeadModal(false)} disabled={savingDepartment}>×</button></div>
            {departmentActionError && <div className="staff-action-message error">{departmentActionError}</div>}
            <form onSubmit={(event) => { event.preventDefault(); void saveDepartmentChange("change-head"); }}>
              <label>Department Head<select required value={headEmployeeId} onChange={(event) => setHeadEmployeeId(event.target.value)}>
                <option value="">Select employee</option>
                {[...(selectedDepartment.director ? [selectedDepartment.director] : []), ...selectedDepartment.members].filter((employee, index, list) => list.findIndex((candidate) => candidate.employeeId === employee.employeeId) === index).map((employee) => <option key={employee.employeeId} value={employee.employeeId}>{employee.fullName || "Unnamed Employee"}{employee.position ? " — " + employee.position : ""}</option>)}
              </select></label>
              <div className="staff-modal-footer"><button type="button" className="secondary-button" onClick={() => setShowHeadModal(false)} disabled={savingDepartment}>Cancel</button><button type="submit" className="primary-button" disabled={savingDepartment}>{savingDepartment ? "Saving..." : "Save Department Head"}</button></div>
            </form>
          </div>
        </div>}
        <PersonnelRequests departmentId={selectedDepartment.departmentId} />
      </div>
    );
  }

  return (
    <div className="departments-page">
      <div className="departments-toolbar">
        <div className="departments-stats">
          <div className="department-stat">
            <Building2 size={19} />
            <div>
              <strong>{departments.length}</strong>
              <span>Total Departments</span>
            </div>
          </div>

          <div className="department-stat">
            <Users size={19} />
            <div>
              <strong>{activeCount}</strong>
              <span>Active Departments</span>
            </div>
          </div>

          <div className="department-stat">
            <UserRound size={19} />
            <div>
              <strong>{inactiveCount}</strong>
              <span>Inactive Departments</span>
            </div>
          </div>
        </div>
      </div>

      <div className="departments-search">
        <Search size={17} />
        <input
          type="text"
          placeholder="Search departments or directors..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      <div className="departments-results-heading">
        <div>
          <h2>Organization Departments</h2>
          <p>
            Explore your company's departments, leadership, and members.
          </p>
        </div>

        <span>{filteredDepartments.length} departments</span>
      </div>

      {loading ? (
        <div className="department-empty-state">
          <RefreshCw size={26} />
          <strong>Loading Departments</strong>
          <span>Retrieving department information from Google Sheets.</span>
        </div>
      ) : error ? (
        <div className="department-empty-state">
          <Building2 size={30} />
          <strong>Unable to Load Departments</strong>
          <span>{error}</span>

          <button
            type="button"
            className="primary-button"
            onClick={() => setReloadKey((value) => value + 1)}
            style={{ marginTop: "12px" }}
          >
            <RefreshCw size={16} />
            Try Again
          </button>
        </div>
      ) : filteredDepartments.length > 0 ? (
        <div className="department-card-grid">
          {filteredDepartments.map((department) => (
            <div
              className="department-card"
              key={department.departmentId}
              role="button"
              tabIndex={0}
              onClick={() => openDepartment(department)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  openDepartment(department);
                }
              }}
              style={{ cursor: "pointer" }}
            >
              <div className="department-card-top">
                <div className="department-icon">
                  <Building2 size={22} />
                </div>

                <span
                  className={`department-status ${
                    department.isActive ? "active" : "inactive"
                  }`}
                >
                  {department.isActive ? "Active" : "Inactive"}
                </span>
              </div>

              <h3>
                {department.departmentName || "Unnamed Department"}
              </h3>

              <div className="department-director">
                <UserRound size={15} />
                <span>
                  {department.director?.fullName ||
                    "No Director Assigned"}
                </span>
              </div>

              <div className="department-card-footer">
                <span>
                  <Users size={15} />
                  {department.memberCount} Members
                </span>

                <span style={{ fontSize: "13px", opacity: 0.7 }}>
                  View Department →
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="department-empty-state">
          <Building2 size={30} />
          <strong>
            {search ? "No Departments Found" : "No Departments Yet"}
          </strong>
          <span>
            {search
              ? "Try a different search."
              : "No department records were found in Google Sheets."}
          </span>
        </div>
      )}
      <PersonnelRequests />
    </div>
  );
}
