
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { CSSProperties } from "react";
import {
  FileText,
  Upload,
  CheckCircle2,
  AlertCircle,
  X,
  Building2,
  ShieldCheck,
  Clock3,
  ArrowRight,
} from "lucide-react";

import { royalPixelTheme } from "./theme";

interface Department {
  departmentId: string;
  departmentName: string;
}

interface ApplicationForm {
  fullName: string;
  ageGroup: string;
  emailAddress: string;
  departmentId: string;
  whyJoin: string;
  additionalInformation: string;
}

const initialForm: ApplicationForm = {
  fullName: "",
  ageGroup: "",
  emailAddress: "",
  departmentId: "",
  whyJoin: "",
  additionalInformation: "",
};

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const allowedExtensions = [".pdf", ".doc", ".docx", ".txt"];

const colors = royalPixelTheme.colors;

const inputStyle: CSSProperties = {
  width: "100%",
  padding: "14px 15px",
  border: `1px solid ${colors.antiqueGold}`,
  borderRadius: "3px",
  background: colors.MidnightBlack,
  color: colors.paleGold,
  fontSize: "14px",
  boxSizing: "border-box",
  outlineColor: colors.warmGold,
  fontFamily: "Arial, Helvetica, sans-serif",
};

const labelStyle: CSSProperties = {
  display: "block",
  fontSize: "12px",
  fontWeight: 700,
  color: colors.warmGold,
  marginBottom: "9px",
  letterSpacing: "0.5px",
};

function PublicApplication() {
  const [form, setForm] = useState<ApplicationForm>(initialForm);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [departmentsLoading, setDepartmentsLoading] = useState(true);
  const [departmentError, setDepartmentError] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
  const controller = new AbortController();

  async function loadDepartments() {
    setDepartmentsLoading(true);
    setDepartmentError("");

    try {
      const response = await fetch(
        "/.netlify/functions/get-application-departments",
        {
          method: "GET",
          signal: controller.signal,
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to load available departments."
        );
      }

      const allowedDepartments = [
        "Moderation Department",
        "Community Relations Department",
        "Development Department",
        "Creative Department",
        "Marketing Department",
      ];

      setDepartments(
        (result.departments || [])
          .filter((department: Department) =>
            allowedDepartments.includes(department.departmentName)
          )
          .sort(
            (a: Department, b: Department) =>
              allowedDepartments.indexOf(a.departmentName) -
              allowedDepartments.indexOf(b.departmentName)
          )
      );
    } catch (error) {
      if (!controller.signal.aborted) {
        setDepartmentError(
          error instanceof Error
            ? error.message
            : "Unable to load available departments."
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setDepartmentsLoading(false);
      }
    }
  }

  void loadDepartments();

  return () => controller.abort();
}, []);

  function updateField(
    field: keyof ApplicationForm,
    value: string
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  function handleFileChange(file: File | null) {
    setFileError("");
    setSelectedFile(null);

    if (!file) return;

    const extension = file.name
      .slice(file.name.lastIndexOf("."))
      .toLowerCase();

    if (!allowedExtensions.includes(extension)) {
      setFileError("Please upload a PDF, DOC, DOCX, or TXT file.");

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setFileError("Your document must be 5 MB or smaller.");

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      return;
    }

    if (file.size === 0) {
      setFileError("The selected document is empty.");
      return;
    }

    setSelectedFile(file);
  }

  function getFileMimeType(file: File) {
    if (file.type) return file.type;

    const extension = file.name
      .slice(file.name.lastIndexOf("."))
      .toLowerCase();

    const mimeTypes: Record<string, string> = {
      ".pdf": "application/pdf",
      ".doc": "application/msword",
      ".docx":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ".txt": "text/plain",
    };

    return mimeTypes[extension] || "application/octet-stream";
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSubmitError("");
    setFileError("");

    if (!selectedFile) {
      setFileError("Please attach your resume, CV, or references.");
      return;
    }

    if (!form.departmentId) {
      setSubmitError("Please select a department.");
      return;
    }

    setSubmitting(true);

    try {
      const base64Data = await new Promise<string>(
        (resolve, reject) => {
          const reader = new FileReader();

          reader.onload = () => {
            if (typeof reader.result !== "string") {
              reject(
                new Error("Unable to read the selected document.")
              );
              return;
            }

            resolve(reader.result);
          };

          reader.onerror = () => {
            reject(
              new Error("Unable to read the selected document.")
            );
          };

          reader.readAsDataURL(selectedFile);
        }
      );

      const response = await fetch(
        "/.netlify/functions/submit-application",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...form,
            attachment: {
              fileName: selectedFile.name,
              mimeType: getFileMimeType(selectedFile),
              base64Data,
            },
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error ||
          result.message ||
          "Your application could not be submitted."
        );
      }

      setSubmitted(true);
      setForm(initialForm);
      setSelectedFile(null);

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : "An unexpected error occurred. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const pageStyle: CSSProperties = {
    minHeight: "100vh",
    background: colors.MidnightBlack,
    color: colors.paleGold,
    fontFamily: "Arial, Helvetica, sans-serif",
    padding: "48px 18px 35px",
    boxSizing: "border-box",
  };

  const cardStyle: CSSProperties = {
    width: "100%",
    maxWidth: "790px",
    margin: "0 auto",
    background: colors.MidnightBlack,
    border: `1px solid ${colors.antiqueGold}`,
    borderRadius: "3px",
    overflow: "hidden",
  };

  const fieldStyle: CSSProperties = {
    marginBottom: "25px",
  };

  const sectionTitleStyle: CSSProperties = {
    fontFamily: "Georgia, 'Times New Roman', serif",
    fontSize: "21px",
    fontWeight: 400,
    color: colors.paleGold,
    margin: "0 0 7px",
  };

  const sectionDescriptionStyle: CSSProperties = {
    fontSize: "13px",
    color: colors.warmGold,
    lineHeight: 1.7,
    margin: 0,
  };

  const sectionHeadingStyle: CSSProperties = {
    fontSize: "11px",
    fontWeight: 700,
    color: colors.warmGold,
    margin: 0,
    letterSpacing: "2px",
  };

  const sectionDividerStyle: CSSProperties = {
    borderBottom: `1px solid ${colors.antiqueGold}`,
    paddingBottom: "13px",
    marginBottom: "23px",
    marginTop: "8px",
  };

  return (
    <div style={pageStyle}>
      <style>
        {`
          .rp-input {
            transition: border-color 0.2s, background 0.2s;
          }

          .rp-input:focus {
            border-color: ${colors.warmGold} !important;
            outline: none;
          }

          .rp-input::placeholder {
            color: ${colors.antiqueGold};
            opacity: 0.75;
          }

          .rp-input option {
            background: ${colors.MidnightBlack};
            color: ${colors.paleGold};
          }

          .rp-submit-button {
            transition: background 0.2s, border-color 0.2s;
          }

          .rp-submit-button:not(:disabled):hover {
            background: ${colors.darkCrimson} !important;
            border-color: ${colors.warmGold} !important;
          }

          .rp-submit-button:disabled {
            cursor: not-allowed;
            opacity: 0.65;
          }

          .rp-upload-area {
            transition: border-color 0.2s, background 0.2s;
          }

          .rp-upload-area:hover {
            border-color: ${colors.warmGold} !important;
            background: ${colors.darkCrimson} !important;
          }

          .rp-upload-area:hover .rp-upload-icon {
            color: ${colors.paleGold} !important;
          }

          .rp-upload-area:focus-within {
            border-color: ${colors.warmGold} !important;
          }

          @keyframes rp-spin {
            to { transform: rotate(360deg); }
          }

          @media (max-width: 600px) {
            .rp-page {
              padding: 25px 12px 25px !important;
            }

            .rp-card-content {
              padding: 25px 18px !important;
            }

            .rp-header-title {
              font-size: 29px !important;
            }

            .rp-header {
              padding: 28px 17px !important;
            }

            .rp-two-column {
              grid-template-columns: 1fr !important;
              gap: 0 !important;
            }
          }
        `}
      </style>

      <header
        className="rp-header"
        style={{
          maxWidth: "790px",
          margin: "0 auto 27px",
          textAlign: "center",
          padding: "35px 25px 32px",
          background: colors.MidnightBlack,
          color: colors.paleGold,
          boxSizing: "border-box",
          borderTop: `2px solid ${colors.antiqueGold}`,
          borderBottom: `1px solid ${colors.darkCrimson}`,
        }}
      >
        <img
          src="/royal-pixel-logo.png"
          alt="Royal Pixel Management Group"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
          style={{
            maxWidth: "190px",
            maxHeight: "95px",
            objectFit: "contain",
            marginBottom: "22px",
          }}
        />

        <div
          style={{
            color: colors.warmGold,
            fontSize: "10px",
            fontWeight: 700,
            letterSpacing: "3px",
            marginBottom: "15px",
          }}
        >
          ROYAL PIXEL MANAGEMENT GROUP LLC
        </div>

        <h1
          className="rp-header-title"
          style={{
            fontFamily: "Georgia, 'Times New Roman', serif",
            fontSize: "36px",
            fontWeight: 400,
            letterSpacing: "0.5px",
            margin: "0 0 13px",
            color: colors.paleGold,
          }}
        >
          Join Our Team
        </h1>

        <div
          style={{
            width: "54px",
            height: "1px",
            background: colors.antiqueGold,
            margin: "0 auto 17px",
          }}
        />

        <p
          style={{
            color: colors.paleGold,
            fontSize: "13px",
            lineHeight: 1.9,
            maxWidth: "510px",
            margin: "0 auto",
          }}
        >
          Build something great with Royal Pixel. Tell us about
          yourself and take the first step toward joining our team.
        </p>

      </header>

      <main style={cardStyle}>
        {submitted ? (
          <div
            className="rp-card-content"
            style={{
              textAlign: "center",
              padding: "60px 35px 52px",
            }}
            role="status"
            aria-live="polite"
          >
            <div
              style={{
                width: "72px",
                height: "72px",
                border: `1px solid ${colors.antiqueGold}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 25px",
              }}
            >
              <CheckCircle2 size={37} color={colors.warmGold} />
            </div>

            <div
              style={{
                color: colors.warmGold,
                fontSize: "10px",
                fontWeight: 700,
                letterSpacing: "2.5px",
                marginBottom: "13px",
              }}
            >
              SUBMISSION CONFIRMED
            </div>

            <h2
              style={{
                fontFamily: "Georgia, 'Times New Roman', serif",
                color: colors.paleGold,
                fontSize: "29px",
                fontWeight: 400,
                margin: "0 0 15px",
              }}
            >
              Application Received
            </h2>

            <p
              style={{
                color: colors.warmGold,
                fontSize: "13px",
                lineHeight: 1.9,
                maxWidth: "480px",
                margin: "0 auto 30px",
              }}
            >
              Thank you for your interest in joining Royal Pixel
              Management Group LLC. Your application has been
              successfully submitted and is awaiting review.
            </p>

            <div
              style={{
                maxWidth: "430px",
                margin: "0 auto 27px",
                padding: "20px",
                background: colors.MidnightBlack,
                border: `1px solid ${colors.antiqueGold}`,
                textAlign: "left",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "13px",
                  marginBottom: "18px",
                }}
              >
                <CheckCircle2 size={21} color={colors.warmGold} />

                <div>
                  <div
                    style={{
                      fontSize: "13px",
                      fontWeight: 700,
                      color: colors.paleGold,
                    }}
                  >
                    Application successfully received
                  </div>
                  <div
                    style={{
                      fontSize: "12px",
                      color: colors.warmGold,
                      marginTop: "5px",
                    }}
                  >
                    Your submission has been recorded.
                  </div>
                </div>
              </div>

              <div
                style={{
                  height: "1px",
                  background: colors.antiqueGold,
                  marginBottom: "16px",
                }}
              />

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                }}
              >
                <span
                  style={{
                    fontSize: "12px",
                    color: colors.warmGold,
                    fontWeight: 600,
                  }}
                >
                  Application Status
                </span>

                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    color: colors.paleGold,
                    background: colors.darkCrimson,
                    padding: "7px 13px",
                    letterSpacing: "0.5px",
                  }}
                >
                  PENDING
                </span>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "center",
                gap: "10px",
                alignItems: "center",
                color: colors.warmGold,
                fontSize: "12px",
                marginBottom: "27px",
              }}
            >
              <Clock3 size={15} />
              Our recruitment team will review your application.
            </div>

            <button
              type="button"
              className="rp-submit-button"
              onClick={() => {
                setSubmitted(false);
                setSubmitError("");
                setFileError("");

                window.scrollTo({
                  top: 0,
                  behavior: "smooth",
                });
              }}
              style={{
                border: `1px solid ${colors.antiqueGold}`,
                padding: "15px 24px",
                background: colors.deepCrimson,
                color: colors.paleGold,
                fontSize: "12px",
                fontWeight: 700,
                letterSpacing: "0.7px",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "10px",
              }}
            >
              Return to Application Portal
              <ArrowRight size={16} />
            </button>
          </div>
        ) : (
          <div
            className="rp-card-content"
            style={{
              padding: "36px 38px 40px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "15px",
                marginBottom: "32px",
                paddingBottom: "23px",
                borderBottom: `1px solid ${colors.antiqueGold}`,
              }}
            >
              <div
                style={{
                  width: "43px",
                  height: "43px",
                  border: `1px solid ${colors.antiqueGold}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Building2 size={21} color={colors.warmGold} />
              </div>

              <div>
                <h2 style={sectionTitleStyle}>
                  Employment Application
                </h2>
                <p style={sectionDescriptionStyle}>
                  Complete the information below to apply.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit}>
              <div style={sectionDividerStyle}>
                <h3 style={sectionHeadingStyle}>
                  01 — PERSONAL INFORMATION
                </h3>
              </div>

              <div style={fieldStyle}>
                <label style={labelStyle} htmlFor="fullName">
                  Full Name *
                </label>

                <input
                  className="rp-input"
                  id="fullName"
                  type="text"
                  autoComplete="name"
                  maxLength={150}
                  required
                  value={form.fullName}
                  onChange={(event) =>
                    updateField("fullName", event.target.value)
                  }
                  placeholder="Enter your full name"
                  style={inputStyle}
                />
              </div>

              <div
                className="rp-two-column"
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "18px",
                }}
              >
                <div style={fieldStyle}>
                  <label style={labelStyle} htmlFor="ageGroup">
                    Age Group *
                  </label>

                  <select
                    className="rp-input"
                    id="ageGroup"
                    required
                    value={form.ageGroup}
                    onChange={(event) =>
                      updateField("ageGroup", event.target.value)
                    }
                    style={inputStyle}
                  >
                    <option value="">Select age group</option>
                    <option value="13-16">13–16</option>
                    <option value="17-18">17–18</option>
                    <option value="19-20">19–20</option>
                    <option value="21+">21+</option>
                  </select>
                </div>

                <div style={fieldStyle}>
                  <label style={labelStyle} htmlFor="emailAddress">
                    Email Address *
                  </label>

                  <input
                    className="rp-input"
                    id="emailAddress"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    required
                    value={form.emailAddress}
                    onChange={(event) =>
                      updateField("emailAddress", event.target.value)
                    }
                    placeholder="Enter your email"
                    style={inputStyle}
                  />
                </div>
              </div>

              <div style={sectionDividerStyle}>
                <h3 style={sectionHeadingStyle}>
                  02 — POSITION & QUALIFICATIONS
                </h3>
              </div>

              <div style={fieldStyle}>
                <label style={labelStyle} htmlFor="departmentId">
                  Department Applying For *
                </label>

                <select
                  className="rp-input"
                  id="departmentId"
                  required
                  value={form.departmentId}
                  onChange={(event) =>
                    updateField("departmentId", event.target.value)
                  }
                  disabled={
                    departmentsLoading || departments.length === 0
                  }
                  style={{
                    ...inputStyle,
                    opacity: departmentsLoading ? 0.65 : 1,
                  }}
                >
                  <option value="">
                    {departmentsLoading
                      ? "Loading departments..."
                      : "Select a department"}
                  </option>

                  {departments.map((department) => (
                    <option
                      key={department.departmentId}
                      value={department.departmentId}
                    >
                      {department.departmentName}
                    </option>
                  ))}
                </select>

                {departmentError && (
                  <p
                    style={{
                      color: colors.warmGold,
                      fontSize: "13px",
                      margin: "9px 0 0",
                      borderLeft: `2px solid ${colors.deepCrimson}`,
                      paddingLeft: "10px",
                    }}
                  >
                    {departmentError}
                  </p>
                )}

                {!departmentsLoading &&
                  !departmentError &&
                  departments.length === 0 && (
                    <p
                      style={{
                        color: colors.warmGold,
                        fontSize: "13px",
                        margin: "9px 0 0",
                      }}
                    >
                      No active departments are currently available.
                    </p>
                  )}
              </div>

              <div style={fieldStyle}>
                <label style={labelStyle} htmlFor="whyJoin">
                  Why do you want to join Royal Pixel? *
                </label>

                <textarea
                  className="rp-input"
                  id="whyJoin"
                  required
                  maxLength={5000}
                  rows={5}
                  value={form.whyJoin}
                  onChange={(event) =>
                    updateField("whyJoin", event.target.value)
                  }
                  placeholder="Tell us about yourself, your interests, and why you would like to join Royal Pixel..."
                  style={{
                    ...inputStyle,
                    resize: "vertical",
                    lineHeight: 1.8,
                  }}
                />
              </div>

              <div style={sectionDividerStyle}>
                <h3 style={sectionHeadingStyle}>
                  03 — SUPPORTING DOCUMENTS
                </h3>
              </div>

              <div style={fieldStyle}>
                <label style={labelStyle} htmlFor="resume">
                  Resume, CV, or References *
                </label>

                <label
                  className="rp-upload-area"
                  htmlFor="resume"
                  style={{
                    position: "relative",
                    display: "block",
                    border: `1px dashed ${colors.antiqueGold}`,
                    background: colors.MidnightBlack,
                    padding: "29px 18px",
                    textAlign: "center",
                    cursor: "pointer",
                  }}
                >
                  <div
                    style={{
                      width: "47px",
                      height: "47px",
                      border: `1px solid ${colors.antiqueGold}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      margin: "0 auto 15px",
                    }}
                  >
                    <Upload
                      className="rp-upload-icon"
                      size={21}
                      color={colors.warmGold}
                    />
                  </div>

                  <p
                    style={{
                      fontSize: "13px",
                      fontWeight: 700,
                      color: colors.paleGold,
                      margin: "0 0 8px",
                    }}
                  >
                    {selectedFile
                      ? "Document attached"
                      : "Choose a document to upload"}
                  </p>

                  <p
                    style={{
                      fontSize: "11px",
                      color: colors.warmGold,
                      margin: 0,
                      lineHeight: 1.8,
                    }}
                  >
                    PDF, DOC, DOCX, or TXT
                    <br />
                    Maximum file size: 3 MB
                  </p>

                  <input
                    ref={fileInputRef}
                    id="resume"
                    type="file"
                    accept=".pdf,.doc,.docx,.txt"
                    required={!selectedFile}
                    onChange={(event) =>
                      handleFileChange(
                        event.target.files?.[0] || null
                      )
                    }
                    style={{
                      position: "absolute",
                      width: "1px",
                      height: "1px",
                      opacity: 0,
                      overflow: "hidden",
                    }}
                  />
                </label>

                {selectedFile && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                      marginTop: "12px",
                      padding: "13px",
                      border: `1px solid ${colors.antiqueGold}`,
                      background: colors.MidnightBlack,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        minWidth: 0,
                      }}
                    >
                      <FileText size={19} color={colors.warmGold} />

                      <span
                        style={{
                          color: colors.paleGold,
                          fontSize: "12px",
                          fontWeight: 600,
                          overflowWrap: "anywhere",
                        }}
                      >
                        {selectedFile.name}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);

                        if (fileInputRef.current) {
                          fileInputRef.current.value = "";
                        }
                      }}
                      aria-label="Remove attachment"
                      style={{
                        border: "none",
                        background: "transparent",
                        color: colors.warmGold,
                        cursor: "pointer",
                        display: "inline-flex",
                        padding: "5px",
                        flexShrink: 0,
                      }}
                    >
                      <X size={17} />
                    </button>
                  </div>
                )}

                {fileError && (
                  <p
                    role="alert"
                    style={{
                      color: colors.warmGold,
                      borderLeft: `2px solid ${colors.deepCrimson}`,
                      paddingLeft: "10px",
                      fontSize: "13px",
                      margin: "9px 0 0",
                    }}
                  >
                    {fileError}
                  </p>
                )}
              </div>

<div style={sectionDividerStyle}>
  <h3 style={sectionHeadingStyle}>
    04 — ADDITIONAL INFORMATION
  </h3>
</div>

<div style={fieldStyle}>
  <label
    style={labelStyle}
    htmlFor="additionalInformation"
  >
    Additional Information *
  </label>

  <textarea
    className="rp-input"
    id="additionalInformation"
    required
    maxLength={5000}
    rows={4}
    value={form.additionalInformation}
    onChange={(event) =>
      updateField(
        "additionalInformation",
        event.target.value
      )
    }
    placeholder="Include any other information you would like our recruitment team to consider..."
    style={{
      ...inputStyle,
      resize: "vertical",
      lineHeight: 1.8,
    }}
  />
</div>

              {submitError && (
                <div
                  role="alert"
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "10px",
                    background: colors.MidnightBlack,
                    color: colors.paleGold,
                    border: `1px solid ${colors.deepCrimson}`,
                    padding: "14px",
                    marginBottom: "20px",
                    fontSize: "13px",
                    lineHeight: 1.7,
                  }}
                >
                  <AlertCircle
                    size={18}
                    color={colors.warmGold}
                    style={{ flexShrink: 0 }}
                  />
                  <span>{submitError}</span>
                </div>
              )}

              <div
                style={{
                  background: colors.MidnightBlack,
                  border: `1px solid ${colors.antiqueGold}`,
                  padding: "16px",
                  marginBottom: "22px",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "12px",
                }}
              >
                <ShieldCheck
                  size={19}
                  color={colors.warmGold}
                  style={{ flexShrink: 0 }}
                />

                <p
                  style={{
                    fontSize: "12px",
                    lineHeight: 1.8,
                    color: colors.paleGold,
                    margin: 0,
                  }}
                >
                  Please ensure that all information submitted is
                  accurate and complete. Your application will be
                  reviewed by the Royal Pixel recruitment team.
                </p>
              </div>

              <button
                type="submit"
                className="rp-submit-button"
                disabled={
                  submitting ||
                  departmentsLoading ||
                  departments.length === 0 ||
                  Boolean(departmentError)
                }
                style={{
                  width: "100%",
                  border: `1px solid ${colors.antiqueGold}`,
                  padding: "17px",
                  background:
                    submitting ||
                    departmentsLoading ||
                    departments.length === 0 ||
                    Boolean(departmentError)
                      ? colors.darkCrimson
                      : colors.deepCrimson,
                  color: colors.paleGold,
                  fontSize: "12px",
                  fontWeight: 700,
                  letterSpacing: "1.5px",
                  cursor: submitting ? "wait" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "10px",
                }}
              >
                {submitting ? (
                  <>
                    <span
                      style={{
                        width: "15px",
                        height: "15px",
                        border: `2px solid ${colors.antiqueGold}`,
                        borderTopColor: colors.paleGold,
                        borderRadius: "50%",
                        display: "inline-block",
                        animation: "rp-spin 0.8s linear infinite",
                      }}
                    />
                    SUBMITTING APPLICATION...
                  </>
                ) : (
                  <>
                    SUBMIT APPLICATION
                    <ArrowRight size={16} />
                  </>
                )}
              </button>

              <p
                style={{
                  fontSize: "11px",
                  color: colors.antiqueGold,
                  textAlign: "center",
                  margin: "15px 0 0",
                  lineHeight: 1.7,
                }}
              >
                Please do not close this page while your application
                is being submitted.
              </p>
            </form>
          </div>
        )}
      </main>

      <footer
        style={{
          maxWidth: "790px",
          margin: "25px auto 0",
          textAlign: "center",
          color: colors.antiqueGold,
          fontSize: "10px",
          lineHeight: 1.9,
          letterSpacing: "0.5px",
        }}
      >
        <div
          style={{
            fontWeight: 700,
            letterSpacing: "2px",
            color: colors.warmGold,
            marginBottom: "5px",
          }}
        >
          ROYAL PIXEL MANAGEMENT GROUP LLC
        </div>

        © {new Date().getFullYear()} All Rights Reserved.
      </footer>
    </div>
  );
}

export default PublicApplication;
