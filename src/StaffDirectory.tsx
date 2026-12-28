import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Plus,
  Users,
  Building2,
  CalendarDays,
  UserRound,
} from "lucide-react";
import { auth } from "./firebase";

type StaffRecord = {
  employeeId: string;
  username: string;
  firstName: string;
  lastName: string;
  fullName: string;
  position: string;
  departmentId: string;
  department: string;
  roleId: string;
  role: string;
  accountStatus: string;
  createdAt: string;
  lastLogin: string;
};

export default function StaffDirectory() {
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] =
    useState("All Departments");

  useEffect(() => {
    let cancelled = false;

    async function loadEmployees() {
      try {
        setLoaded(false);
        setError("");

        const user = auth.currentUser;

        if (!user) {
          throw new Error("You must be signed in to view employees.");
        }

        const token = await user.getIdToken();

        const response = await fetch(
          "/.netlify/functions/get-employees",
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || "Unable to retrieve employee records."
          );
        }

        if (!cancelled) {
          setStaff(data.employees || []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "An unexpected error occurred."
          );
        }
      } finally {
        if (!cancelled) {
          setLoaded(true);
        }
      }
    }

    loadEmployees();

    return () => {
      cancelled = true;
    };
  }, []);

  const departments = useMemo(
    () => [
      "All Departments",
      ...Array.from(
        new Set(
          staff
            .map((person) => person.department)
            .filter(
              (department) =>
                department && department !== "Unassigned"
            )
        )
      ).sort(),
    ],
    [staff]
  );

  const filteredStaff = useMemo(() => {
    return staff.filter((person) => {
      const matchesSearch = [
        person.fullName,
        person.username,
        person.position,
        person.department,
        person.role,
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase());

      const matchesDepartment =
        departmentFilter === "All Departments" ||
        person.department === departmentFilter;

      return matchesSearch && matchesDepartment;
    });
  }, [staff, search, departmentFilter]);

  const activeCount = staff.filter(
    (person) =>
      String(person.accountStatus).toLowerCase() === "active"
  ).length;

  if (!loaded) {
    return (
      <div className="staff-directory">
        <div className="staff-empty-state">
          <Users size={25} />
          <h3>Loading Staff Directory</h3>
          <p>Retrieving personnel records...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="staff-directory">
      <div className="staff-directory-toolbar">
        <div>
          <div className="eyebrow">PERSONNEL MANAGEMENT</div>
          <h2>Staff Directory</h2>
          <p>View and manage your organization's personnel.</p>
        </div>

        <button
          className="primary-button"
          disabled
          title="Employee creation will be enabled in the next step."
        >
          <Plus size={17} />
          Add Staff Member
        </button>
      </div>

      <div className="staff-stat-grid">
        <div className="staff-stat-card">
          <Users size={20} />
          <div>
            <strong>{staff.length}</strong>
            <span>Total Staff</span>
          </div>
        </div>

        <div className="staff-stat-card">
          <UserRound size={20} />
          <div>
            <strong>{activeCount}</strong>
            <span>Active Staff</span>
          </div>
        </div>

        <div className="staff-stat-card">
          <Building2 size={20} />
          <div>
            <strong>{departments.length - 1}</strong>
            <span>Departments</span>
          </div>
        </div>
      </div>

      <div className="staff-directory-filters">
        <div className="staff-search">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name, username, position, or department..."
          />
        </div>

        <select
          value={departmentFilter}
          onChange={(event) => setDepartmentFilter(event.target.value)}
        >
          {departments.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>

      <div className="staff-results-heading">
        <h3>All Personnel</h3>
        <span>{filteredStaff.length} staff members</span>
      </div>

      {error ? (
        <div className="staff-empty-state">
          <div className="staff-empty-icon">
            <Users size={25} />
          </div>
          <h3>Unable to Load Staff</h3>
          <p>{error}</p>
          <button
            className="primary-button"
            onClick={() => window.location.reload()}
          >
            Retry
          </button>
        </div>
      ) : filteredStaff.length > 0 ? (
        <div className="staff-card-grid">
          {filteredStaff.map((person) => {
            const name =
              person.fullName || "Unnamed Staff Member";

            const initials = name
              .split(" ")
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0])
              .join("")
              .toUpperCase();

            const status = person.accountStatus || "Unspecified";

            return (
              <div
                className="staff-profile-card"
                key={person.employeeId}
              >
                <div className="staff-profile-top">
                  <div className="staff-avatar">
                    {initials || "?"}
                  </div>

                  <span
                    className={`staff-status ${
                      status.toLowerCase().replace(/\s+/g, "-")
                    }`}
                  >
                    {status}
                  </span>
                </div>

                <div className="staff-profile-info">
                  <h3>{name}</h3>
                  <p>
                    {person.position || "No position assigned"}
                  </p>
                </div>

                <div className="staff-profile-details">
                  <div>
                    <Building2 size={15} />
                    <span>
                      {person.department || "No department"}
                    </span>
                  </div>

                  <div>
                    <UserRound size={15} />
                    <span>
                      {person.role || "No system role"}
                    </span>
                  </div>

                  <div>
                    <CalendarDays size={15} />
                    <span>
                      {person.createdAt
                        ? `Added ${String(person.createdAt).split("T")[0]}`
                        : "Date not provided"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="staff-empty-state">
          <div className="staff-empty-icon">
            <Users size={25} />
          </div>

          <h3>
            {staff.length === 0
              ? "No staff members yet"
              : "No matching staff found"}
          </h3>

          <p>
            {staff.length === 0
              ? "Employee records will appear here once they have been created."
              : "Try changing your search or department filter."}
          </p>
        </div>
      )}
    </div>
  );
}
