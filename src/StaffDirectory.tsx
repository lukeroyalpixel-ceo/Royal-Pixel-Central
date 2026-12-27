import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Plus,
  Users,
  Building2,
  CalendarDays,
  Trash2,
  X,
  UserRound,
} from "lucide-react";

type StaffRecord = {
  id: string;
  [key: string]: string | number | boolean;
};

type StaffTable = {
  id: string;
  name: string;
  fields: { id: string; name: string; type: string }[];
  records: StaffRecord[];
};

const STORAGE_KEY = "royal-pixel-central-database-v1";

export default function StaffDirectory() {
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("All Departments");
  const [showAdd, setShowAdd] = useState(false);

  const [fullName, setFullName] = useState("");
  const [position, setPosition] = useState("");
 const [department, setDepartment] = useState("");
const [availableDepartments, setAvailableDepartments] = useState<string[]>([]);
  const [status, setStatus] = useState("Active");
  const [startDate, setStartDate] = useState("");

useEffect(() => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const tables: StaffTable[] = saved ? JSON.parse(saved) : [];

    const staffTable = tables.find((table) => table.id === "staff");
    const departmentTable = tables.find(
      (table) => table.id === "departments"
    );

    setStaff(staffTable?.records ?? []);

    const activeDepartments = (departmentTable?.records ?? [])
      .filter((record) => record.active === true)
      .map((record) => String(record.name ?? "").trim())
      .filter(Boolean);

    setAvailableDepartments(activeDepartments);

    setDepartment((current) =>
      activeDepartments.includes(current)
        ? current
        : activeDepartments[0] ?? ""
    );
  } catch {
    setStaff([]);
    setAvailableDepartments([]);
  }

  setLoaded(true);
}, []);

  function saveStaff(updatedStaff: StaffRecord[]) {
    const saved = localStorage.getItem(STORAGE_KEY);
    const tables: StaffTable[] = saved ? JSON.parse(saved) : [];
    const staffTable = tables.find((table) => table.id === "staff");

    if (!staffTable) {
      window.alert("The Staff Directory table could not be found.");
      return;
    }

    const updatedTables = tables.map((table) =>
      table.id === "staff"
        ? { ...table, records: updatedStaff }
        : table
    );

    localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedTables));
    setStaff(updatedStaff);
  }

  function addStaff(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!fullName.trim() || !position.trim()) return;

    const newRecord: StaffRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: fullName.trim(),
      position: position.trim(),
      department,
      status,
      startDate,
    };

    saveStaff([...staff, newRecord]);

    setFullName("");
    setPosition("");
   setDepartment(availableDepartments[0] ?? "");
    setStatus("Active");
    setStartDate("");
    setShowAdd(false);
  }

  function deleteStaff(id: string) {
    if (!window.confirm("Remove this staff member from the directory?")) return;
    saveStaff(staff.filter((person) => person.id !== id));
  }

  const departments = useMemo(
    () => [
      "All Departments",
      ...Array.from(
        new Set(staff.map((person) => String(person.department ?? "")).filter(Boolean))
      ).sort(),
    ],
    [staff]
  );

  const filteredStaff = useMemo(() => {
    return staff.filter((person) => {
      const matchesSearch = [
        person.name,
        person.position,
        person.department,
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
    (person) => person.status === "Active"
  ).length;

  if (!loaded) return null;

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
          onClick={() => setShowAdd(true)}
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
            placeholder="Search by name, position, or department..."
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

      {filteredStaff.length > 0 ? (
        <div className="staff-card-grid">
          {filteredStaff.map((person) => {
            const name = String(person.name ?? "Unnamed Staff Member");
            const initials = name
              .split(" ")
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0])
              .join("")
              .toUpperCase();

            return (
              <div className="staff-profile-card" key={person.id}>
                <div className="staff-profile-top">
                  <div className="staff-avatar">{initials || "?"}</div>

                  <span
                    className={`staff-status ${
                      String(person.status).toLowerCase().replace(/\s+/g, "-")
                    }`}
                  >
                    {String(person.status || "Unspecified")}
                  </span>

                  <button
                    className="staff-delete-button"
                    title="Remove staff member"
                    onClick={() => deleteStaff(person.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                <div className="staff-profile-info">
                  <h3>{name}</h3>
                  <p>{String(person.position || "No position assigned")}</p>
                </div>

                <div className="staff-profile-details">
                  <div>
                    <Building2 size={15} />
                    <span>
                      {String(person.department || "No department")}
                    </span>
                  </div>

                  <div>
                    <CalendarDays size={15} />
                    <span>
                      {person.startDate
                        ? `Joined ${String(person.startDate)}`
                        : "Start date not provided"}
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
          <h3>{staff.length === 0 ? "No staff members yet" : "No matching staff found"}</h3>
          <p>
            {staff.length === 0
              ? "Add your first staff member to begin building your personnel directory."
              : "Try changing your search or department filter."}
          </p>
          {staff.length === 0 && (
            <button
              className="primary-button"
              onClick={() => setShowAdd(true)}
            >
              <Plus size={17} />
              Add Staff Member
            </button>
          )}
        </div>
      )}

      {showAdd && (
        <div className="modal-backdrop">
          <form className="create-modal" onSubmit={addStaff}>
            <div className="modal-heading">
              <div>
                <h2>Add Staff Member</h2>
                <p>Create a new personnel record.</p>
              </div>

              <button
                type="button"
                className="modal-close"
                onClick={() => setShowAdd(false)}
              >
                <X size={19} />
              </button>
            </div>

            <label>Full Name</label>
            <input
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Enter full name"
              required
            />

            <label>Position</label>
            <input
              value={position}
              onChange={(event) => setPosition(event.target.value)}
              placeholder="e.g. Department Supervisor"
              required
            />

<label>Department</label>
<select
  value={department}
  onChange={(event) => setDepartment(event.target.value)}
>
  {availableDepartments.length > 0 ? (
    availableDepartments.map((name) => (
      <option key={name} value={name}>
        {name}
      </option>
    ))
  ) : (
    <option value="">
      No active departments available
    </option>
  )}
</select>

            <label>Status</label>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option>Active</option>
              <option>On Leave</option>
              <option>Inactive</option>
            </select>

            <label>Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />

            <div className="modal-actions">
              <button
                type="button"
                className="cancel-button"
                onClick={() => setShowAdd(false)}
              >
                Cancel
              </button>

              <button type="submit" className="primary-button">
                <Plus size={16} />
                Add Staff Member
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}