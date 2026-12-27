
import { useEffect, useState } from "react";
import {
  Building2,
  Plus,
  Search,
  Trash2,
  X,
  Users,
  UserRound,
} from "lucide-react";

const STORAGE_KEY = "royal-pixel-central-database-v1";

type DepartmentRecord = {
  id: string;
  name?: string;
  director?: string;
  active?: boolean;
  [key: string]: string | number | boolean | undefined;
};

type StaffRecord = {
  id: string;
  name?: string;
  department?: string;
};

type TableData = {
  id: string;
  fields?: {
    id: string;
    name: string;
    type: string;
    options?: string[];
  }[];
  records?: DepartmentRecord[];
};

function readTables(): TableData[] {
  try {
    return JSON.parse(
      localStorage.getItem(STORAGE_KEY) || "[]"
    ) as TableData[];
  } catch {
    return [];
  }
}

export default function Departments() {
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState("");
  const [director, setDirector] = useState("");
  const [active, setActive] = useState(true);

  useEffect(() => {
    const tables = readTables();

    const departmentTable = tables.find(
      (table) => table.id === "departments"
    );

    const staffTable = tables.find(
      (table) => table.id === "staff"
    );

    setDepartments(departmentTable?.records || []);
    setStaff((staffTable?.records || []) as StaffRecord[]);
  }, []);

  function saveDepartments(updated: DepartmentRecord[]) {
    const tables = readTables();

    const updatedTables = tables.map((table) =>
      table.id === "departments"
        ? { ...table, records: updated }
        : table
    );

    localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedTables));
    setDepartments(updated);
  }

  function addDepartment() {
    if (!name.trim()) {
      alert("Please enter a department name.");
      return;
    }

    const duplicate = departments.some(
      (department) =>
        department.name?.toLowerCase() === name.trim().toLowerCase()
    );

    if (duplicate) {
      alert("A department with that name already exists.");
      return;
    }

    const newDepartment: DepartmentRecord = {
      id: `department-${Date.now()}`,
      name: name.trim(),
      director: director.trim(),
      active,
    };

    saveDepartments([...departments, newDepartment]);

    setName("");
    setDirector("");
    setActive(true);
    setShowModal(false);
  }
function toggleDepartmentStatus(id: string) {
  const updated = departments.map((department) =>
    department.id === id
      ? { ...department, active: !department.active }
      : department
  );

  saveDepartments(updated);
}
  function deleteDepartment(id: string) {
    const department = departments.find((item) => item.id === id);

    if (!department) return;

    const confirmed = window.confirm(
      `Are you sure you want to delete ${department.name}?`
    );

    if (!confirmed) return;

    saveDepartments(
      departments.filter((item) => item.id !== id)
    );
  }

  const filteredDepartments = departments.filter((department) =>
    `${department.name || ""} ${department.director || ""}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const activeCount = departments.filter(
    (department) => department.active === true
  ).length;

  const inactiveCount = departments.length - activeCount;

  function getMemberCount(departmentName: string) {
    return staff.filter(
      (person) =>
        person.department?.toLowerCase() ===
        departmentName.toLowerCase()
    ).length;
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

        <button
          className="primary-button"
          onClick={() => setShowModal(true)}
        >
          <Plus size={17} />
          Add Department
        </button>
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
          <p>Manage your company's departments and leadership.</p>
        </div>
        <span>{filteredDepartments.length} departments</span>
      </div>

      {filteredDepartments.length > 0 ? (
        <div className="department-card-grid">
          {filteredDepartments.map((department) => (
            <div className="department-card" key={department.id}>
              <div className="department-card-top">
                <div className="department-icon">
                  <Building2 size={22} />
                </div>

<button
  type="button"
  className={`department-status ${
    department.active ? "active" : "inactive"
  }`}
  onClick={() => toggleDepartmentStatus(department.id)}
  title="Click to change department status"
>
  {department.active ? "Active" : "Inactive"}
</button>
              </div>

              <h3>{department.name || "Unnamed Department"}</h3>

              <div className="department-director">
                <UserRound size={15} />
                <span>
                  {department.director || "No director assigned"}
                </span>
              </div>

              <div className="department-card-footer">
                <span>
                  <Users size={15} />
                  {getMemberCount(department.name || "")} Members
                </span>

                <button
                  className="department-delete"
                  title="Delete department"
                  onClick={() => deleteDepartment(department.id)}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="department-empty-state">
          <Building2 size={30} />
          <strong>
            {search ? "No departments found" : "No departments yet"}
          </strong>
          <span>
            {search
              ? "Try a different search."
              : "Create your first department to get started."}
          </span>
        </div>
      )}

      {showModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowModal(false)}
        >
          <div
            className="create-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-heading">
              <div>
                <h2>Create Department</h2>
                <p>Add a new department to your organization.</p>
              </div>

              <button
                className="icon-button"
                onClick={() => setShowModal(false)}
              >
                <X size={19} />
              </button>
            </div>

            <div className="modal-field">
              <label>Department Name</label>
              <input
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Human Resources"
              />
            </div>

            <div className="modal-field">
              <label>Department Director</label>
              <input
                value={director}
                onChange={(event) => setDirector(event.target.value)}
                placeholder="Enter director's name"
              />
            </div>

            <label className="department-active-toggle">
              <input
                type="checkbox"
                checked={active}
                onChange={(event) => setActive(event.target.checked)}
              />
              Department is active
            </label>

            <div className="modal-actions">
              <button
                className="secondary-button"
                onClick={() => setShowModal(false)}
              >
                Cancel
              </button>

              <button
                className="primary-button"
                onClick={addDepartment}
              >
                <Plus size={16} />
                Create Department
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
