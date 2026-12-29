
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  RefreshCw,
  ShieldCheck,
  FileText,
  ClipboardList,
  AlertTriangle,
  CalendarDays,
  Archive,
  Lock,
  Building2,
  UserRound,
  Hash,
  ExternalLink,
} from "lucide-react";

import { auth } from "./firebase";

type RecordData = Record<string, string>;

interface DisciplinaryRecordsData {
  reprimandRecords: RecordData[];
  strikeTracker: RecordData[];
  investigationRegister: RecordData[];
  administrativeLeave: RecordData[];
  employmentSeparation: RecordData[];
}

interface DisciplinaryResponse {
  success: boolean;
  accessLevel: "full" | "assigned_reviews_only";
  employee: {
    employeeId: string;
    role: string;
    department: string;
  };
  permissions: {
    canViewAllDisciplinaryRecords: boolean;
    canViewAssignedFormalReviews: boolean;
  };
  records: Partial<DisciplinaryRecordsData>;
  error?: string;
}

type SectionKey =
  | "reprimandRecords"
  | "strikeTracker"
  | "investigationRegister"
  | "administrativeLeave"
  | "employmentSeparation";

interface SectionDefinition {
  key: SectionKey;
  title: string;
  description: string;
  icon: typeof FileText;
}

const SECTIONS: SectionDefinition[] = [
  {
    key: "reprimandRecords",
    title: "Reprimand Records",
    description: "Recorded verbal reprimands and formal strikes.",
    icon: FileText,
  },
  {
    key: "strikeTracker",
    title: "Strike Tracker",
    description: "Active strike counts and formal review triggers.",
    icon: AlertTriangle,
  },
  {
    key: "investigationRegister",
    title: "Investigations",
    description: "Investigation records, findings, and formal employment reviews.",
    icon: ClipboardList,
  },
  {
    key: "administrativeLeave",
    title: "Administrative Leave",
    description: "Administrative leave records and notices.",
    icon: CalendarDays,
  },
  {
    key: "employmentSeparation",
    title: "Employment Separation",
    description: "Employee resignation and termination records.",
    icon: Archive,
  },
];

function normalize(value: unknown) {
  return String(value ?? "").trim();
}

function formatHeader(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ");
}

function formatValue(value: string) {
  if (!value) return "—";
  if (value === "TRUE") return "Yes";
  if (value === "FALSE") return "No";
  return value;
}

function formatDate(value: string) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString();
}

function isDateField(column: string) {
  const normalized = column.toLowerCase();

  return (
    normalized.includes("date") ||
    normalized.includes("expiration")
  );
}

function isStatusField(column: string) {
  const normalized = column.toLowerCase();

  return (
    normalized.includes("status") ||
    normalized === "finding" ||
    normalized === "reprimandtype" ||
    normalized === "reviewtype"
  );
}

function getStatusClass(value: string) {
  const status = normalize(value).toLowerCase();

  if (
    status.includes("active") ||
    status.includes("approved") ||
    status.includes("completed") ||
    status.includes("signed")
  ) {
    return "active";
  }

  if (
    status.includes("leave") ||
    status.includes("pending") ||
    status.includes("review") ||
    status.includes("investigation")
  ) {
    return "on-leave";
  }

  if (
    status.includes("expired") ||
    status.includes("denied") ||
    status.includes("terminated") ||
    status.includes("rejected")
  ) {
    return "inactive";
  }

  return "";
}

function getEmployeeName(record: RecordData) {
  return (
    normalize(record.EmployeeName) ||
    normalize(record.FullName) ||
    normalize(record.EmployeeID) ||
    normalize(record.InvestigationID) ||
    normalize(record.ReprimandID) ||
    normalize(record.LeaveID) ||
    normalize(record.SeparationID) ||
    "Personnel Record"
  );
}

function getRecordIdentifier(
  record: RecordData,
  index: number
) {
  return (
    normalize(record.InvestigationID) ||
    normalize(record.ReprimandID) ||
    normalize(record.EmployeeID) ||
    normalize(record.LeaveID) ||
    normalize(record.SeparationID) ||
    `record-${index}`
  );
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return (
    parts[0][0] + parts[parts.length - 1][0]
  ).toUpperCase();
}

function getPrimaryStatus(record: RecordData) {
  const preferredFields = [
    "Status",
    "ReviewStatus",
    "ExecutiveReviewStatus",
    "Finding",
    "ReprimandType",
    "ReviewType",
  ];

  for (const field of preferredFields) {
    const value = normalize(record[field]);

    if (value) return value;
  }

  return "";
}

function getSubtitle(
  record: RecordData,
  section: SectionKey
) {
  switch (section) {
    case "reprimandRecords":
      return normalize(record.ReprimandType) || "Reprimand Record";

    case "strikeTracker":
      return "Employee Strike Summary";

    case "investigationRegister":
      return normalize(record.ReviewType) || "Investigation Record";

    case "administrativeLeave":
      return "Administrative Leave Record";

    case "employmentSeparation":
      return "Employment Separation Record";

    default:
      return "Personnel Record";
  }
}

function getDetailIcon(column: string) {
  const normalized = column.toLowerCase();

  if (normalized.includes("department")) return Building2;

  if (
    normalized.includes("employeeid") ||
    normalized.includes("investigationid") ||
    normalized.includes("reprimandid")
  ) {
    return Hash;
  }

  if (
    normalized.includes("date") ||
    normalized.includes("expiration")
  ) {
    return CalendarDays;
  }

  if (
    normalized.includes("review") ||
    normalized.includes("status")
  ) {
    return ShieldCheck;
  }

  return UserRound;
}

function getVisibleDetails(record: RecordData) {
  const excludedFields = ["EmployeeName", "FullName"];

  return Object.entries(record).filter(([column, value]) => {
    if (excludedFields.includes(column)) return false;
    return normalize(value) !== "";
  });
}

function DisciplinaryRecords() {
  const [records, setRecords] = useState<
    Partial<DisciplinaryRecordsData>
  >({});

  const [accessLevel, setAccessLevel] = useState<
    "full" | "assigned_reviews_only" | ""
  >("");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  const [activeSection, setActiveSection] =
    useState<SectionKey>("reprimandRecords");

  const loadRecords = useCallback(
    async (showRefresh = false) => {
      if (showRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError("");

      try {
        const user = auth.currentUser;

        if (!user) {
          throw new Error(
            "Your session has expired. Please sign in again."
          );
        }

        const token = await user.getIdToken();

        const response = await fetch(
          "/.netlify/functions/get-disciplinary-records",
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          }
        );

        const result =
          (await response.json()) as DisciplinaryResponse;

        if (!response.ok || !result.success) {
          throw new Error(
            result.error ||
              "Unable to retrieve disciplinary records."
          );
        }

        setRecords(result.records || {});
        setAccessLevel(result.accessLevel);

        if (
          result.accessLevel === "assigned_reviews_only"
        ) {
          setActiveSection("investigationRegister");
        }
      } catch (err) {
        console.error(
          "Disciplinary records loading failed:",
          err
        );

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load disciplinary records."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const availableSections = useMemo(() => {
    if (accessLevel === "assigned_reviews_only") {
      return SECTIONS.filter(
        (section) =>
          section.key === "investigationRegister"
      );
    }

    return SECTIONS;
  }, [accessLevel]);

const activeRecords = useMemo(() => {
  const sectionRecords = records[activeSection];

  console.log("DISCIPLINARY SECTION:", activeSection);
  console.log("SECTION RECORDS:", sectionRecords);

  return Array.isArray(sectionRecords)
    ? sectionRecords
    : [];
}, [records, activeSection]);

  const filteredRecords = useMemo(() => {
    const search = searchTerm.toLowerCase().trim();

    if (!search) return activeRecords;

    return activeRecords.filter((record) =>
      Object.values(record).some((value) =>
        normalize(value).toLowerCase().includes(search)
      )
    );
  }, [activeRecords, searchTerm]);

  const totalRecords = useMemo(() => {
    if (accessLevel !== "full") {
      return records.investigationRegister?.length || 0;
    }

    return SECTIONS.reduce(
      (total, section) =>
        total + (records[section.key]?.length || 0),
      0
    );
  }, [records, accessLevel]);

  const activeSectionDefinition = SECTIONS.find(
    (section) => section.key === activeSection
  );

  if (loading) {
    return (
      <section className="panel">
        <div className="empty-state">
          <RefreshCw size={24} />
          <strong>Loading Disciplinary Records...</strong>
          <span>
            Verifying your permissions and retrieving authorized records.
          </span>
        </div>
      </section>
    );
  }

  if (error && !accessLevel) {
    return (
      <section className="panel">
        <div className="empty-state">
          <ShieldCheck size={26} />
          <strong>Disciplinary Records Unavailable</strong>
          <span>{error}</span>

          <button
            type="button"
            className="primary-button"
            onClick={() => void loadRecords()}
          >
            <RefreshCw size={16} />
            Try Again
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="staff-directory">
      {/* Confidentiality Notice */}

      <section
        className="panel"
        style={{
          marginBottom: "20px",
          border: "1px solid rgba(217, 168, 91, 0.4)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: "13px",
          }}
        >
          <div
            style={{
              padding: "10px",
              borderRadius: "9px",
              background: "rgba(217, 168, 91, 0.12)",
              color: "var(--rp-gold, #D9A85B)",
            }}
          >
            <Lock size={22} />
          </div>

          <div style={{ minWidth: 0 }}>
            <h3 style={{ margin: "0 0 6px" }}>
              Confidential Personnel Records
            </h3>

            <p
              style={{
                margin: 0,
                fontSize: "13px",
                opacity: 0.75,
                lineHeight: 1.6,
              }}
            >
              This section contains confidential employee disciplinary
              information. Access is restricted to authorized personnel.
              Records must be handled in accordance with Company policy.
            </p>
          </div>
        </div>
      </section>

      {/* Record Summary */}

      <section
        className="stat-grid"
        style={{
          gridTemplateColumns:
            "repeat(auto-fit, minmax(190px, 1fr))",
          marginBottom: "20px",
        }}
      >
        <div className="stat-card">
          <div className="stat-top">
            <span>Accessible Records</span>
            <FileText size={19} />
          </div>

          <strong className="stat-number">{totalRecords}</strong>

          <span className="stat-description">
            Records available to your account
          </span>
        </div>

        <div className="stat-card">
          <div className="stat-top">
            <span>Available Sections</span>
            <ClipboardList size={19} />
          </div>

          <strong className="stat-number">
            {availableSections.length}
          </strong>

          <span className="stat-description">
            Authorized record categories
          </span>
        </div>

        <div className="stat-card">
          <div className="stat-top">
            <span>Access Classification</span>
            <ShieldCheck size={19} />
          </div>

          <strong
            style={{
              display: "block",
              fontSize: "19px",
              marginTop: "12px",
            }}
          >
            {accessLevel === "full"
              ? "Full Access"
              : "Assigned Reviews"}
          </strong>

          <span className="stat-description">
            Server-verified permissions
          </span>
        </div>
      </section>

      {/* Main Records Panel */}

      <section className="panel">
        <div
          className="panel-heading"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          <div>
            <h2>Disciplinary Records</h2>
            <p>
              View and review authorized personnel records.
            </p>
          </div>

          <button
            type="button"
            className="secondary-button"
            disabled={refreshing}
            onClick={() => void loadRecords(true)}
          >
            <RefreshCw
              size={16}
              className={refreshing ? "spin" : ""}
            />
            Refresh
          </button>
        </div>

        {error && (
          <div
            className="login-error"
            style={{ marginBottom: "15px" }}
          >
            {error}
          </div>
        )}

        {/* Section Navigation */}

        <div
          style={{
            display: "flex",
            gap: "9px",
            flexWrap: "wrap",
            marginBottom: "22px",
          }}
        >
          {availableSections.map((section) => {
            const Icon = section.icon;
            const selected =
              activeSection === section.key;

            return (
              <button
                key={section.key}
                type="button"
                className={
                  selected
                    ? "primary-button"
                    : "secondary-button"
                }
                onClick={() => {
                  setActiveSection(section.key);
                  setSearchTerm("");
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <Icon size={16} />
                {section.title}
                <span
                  style={{
                    opacity: 0.8,
                    fontSize: "11px",
                  }}
                >
                  ({records[section.key]?.length || 0})
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Section */}

        {activeSectionDefinition && (
          <div style={{ marginBottom: "18px" }}>
            <h3 style={{ margin: "0 0 6px" }}>
              {activeSectionDefinition.title}
            </h3>

            <p
              style={{
                margin: 0,
                fontSize: "13px",
                opacity: 0.7,
              }}
            >
              {activeSectionDefinition.description}
            </p>
          </div>
        )}

        {/* Search */}

        <div
          style={{
            position: "relative",
            marginBottom: "22px",
          }}
        >
          <Search
            size={17}
            style={{
              position: "absolute",
              left: "13px",
              top: "50%",
              transform: "translateY(-50%)",
              opacity: 0.6,
            }}
          />

          <input
            type="text"
            value={searchTerm}
            onChange={(event) =>
              setSearchTerm(event.target.value)
            }
            placeholder="Search records..."
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "12px 12px 12px 40px",
              borderRadius: "8px",
              border: "1px solid var(--border-color, #333)",
              background: "var(--card-background, transparent)",
              color: "inherit",
              fontFamily: "inherit",
            }}
          />
        </div>

        {/* Horizontal Profile Cards */}

        {filteredRecords.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <FileText size={23} />
            </div>

            <strong>
              {activeRecords.length === 0
                ? "INVESTIGATION SECTION IS EMPTY"
                : "No Matching Records"}
            </strong>

            <span>
              {activeRecords.length === 0
                ? "There are currently no records available in this section."
                : "Try changing your search terms."}
            </span>
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "13px",
            }}
          >
            {filteredRecords.map((record, index) => {
                console.log("RENDERING CARD:", {
  activeSection,
  employeeName: getEmployeeName(record),
  record,
});
              const employeeName =
                getEmployeeName(record);

              const identifier =
                getRecordIdentifier(record, index);

              const status =
                getPrimaryStatus(record);

              const details =
                getVisibleDetails(record);

              return (
                <article
                  key={identifier}
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "minmax(190px, 0.8fr) minmax(0, 2fr)",
                    gap: "20px",
                    alignItems: "start",
                    padding: "18px",
                    borderRadius: "12px",
                    border:
                      "1px solid var(--border-color, #39302A)",
                    background:
                      "var(--card-background, rgba(255,255,255,0.02))",
                    minWidth: 0,
                  }}
                  
                >
                  {/* Left: Employee Profile */}

                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "13px",
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        width: "48px",
                        height: "48px",
                        minWidth: "48px",
                        borderRadius: "50%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "15px",
                        fontWeight: 700,
                        background:
                          "rgba(217, 168, 91, 0.15)",
                        color:
                          "var(--rp-gold, #D9A85B)",
                        border:
                          "1px solid rgba(217, 168, 91, 0.3)",
                      }}
                    >
                      {getInitials(employeeName)}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <h3
                        style={{
                          margin: "2px 0 5px",
                          fontSize: "15px",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {employeeName}
                      </h3>

                      <p
                        style={{
                          margin: 0,
                          fontSize: "12px",
                          opacity: 0.65,
                        }}
                      >
                        {getSubtitle(record, activeSection)}
                      </p>

                      {status && (
                        <span
                          className={`staff-status ${getStatusClass(
                            status
                          )}`}
                          style={{
                            display: "inline-flex",
                            marginTop: "11px",
                          }}
                        >
                          {formatValue(status)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right: Record Information */}

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(145px, 1fr))",
                      columnGap: "18px",
                      rowGap: "12px",
                      minWidth: 0,
                    }}
                  >
                    {details.map(([column, rawValue]) => {
                      const value = normalize(rawValue);
                      const Icon = getDetailIcon(column);
                      const isDocument =
                        column.toLowerCase() === "documenturl";

                      const isStatus =
                        isStatusField(column);

                      return (
                        <div
                          key={column}
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            gap: "9px",
                            minWidth: 0,
                          }}
                        >
                          <Icon
                            size={15}
                            style={{
                              flexShrink: 0,
                              marginTop: "2px",
                              color:
                                "var(--rp-gold, #D9A85B)",
                            }}
                          />

                          <div
                            style={{
                              minWidth: 0,
                              flex: 1,
                            }}
                          >
                            <span
                              style={{
                                display: "block",
                                fontSize: "11px",
                                opacity: 0.6,
                                marginBottom: "4px",
                              }}
                            >
                              {formatHeader(column)}
                            </span>

                            {isDocument && value ? (
                              <a
                                href={value}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "5px",
                                  color:
                                    "var(--rp-gold, #D9A85B)",
                                  fontSize: "12px",
                                  fontWeight: 600,
                                }}
                              >
                                Open Document
                                <ExternalLink size={12} />
                              </a>
                            ) : isStatus ? (
                              <span
                                className={`staff-status ${getStatusClass(
                                  value
                                )}`}
                                style={{
                                  display: "inline-flex",
                                }}
                              >
                                {formatValue(value)}
                              </span>
                            ) : (
                              <span
                                style={{
                                  display: "block",
                                  fontSize: "12px",
                                  lineHeight: 1.5,
                                  overflowWrap: "anywhere",
                                  whiteSpace: "pre-wrap",
                                }}
                              >
                                {isDateField(column)
                                  ? formatDate(value)
                                  : formatValue(value)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Footer */}

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            flexWrap: "wrap",
            marginTop: "22px",
            paddingTop: "14px",
            borderTop:
              "1px solid var(--border-color, #39302A)",
            fontSize: "12px",
            opacity: 0.65,
          }}
        >
          <span>
            Displaying {filteredRecords.length} of{" "}
            {activeRecords.length} records
          </span>

          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <ShieldCheck size={14} />
            Authorized access only
          </span>
        </div>
      </section>
    </div>
  );
}

export default DisciplinaryRecords;
