
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  RefreshCw,
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  X,
  ShieldCheck,
  AlertTriangle,
  ClipboardList,
  Users,
  CalendarClock,
} from "lucide-react";

import { auth } from "./firebase";

interface Application {
  applicationId: string;
  applicantName: string;
  positionAppliedFor: string;
  departmentId: string;
  departmentName: string;
  status: string;
  submittedAt: string;
  reviewedAt: string;
  reviewNotes: string;
  reviewedBy: string;
  interviewStage: string;
  interviewDate: string;
  assignedInterviewer: string;
  interviewNotes: string;
  ageGroup: string;
  emailAddress: string;
  whyJoin: string;
  resumeOrReferencesUrl: string;
  additionalInformation: string;
}

type ApplicationStatus =
  | "All"
  | "Pending"
  | "Review Requested"
  | "Approved"
  | "Denied";

type ReviewStatus = Exclude<ApplicationStatus, "All">;

const INTERVIEW_STAGES = [
  "Application Received",
  "Initial Review",
  "Interview Scheduled",
  "First Interview",
  "Second Interview",
  "Final Review & Decision",
];

function normalizeStatus(status: string): string {
  const normalized = (status || "").toLowerCase().trim();

  if (normalized === "rejected") return "denied";

  if (normalized === "submitted" || normalized === "under review") {
    return "pending";
  }

  return normalized;
}

function formatDate(value: string) {
  if (!value) return "Not reviewed";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}

function getApplicationNotes(application: Application): string {
  return [
    application.reviewNotes,
    application.interviewNotes,
  ]
    .map((note) => (note || "").trim())
    .filter((note, index, notes) => note && notes.indexOf(note) === index)
    .join("\n\n");
}

function toDateTimeLocal(value: string) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const offset = date.getTimezoneOffset();
  const localDate = new Date(date.getTime() - offset * 60000);

  return localDate.toISOString().slice(0, 16);
}

function getStatusLabel(status: string) {
  const normalized = normalizeStatus(status);

  switch (normalized) {
    case "approved":
      return "Approved";
    case "denied":
      return "Denied";
    case "pending":
      return "Pending";
    case "review requested":
      return "⚠️ Review Requested";
    default:
      return status || "Unspecified";
  }
}

function getStatusStyle(status: string): React.CSSProperties {
  const normalized = normalizeStatus(status);

  switch (normalized) {
    case "approved":
      return {
        background: "rgba(34, 197, 94, 0.16)",
        color: "#22c55e",
        border: "1px solid rgba(34, 197, 94, 0.4)",
      };

    case "denied":
      return {
        background: "rgba(220, 38, 38, 0.16)",
        color: "#ef4444",
        border: "1px solid rgba(220, 38, 38, 0.4)",
      };

    case "pending":
      return {
        background: "rgba(234, 179, 8, 0.16)",
        color: "#eab308",
        border: "1px solid rgba(234, 179, 8, 0.4)",
      };

    case "review requested":
      return {
        background: "rgba(249, 115, 22, 0.16)",
        color: "#f97316",
        border: "1px solid rgba(249, 115, 22, 0.4)",
      };

    default:
      return {
        background: "rgba(148, 163, 184, 0.15)",
        color: "#94a3b8",
        border: "1px solid rgba(148, 163, 184, 0.35)",
      };
  }
}

function getStageStyle(stage: string): React.CSSProperties {
  if (stage === "Interview Scheduled") {
    return {
      background: "rgba(59, 130, 246, 0.15)",
      color: "#3b82f6",
      border: "1px solid rgba(59, 130, 246, 0.4)",
    };
  }

  if (stage === "First Interview" || stage === "Second Interview") {
    return {
      background: "rgba(168, 85, 247, 0.15)",
      color: "#a855f7",
      border: "1px solid rgba(168, 85, 247, 0.4)",
    };
  }

  if (stage === "Final Review & Decision") {
    return {
      background: "rgba(20, 184, 166, 0.15)",
      color: "#14b8a6",
      border: "1px solid rgba(20, 184, 166, 0.4)",
    };
  }

  return {
    background: "rgba(148, 163, 184, 0.15)",
    color: "#94a3b8",
    border: "1px solid rgba(148, 163, 184, 0.35)",
  };
}

function Applications() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<ApplicationStatus>("All");

  const [selectedApplication, setSelectedApplication] =
    useState<Application | null>(null);

  const [reviewStatus, setReviewStatus] =
    useState<ReviewStatus>("Pending");

  const [reviewNotes, setReviewNotes] = useState("");
  const [interviewStage, setInterviewStage] = useState(
    "Application Received"
  );
  const [interviewDate, setInterviewDate] = useState("");
  const [assignedInterviewer, setAssignedInterviewer] = useState("");
  const [interviewNotes, setInterviewNotes] = useState("");

  const [savingReview, setSavingReview] = useState(false);

  const loadApplications = useCallback(async (showRefresh = false) => {
    if (showRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");
    setSuccess("");

    try {
      const user = auth.currentUser;

      if (!user) {
        throw new Error("Your session has expired. Please sign in again.");
      }

      const token = await user.getIdToken();

      const response = await fetch(
        "/.netlify/functions/get-applications",
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to retrieve applications."
        );
      }

      if (!result.success) {
        throw new Error(
          "The Applications service returned an invalid response."
        );
      }

      setApplications(
        Array.isArray(result.applications)
          ? result.applications.map((application: Application) => ({
              ...application,
              interviewStage:
                application.interviewStage || "Application Received",
              interviewDate: application.interviewDate || "",
              assignedInterviewer:
                application.assignedInterviewer || "",
              interviewNotes: application.interviewNotes || "",
            }))
          : []
      );
    } catch (err) {
      console.error("Applications loading failed:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load applications."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  const pendingCount = useMemo(
    () =>
      applications.filter(
        (application) =>
          normalizeStatus(application.status) === "pending"
      ).length,
    [applications]
  );

  const reviewRequestedCount = useMemo(
    () =>
      applications.filter(
        (application) =>
          normalizeStatus(application.status) === "review requested"
      ).length,
    [applications]
  );

  const interviewScheduledCount = useMemo(
    () =>
      applications.filter(
        (application) =>
          application.interviewStage === "Interview Scheduled"
      ).length,
    [applications]
  );

  const interviewingCount = useMemo(
    () =>
      applications.filter(
        (application) =>
          application.interviewStage === "First Interview" ||
          application.interviewStage === "Second Interview"
      ).length,
    [applications]
  );

  const approvedCount = useMemo(
    () =>
      applications.filter(
        (application) =>
          normalizeStatus(application.status) === "approved"
      ).length,
    [applications]
  );

  const deniedCount = useMemo(
    () =>
      applications.filter(
        (application) =>
          normalizeStatus(application.status) === "denied"
      ).length,
    [applications]
  );

  const filteredApplications = useMemo(() => {
    const search = searchTerm.toLowerCase().trim();

    return applications.filter((application) => {
      const matchesSearch =
        !search ||
        (application.applicantName || "").toLowerCase().includes(search) ||
        (application.positionAppliedFor || "").toLowerCase().includes(search) ||
        (application.departmentName || "").toLowerCase().includes(search);

      const normalizedStatus = normalizeStatus(application.status);

      const matchesStatus =
        statusFilter === "All" ||
        normalizedStatus === statusFilter.toLowerCase();

      return matchesSearch && matchesStatus;
    });
  }, [applications, searchTerm, statusFilter]);

  function openReview(application: Application) {
    const currentStatus = normalizeStatus(application.status);

    const validStatus: ReviewStatus =
      currentStatus === "approved" ||
      currentStatus === "denied" ||
      currentStatus === "review requested"
        ? currentStatus === "review requested"
          ? "Review Requested"
          : currentStatus === "approved"
            ? "Approved"
            : "Denied"
        : "Pending";

    setSelectedApplication(application);
    setReviewStatus(validStatus);
    setReviewNotes(application.reviewNotes || "");
    setInterviewStage(
      application.interviewStage || "Application Received"
    );
    setInterviewDate(toDateTimeLocal(application.interviewDate || ""));
    setAssignedInterviewer(application.assignedInterviewer || "");
    setInterviewNotes(application.interviewNotes || "");
    setError("");
    setSuccess("");
  }

  function closeReview() {
    if (savingReview) return;

    setSelectedApplication(null);
  }

  async function submitReview() {
    if (!selectedApplication) return;

    setSavingReview(true);
    setError("");
    setSuccess("");

    try {
      const user = auth.currentUser;

      if (!user) {
        throw new Error("Your session has expired. Please sign in again.");
      }

      const token = await user.getIdToken();

      const response = await fetch(
        "/.netlify/functions/update-application",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            applicationId: selectedApplication.applicationId,
            status: reviewStatus,
            reviewNotes,
            interviewStage,
            interviewDate,
            assignedInterviewer,
            interviewNotes,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error || "Unable to update this application."
        );
      }

      setSelectedApplication(null);

      await loadApplications(true);

      setSuccess(
        result.message ||
          "Application and interview information updated successfully."
      );
    } catch (err) {
      console.error("Application update failed:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to update this application."
      );
    } finally {
      setSavingReview(false);
    }
  }

  const inputStyle: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    padding: "12px",
    borderRadius: "8px",
    border: "1px solid var(--border-color, #333)",
    background: "var(--card-background, transparent)",
    color: "inherit",
    fontFamily: "inherit",
  };

  const labelStyle: React.CSSProperties = {
    display: "block",
    marginBottom: "8px",
    fontWeight: 600,
  };

  if (loading) {
    return (
      <section className="panel">
        <div className="empty-state">
          <RefreshCw size={24} />
          <strong>Loading Applications...</strong>
          <span>Retrieving authorized application records.</span>
        </div>
      </section>
    );
  }

  if (error && applications.length === 0) {
    return (
      <section className="panel">
        <div className="empty-state">
          <ShieldCheck size={25} />
          <strong>Applications unavailable</strong>
          <span>{error}</span>

          <button
            type="button"
            className="primary-button"
            onClick={() => void loadApplications()}
          >
            <RefreshCw size={16} />
            Try Again
          </button>
        </div>
      </section>
    );
  }

  return (
    <>
      {/* Application Statistics */}

      <section style={{ marginBottom: "20px" }}>
        <div
          className="stat-card"
          style={{
            textAlign: "center",
            marginBottom: "16px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: "10px",
            }}
          >
            <FileText size={20} />
            <span style={{ fontWeight: 600 }}>Total Applications</span>
          </div>

          <strong className="stat-number">{applications.length}</strong>

          <span className="stat-description">
            All submitted applications
          </span>
        </div>

        <div
          className="stat-grid"
          style={{
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          }}
        >
          <div className="stat-card">
            <div className="stat-top">
              <span>Pending Applications</span>
              <Clock size={19} />
            </div>
            <strong className="stat-number">{pendingCount}</strong>
            <span className="stat-description">
              Awaiting review
            </span>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Review Needed</span>
              <AlertTriangle size={19} />
            </div>
            <strong className="stat-number">
              {reviewRequestedCount}
            </strong>
            <span className="stat-description">
              Flagged for further review
            </span>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Interview Scheduled</span>
              <CalendarClock size={19} />
            </div>
            <strong className="stat-number">
              {interviewScheduledCount}
            </strong>
            <span className="stat-description">
              Awaiting scheduled interviews
            </span>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Interviewing</span>
              <Users size={19} />
            </div>
            <strong className="stat-number">
              {interviewingCount}
            </strong>
            <span className="stat-description">
              First or second interview
            </span>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Approved Applications</span>
              <CheckCircle2 size={19} />
            </div>
            <strong className="stat-number">{approvedCount}</strong>
            <span className="stat-description">
              Approved applications
            </span>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Denied Applications</span>
              <XCircle size={19} />
            </div>
            <strong className="stat-number">{deniedCount}</strong>
            <span className="stat-description">
              Denied applications
            </span>
          </div>
        </div>
      </section>

      {/* Application Records */}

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
            <h2>Application Records</h2>
            <p>Review and manage submitted staff applications.</p>
          </div>

          <button
            type="button"
            className="primary-button"
            disabled={refreshing}
            onClick={() => void loadApplications(true)}
          >
            <RefreshCw
              size={16}
              className={refreshing ? "spin" : ""}
            />
            Refresh
          </button>
        </div>

        {error && (
          <div className="login-error" style={{ marginBottom: "15px" }}>
            {error}
          </div>
        )}

        {success && (
          <div
            style={{
              padding: "12px 15px",
              marginBottom: "15px",
              borderRadius: "8px",
              background: "rgba(34, 197, 94, 0.10)",
              color: "#16a34a",
            }}
          >
            {success}
          </div>
        )}

        <div
          style={{
            display: "flex",
            gap: "12px",
            flexWrap: "wrap",
            marginBottom: "20px",
          }}
        >
          <div
            style={{
              position: "relative",
              flex: "1 1 260px",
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
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search applicants, positions, departments..."
              style={{
                ...inputStyle,
                paddingLeft: "40px",
              }}
            />
          </div>

          <select
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as ApplicationStatus)
            }
            style={{
              ...inputStyle,
              minWidth: "175px",
              width: "auto",
            }}
          >
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Review Requested">Review Requested</option>
            <option value="Approved">Approved</option>
            <option value="Denied">Denied</option>
          </select>
        </div>

        {filteredApplications.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <FileText size={23} />
            </div>

            <strong>
              {applications.length === 0
                ? "No applications found"
                : "No matching applications"}
            </strong>

            <span>
              {applications.length === 0
                ? "Submitted applications will appear here."
                : "Try changing your search or status filter."}
            </span>
          </div>
        ) : (
          <div style={{ overflowX: "auto", paddingBottom: "4px" }}>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "12px",
                minWidth: "760px",
              }}
            >
              {filteredApplications.map((application) => {
                const notes = getApplicationNotes(application);

                return (
                  <article
                    key={application.applicationId}
                    className="stat-card"
                    style={{
                      textAlign: "left",
                      display: "grid",
                      gridTemplateColumns: "minmax(0, 1fr) minmax(0, 0.8fr) minmax(0, 1.5fr)",
                      gap: "18px 24px",
                      alignItems: "start",
                      padding: "20px",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <span style={{ display: "block", opacity: 0.65, marginBottom: "6px", fontSize: "12px" }}>
                        Applicant Name
                      </span>
                      <strong style={{ fontSize: "16px", overflowWrap: "anywhere" }}>
                        {application.applicantName || "Unnamed Applicant"}
                      </strong>
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <span style={{ display: "block", opacity: 0.65, marginBottom: "6px", fontSize: "12px" }}>
                        Current Status
                      </span>
                      <span
                        style={{
                          ...getStatusStyle(application.status),
                          display: "inline-flex",
                          alignItems: "center",
                          padding: "5px 10px",
                          borderRadius: "20px",
                          fontSize: "12px",
                          fontWeight: 700,
                        }}
                      >
                        {getStatusLabel(application.status)}
                      </span>
                    </div>

                    <div style={{ minWidth: 0, gridRow: "span 2" }}>
                      <span style={{ display: "block", opacity: 0.65, marginBottom: "6px", fontSize: "12px" }}>
                        Notes
                      </span>
                      <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.5, fontSize: "13px" }}>
                        {notes || "No notes have been added."}
                      </p>
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <span style={{ display: "block", opacity: 0.65, marginBottom: "6px", fontSize: "12px" }}>
                        Submission Date
                      </span>
                      <strong style={{ fontSize: "13px" }}>
                        {formatDate(application.submittedAt)}
                      </strong>
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <span style={{ display: "block", opacity: 0.65, marginBottom: "6px", fontSize: "12px" }}>
                        Last Updated
                      </span>
                      <strong style={{ fontSize: "13px" }}>
                        {formatDate(application.reviewedAt || application.submittedAt)}
                      </strong>
                    </div>

                    <div style={{ minWidth: 0, gridColumn: "1 / 3" }}>
                      <span style={{ display: "block", opacity: 0.65, marginBottom: "6px", fontSize: "12px" }}>
                        Applied For
                      </span>
                      <strong style={{ fontSize: "13px", overflowWrap: "anywhere" }}>
                        {application.positionAppliedFor || application.departmentName || "Not specified"}
                      </strong>
                    </div>

                    <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => openReview(application)}
                      >
                        <ClipboardList size={16} />
                        Manage Application
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Application Management Dialog */}

      {selectedApplication && (
        <div
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeReview();
            }
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(0, 0, 0, 0.65)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-dialog-title"
            className="panel"
            style={{
              width: "100%",
              maxWidth: "1100px",
              maxHeight: "94vh",
              overflowY: "auto",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
                marginBottom: "20px",
              }}
            >
              <div>
                <h2 id="review-dialog-title">Manage Application</h2>
                <p>{selectedApplication.applicantName}</p>
              </div>

              <button
                type="button"
                disabled={savingReview}
                onClick={closeReview}
                aria-label="Close application dialog"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "inherit",
                  cursor: "pointer",
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Applicant Information */}

            <div
              style={{
                padding: "14px",
                borderRadius: "9px",
                background: "rgba(148, 163, 184, 0.10)",
                marginBottom: "20px",
              }}
            >
              <strong style={{ display: "block", marginBottom: "10px" }}>
                Applicant Information
              </strong>

              <div style={{ display: "grid", gap: "8px", fontSize: "13px" }}>
                <div>
                  <strong>Position:</strong>{" "}
                  {selectedApplication.positionAppliedFor || "Not specified"}
                </div>
                <div>
                  <strong>Department:</strong>{" "}
                  {selectedApplication.departmentName || "Unassigned"}
                </div>
                <div>
                  <strong>Age Group:</strong>{" "}
                  {selectedApplication.ageGroup || "Not provided"}
                </div>
                <div>
                  <strong>Email Address:</strong>{" "}
                  {selectedApplication.emailAddress ? (
                    <a href={`mailto:${selectedApplication.emailAddress}`}>
                      {selectedApplication.emailAddress}
                    </a>
                  ) : "Not provided"}
                </div>
                <div>
                  <strong>Submitted:</strong>{" "}
                  {formatDate(selectedApplication.submittedAt)}
                </div>
                <div>
                  <strong>Last Reviewed:</strong>{" "}
                  {formatDate(selectedApplication.reviewedAt)}
                </div>
                {selectedApplication.reviewedBy && (
                  <div>
                    <strong>Last Updated By:</strong>{" "}
                    {selectedApplication.reviewedBy}
                  </div>
                )}
              </div>
            </div>

            <div
              style={{
                padding: "14px",
                borderRadius: "9px",
                background: "rgba(148, 163, 184, 0.10)",
                marginBottom: "20px",
                display: "grid",
                gap: "14px",
              }}
            >
              <div>
                <strong style={{ display: "block", marginBottom: "7px" }}>
                  Why They Want to Join
                </strong>
                <p style={{ margin: 0, whiteSpace: "pre-wrap", lineHeight: 1.6 }}>
                  {selectedApplication.whyJoin || "No response provided."}
                </p>
              </div>

              <div>
                <strong style={{ display: "block", marginBottom: "7px" }}>
                  Additional Information
                </strong>
                <p style={{ margin: 0, whiteSpace: "pre-wrap", lineHeight: 1.6 }}>
                  {selectedApplication.additionalInformation || "No additional information provided."}
                </p>
              </div>

              <div>
                <strong style={{ display: "block", marginBottom: "7px" }}>
                  Resume, CV, or References
                </strong>
                {selectedApplication.resumeOrReferencesUrl ? (
                  <a
                    href={selectedApplication.resumeOrReferencesUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open applicant document
                  </a>
                ) : (
                  <span>No document link available.</span>
                )}
              </div>
            </div>

            {/* Application Status */}

            <h3 style={{ marginBottom: "14px" }}>
              Application Review
            </h3>

            <div style={{ marginBottom: "18px" }}>
              <label htmlFor="application-status" style={labelStyle}>
                Application Status
              </label>

              <select
                id="application-status"
                value={reviewStatus}
                disabled={savingReview}
                onChange={(event) =>
                  setReviewStatus(event.target.value as ReviewStatus)
                }
                style={inputStyle}
              >
                <option value="Pending">Pending</option>
                <option value="Review Requested">Review Requested</option>
                <option value="Approved">Approved</option>
                <option value="Denied">Denied</option>
              </select>
            </div>

            <div style={{ marginBottom: "22px" }}>
              <label htmlFor="review-notes" style={labelStyle}>
                Review Notes
              </label>

              <textarea
                id="review-notes"
                value={reviewNotes}
                onChange={(event) => setReviewNotes(event.target.value)}
                placeholder="Enter notes regarding this application or status update..."
                rows={4}
                disabled={savingReview}
                style={{
                  ...inputStyle,
                  resize: "vertical",
                }}
              />
            </div>

            {/* Interview Management */}

            <div
              style={{
                borderTop: "1px solid var(--border-color, #333)",
                paddingTop: "20px",
                marginBottom: "20px",
              }}
            >
              <h3 style={{ marginBottom: "6px" }}>
                Interview Management
              </h3>

              <p
                style={{
                  fontSize: "13px",
                  opacity: 0.7,
                  marginBottom: "18px",
                }}
              >
                Track the applicant's progress through the interview process.
              </p>

              <div style={{ marginBottom: "18px" }}>
                <label htmlFor="interview-stage" style={labelStyle}>
                  Interview Stage
                </label>

                <select
                  id="interview-stage"
                  value={interviewStage}
                  disabled={savingReview}
                  onChange={(event) =>
                    setInterviewStage(event.target.value)
                  }
                  style={inputStyle}
                >
                  {INTERVIEW_STAGES.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage}
                    </option>
                  ))}
                </select>

                <div style={{ marginTop: "10px" }}>
                  <span
                    style={{
                      ...getStageStyle(interviewStage),
                      display: "inline-flex",
                      padding: "6px 10px",
                      borderRadius: "20px",
                      fontSize: "12px",
                      fontWeight: 700,
                    }}
                  >
                    {interviewStage}
                  </span>
                </div>
              </div>

              <div style={{ marginBottom: "18px" }}>
                <label htmlFor="interview-date" style={labelStyle}>
                  Interview Date and Time
                </label>

                <input
                  id="interview-date"
                  type="datetime-local"
                  value={interviewDate}
                  disabled={savingReview}
                  onChange={(event) =>
                    setInterviewDate(event.target.value)
                  }
                  style={inputStyle}
                />
              </div>

              <div style={{ marginBottom: "18px" }}>
                <label
                  htmlFor="assigned-interviewer"
                  style={labelStyle}
                >
                  Assigned Interviewer
                </label>

                <input
                  id="assigned-interviewer"
                  type="text"
                  value={assignedInterviewer}
                  disabled={savingReview}
                  onChange={(event) =>
                    setAssignedInterviewer(event.target.value)
                  }
                  placeholder="Enter interviewer username or name..."
                  style={inputStyle}
                />
              </div>

              <div style={{ marginBottom: "18px" }}>
                <label htmlFor="interview-notes" style={labelStyle}>
                  Interview Notes
                </label>

                <textarea
                  id="interview-notes"
                  value={interviewNotes}
                  disabled={savingReview}
                  onChange={(event) =>
                    setInterviewNotes(event.target.value)
                  }
                  placeholder="Enter interview feedback, observations, or discussion notes..."
                  rows={4}
                  style={{
                    ...inputStyle,
                    resize: "vertical",
                  }}
                />
              </div>
            </div>

            {/* Save Information */}

            <div
              style={{
                padding: "12px",
                borderRadius: "8px",
                background: "rgba(148, 163, 184, 0.10)",
                marginBottom: "18px",
                fontSize: "13px",
              }}
            >
              <strong>Application Update</strong>

              <p style={{ margin: "7px 0 0" }}>
                Your application status, review notes, interview stage,
                scheduling information, assigned interviewer, and interview
                notes will be submitted together.
              </p>

              <p style={{ margin: "7px 0 0" }}>
                The system will automatically record your logged-in employee
                username and the date of the application update.
              </p>
            </div>

            {error && (
              <div
                className="login-error"
                style={{ marginBottom: "15px" }}
              >
                {error}
              </div>
            )}

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: "10px",
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                className="secondary-button"
                disabled={savingReview}
                onClick={closeReview}
              >
                Cancel
              </button>

              <button
                type="button"
                className="primary-button"
                disabled={savingReview}
                onClick={() => void submitReview()}
              >
                {savingReview ? (
                  <>
                    <RefreshCw size={16} />
                    Saving...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} />
                    Save Application
                  </>
                )}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

export default Applications;
