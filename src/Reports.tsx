
import { useState } from "react";
import { auth } from "./firebase";
import {
  Activity,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FileBarChart,
  FileText,
  Users,
  BriefcaseBusiness,
  ShieldCheck,
  Download,
  ChevronRight,
  RotateCcw,
} from "lucide-react";

type ReportType =
  | "executive"
  | "staffing"
  | "recruitment"
  | "departments"
  | "requests"
  | "disciplinary"
  | "operations"
  | "comprehensive";

interface ReportOption {
  id: ReportType;
  title: string;
  description: string;
  icon: typeof FileText;
}

const reportOptions: ReportOption[] = [
  {
    id: "executive",
    title: "Executive Overview",
    description:
      "An overview of organizational performance, staffing, and activity.",
    icon: Activity,
  },
  {
    id: "staffing",
    title: "Staffing Report",
    description:
      "Employee records, employment status, and staffing information.",
    icon: Users,
  },
  {
    id: "recruitment",
    title: "Recruitment Report",
    description:
      "Application activity, recruitment progress, and interview statistics.",
    icon: BriefcaseBusiness,
  },
  {
    id: "departments",
    title: "Department Report",
    description:
      "Department information, staffing, and departmental activity.",
    icon: Building2,
  },
  {
    id: "requests",
    title: "Requests Report",
    description:
      "Submitted, pending, approved, and denied employee requests.",
    icon: ClipboardList,
  },
  {
    id: "disciplinary",
    title: "Disciplinary Report",
    description:
      "Reprimands, strikes, investigations, and formal reviews.",
    icon: ShieldCheck,
  },
  {
    id: "operations",
    title: "Operations Report",
    description:
      "General organizational activity and operational information.",
    icon: FileBarChart,
  },
  {
    id: "comprehensive",
    title: "Comprehensive Report",
    description:
      "Combines all available report categories into one complete organizational report.",
    icon: FileText,
  },
];

export default function Reports() {
  const [selectedReport, setSelectedReport] =
    useState<ReportType>("executive");

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [department, setDepartment] = useState("");
  const [showReview, setShowReview] = useState(false);

  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [downloadSuccess, setDownloadSuccess] = useState("");

  const selectedOption = reportOptions.find(
    (report) => report.id === selectedReport
  );

  const handleReview = () => {
    if (startDate && endDate && startDate > endDate) {
      setShowReview(false);
      window.alert("The start date cannot be later than the end date.");
      return;
    }

    setDownloadError("");
    setDownloadSuccess("");
    setShowReview(true);
  };

  const handleReset = () => {
    setSelectedReport("executive");
    setStartDate("");
    setEndDate("");
    setDepartment("");
    setShowReview(false);
    setDownloadError("");
    setDownloadSuccess("");
  };

  const handleDownload = async () => {
    if (isDownloading) return;

    setDownloadError("");
    setDownloadSuccess("");

    try {
      const currentUser = auth.currentUser;

      if (!currentUser) {
        throw new Error(
          "You must be signed in to generate a report. Please sign in again."
        );
      }

      if (startDate && endDate && startDate > endDate) {
        throw new Error(
          "The start date cannot be later than the end date."
        );
      }

      setIsDownloading(true);

      const token = await currentUser.getIdToken();

      const response = await fetch(
        "/.netlify/functions/generate-report",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            reportType: selectedReport,
            startDate,
            endDate,
            department,
          }),
        }
      );

      if (!response.ok) {
        let errorMessage =
          "Unable to generate the report. Please try again.";

        try {
          const errorData = await response.json();

          if (errorData?.error) {
            errorMessage = errorData.error;
          }
        } catch {
          // Use the default error message if the response is not JSON.
        }

        throw new Error(errorMessage);
      }

      const pdfBlob = await response.blob();

      if (pdfBlob.size === 0) {
        throw new Error(
          "The report was generated, but the downloaded file was empty."
        );
      }

      const contentDisposition = response.headers.get(
        "Content-Disposition"
      );

      const filenameMatch = contentDisposition?.match(
        /filename="?([^";]+)"?/i
      );

      const filename =
        filenameMatch?.[1] ||
        `Royal-Pixel-${selectedReport}-Report-${new Date()
          .toISOString()
          .slice(0, 10)}.pdf`;

      const downloadUrl = window.URL.createObjectURL(pdfBlob);

      const downloadLink = document.createElement("a");
      downloadLink.href = downloadUrl;
      downloadLink.download = filename;

      document.body.appendChild(downloadLink);
      downloadLink.click();
      downloadLink.remove();

      window.URL.revokeObjectURL(downloadUrl);

      setDownloadSuccess(
        "Your report has been generated and downloaded successfully."
      );
    } catch (error) {
      console.error("Report download error:", error);

      setDownloadError(
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while generating your report."
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const cardStyle = (selected: boolean): React.CSSProperties => ({
    display: "flex",
    alignItems: "flex-start",
    gap: "14px",
    padding: "18px",
    width: "100%",
    minHeight: "112px",
    textAlign: "left",
    borderRadius: "12px",
    border: selected
      ? "1px solid var(--rp-gold, #c9a44c)"
      : "1px solid var(--border-color, rgba(255,255,255,0.1))",
    background: selected
      ? "var(--rp-gold-soft, rgba(201,164,76,0.09))"
      : "var(--card-bg, transparent)",
    color: "var(--text-primary, inherit)",
    cursor: "pointer",
    transition: "border-color 0.2s, background 0.2s",
  });

  const iconStyle: React.CSSProperties = {
    width: "42px",
    height: "42px",
    minWidth: "42px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "10px",
    background: "var(--rp-gold-soft, rgba(201,164,76,0.12))",
    color: "var(--rp-gold, #c9a44c)",
  };

  const fieldStyle: React.CSSProperties = {
    width: "100%",
    padding: "11px 13px",
    borderRadius: "8px",
    border: "1px solid var(--border-color, rgba(255,255,255,0.15))",
    background: "var(--input-bg, var(--card-bg, transparent))",
    color: "var(--text-primary, inherit)",
    fontSize: "14px",
    outline: "none",
    boxSizing: "border-box",
  };

  return (
    <div className="page-content">
      {/* PAGE HEADER */}
      <div className="panel" style={{ marginBottom: "22px" }}>
        <div className="welcome-row">
          <div>
            <div className="eyebrow">MANAGEMENT / REPORTS</div>
            <h2 style={{ margin: "5px 0 6px" }}>Reports Center</h2>
            <p style={{ margin: 0, color: "var(--text-secondary)" }}>
              Generate professional organizational reports using Royal Pixel
              Central records.
            </p>
          </div>

          <div style={iconStyle}>
            <FileBarChart size={22} />
          </div>
        </div>
      </div>

      {/* REPORT STATISTICS */}
      <div className="stat-grid" style={{ marginBottom: "22px" }}>
        <div className="stat-card">
          <div style={{ color: "var(--rp-gold, #c9a44c)" }}>
            <FileText size={20} />
          </div>
          <div className="stat-value">7</div>
          <div className="stat-label">Individual Reports</div>
        </div>

        <div className="stat-card">
          <div style={{ color: "var(--rp-gold, #c9a44c)" }}>
            <Activity size={20} />
          </div>
          <div className="stat-value">1</div>
          <div className="stat-label">Comprehensive Report</div>
        </div>

        <div className="stat-card">
          <div style={{ color: "var(--rp-gold, #c9a44c)" }}>
            <Download size={20} />
          </div>
          <div className="stat-value">PDF</div>
          <div className="stat-label">Download Format</div>
        </div>
      </div>

      {/* STEP 1: REPORT PARAMETERS */}
      <div className="panel" style={{ marginBottom: "22px" }}>
        <div style={{ marginBottom: "18px" }}>
          <div className="eyebrow">STEP 1</div>
          <h3 style={{ margin: "5px 0" }}>Report Parameters</h3>
          <p
            style={{
              margin: 0,
              color: "var(--text-secondary)",
              fontSize: "13px",
            }}
          >
            First, define the reporting period and any additional filters.
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: "16px",
          }}
        >
          <div>
            <label
              htmlFor="report-start-date"
              style={{
                display: "block",
                marginBottom: "8px",
                fontSize: "13px",
                fontWeight: 600,
              }}
            >
              Start Date
            </label>

            <div style={{ position: "relative" }}>
              <CalendarDays
                size={17}
                style={{
                  position: "absolute",
                  left: "12px",
                  top: "12px",
                  color: "var(--text-secondary)",
                  pointerEvents: "none",
                }}
              />

              <input
                id="report-start-date"
                type="date"
                value={startDate}
                onChange={(event) => {
                  setStartDate(event.target.value);
                  setShowReview(false);
                  setDownloadError("");
                  setDownloadSuccess("");
                }}
                style={{ ...fieldStyle, paddingLeft: "38px" }}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="report-end-date"
              style={{
                display: "block",
                marginBottom: "8px",
                fontSize: "13px",
                fontWeight: 600,
              }}
            >
              End Date
            </label>

            <div style={{ position: "relative" }}>
              <CalendarDays
                size={17}
                style={{
                  position: "absolute",
                  left: "12px",
                  top: "12px",
                  color: "var(--text-secondary)",
                  pointerEvents: "none",
                }}
              />

              <input
                id="report-end-date"
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(event) => {
                  setEndDate(event.target.value);
                  setShowReview(false);
                  setDownloadError("");
                  setDownloadSuccess("");
                }}
                style={{ ...fieldStyle, paddingLeft: "38px" }}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="report-department"
              style={{
                display: "block",
                marginBottom: "8px",
                fontSize: "13px",
                fontWeight: 600,
              }}
            >
              Department
            </label>

            <select
              id="report-department"
              value={department}
              onChange={(event) => {
                setDepartment(event.target.value);
                setShowReview(false);
                setDownloadError("");
                setDownloadSuccess("");
              }}
              style={fieldStyle}
            >
              <option value="">All Departments</option>
            </select>

            <p
              style={{
                margin: "6px 0 0",
                fontSize: "11px",
                color: "var(--text-secondary)",
              }}
            >
              Department choices will be loaded from company records.
            </p>
          </div>
        </div>

        <div
          style={{
            marginTop: "16px",
            padding: "12px 14px",
            borderRadius: "8px",
            background: "var(--rp-gold-soft, rgba(201,164,76,0.08))",
            display: "flex",
            gap: "10px",
            alignItems: "flex-start",
          }}
        >
          <Activity
            size={17}
            color="var(--rp-gold, #c9a44c)"
            style={{ flexShrink: 0, marginTop: "1px" }}
          />

          <p
            style={{
              margin: 0,
              fontSize: "12px",
              lineHeight: 1.5,
              color: "var(--text-secondary)",
            }}
          >
            Leaving the date fields blank will allow the report to include all
            available records. Date filtering will be applied during report
            generation.
          </p>
        </div>
      </div>

      {/* STEP 2: SELECT REPORT TYPE */}
      <div className="panel" style={{ marginBottom: "22px" }}>
        <div style={{ marginBottom: "18px" }}>
          <div className="eyebrow">STEP 2</div>
          <h3 style={{ margin: "5px 0" }}>Select Report Type</h3>
          <p
            style={{
              margin: 0,
              color: "var(--text-secondary)",
              fontSize: "13px",
            }}
          >
            Choose the report you want to generate using the parameters above.
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(245px, 1fr))",
            gap: "12px",
          }}
        >
          {reportOptions.map((report) => {
            const Icon = report.icon;
            const selected = selectedReport === report.id;

            return (
              <button
                key={report.id}
                type="button"
                onClick={() => {
                  setSelectedReport(report.id);
                  setShowReview(false);
                  setDownloadError("");
                  setDownloadSuccess("");
                }}
                style={cardStyle(selected)}
              >
                <div style={iconStyle}>
                  <Icon size={21} />
                </div>

                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: "8px",
                      alignItems: "center",
                    }}
                  >
                    <strong style={{ fontSize: "14px" }}>
                      {report.title}
                    </strong>

                    {selected && (
                      <CheckCircle2
                        size={17}
                        color="var(--rp-gold, #c9a44c)"
                      />
                    )}
                  </div>

                  <p
                    style={{
                      margin: "7px 0 0",
                      fontSize: "12px",
                      lineHeight: 1.5,
                      color: "var(--text-secondary)",
                    }}
                  >
                    {report.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* STEP 3: REVIEW REPORT */}
      <div className="panel">
        <div className="eyebrow">STEP 3</div>
        <h3 style={{ margin: "5px 0" }}>Review Report</h3>

        <p
          style={{
            margin: "0 0 18px",
            color: "var(--text-secondary)",
            fontSize: "13px",
          }}
        >
          Review your selected report settings before completing the download.
        </p>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "10px",
          }}
        >
          <button
            type="button"
            className="primary-button"
            onClick={handleReview}
            disabled={isDownloading}
          >
            Review Configuration
            <ChevronRight size={16} />
          </button>

          <button
            type="button"
            className="secondary-button"
            onClick={handleReset}
            disabled={isDownloading}
          >
            <RotateCcw size={15} />
            Reset
          </button>
        </div>

        {showReview && (
          <div
            style={{
              marginTop: "20px",
              padding: "16px",
              borderRadius: "10px",
              border:
                "1px solid var(--border-color, rgba(255,255,255,0.12))",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "9px",
                marginBottom: "14px",
                color: "var(--rp-gold, #c9a44c)",
              }}
            >
              <CheckCircle2 size={19} />
              <strong>Configuration Ready</strong>
            </div>

            <div style={{ display: "grid", gap: "11px" }}>
              <div>
                <span className="eyebrow">REPORT TYPE</span>
                <div style={{ fontSize: "14px", marginTop: "4px" }}>
                  {selectedOption?.title}
                </div>
              </div>

              <div>
                <span className="eyebrow">REPORTING PERIOD</span>
                <div style={{ fontSize: "14px", marginTop: "4px" }}>
                  {startDate || "Beginning of available records"} —{" "}
                  {endDate || "Latest available records"}
                </div>
              </div>

              <div>
                <span className="eyebrow">DEPARTMENT</span>
                <div style={{ fontSize: "14px", marginTop: "4px" }}>
                  {department || "All Departments"}
                </div>
              </div>

              <div>
                <span className="eyebrow">OUTPUT FORMAT</span>
                <div style={{ fontSize: "14px", marginTop: "4px" }}>
                  PDF Document
                </div>
              </div>
            </div>

            <div
              style={{
                marginTop: "16px",
                padding: "12px",
                borderRadius: "8px",
                background: "var(--rp-gold-soft, rgba(201,164,76,0.08))",
                color: "var(--text-secondary)",
                fontSize: "12px",
                lineHeight: 1.5,
              }}
            >
              Your report configuration has been reviewed. Select the button
              below to securely generate and download your PDF report.
            </div>

            {downloadError && (
              <div
                role="alert"
                style={{
                  marginTop: "14px",
                  padding: "12px",
                  borderRadius: "8px",
                  background: "rgba(220, 38, 38, 0.08)",
                  border: "1px solid rgba(220, 38, 38, 0.25)",
                  color: "var(--text-primary, inherit)",
                  fontSize: "13px",
                  lineHeight: 1.5,
                }}
              >
                <strong>Download Failed</strong>
                <p style={{ margin: "5px 0 0" }}>{downloadError}</p>
              </div>
            )}

            {downloadSuccess && (
              <div
                role="status"
                style={{
                  marginTop: "14px",
                  padding: "12px",
                  borderRadius: "8px",
                  background: "rgba(22, 163, 74, 0.08)",
                  border: "1px solid rgba(22, 163, 74, 0.25)",
                  color: "var(--text-primary, inherit)",
                  fontSize: "13px",
                  lineHeight: 1.5,
                }}
              >
                <CheckCircle2
                  size={16}
                  style={{
                    display: "inline",
                    verticalAlign: "middle",
                    marginRight: "7px",
                  }}
                />
                {downloadSuccess}
              </div>
            )}

            <button
              type="button"
              className="primary-button"
              onClick={handleDownload}
              disabled={isDownloading}
              style={{
                marginTop: "18px",
                display: "inline-flex",
                alignItems: "center",
                gap: "9px",
                opacity: isDownloading ? 0.7 : 1,
                cursor: isDownloading ? "wait" : "pointer",
              }}
            >
              <Download size={17} />
              {isDownloading
                ? "Generating PDF..."
                : "Complete Download of Report"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
