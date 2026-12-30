
import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Plus,
  Users,
  Building2,
  CalendarDays,
  UserRound,
  Pencil,
  KeyRound,
  Copy,
  X,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { auth } from "./firebase";

interface StaffDirectoryProps {
  onAddStaff: () => void;
}

type StaffRecord = {
  employeeId: string;
  username: string;
  firstName: string;
  lastName: string;
  fullName: string;
  position: string;
  title: string;
  departmentId: string;
  department: string;
  roleId: string;
  role: string;
  accountStatus: string;
  createdAt: string;
  lastLogin: string;
};

type DepartmentOption = {
  id: string;
  name: string;
};

type RoleOption = {
  id: string;
  name: string;
};

type Permissions = {
  canViewDirectory: boolean;
  canManageEmployees: boolean;
  canCreateEmployees: boolean;
  canEditOwnDepartment: boolean;
  isDirector: boolean;
  isHumanResources: boolean;
  departmentId: string;
  isAdministrator: boolean;
};

type TemporaryPassword = {
  username: string;
  password: string;
  message: string;
};

const initialPermissions: Permissions = {
  canViewDirectory: false,
  canManageEmployees: false,
  canCreateEmployees: false,
  canEditOwnDepartment: false,
  isDirector: false,
  isHumanResources: false,
  departmentId: "",
  isAdministrator: false,
};

export default function StaffDirectory({
  onAddStaff: _onAddStaff,
}: StaffDirectoryProps) {
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [permissions, setPermissions] =
    useState<Permissions>(initialPermissions);

  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] =
    useState("All Departments");

  const [showForm, setShowForm] = useState(false);
  const [editingEmployee, setEditingEmployee] =
    useState<StaffRecord | null>(null);

  const [saving, setSaving] = useState(false);
  const [resettingEmployeeId, setResettingEmployeeId] =
    useState("");

  const [temporaryPassword, setTemporaryPassword] =
    useState<TemporaryPassword | null>(null);

  const [form, setForm] = useState({
    username: "",
    firstName: "",
    lastName: "",
    position: "",
    title: "",
    departmentId: "",
    roleId: "",
    accountStatus: "Active",
    newPassword: "",
  });

  async function getAuthToken() {
    const user = auth.currentUser;

    if (!user) {
      throw new Error("You must be signed in to perform this action.");
    }

    return user.getIdToken();
  }

  async function loadEmployees() {
    setLoaded(false);
    setError("");
    setActionError("");

    try {
      const token = await getAuthToken();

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

      setStaff(data.employees || []);
      setPermissions({
        ...initialPermissions,
        ...(data.permissions || {}),
      });

      if (data.permissions?.canCreateEmployees || data.permissions?.isAdministrator) {
        await loadEmployeeOptions(token);
      } else {
        setDepartments([]);
        setRoles([]);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred."
      );
    } finally {
      setLoaded(true);
    }
  }

  async function loadEmployeeOptions(token: string) {
    const response = await fetch(
      "/.netlify/functions/get-employee-options",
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
        data.error || "Unable to retrieve department and role options."
      );
    }

    setDepartments(data.departments || []);
    setRoles(data.roles || []);
  }

  useEffect(() => {
    loadEmployees();
  }, []);

  const departmentNames = useMemo(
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
      const searchText = [
        person.fullName,
        person.username,
        person.position,
        person.department,
        person.role,
      ]
        .join(" ")
        .toLowerCase();

      const matchesSearch = searchText.includes(
        search.toLowerCase()
      );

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

  function resetForm() {
    setForm({
      username: "",
      firstName: "",
      lastName: "",
      position: "",
      title: "",
      departmentId: departments[0]?.id || "",
      roleId: roles[0]?.id || "",
      accountStatus: "Active",
      newPassword: "",
    });

    setEditingEmployee(null);
    setShowForm(false);
    setActionError("");
  }

  function openCreateForm() {
    setEditingEmployee(null);
    setActionError("");

    setForm({
      username: "",
      firstName: "",
      lastName: "",
      position: "",
      title: "",
      departmentId: departments[0]?.id || "",
      roleId: roles[0]?.id || "",
      accountStatus: "Active",
      newPassword: "",
    });

    setShowForm(true);
  }

  function openEditForm(person: StaffRecord) {
    setEditingEmployee(person);
    setActionError("");

    setForm({
      username: person.username || "",
      firstName: person.firstName || "",
      lastName: person.lastName || "",
      position: person.position || "",
      title: person.title || "",
      departmentId: person.departmentId || "",
      roleId: person.roleId || "",
      accountStatus: person.accountStatus || "Active",
      newPassword: "",
    });

    setShowForm(true);
  }

  async function handleSaveEmployee(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setSaving(true);
    setActionError("");
    setSuccessMessage("");

    try {
      const token = await getAuthToken();

      if (permissions.canEditOwnDepartment) {
        if (!editingEmployee) throw new Error("Directors cannot create employee accounts.");
        if (!form.position.trim() || !form.title.trim()) throw new Error("Position and Title are required.");
      } else {
        if (!form.username.trim()) throw new Error("A username is required.");
        if (!form.position.trim()) throw new Error("A position is required.");
        if (!form.departmentId) throw new Error("Please select a department.");
        if (!form.roleId) throw new Error("Please select a role.");
      }

      if (
        editingEmployee &&
        form.newPassword &&
        (
          form.newPassword.length < 12 ||
          !/[A-Z]/.test(form.newPassword) ||
          !/[a-z]/.test(form.newPassword) ||
          !/[0-9]/.test(form.newPassword)
        )
      ) {
        throw new Error(
          "A new password must be at least 12 characters and contain uppercase, lowercase, and numeric characters."
        );
      }

      if (!editingEmployee) {
        const displayName = [
          form.firstName.trim(),
          form.lastName.trim(),
        ]
          .filter(Boolean)
          .join(" ");

        if (!displayName) {
          throw new Error("Please enter the employee's name.");
        }

        const response = await fetch(
          "/.netlify/functions/create-employee",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              username: form.username.trim(),
              displayName,
              position: form.position.trim(),
              title: form.title.trim(),
              departmentId: form.departmentId,
              roleId: form.roleId,
            }),
          }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.error || "Unable to create the employee account."
          );
        }

        resetForm();

        setTemporaryPassword({
          username: form.username.trim(),
          password: data.temporaryPassword || "",
          message:
            "Employee account created successfully. Save this temporary password securely.",
        });

        await loadEmployees();
      } else {
        const response = await fetch(
          "/.netlify/functions/update-employee",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              employeeId: editingEmployee.employeeId,
              firstName: form.firstName.trim(),
              lastName: form.lastName.trim(),
              username: form.username.trim(),
              position: form.position.trim(),
              title: form.title.trim(),
              departmentId: form.departmentId,
              roleId: form.roleId,
              accountStatus: form.accountStatus,
              newPassword: form.newPassword || undefined,
            }),
          }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.error || "Unable to update the employee."
          );
        }

        const employeeUsername = form.username.trim();

        resetForm();
        setSuccessMessage(
          `${employeeUsername} was updated successfully.`
        );

        await loadEmployees();
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handlePasswordReset(person: StaffRecord) {
    const confirmed = window.confirm(
      `Reset the password for ${person.fullName || person.username}?\n\nA new temporary password will be generated, and the employee will be required to change it at their next sign-in.`
    );

    if (!confirmed) return;

    setResettingEmployeeId(person.employeeId);
    setActionError("");
    setSuccessMessage("");

    try {
      const token = await getAuthToken();

      const response = await fetch(
        "/.netlify/functions/reset-employee-password",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            employeeId: person.employeeId,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || "Unable to reset the employee password."
        );
      }

      setTemporaryPassword({
        username:
          data.employee?.username || person.username,
        password: data.temporaryPassword || "",
        message:
          "Password reset successfully. Save this temporary password securely. The employee must change it at their next sign-in.",
      });

      await loadEmployees();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred."
      );
    } finally {
      setResettingEmployeeId("");
    }
  }

  async function copyTemporaryPassword() {
    if (!temporaryPassword?.password) return;

    try {
      await navigator.clipboard.writeText(
        temporaryPassword.password
      );
      setSuccessMessage("Temporary password copied.");
    } catch {
      setActionError(
        "Unable to copy the password. Please select and copy it manually."
      );
    }
  }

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

  if (error) {
    return (
      <div className="staff-directory">
        <div className="staff-empty-state">
          <div className="staff-empty-icon">
            <Users size={25} />
          </div>
          <h3>Unable to Load Staff</h3>
          <p>{error}</p>
          <button
            className="primary-button"
            onClick={loadEmployees}
          >
            <RefreshCw size={16} />
            Retry
          </button>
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
          <p>
            View and manage your organization's personnel and accounts.
          </p>
        </div>

        {permissions.canCreateEmployees && (
          <button
            className="primary-button"
            onClick={openCreateForm}
          >
            <Plus size={17} />
            Add Staff Member
          </button>
        )}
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
            <strong>{departmentNames.length - 1}</strong>
            <span>Departments</span>
          </div>
        </div>
      </div>

      {permissions.canManageEmployees && (
        <div className="staff-management-notice">
          <ShieldCheck size={17} />
          <span>
            Employee account management access is enabled for your account.
          </span>
        </div>
      )}

      {actionError && (
        <div className="staff-action-message error">
          {actionError}
        </div>
      )}

      {successMessage && (
        <div className="staff-action-message success">
          {successMessage}
        </div>
      )}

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
          onChange={(event) =>
            setDepartmentFilter(event.target.value)
          }
        >
          {departmentNames.map((name) => (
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
            const name =
              person.fullName ||
              [person.firstName, person.lastName]
                .filter(Boolean)
                .join(" ") ||
              "Unnamed Staff Member";

            const status =
              person.accountStatus || "Unspecified";

            return (
              <div
                className="staff-profile-card"
                key={person.employeeId}
              >
                <div className="staff-profile-top">
                  <span
                    className={`staff-status ${
                      status.toLowerCase().replace(/\s+/g, "-")
                    }`}
                  >
                    {status}
                  </span>

                  {permissions.canManageEmployees && (!permissions.canEditOwnDepartment || person.departmentId === permissions.departmentId) && (
                    <div className="staff-card-actions">
                      <button
                        type="button"
                        title="Edit employee"
                        onClick={() => openEditForm(person)}
                      >
                        <Pencil size={15} />
                      </button>

                      {!permissions.canEditOwnDepartment && (!permissions.isHumanResources || person.departmentId === permissions.departmentId) && <button
                        type="button"
                        title="Reset password"
                        disabled={
                          resettingEmployeeId === person.employeeId
                        }
                        onClick={() => handlePasswordReset(person)}
                      >
                        {resettingEmployeeId === person.employeeId ? (
                          <RefreshCw size={15} />
                        ) : (
                          <KeyRound size={15} />
                        )}
                      </button>}
                    </div>
                  )}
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

                {permissions.canManageEmployees && (!permissions.canEditOwnDepartment || person.departmentId === permissions.departmentId) && (
                  <div className="staff-card-footer">
                    <span>@{person.username}</span>
                    <button
                      type="button"
                      onClick={() => openEditForm(person)}
                    >
                      Manage Account
                    </button>
                  </div>
                )}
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

      {showForm && (
        <div
          className="staff-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              resetForm();
            }
          }}
        >
          <div
            className="staff-management-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="staff-form-title"
          >
            <div className="staff-modal-header">
              <div>
                <div className="eyebrow">
                  PERSONNEL MANAGEMENT
                </div>
                <h2 id="staff-form-title">
                  {editingEmployee
                    ? "Edit Employee"
                    : "Create Employee"}
                </h2>
                <p>
                  {permissions.canEditOwnDepartment
                    ? "Directors may update only Position and Title for employees in their department."
                    : editingEmployee
                      ? "Update employee information and account settings."
                      : "Create an employee record and portal account."}
                </p>
              </div>

              <button
                type="button"
                className="staff-modal-close"
                onClick={resetForm}
                disabled={saving}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            {actionError && (
              <div className="staff-action-message error">
                {actionError}
              </div>
            )}

            <form onSubmit={handleSaveEmployee}>
              <div className="staff-form-grid">
                {!permissions.canEditOwnDepartment && <label>
                  First Name
                  <input
                    value={form.firstName}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        firstName: event.target.value,
                      })
                    }
                    placeholder="First name"
                    required
                  />
                </label>}

                {!permissions.canEditOwnDepartment && <label>
                  Last Name
                  <input
                    value={form.lastName}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        lastName: event.target.value,
                      })
                    }
                    placeholder="Last name"
                    required
                  />
                </label>}

                {!permissions.canEditOwnDepartment && <label>
                  Username
                  <input
                    value={form.username}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        username: event.target.value,
                      })
                    }
                    placeholder="Username"
                    required
                  />
                </label>}

                <label>
                  Position
                  <input
                    value={form.position}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        position: event.target.value,
                      })
                    }
                    placeholder="Position"
                    required
                  />
                </label>

                <label>
                  Title
                  <input
                    value={form.title}
                    onChange={(event) => setForm({ ...form, title: event.target.value })}
                    placeholder="Employee title"
                    required
                  />
                </label>

                {!permissions.canEditOwnDepartment && <label>
                  Department
                  <select
                    value={form.departmentId}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        departmentId: event.target.value,
                      })
                    }
                    required
                  >
                    <option value="">Select department</option>
                    {departments.map((department) => (
                      <option
                        key={department.id}
                        value={department.id}
                      >
                        {department.name}
                      </option>
                    ))}
                  </select>
                </label>}

                {!permissions.canEditOwnDepartment && <label>
                  System Role
                  <select
                    value={form.roleId}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        roleId: event.target.value,
                      })
                    }
                    required
                  >
                    <option value="">Select role</option>
                    {roles.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                </label>}

                {editingEmployee && !permissions.canEditOwnDepartment && (
                  <label>
                    Account Status
                    <select
                      value={form.accountStatus}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          accountStatus: event.target.value,
                        })
                      }
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </label>
                )}

                {editingEmployee && !permissions.canEditOwnDepartment && (
                  <label className="staff-form-full">
                    New Password
                    <input
                      type="password"
                      value={form.newPassword}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          newPassword: event.target.value,
                        })
                      }
                      placeholder="Leave blank to keep the current password"
                      autoComplete="new-password"
                    />
                    <small>
                      If entered, the employee will be required to
                      change this password at their next sign-in.
                      Minimum 12 characters with uppercase,
                      lowercase, and a number.
                    </small>
                  </label>
                )}
              </div>

              <div className="staff-modal-footer">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={resetForm}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="primary-button"
                  disabled={saving}
                >
                  {saving ? (
                    <>
                      <RefreshCw size={16} />
                      Saving...
                    </>
                  ) : (
                    <>
                      {editingEmployee ? (
                        <Pencil size={16} />
                      ) : (
                        <Plus size={16} />
                      )}
                      {editingEmployee
                        ? "Save Changes"
                        : "Create Account"}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {temporaryPassword && (
        <div className="staff-modal-overlay">
          <div
            className="staff-management-modal staff-password-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="temporary-password-title"
          >
            <div className="staff-modal-header">
              <div>
                <div className="eyebrow">
                  ACCOUNT SECURITY
                </div>
                <h2 id="temporary-password-title">
                  Temporary Password
                </h2>
                <p>{temporaryPassword.message}</p>
              </div>

              <button
                type="button"
                className="staff-modal-close"
                onClick={() => setTemporaryPassword(null)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <div className="staff-password-details">
              <div>
                <span>Username</span>
                <strong>{temporaryPassword.username}</strong>
              </div>

              <div>
                <span>Temporary Password</span>
                <div className="staff-password-value">
                  <strong>
                    {temporaryPassword.password || "Not returned"}
                  </strong>

                  <button
                    type="button"
                    onClick={copyTemporaryPassword}
                    disabled={!temporaryPassword.password}
                    title="Copy temporary password"
                  >
                    <Copy size={16} />
                  </button>
                </div>
              </div>
            </div>

            <p className="staff-password-warning">
              This password is displayed only once. Make sure it is
              delivered securely to the employee. They must change
              it when they sign in.
            </p>

            <div className="staff-modal-footer">
              <button
                type="button"
                className="primary-button"
                onClick={() => setTemporaryPassword(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .staff-management-notice {
          display: flex;
          align-items: center;
          gap: 9px;
          padding: 12px 15px;
          margin-bottom: 18px;
          border: 1px solid rgba(217, 168, 91, 0.25);
          border-radius: 9px;
          background: rgba(217, 168, 91, 0.07);
          color: #d9a85b;
          font-size: 13px;
        }

        .staff-action-message {
          padding: 12px 15px;
          margin: 12px 0;
          border-radius: 8px;
          font-size: 13px;
        }

        .staff-action-message.error {
          color: #ffb8c3;
          background: rgba(176, 0, 36, 0.13);
          border: 1px solid rgba(176, 0, 36, 0.4);
        }

        .staff-action-message.success {
          color: #b9e6c5;
          background: rgba(48, 130, 75, 0.12);
          border: 1px solid rgba(48, 130, 75, 0.35);
        }

        .staff-profile-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
        }

        .staff-card-actions {
          display: flex;
          gap: 7px;
        }

        .staff-card-actions button,
        .staff-password-value button,
        .staff-modal-close {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 34px;
          height: 34px;
          border: 1px solid rgba(217, 168, 91, 0.22);
          border-radius: 7px;
          background: rgba(217, 168, 91, 0.06);
          color: #d9a85b;
          cursor: pointer;
        }

        .staff-card-actions button:hover,
        .staff-password-value button:hover {
          background: rgba(217, 168, 91, 0.15);
        }

        .staff-card-actions button:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .staff-card-footer {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          margin-top: 16px;
          padding-top: 13px;
          border-top: 1px solid rgba(255, 255, 255, 0.07);
          font-size: 12px;
        }

        .staff-card-footer span {
          color: #aaa39a;
          overflow-wrap: anywhere;
        }

        .staff-card-footer button {
          border: 0;
          background: transparent;
          color: #d9a85b;
          cursor: pointer;
          font-size: 12px;
          font-weight: 600;
        }

        .staff-modal-overlay {
          position: fixed;
          inset: 0;
          z-index: 1000;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          overflow-y: auto;
          background: rgba(0, 0, 0, 0.78);
          backdrop-filter: blur(5px);
        }

        .staff-management-modal {
          width: 100%;
          max-width: 650px;
          max-height: calc(100vh - 40px);
          overflow-y: auto;
          padding: 25px;
          border: 1px solid rgba(217, 168, 91, 0.25);
          border-radius: 13px;
          background: #100d0d;
          color: #f1eee7;
          box-shadow: 0 20px 70px rgba(0, 0, 0, 0.55);
        }

        .staff-password-modal {
          max-width: 520px;
        }

        .staff-modal-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 15px;
          margin-bottom: 23px;
        }

        .staff-modal-header h2 {
          margin: 7px 0;
          color: #f1eee7;
          font-size: 22px;
        }

        .staff-modal-header p {
          margin: 0;
          color: #aaa39a;
          font-size: 13px;
          line-height: 1.6;
        }

        .staff-modal-close {
          flex-shrink: 0;
        }

        .staff-modal-close:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .staff-form-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 17px;
        }

        .staff-form-grid label {
          display: flex;
          flex-direction: column;
          gap: 8px;
          color: #d9a85b;
          font-size: 12px;
          font-weight: 600;
        }

        .staff-form-grid input,
        .staff-form-grid select {
          width: 100%;
          min-width: 0;
          box-sizing: border-box;
          padding: 11px 12px;
          border: 1px solid rgba(217, 168, 91, 0.2);
          border-radius: 7px;
          outline: none;
          background: #191515;
          color: #f1eee7;
          font: inherit;
          font-size: 13px;
        }

        .staff-form-grid input:focus,
        .staff-form-grid select:focus {
          border-color: #d9a85b;
        }

        .staff-form-grid input::placeholder {
          color: #77716c;
        }

        .staff-form-grid small {
          color: #aaa39a;
          font-size: 11px;
          font-weight: 400;
          line-height: 1.5;
        }

        .staff-form-full {
          grid-column: 1 / -1;
        }

        .staff-modal-footer {
          display: flex;
          justify-content: flex-end;
          gap: 10px;
          margin-top: 25px;
          padding-top: 18px;
          border-top: 1px solid rgba(255, 255, 255, 0.08);
        }

        .staff-modal-footer button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
        }

        .staff-modal-footer button:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .staff-password-details {
          display: grid;
          gap: 15px;
        }

        .staff-password-details > div {
          display: grid;
          gap: 8px;
          padding: 14px;
          border: 1px solid rgba(217, 168, 91, 0.2);
          border-radius: 8px;
          background: rgba(217, 168, 91, 0.04);
        }

        .staff-password-details span {
          color: #aaa39a;
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: 0.06em;
        }

        .staff-password-details strong {
          color: #f1eee7;
          font-size: 14px;
          overflow-wrap: anywhere;
        }

        .staff-password-value {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .staff-password-warning {
          margin: 17px 0 0;
          color: #d9a85b;
          font-size: 12px;
          line-height: 1.6;
        }

        @media (max-width: 600px) {
          .staff-form-grid {
            grid-template-columns: 1fr;
          }

          .staff-form-full {
            grid-column: auto;
          }

          .staff-management-modal {
            padding: 18px;
          }

          .staff-modal-footer {
            flex-direction: column-reverse;
          }

          .staff-modal-footer button {
            width: 100%;
          }
        }
      `}</style>
    </div>
  );
}
