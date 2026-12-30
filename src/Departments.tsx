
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

            <span
              className={`department-status ${
                selectedDepartment.isActive ? "active" : "inactive"
              }`}
            >
              {selectedDepartment.isActive ? "Active" : "Inactive"}
            </span>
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
