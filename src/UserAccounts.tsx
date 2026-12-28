import { useEffect, useMemo, useState } from "react";
import {
  Users,
  Plus,
  Search,
  ShieldCheck,
  UserRound,
  X,
  Copy,
  RefreshCw,
  KeyRound,
  Pencil,
} from "lucide-react";
import { auth } from "./firebase";

interface Employee {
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
}

interface SelectOption {
  id: string;
  name: string;
}

interface OptionsResponse {
  success: boolean;
  departments: SelectOption[];
  roles: SelectOption[];
  error?: string;
}

interface EmployeesResponse {
  success: boolean;
  employees: Employee[];
  error?: string;
}

interface CreateResponse {
  success: boolean;
  message?: string;
  error?: string;
  employee?: Employee;
  temporaryPassword?: string;
}

interface ResetResponse {
  success: boolean;
  message?: string;
  error?: string;
  employee?: {
    employeeId: string;
    username: string;
  };
  temporaryPassword?: string;
  mustChangePassword?: boolean;
}

interface UpdateResponse {
  success: boolean;
  message?: string;
  error?: string;
  employee?: Employee;
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "11px 12px",
  border: "1px solid var(--border-color, #333)",
  borderRadius: "8px",
  background: "var(--input-background, #171717)",
  color: "inherit",
  fontSize: "14px",
  boxSizing: "border-box",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  marginBottom: "7px",
  fontSize: "13px",
  fontWeight: 600,
};

const secondaryButtonStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "7px",
  padding: "8px 11px",
  borderRadius: "7px",
  border: "1px solid var(--border-color, #444)",
  background: "transparent",
  color: "inherit",
  cursor: "pointer",
};

export default function UserAccounts() {
  const [search, setSearch] = useState("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<SelectOption[]>([]);
  const [roles, setRoles] = useState<SelectOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingEmployee, setEditingEmployee] =
    useState<Employee | null>(null);

  const [createdPassword, setCreatedPassword] = useState("");
  const [createdUsername, setCreatedUsername] = useState("");

  const [resetPassword, setResetPassword] = useState("");
  const [resetUsername, setResetUsername] = useState("");
  const [resetError, setResetError] = useState("");
  const [resettingEmployeeId, setResettingEmployeeId] = useState("");

  const [copyMessage, setCopyMessage] = useState("");

  // Create-user form.
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [position, setPosition] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [roleId, setRoleId] = useState("");

  // Edit-user form.
  const [editFirstName, setEditFirstName] = useState("");
  const [editLastName, setEditLastName] = useState("");
  const [editUsername, setEditUsername] = useState("");
  const [editPosition, setEditPosition] = useState("");
  const [editDepartmentId, setEditDepartmentId] = useState("");
  const [editRoleId, setEditRoleId] = useState("");
  const [editAccountStatus, setEditAccountStatus] = useState("Active");
  const [editNewPassword, setEditNewPassword] = useState("");

  async function getAuthorizationHeaders() {
    const currentUser = auth.currentUser;

    if (!currentUser) {
      throw new Error("Your session has expired. Please sign in again.");
    }

    const token = await currentUser.getIdToken();

    return {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };
  }

  async function loadData() {
    setLoading(true);
    setPageError("");

    try {
      const authorizationHeaders = await getAuthorizationHeaders();

      const [employeeResponse, optionsResponse] = await Promise.all([
        fetch("/.netlify/functions/get-employees", {
          method: "GET",
          headers: authorizationHeaders,
        }),
        fetch("/.netlify/functions/get-employee-options", {
          method: "GET",
          headers: authorizationHeaders,
        }),
      ]);

      const employeeData =
        (await employeeResponse.json()) as EmployeesResponse;

      const optionsData =
        (await optionsResponse.json()) as OptionsResponse;

      if (!employeeResponse.ok) {
        throw new Error(
          employeeData.error || "Unable to load employee accounts."
        );
      }

      if (!optionsResponse.ok) {
        throw new Error(
          optionsData.error || "Unable to load departments and roles."
        );
      }

      setEmployees(employeeData.employees || []);
      setDepartments(optionsData.departments || []);
      setRoles(optionsData.roles || []);
    } catch (error) {
      setPageError(
        error instanceof Error
          ? error.message
          : "An unexpected error occurred."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  const filteredEmployees = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return employees;

    return employees.filter((employee) => {
      return [
        employee.username,
        employee.fullName,
        employee.firstName,
        employee.lastName,
        employee.position,
        employee.department,
        employee.role,
        employee.accountStatus,
      ].some((value) =>
        String(value || "").toLowerCase().includes(query)
      );
    });
  }, [employees, search]);

  const activeCount = employees.filter(
    (employee) =>
      String(employee.accountStatus).toLowerCase() === "active"
  ).length;

  const administratorCount = employees.filter(
    (employee) =>
      String(employee.role).toLowerCase() === "administrator"
  ).length;

  function resetForm() {
    setUsername("");
    setDisplayName("");
    setPosition("");
    setDepartmentId("");
    setRoleId("");
    setFormError("");
  }

  function openCreateForm() {
    setCreatedPassword("");
    setCreatedUsername("");
    setCopyMessage("");
    setFormError("");
    resetForm();
    setShowCreateForm(true);
  }

  function closeCreateForm() {
    setShowCreateForm(false);
    resetForm();
  }

  function openEditForm(employee: Employee) {
    setFormError("");
    setEditingEmployee(employee);

    setEditFirstName(employee.firstName || "");
    setEditLastName(employee.lastName || "");
    setEditUsername(employee.username || "");
    setEditPosition(employee.position || "");
    setEditDepartmentId(employee.departmentId || "");
    setEditRoleId(employee.roleId || "");
    setEditAccountStatus(employee.accountStatus || "Active");
    setEditNewPassword("");
  }

  function closeEditForm() {
    if (submitting) return;

    setEditingEmployee(null);
    setEditFirstName("");
    setEditLastName("");
    setEditUsername("");
    setEditPosition("");
    setEditDepartmentId("");
    setEditRoleId("");
    setEditAccountStatus("Active");
    setEditNewPassword("");
    setFormError("");
  }

  async function handleCreateUser(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setFormError("");
    setSubmitting(true);

    try {
      const authorizationHeaders = await getAuthorizationHeaders();

      const response = await fetch(
        "/.netlify/functions/create-employee",
        {
          method: "POST",
          headers: authorizationHeaders,
          body: JSON.stringify({
            username,
            displayName,
            position,
            departmentId,
            roleId,
          }),
        }
      );

      const data = (await response.json()) as CreateResponse;

      if (!response.ok) {
        throw new Error(
          data.error || "Unable to create the employee account."
        );
      }

      if (!data.temporaryPassword) {
        throw new Error(
          "The account was created, but the temporary password was not returned. Do not create the account again. Contact an administrator."
        );
      }

      setCreatedPassword(data.temporaryPassword);
      setCreatedUsername(data.employee?.username || username);
      setShowCreateForm(false);
      resetForm();

      await loadData();
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "An unexpected error occurred."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEditUser(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!editingEmployee) return;

    setFormError("");

    if (
      !editFirstName.trim() ||
      !editLastName.trim() ||
      !editUsername.trim() ||
      !editPosition.trim()
    ) {
      setFormError("Please complete all required fields.");
      return;
    }

    if (
      editNewPassword &&
      (
        editNewPassword.length < 12 ||
        editNewPassword.length > 128 ||
        !/[a-z]/.test(editNewPassword) ||
        !/[A-Z]/.test(editNewPassword) ||
        !/[0-9]/.test(editNewPassword)
      )
    ) {
      setFormError(
        "A new password must be at least 12 characters and include uppercase letters, lowercase letters, and numbers."
      );
      return;
    }

    setSubmitting(true);

    try {
      const authorizationHeaders = await getAuthorizationHeaders();

      const response = await fetch(
        "/.netlify/functions/update-employee",
        {
          method: "POST",
          headers: authorizationHeaders,
          body: JSON.stringify({
            employeeId: editingEmployee.employeeId,
            firstName: editFirstName.trim(),
            lastName: editLastName.trim(),
            username: editUsername.trim(),
            position: editPosition.trim(),
            departmentId: editDepartmentId,
            roleId: editRoleId,
            accountStatus: editAccountStatus,
            newPassword: editNewPassword,
          }),
        }
      );

      const data = (await response.json()) as UpdateResponse;

      if (!response.ok) {
        throw new Error(
          data.error || "Unable to update this employee account."
        );
      }

      setEditingEmployee(null);
      setEditNewPassword("");
      setFormError("");

      await loadData();
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "An unexpected error occurred."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetPassword(employee: Employee) {
    const confirmed = window.confirm(
      `Are you sure you want to reset the password for ${employee.username}?\n\nTheir existing password will stop working, and they will need to create a new password when they next sign in.`
    );

    if (!confirmed) return;

    setResetError("");
    setResetPassword("");
    setResetUsername("");
    setCopyMessage("");
    setResettingEmployeeId(employee.employeeId);

    try {
      const authorizationHeaders = await getAuthorizationHeaders();

      const response = await fetch(
        "/.netlify/functions/reset-employee-password",
        {
          method: "POST",
          headers: authorizationHeaders,
          body: JSON.stringify({
            employeeId: employee.employeeId,
          }),
        }
      );

      const data = (await response.json()) as ResetResponse;

      if (!response.ok) {
        throw new Error(
          data.error || "Unable to reset this employee's password."
        );
      }

      if (!data.temporaryPassword) {
        throw new Error(
          "The reset may have succeeded, but no temporary password was returned. Do not repeat the reset until the account has been checked."
        );
      }

      setResetPassword(data.temporaryPassword);
      setResetUsername(data.employee?.username || employee.username);

      await loadData();
    } catch (error) {
      setResetError(
        error instanceof Error
          ? error.message
          : "An unexpected error occurred."
      );
    } finally {
      setResettingEmployeeId("");
    }
  }

  async function copyTemporaryPassword() {
    const password = resetPassword || createdPassword;

    if (!password) return;

    try {
      await navigator.clipboard.writeText(password);
      setCopyMessage("Temporary password copied.");
    } catch {
      setCopyMessage(
        "Unable to copy automatically. Select and copy the password manually."
      );
    }
  }

  function dismissTemporaryPassword() {
    setCreatedPassword("");
    setCreatedUsername("");
    setResetPassword("");
    setResetUsername("");
    setCopyMessage("");
  }

  return (
    <div className="staff-directory">
      <div className="staff-directory-toolbar">
        <div>
          <div className="eyebrow">ADMINISTRATION</div>
          <h2>Users</h2>
          <p>
            Create, manage, and control access to Royal Pixel Central.
          </p>
        </div>

        <button
          className="primary-button"
          onClick={openCreateForm}
          disabled={loading}
        >
          <Plus size={17} />
          New User
        </button>
      </div>

      <div className="staff-stat-grid">
        <div className="staff-stat-card">
          <Users size={20} />
          <div>
            <strong>{employees.length}</strong>
            <span>Total Accounts</span>
          </div>
        </div>

        <div className="staff-stat-card">
          <UserRound size={20} />
          <div>
            <strong>{activeCount}</strong>
            <span>Active Accounts</span>
          </div>
        </div>

        <div className="staff-stat-card">
          <ShieldCheck size={20} />
          <div>
            <strong>{administratorCount}</strong>
            <span>Administrators</span>
          </div>
        </div>
      </div>

      {(createdPassword || resetPassword) && (
        <div
          style={{
            marginBottom: "22px",
            padding: "18px",
            border: "1px solid #D9A85B",
            borderRadius: "10px",
            background: "rgba(217, 168, 91, 0.08)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
              marginBottom: "10px",
            }}
          >
            <strong>
              {resetPassword
                ? "Password reset successfully"
                : "Account created successfully"}
            </strong>

            <button
              type="button"
              onClick={dismissTemporaryPassword}
              aria-label="Dismiss temporary password"
              style={{
                background: "transparent",
                border: "none",
                color: "inherit",
                cursor: "pointer",
              }}
            >
              <X size={18} />
            </button>
          </div>

          <p style={{ margin: "0 0 12px", fontSize: "14px" }}>
            The temporary password for{" "}
            <strong>{resetUsername || createdUsername}</strong> is shown
            below. Copy it and provide it securely to the employee.
          </p>

          <div
            style={{
              display: "flex",
              gap: "10px",
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <input
              readOnly
              value={resetPassword || createdPassword}
              style={{
                ...inputStyle,
                flex: "1 1 260px",
                fontFamily: "monospace",
              }}
            />

            <button
              type="button"
              className="primary-button"
              onClick={copyTemporaryPassword}
            >
              <Copy size={16} />
              Copy Password
            </button>
          </div>

          {copyMessage && (
            <p style={{ margin: "10px 0 0", fontSize: "13px" }}>
              {copyMessage}
            </p>
          )}

          <p style={{ margin: "12px 0 0", fontSize: "12px" }}>
            The employee must change this password at their next login.
            This password is displayed only in this session.
          </p>
        </div>
      )}

      {resetError && (
        <div
          role="alert"
          style={{
            padding: "14px",
            marginBottom: "18px",
            border: "1px solid #b94a48",
            borderRadius: "8px",
            color: "#e58b87",
          }}
        >
          {resetError}
          <button
            type="button"
            onClick={() => setResetError("")}
            style={{
              marginLeft: "12px",
              background: "transparent",
              border: "none",
              color: "inherit",
              cursor: "pointer",
              textDecoration: "underline",
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      {pageError && (
        <div
          role="alert"
          style={{
            padding: "14px",
            marginBottom: "18px",
            border: "1px solid #b94a48",
            borderRadius: "8px",
            color: "#e58b87",
          }}
        >
          {pageError}
          <button
            type="button"
            onClick={() => void loadData()}
            style={{
              marginLeft: "12px",
              background: "transparent",
              border: "none",
              color: "inherit",
              cursor: "pointer",
              textDecoration: "underline",
            }}
          >
            Retry
          </button>
        </div>
      )}

      <div className="staff-directory-filters">
        <div className="staff-search">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search user accounts..."
          />
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          title="Refresh accounts"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "7px",
            padding: "10px 13px",
            borderRadius: "8px",
            border: "1px solid var(--border-color, #333)",
            background: "transparent",
            color: "inherit",
            cursor: "pointer",
          }}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      <div className="staff-results-heading">
        <h3>All User Accounts</h3>
        <span>
          {filteredEmployees.length} account
          {filteredEmployees.length === 1 ? "" : "s"}
        </span>
      </div>

      {loading ? (
        <div className="staff-empty-state">
          <p>Loading user accounts...</p>
        </div>
      ) : filteredEmployees.length === 0 ? (
        <div className="staff-empty-state">
          <div className="staff-empty-icon">
            <Users size={25} />
          </div>

          <h3>
            {search ? "No Matching Accounts" : "No User Accounts"}
          </h3>

          <p>
            {search
              ? "No accounts matched your search. Try another search term."
              : "User accounts will appear here once they have been created. Select New User to create an account."}
          </p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: "12px" }}>
          {filteredEmployees.map((employee) => (
            <div
              key={employee.employeeId}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "16px",
                flexWrap: "wrap",
                padding: "16px",
                border: "1px solid var(--border-color, #333)",
                borderRadius: "10px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "13px",
                  minWidth: 0,
                }}
              >
                <div className="staff-empty-icon">
                  <UserRound size={21} />
                </div>

                <div style={{ minWidth: 0 }}>
                  <strong>{employee.fullName || employee.username}</strong>

                  <p
                    style={{
                      margin: "4px 0",
                      fontSize: "13px",
                      opacity: 0.75,
                    }}
                  >
                    @{employee.username}
                  </p>

                  <p
                    style={{
                      margin: 0,
                      fontSize: "13px",
                      opacity: 0.75,
                    }}
                  >
                    {employee.position} · {employee.department}
                  </p>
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
                  style={{
                    fontSize: "12px",
                    padding: "5px 9px",
                    borderRadius: "20px",
                    border: "1px solid var(--border-color, #444)",
                  }}
                >
                  {employee.role}
                </span>

                <span
                  style={{
                    fontSize: "12px",
                    padding: "5px 9px",
                    borderRadius: "20px",
                    background:
                      String(employee.accountStatus).toLowerCase() === "active"
                        ? "rgba(46, 160, 90, 0.13)"
                        : "rgba(180, 70, 70, 0.13)",
                  }}
                >
                  {employee.accountStatus}
                </span>

                <button
                  type="button"
                  onClick={() => openEditForm(employee)}
                  disabled={resettingEmployeeId !== ""}
                  title="Edit employee account"
                  style={secondaryButtonStyle}
                >
                  <Pencil size={15} />
                  Edit
                </button>

                <button
                  type="button"
                  onClick={() => void handleResetPassword(employee)}
                  disabled={
                    resettingEmployeeId !== "" ||
                    String(employee.accountStatus).toLowerCase() !== "active"
                  }
                  title="Reset employee password"
                  style={{
                    ...secondaryButtonStyle,
                    opacity:
                      resettingEmployeeId !== "" ||
                      String(employee.accountStatus).toLowerCase() !== "active"
                        ? 0.5
                        : 1,
                  }}
                >
                  <KeyRound size={15} />
                  {resettingEmployeeId === employee.employeeId
                    ? "Resetting..."
                    : "Reset Password"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* CREATE USER MODAL */}
      {showCreateForm && (
        <div
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeCreateForm();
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
            background: "rgba(0, 0, 0, 0.72)",
            overflowY: "auto",
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-user-title"
            style={{
              width: "100%",
              maxWidth: "540px",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "24px",
              borderRadius: "12px",
              background: "var(--panel-background, #171717)",
              border: "1px solid var(--border-color, #444)",
              boxSizing: "border-box",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                marginBottom: "8px",
              }}
            >
              <div>
                <div className="eyebrow">USER MANAGEMENT</div>
                <h2 id="new-user-title" style={{ margin: "5px 0" }}>
                  Create New User
                </h2>
              </div>

              <button
                type="button"
                onClick={closeCreateForm}
                aria-label="Close form"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "inherit",
                  cursor: "pointer",
                }}
              >
                <X size={21} />
              </button>
            </div>

            <p style={{ fontSize: "13px", opacity: 0.75 }}>
              Create a new Royal Pixel Central account. A secure
              temporary password will be generated automatically.
            </p>

            {formError && showCreateForm && (
              <div
                role="alert"
                style={{
                  padding: "12px",
                  margin: "14px 0",
                  border: "1px solid #b94a48",
                  borderRadius: "8px",
                  color: "#e58b87",
                  fontSize: "13px",
                }}
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateUser}>
              <div style={{ marginTop: "18px" }}>
                <label style={labelStyle} htmlFor="new-username">
                  Username
                </label>
                <input
                  id="new-username"
                  style={inputStyle}
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="e.g. Luke.Gilson"
                  minLength={3}
                  maxLength={40}
                  required
                />
                <p style={{ fontSize: "11px", opacity: 0.65 }}>
                  Letters, numbers, periods, underscores, and hyphens.
                </p>
              </div>

              <div style={{ marginTop: "15px" }}>
                <label style={labelStyle} htmlFor="new-display-name">
                  Full Name
                </label>
                <input
                  id="new-display-name"
                  style={inputStyle}
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Enter full name"
                  required
                />
              </div>

              <div style={{ marginTop: "15px" }}>
                <label style={labelStyle} htmlFor="new-position">
                  Position
                </label>
                <input
                  id="new-position"
                  style={inputStyle}
                  value={position}
                  onChange={(event) => setPosition(event.target.value)}
                  placeholder="e.g. Chief Executive Officer"
                  required
                />
              </div>

              <div style={{ marginTop: "15px" }}>
                <label style={labelStyle} htmlFor="new-department">
                  Department
                </label>
                <select
                  id="new-department"
                  style={inputStyle}
                  value={departmentId}
                  onChange={(event) =>
                    setDepartmentId(event.target.value)
                  }
                  required
                >
                  <option value="">Select a department</option>
                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ marginTop: "15px" }}>
                <label style={labelStyle} htmlFor="new-role">
                  System Role
                </label>
                <select
                  id="new-role"
                  style={inputStyle}
                  value={roleId}
                  onChange={(event) => setRoleId(event.target.value)}
                  required
                >
                  <option value="">Select a system role</option>
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </select>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "10px",
                  marginTop: "24px",
                }}
              >
                <button
                  type="button"
                  onClick={closeCreateForm}
                  disabled={submitting}
                  style={{
                    padding: "10px 16px",
                    borderRadius: "8px",
                    border: "1px solid var(--border-color, #444)",
                    background: "transparent",
                    color: "inherit",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="primary-button"
                  disabled={submitting}
                >
                  <Plus size={16} />
                  {submitting ? "Creating..." : "Create Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT USER MODAL */}
      {editingEmployee && (
        <div
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeEditForm();
            }
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1001,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
            background: "rgba(0, 0, 0, 0.72)",
            overflowY: "auto",
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-user-title"
            style={{
              width: "100%",
              maxWidth: "560px",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "24px",
              borderRadius: "12px",
              background: "var(--panel-background, #171717)",
              border: "1px solid var(--border-color, #444)",
              boxSizing: "border-box",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                marginBottom: "8px",
              }}
            >
              <div>
                <div className="eyebrow">USER MANAGEMENT</div>
                <h2 id="edit-user-title" style={{ margin: "5px 0" }}>
                  Edit User Account
                </h2>
              </div>

              <button
                type="button"
                onClick={closeEditForm}
                disabled={submitting}
                aria-label="Close edit form"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "inherit",
                  cursor: "pointer",
                }}
              >
                <X size={21} />
              </button>
            </div>

            <p style={{ fontSize: "13px", opacity: 0.75 }}>
              Update this employee's profile, department, system role,
              account status, or password.
            </p>

            {formError && editingEmployee && (
              <div
                role="alert"
                style={{
                  padding: "12px",
                  margin: "14px 0",
                  border: "1px solid #b94a48",
                  borderRadius: "8px",
                  color: "#e58b87",
                  fontSize: "13px",
                }}
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleEditUser}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: "14px",
                  marginTop: "18px",
                }}
              >
                <div>
                  <label style={labelStyle} htmlFor="edit-first-name">
                    First Name
                  </label>
                  <input
                    id="edit-first-name"
                    style={inputStyle}
                    value={editFirstName}
                    onChange={(event) =>
                      setEditFirstName(event.target.value)
                    }
                    required
                  />
                </div>

                <div>
                  <label style={labelStyle} htmlFor="edit-last-name">
                    Last Name
                  </label>
                  <input
                    id="edit-last-name"
                    style={inputStyle}
                    value={editLastName}
                    onChange={(event) =>
                      setEditLastName(event.target.value)
                    }
                    required
                  />
                </div>
              </div>

              <div style={{ marginTop: "15px" }}>
                <label style={labelStyle} htmlFor="edit-username">
                  Username
                </label>
                <input
                  id="edit-username"
                  style={inputStyle}
                  value={editUsername}
                  onChange={(event) =>
                    setEditUsername(event.target.value)
                  }
                  minLength={3}
                  maxLength={40}
                  required
                />
                <p style={{ fontSize: "11px", opacity: 0.65 }}>
                  Changing the username also changes the employee's
                  Royal Pixel Central login email.
                </p>
              </div>

              <div style={{ marginTop: "15px" }}>
                <label style={labelStyle} htmlFor="edit-position">
                  Position
                </label>
                <input
                  id="edit-position"
                  style={inputStyle}
                  value={editPosition}
                  onChange={(event) =>
                    setEditPosition(event.target.value)
                  }
                  required
                />
              </div>

              <div style={{ marginTop: "15px" }}>
                <label style={labelStyle} htmlFor="edit-department">
                  Department
                </label>
                <select
                  id="edit-department"
                  style={inputStyle}
                  value={editDepartmentId}
                  onChange={(event) =>
                    setEditDepartmentId(event.target.value)
                  }
                  required
                >
                  <option value="">Select a department</option>
                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ marginTop: "15px" }}>
                <label style={labelStyle} htmlFor="edit-role">
                  System Role / Permissions
                </label>
                <select
                  id="edit-role"
                  style={inputStyle}
                  value={editRoleId}
                  onChange={(event) => setEditRoleId(event.target.value)}
                  required
                >
                  <option value="">Select a system role</option>
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </select>
                <p style={{ fontSize: "11px", opacity: 0.65 }}>
                  The selected system role determines the account's
                  portal permission level.
                </p>
              </div>

              <div style={{ marginTop: "15px" }}>
                <label style={labelStyle} htmlFor="edit-account-status">
                  Account Status
                </label>
                <select
                  id="edit-account-status"
                  style={inputStyle}
                  value={editAccountStatus}
                  onChange={(event) =>
                    setEditAccountStatus(event.target.value)
                  }
                  required
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
                <p style={{ fontSize: "11px", opacity: 0.65 }}>
                  Inactive accounts will be disabled in Firebase
                  Authentication.
                </p>
              </div>

              <div
                style={{
                  marginTop: "20px",
                  padding: "15px",
                  border: "1px solid var(--border-color, #444)",
                  borderRadius: "9px",
                }}
              >
                <label style={labelStyle} htmlFor="edit-new-password">
                  New Password (Optional)
                </label>

                <input
                  id="edit-new-password"
                  type="password"
                  autoComplete="new-password"
                  style={inputStyle}
                  value={editNewPassword}
                  onChange={(event) =>
                    setEditNewPassword(event.target.value)
                  }
                  placeholder="Leave blank to keep current password"
                  minLength={12}
                  maxLength={128}
                />

                <p style={{ fontSize: "12px", opacity: 0.7 }}>
                  If provided, the password must be at least 12
                  characters and include uppercase letters, lowercase
                  letters, and numbers. The employee will be required
                  to change it at their next login.
                </p>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "10px",
                  marginTop: "24px",
                }}
              >
                <button
                  type="button"
                  onClick={closeEditForm}
                  disabled={submitting}
                  style={{
                    padding: "10px 16px",
                    borderRadius: "8px",
                    border: "1px solid var(--border-color, #444)",
                    background: "transparent",
                    color: "inherit",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="primary-button"
                  disabled={submitting}
                >
                  <Pencil size={16} />
                  {submitting ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
