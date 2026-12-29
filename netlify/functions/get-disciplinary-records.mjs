
import { adminAuth } from "./utils/firebase-admin.mjs";
import { getSheetRows } from "./utils/google-sheets.mjs";
import {
  getDisciplinarySheetRows,
} from "./utils/google-sheets-disciplinary.mjs";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
};

const EXECUTIVE_DEPARTMENT_ID = "Executive_Office";
const HR_DEPARTMENT_ID = "Human_Resources";

const DISCIPLINARY_TABS = {
  reprimandRecords: "ReprimandRecords",
  strikeTracker: "StrikeTracker",
  investigationRegister: "InvestigationRegister",
  administrativeLeave: "AdministrativeLeave",
  employmentSeparation: "EmploymentSeparation",
};

function jsonResponse(statusCode, data) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(data),
  };
}

function normalize(value) {
  return String(value ?? "").trim();
}

function normalizeLower(value) {
  return normalize(value).toLowerCase();
}

function rowsToObjects(rows) {
  if (!rows || rows.length < 2) return [];

  const columns = rows[0].map(normalize);

  return rows.slice(1)
    .filter((row) =>
      row.some((value) => normalize(value) !== "")
    )
    .map((row) => {
      const record = {};

      columns.forEach((column, index) => {
        if (column) {
          record[column] = row[index] ?? "";
        }
      });

      return record;
    });
}

function isActive(status) {
  return ["active", "true", "yes", "1"].includes(
    normalizeLower(status)
  );
}

function isFormalEmploymentReview(reviewType) {
  return normalizeLower(reviewType) ===
    "formal employment review";
}

async function getDisciplinaryTab(tabName) {
  const rows = await getDisciplinarySheetRows(
    `'${tabName}'!A4:Z`
  );

  const records = rowsToObjects(rows);

  // Strike Tracker formula rows without an EmployeeID
  // must not be treated as employee records.
  if (tabName === DISCIPLINARY_TABS.strikeTracker) {
    return records.filter(
      (record) => normalize(record.EmployeeID) !== ""
    );
  }

  return records;
}

export const handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers,
      body: "",
    };
  }

  if (event.httpMethod !== "GET") {
    return jsonResponse(405, {
      error: "Method not allowed.",
    });
  }

  try {
    const authorization =
      event.headers?.authorization ||
      event.headers?.Authorization ||
      "";

    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!token) {
      return jsonResponse(401, {
        error: "Authentication required.",
      });
    }

    const decodedToken =
      await adminAuth.verifyIdToken(token, true);

    const [
      employeeRows,
      departmentRows,
      roleRows,
    ] = await Promise.all([
      getSheetRows("'Employees'!A1:O"),
      getSheetRows("'Departments'!A1:E"),
      getSheetRows("'Roles'!A1:E"),
    ]);

    if (!employeeRows.length) {
      return jsonResponse(500, {
        error: "Employee worksheet headers could not be loaded.",
      });
    }

    const employees = rowsToObjects(employeeRows);
    const departments = rowsToObjects(departmentRows);
    const roles = rowsToObjects(roleRows);

    const matchingEmployees = employees.filter(
      (employee) =>
        normalize(employee.FirebaseUID) === decodedToken.uid
    );

    if (matchingEmployees.length !== 1) {
      return jsonResponse(403, {
        error:
          "Your account could not be uniquely matched to an employee record.",
      });
    }

    const requestingEmployee = matchingEmployees[0];

    if (!isActive(requestingEmployee.AccountStatus)) {
      return jsonResponse(403, {
        error: "Your employee account is not active.",
      });
    }

    const employeeId = 
      normalize(requestingEmployee.EmployeeID);
    const employeeIdMatches = employees.filter(
      (item) => normalize(item.EmployeeID) === employeeId
    );

    if (!employeeId || employeeIdMatches.length !== 1) {
      return jsonResponse(403, {
        success: false,
        error: "Your employee ID could not be uniquely verified.",
      });
    }
    const departmentId =
      normalize(requestingEmployee.DepartmentID);

    const departmentId =
      normalize(requestingEmployee.DepartmentID);

    const roleId =
      normalize(requestingEmployee.RoleID);

    const requesterRoleMatches = roles.filter(
      (role) => normalize(role.RoleID) === roleId
    );
    const requesterDepartmentMatches = departments.filter(
      (department) => normalize(department.DepartmentID) === departmentId
    );

    if (
      requesterRoleMatches.length !== 1 ||
      requesterDepartmentMatches.length !== 1
    ) {
      return jsonResponse(403, {
        error: "Your current role and department could not be uniquely verified.",
      });
    }

    const departmentIdCountsForLookup = new Map();
    for (const department of departments) {
      const id = normalize(department.DepartmentID);
      if (!id) continue;
      departmentIdCountsForLookup.set(
        id,
        (departmentIdCountsForLookup.get(id) || 0) + 1
      );
    }

    const roleIdCountsForLookup = new Map();
    for (const role of roles) {
      const id = normalize(role.RoleID);
      if (!id) continue;
      roleIdCountsForLookup.set(
        id,
        (roleIdCountsForLookup.get(id) || 0) + 1
      );
    }

    const departmentMap = new Map(
      departments
        .filter((department) => {
          const id = normalize(department.DepartmentID);
          return id && departmentIdCountsForLookup.get(id) === 1;
        })
        .map((department) => [
          normalize(department.DepartmentID),
          normalize(department.DepartmentName),
        ])
    );

    const roleMap = new Map(
      roles
        .filter((role) => {
          const id = normalize(role.RoleID);
          return id && roleIdCountsForLookup.get(id) === 1;
        })
        .map((role) => [
          normalize(role.RoleID),
          normalize(role.RoleName),
        ])
    );

    const requestingRole = roleMap.get(roleId) || "";

    const requestingDepartment =
      departmentMap.get(departmentId) || "";

    const isAdministrator =
      normalizeLower(requestingRole) === "administrator";

    const isDirector =
      normalizeLower(requestingRole) === "director";

    const isExecutiveOffice =
      departmentId === EXECUTIVE_DEPARTMENT_ID ||
      normalizeLower(requestingDepartment) ===
        "executive office";

    const isHumanResources =
      departmentId === HR_DEPARTMENT_ID ||
      normalizeLower(requestingDepartment) ===
        "human resources";

    const canViewAllDisciplinaryRecords =
      isAdministrator ||
      isExecutiveOffice ||
      isHumanResources;

    const canViewAssignedFormalReviews =
      !canViewAllDisciplinaryRecords && isDirector;

    if (
      !canViewAllDisciplinaryRecords &&
      !canViewAssignedFormalReviews
    ) {
      return jsonResponse(403, {
        error:
          "You do not have permission to access disciplinary records.",
      });
    }

    if (canViewAllDisciplinaryRecords) {
      const [
        reprimandRecords,
        strikeTracker,
        investigationRegister,
        administrativeLeave,
        employmentSeparation,
      ] = await Promise.all([
        getDisciplinaryTab(
          DISCIPLINARY_TABS.reprimandRecords
        ),
        getDisciplinaryTab(
          DISCIPLINARY_TABS.strikeTracker
        ),
        getDisciplinaryTab(
          DISCIPLINARY_TABS.investigationRegister
        ),
        getDisciplinaryTab(
          DISCIPLINARY_TABS.administrativeLeave
        ),
        getDisciplinaryTab(
          DISCIPLINARY_TABS.employmentSeparation
        ),
      ]);

      return jsonResponse(200, {
        success: true,
        accessLevel: "full",
        employee: {
          employeeId,
          role: requestingRole,
          department: requestingDepartment,
        },
        permissions: {
          canViewAllDisciplinaryRecords: true,
          canViewAssignedFormalReviews: false,
        },
        records: {
          reprimandRecords,
          strikeTracker,
          investigationRegister,
          administrativeLeave,
          employmentSeparation,
        },
      });
    }

    const investigationRegister =
      await getDisciplinaryTab(
        DISCIPLINARY_TABS.investigationRegister
      );

    const assignedFormalReviews =
      investigationRegister.filter((record) =>
        isFormalEmploymentReview(record.ReviewType) &&
        normalize(record.DepartmentDirectorEmployeeID) ===
          employeeId
      );

    return jsonResponse(200, {
      success: true,
      accessLevel: "assigned_reviews_only",
      employee: {
        employeeId,
        role: requestingRole,
        department: requestingDepartment,
      },
      permissions: {
        canViewAllDisciplinaryRecords: false,
        canViewAssignedFormalReviews: true,
      },
      records: {
        investigationRegister: assignedFormalReviews,
      },
    });
  } catch (error) {
    console.error(
      "Get disciplinary records error:",
      error
    );

    if (
      error.code === "auth/id-token-expired" ||
      error.code === "auth/invalid-id-token" ||
      error.code === "auth/id-token-revoked"
    ) {
      return jsonResponse(401, {
        error:
          "Your session is invalid or expired. Please sign in again.",
      });
    }

    return jsonResponse(500, {
      error: "Unable to retrieve disciplinary records.",
    });
  }
};
