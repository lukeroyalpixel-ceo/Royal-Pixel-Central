import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  RefreshCw,
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  UserRound,
  Building2,
  CalendarDays,
  MessageSquare,
  X,
  ShieldCheck,
  ClipboardList,
  Plus,
  Send,
} from "lucide-react";

import { auth } from "./firebase";

interface EmployeeRequest {
  requestId: string;
  employeeId: string;
  employeeName: string;
  username: string;
  department: string;
  requestType: string;
  subject: string;
  description: string;
  status: string;
  submittedAt: string;
  reviewedAt: string;
  reviewedBy: string;
  reviewNotes: string;
}

type RequestStatus =
  | "All"
  | "Pending"
  | "Under Review"
  | "Additional Information Requested"
  | "Approved"
  | "Denied";

type ReviewStatus = Exclude<RequestStatus, "All">;

const REQUEST_TYPES = [
  "General Inquiry",
  "Leave of Absence",
  "Schedule Change",
  "Department Transfer",
  "Project Assignment",
  "Permission / Access",
  "Staff Concern",
  "Other",
];

const REQUEST_STATUSES: ReviewStatus[] = [
  "Pending",
  "Under Review",
  "Additional Information Requested",
  "Approved",
  "Denied",
];

function formatDate(value: string) {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}

function normalizeStatus(status: string) {
  const normalized = (status || "").toLowerCase().trim();

  if (normalized === "submitted") return "pending";
  if (normalized === "rejected") return "denied";

  return normalized;
}

function getStatusLabel(status: string) {
  const normalized = normalizeStatus(status);

  switch (normalized) {
    case "pending":
      return "Pending";
    case "under review":
      return "Under Review";
    case "additional information requested":
      return "Additional Information Requested";
    case "approved":
      return "Approved";
    case "denied":
      return "Denied";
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

    case "under review":
      return {
        background: "rgba(59, 130, 246, 0.16)",
        color: "#3b82f6",
        border: "1px solid rgba(59, 130, 246, 0.4)",
      };

    case "additional information requested":
      return {
        background: "rgba(249, 115, 22, 0.16)",
        color: "#f97316",
        border: "1px solid rgba(249, 115, 22, 0.4)",
      };

    case "pending":
      return {
        background: "rgba(234, 179, 8, 0.16)",
        color: "#eab308",
        border: "1px solid rgba(234, 179, 8, 0.4)",
      };

    default:
      return {
        background: "rgba(148, 163, 184, 0.15)",
        color: "#94a3b8",
        border: "1px solid rgba(148, 163, 184, 0.35)",
      };
  }
}

function Requests() {
  const [requests, setRequests] = useState<EmployeeRequest[]>([]);
  const [canManageRequests, setCanManageRequests] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savingReview, setSavingReview] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<RequestStatus>("All");

  const [showSubmitForm, setShowSubmitForm] = useState(false);
  const [selectedRequest, setSelectedRequest] =
    useState<EmployeeRequest | null>(null);

  const [requestType, setRequestType] = useState(REQUEST_TYPES[0]);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");

  const [reviewStatus, setReviewStatus] =
    useState<ReviewStatus>("Pending");
  const [reviewNotes, setReviewNotes] = useState("");

  const loadRequests = useCallback(async (showRefresh = false) => {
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
        "/.netlify/functions/get-requests",
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error || "Unable to retrieve employee requests."
        );
      }

      setCanManageRequests(Boolean(result.canManageRequests));

      setRequests(
        Array.isArray(result.requests)
          ? result.requests
          : []
      );
    } catch (err) {
      console.error("Requests loading failed:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load employee requests."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const pendingCount = useMemo(
    () =>
      requests.filter(
        (request) =>
          normalizeStatus(request.status) === "pending"
      ).length,
    [requests]
  );

  const underReviewCount = useMemo(
    () =>
      requests.filter(
        (request) =>
          normalizeStatus(request.status) === "under review"
      ).length,
    [requests]
  );

  const informationRequestedCount = useMemo(
    () =>
      requests.filter(
        (request) =>
          normalizeStatus(request.status) ===
          "additional information requested"
      ).length,
    [requests]
  );

  const approvedCount = useMemo(
    () =>
      requests.filter(
        (request) =>
          normalizeStatus(request.status) === "approved"
      ).length,
    [requests]
  );

  const deniedCount = useMemo(
    () =>
      requests.filter(
        (request) =>
          normalizeStatus(request.status) === "denied"
      ).length,
    [requests]
  );

  const filteredRequests = useMemo(() => {
    const search = searchTerm.toLowerCase().trim();

    return requests.filter((request) => {
      const matchesSearch =
        !search ||
        (request.subject || "").toLowerCase().includes(search) ||
        (request.requestType || "").toLowerCase().includes(search) ||
        (request.description || "").toLowerCase().includes(search) ||
        (request.employeeName || "").toLowerCase().includes(search) ||
        (request.username || "").toLowerCase().includes(search) ||
        (request.department || "").toLowerCase().includes(search) ||
        (request.requestId || "").toLowerCase().includes(search);

      const matchesStatus =
        statusFilter === "All" ||
        normalizeStatus(request.status) ===
          statusFilter.toLowerCase();

      return matchesSearch && matchesStatus;
    });
  }, [requests, searchTerm, statusFilter]);

  function resetSubmissionForm() {
    setRequestType(REQUEST_TYPES[0]);
    setSubject("");
    setDescription("");
  }

  function closeSubmitForm() {
    if (submitting) return;

    setShowSubmitForm(false);
    resetSubmissionForm();
  }

  async function submitRequest() {
    setError("");
    setSuccess("");

    if (!subject.trim() || !description.trim()) {
      setError("Please complete the subject and description fields.");
      return;
    }

    if (subject.trim().length > 150) {
      setError("The subject cannot exceed 150 characters.");
      return;
    }

    if (description.trim().length > 5000) {
      setError("The description cannot exceed 5,000 characters.");
      return;
    }

    setSubmitting(true);

    try {
      const user = auth.currentUser;

      if (!user) {
        throw new Error("Your session has expired. Please sign in again.");
      }

      const token = await user.getIdToken();

      const response = await fetch(
        "/.netlify/functions/submit-request",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            requestType,
            subject: subject.trim(),
            description: description.trim(),
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error || "Unable to submit your request."
        );
      }

      setShowSubmitForm(false);
      resetSubmissionForm();

      await loadRequests(true);

      setSuccess(
        result.message ||
          "Your request has been submitted successfully."
      );
    } catch (err) {
      console.error("Request submission failed:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to submit your request."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function openRequest(request: EmployeeRequest) {
    setSelectedRequest(request);

    const currentStatus = REQUEST_STATUSES.find(
      (status) =>
        normalizeStatus(status) ===
        normalizeStatus(request.status)
    );

    setReviewStatus(currentStatus || "Pending");
    setReviewNotes(request.reviewNotes || "");

    setError("");
    setSuccess("");
  }

  function closeRequest() {
    if (savingReview) return;

    setSelectedRequest(null);
  }

  async function saveReview() {
    if (!selectedRequest) return;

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
        "/.netlify/functions/update-request",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            requestId: selectedRequest.requestId,
            status: reviewStatus,
            reviewNotes,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error || "Unable to update this request."
        );
      }

      setSelectedRequest(null);

      await loadRequests(true);

      setSuccess(
        result.message || "Employee request updated successfully."
      );
    } catch (err) {
      console.error("Request review failed:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to update this request."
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
          <strong>Loading Requests...</strong>
          <span>Retrieving your authorized request records.</span>
        </div>
      </section>
    );
  }

  if (error && requests.length === 0 && !showSubmitForm) {
    return (
      <section className="panel">
        <div className="empty-state">
          <ShieldCheck size={25} />
          <strong>Requests unavailable</strong>
          <span>{error}</span>

          <button
            type="button"
            className="primary-button"
            onClick={() => void loadRequests()}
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
      {/* Request Statistics */}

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
            <span style={{ fontWeight: 600 }}>
              {canManageRequests ? "Total Organization Requests" : "My Requests"}
            </span>
          </div>

          <strong className="stat-number">{requests.length}</strong>

          <span className="stat-description">
            {canManageRequests
              ? "All submitted employee requests"
              : "Your submitted requests"}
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
              <span>Pending</span>
              <Clock size={19} />
            </div>
            <strong className="stat-number">{pendingCount}</strong>
            <span className="stat-description">
              Awaiting review
            </span>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Under Review</span>
              <ClipboardList size={19} />
            </div>
            <strong className="stat-number">{underReviewCount}</strong>
            <span className="stat-description">
              Currently being reviewed
            </span>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Information Requested</span>
              <MessageSquare size={19} />
            </div>
            <strong className="stat-number">
              {informationRequestedCount}
            </strong>
            <span className="stat-description">
              Awaiting employee response
            </span>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Approved</span>
              <CheckCircle2 size={19} />
            </div>
            <strong className="stat-number">{approvedCount}</strong>
            <span className="stat-description">
              Approved requests
            </span>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Denied</span>
              <XCircle size={19} />
            </div>
            <strong className="stat-number">{deniedCount}</strong>
            <span className="stat-description">
              Denied requests
            </span>
          </div>
        </div>
      </section>

      {/* Request Records */}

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
            <h2>{canManageRequests ? "Employee Requests" : "My Requests"}</h2>
            <p>
              {canManageRequests
                ? "Review and manage employee-submitted requests."
                : "Submit requests and track their progress."}
            </p>
          </div>

          <div
            style={{
              display: "flex",
              gap: "10px",
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              className="secondary-button"
              disabled={refreshing}
              onClick={() => void loadRequests(true)}
            >
              <RefreshCw
                size={16}
                className={refreshing ? "spin" : ""}
              />
              Refresh
            </button>

            <button
              type="button"
              className="primary-button"
              onClick={() => {
                setError("");
                setSuccess("");
                setShowSubmitForm(true);
              }}
            >
              <Plus size={16} />
              Submit Request
            </button>
          </div>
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
              placeholder={
                canManageRequests
                  ? "Search employees, requests, departments..."
                  : "Search your requests..."
              }
              style={{
                ...inputStyle,
                paddingLeft: "40px",
              }}
            />
          </div>

          <select
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as RequestStatus)
            }
            style={{
              ...inputStyle,
              minWidth: "190px",
              width: "auto",
            }}
          >
            <option value="All">All Statuses</option>
            {REQUEST_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>

        {filteredRequests.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <FileText size={23} />
            </div>

            <strong>
              {requests.length === 0
                ? "No requests found"
                : "No matching requests"}
            </strong>

            <span>
              {requests.length === 0
                ? "Submit a request to get started."
                : "Try changing your search or status filter."}
            </span>

            {requests.length === 0 && (
              <button
                type="button"
                className="primary-button"
                onClick={() => setShowSubmitForm(true)}
              >
                <Plus size={16} />
                Submit Your First Request
              </button>
            )}
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))",
              gap: "16px",
            }}
          >
            {filteredRequests.map((request) => (
              <article
                key={request.requestId}
                className="stat-card"
                style={{
                  textAlign: "left",
                  minWidth: 0,
                  gap: "14px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: "10px",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <strong
                      style={{
                        fontSize: "16px",
                        display: "block",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {request.subject || "Untitled Request"}
                    </strong>

                    <div
                      style={{
                        opacity: 0.65,
                        fontSize: "12px",
                        marginTop: "5px",
                      }}
                    >
                      {request.requestId}
                    </div>
                  </div>

                  <span
                    style={{
                      ...getStatusStyle(request.status),
                      flexShrink: 0,
                      display: "inline-flex",
                      alignItems: "center",
                      padding: "5px 9px",
                      borderRadius: "20px",
                      fontSize: "11px",
                      fontWeight: 700,
                    }}
                  >
                    {getStatusLabel(request.status)}
                  </span>
                </div>

                <div
                  style={{
                    display: "grid",
                    gap: "11px",
                    fontSize: "13px",
                  }}
                >
                  {canManageRequests && (
                    <div>
                      <span
                        style={{
                          display: "block",
                          opacity: 0.65,
                          marginBottom: "4px",
                        }}
                      >
                        Submitted By
                      </span>
                      <strong>
                        {request.employeeName || "Unknown Employee"}
                      </strong>
                      {request.username && (
                        <span style={{ opacity: 0.7 }}>
                          {" "}(@{request.username})
                        </span>
                      )}
                    </div>
                  )}

                  <div>
                    <span
                      style={{
                        display: "block",
                        opacity: 0.65,
                        marginBottom: "4px",
                      }}
                    >
                      Request Category
                    </span>
                    <strong>{request.requestType || "Unspecified"}</strong>
                  </div>

                  {canManageRequests && (
                    <div>
                      <span
                        style={{
                          display: "block",
                          opacity: 0.65,
                          marginBottom: "4px",
                        }}
                      >
                        Department
                      </span>
                      <strong>{request.department || "Unassigned"}</strong>
                    </div>
                  )}

                  <div>
                    <span
                      style={{
                        display: "block",
                        opacity: 0.65,
                        marginBottom: "4px",
                      }}
                    >
                      Submitted
                    </span>
                    <strong>{formatDate(request.submittedAt)}</strong>
                  </div>

                  {request.reviewedAt && (
                    <div>
                      <span
                        style={{
                          display: "block",
                          opacity: 0.65,
                          marginBottom: "4px",
                        }}
                      >
                        Last Reviewed
                      </span>
                      <strong>{formatDate(request.reviewedAt)}</strong>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className="primary-button"
                  style={{
                    width: "100%",
                    justifyContent: "center",
                    marginTop: "auto",
                  }}
                  onClick={() => openRequest(request)}
                >
                  <ClipboardList size={16} />
                  {canManageRequests ? "Manage Request" : "View Request"}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Submit Request Dialog */}

      {showSubmitForm && (
        <div
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeSubmitForm();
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
            aria-labelledby="submit-request-title"
            className="panel"
            style={{
              width: "100%",
              maxWidth: "600px",
              maxHeight: "90vh",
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
                <h2 id="submit-request-title">Submit a Request</h2>
                <p>Complete the information below to submit your request.</p>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={closeSubmitForm}
                aria-label="Close submission dialog"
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

            <div
              style={{
                padding: "13px",
                borderRadius: "9px",
                background: "rgba(148, 163, 184, 0.10)",
                marginBottom: "20px",
                fontSize: "13px",
              }}
            >
              <strong style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <ShieldCheck size={16} />
                Employee Request
              </strong>
              <p style={{ margin: "7px 0 0", opacity: 0.8 }}>
                Your request will be submitted under your employee account
                and made available to authorized management for review.
              </p>
            </div>

            <div style={{ marginBottom: "18px" }}>
              <label htmlFor="request-type" style={labelStyle}>
                Request Category
              </label>

              <select
                id="request-type"
                value={requestType}
                disabled={submitting}
                onChange={(event) => setRequestType(event.target.value)}
                style={inputStyle}
              >
                {REQUEST_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: "18px" }}>
              <label htmlFor="request-subject" style={labelStyle}>
                Subject
              </label>

              <input
                id="request-subject"
                type="text"
                value={subject}
                disabled={submitting}
                maxLength={150}
                onChange={(event) => setSubject(event.target.value)}
                placeholder="Enter a short subject for your request..."
                style={inputStyle}
              />

              <div
                style={{
                  textAlign: "right",
                  fontSize: "11px",
                  opacity: 0.6,
                  marginTop: "5px",
                }}
              >
                {subject.length}/150
              </div>
            </div>

            <div style={{ marginBottom: "20px" }}>
              <label htmlFor="request-description" style={labelStyle}>
                Request Description
              </label>

              <textarea
                id="request-description"
                value={description}
                disabled={submitting}
                maxLength={5000}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Explain your request in detail. Include any relevant information that will help management review it..."
                rows={7}
                style={{
                  ...inputStyle,
                  resize: "vertical",
                }}
              />

              <div
                style={{
                  textAlign: "right",
                  fontSize: "11px",
                  opacity: 0.6,
                  marginTop: "5px",
                }}
              >
                {description.length}/5000
              </div>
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
                disabled={submitting}
                onClick={closeSubmitForm}
              >
                Cancel
              </button>

              <button
                type="button"
                className="primary-button"
                disabled={submitting}
                onClick={() => void submitRequest()}
              >
                {submitting ? (
                  <>
                    <RefreshCw size={16} />
                    Submitting...
                  </>
                ) : (
                  <>
                    <Send size={16} />
                    Submit Request
                  </>
                )}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Request Details and Management Dialog */}

      {selectedRequest && (
        <div
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeRequest();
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
            aria-labelledby="request-details-title"
            className="panel"
            style={{
              width: "100%",
              maxWidth: "600px",
              maxHeight: "90vh",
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
                <h2 id="request-details-title">
                  {canManageRequests ? "Manage Request" : "Request Details"}
                </h2>
                <p>{selectedRequest.requestId}</p>
              </div>

              <button
                type="button"
                disabled={savingReview}
                onClick={closeRequest}
                aria-label="Close request dialog"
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

            {/* Request Information */}

            <div
              style={{
                padding: "14px",
                borderRadius: "9px",
                background: "rgba(148, 163, 184, 0.10)",
                marginBottom: "20px",
              }}
            >
              <strong style={{ display: "block", marginBottom: "12px" }}>
                Request Information
              </strong>

              <div style={{ display: "grid", gap: "10px", fontSize: "13px" }}>
                {canManageRequests && (
                  <>
                    <div>
                      <UserRound
                        size={14}
                        style={{
                          display: "inline",
                          verticalAlign: "middle",
                          marginRight: "6px",
                        }}
                      />
                      <strong>Employee:</strong>{" "}
                      {selectedRequest.employeeName || "Unknown Employee"}
                      {selectedRequest.username &&
                        ` (@${selectedRequest.username})`}
                    </div>

                    <div>
                      <Building2
                        size={14}
                        style={{
                          display: "inline",
                          verticalAlign: "middle",
                          marginRight: "6px",
                        }}
                      />
                      <strong>Department:</strong>{" "}
                      {selectedRequest.department || "Unassigned"}
                    </div>
                  </>
                )}

                <div>
                  <strong>Category:</strong>{" "}
                  {selectedRequest.requestType}
                </div>

                <div>
                  <strong>Subject:</strong>{" "}
                  {selectedRequest.subject}
                </div>

                <div>
                  <CalendarDays
                    size={14}
                    style={{
                      display: "inline",
                      verticalAlign: "middle",
                      marginRight: "6px",
                    }}
                  />
                  <strong>Submitted:</strong>{" "}
                  {formatDate(selectedRequest.submittedAt)}
                </div>

                <div>
                  <strong>Current Status:</strong>{" "}
                  <span
                    style={{
                      ...getStatusStyle(selectedRequest.status),
                      display: "inline-flex",
                      padding: "4px 8px",
                      borderRadius: "15px",
                      fontSize: "11px",
                      fontWeight: 700,
                    }}
                  >
                    {getStatusLabel(selectedRequest.status)}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ marginBottom: "22px" }}>
              <h3 style={{ marginBottom: "10px" }}>
                Request Description
              </h3>

              <div
                style={{
                  padding: "14px",
                  border: "1px solid var(--border-color, #333)",
                  borderRadius: "9px",
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                  fontSize: "14px",
                  lineHeight: 1.6,
                }}
              >
                {selectedRequest.description || "No description provided."}
              </div>
            </div>

            {/* Previous Review Information */}

            {(selectedRequest.reviewedAt ||
              selectedRequest.reviewedBy ||
              selectedRequest.reviewNotes) && (
              <div
                style={{
                  padding: "14px",
                  borderRadius: "9px",
                  background: "rgba(148, 163, 184, 0.10)",
                  marginBottom: "22px",
                }}
              >
                <strong style={{ display: "block", marginBottom: "10px" }}>
                  Previous Review
                </strong>

                <div style={{ display: "grid", gap: "8px", fontSize: "13px" }}>
                  {selectedRequest.reviewedAt && (
                    <div>
                      <strong>Reviewed:</strong>{" "}
                      {formatDate(selectedRequest.reviewedAt)}
                    </div>
                  )}

                  {selectedRequest.reviewedBy && (
                    <div>
                      <strong>Reviewed By:</strong>{" "}
                      {selectedRequest.reviewedBy}
                    </div>
                  )}

                  {selectedRequest.reviewNotes && (
                    <div>
                      <strong>Review Notes:</strong>
                      <p
                        style={{
                          margin: "6px 0 0",
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {selectedRequest.reviewNotes}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Management Review */}

            {canManageRequests && (
              <div
                style={{
                  borderTop: "1px solid var(--border-color, #333)",
                  paddingTop: "20px",
                  marginBottom: "20px",
                }}
              >
                <h3 style={{ marginBottom: "6px" }}>
                  Request Review
                </h3>

                <p
                  style={{
                    fontSize: "13px",
                    opacity: 0.7,
                    marginBottom: "18px",
                  }}
                >
                  Update the request status and provide review notes.
                </p>

                <div style={{ marginBottom: "18px" }}>
                  <label htmlFor="request-review-status" style={labelStyle}>
                    Request Status
                  </label>

                  <select
                    id="request-review-status"
                    value={reviewStatus}
                    disabled={savingReview}
                    onChange={(event) =>
                      setReviewStatus(event.target.value as ReviewStatus)
                    }
                    style={inputStyle}
                  >
                    {REQUEST_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ marginBottom: "20px" }}>
                  <label htmlFor="request-review-notes" style={labelStyle}>
                    Review Notes
                  </label>

                  <textarea
                    id="request-review-notes"
                    value={reviewNotes}
                    disabled={savingReview}
                    maxLength={5000}
                    onChange={(event) => setReviewNotes(event.target.value)}
                    placeholder="Enter a response, explanation, or instructions for the employee..."
                    rows={4}
                    style={{
                      ...inputStyle,
                      resize: "vertical",
                    }}
                  />
                </div>

                <div
                  style={{
                    padding: "12px",
                    borderRadius: "8px",
                    background: "rgba(148, 163, 184, 0.10)",
                    fontSize: "13px",
                  }}
                >
                  <strong>Review Record</strong>
                  <p style={{ margin: "7px 0 0" }}>
                    When saved, the system automatically records your
                    employee username and the date and time of the update.
                  </p>
                </div>
              </div>
            )}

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
                onClick={closeRequest}
              >
                Close
              </button>

              {canManageRequests && (
                <button
                  type="button"
                  className="primary-button"
                  disabled={savingReview}
                  onClick={() => void saveReview()}
                >
                  {savingReview ? (
                    <>
                      <RefreshCw size={16} />
                      Saving...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={16} />
                      Save Review
                    </>
                  )}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}

export default Requests;
