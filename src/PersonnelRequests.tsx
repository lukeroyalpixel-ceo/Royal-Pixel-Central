import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRightLeft, ShieldAlert, RefreshCw, X, Upload, Check, Ban } from "lucide-react";
import { auth } from "./firebase";

type Employee = {
  employeeId: string; fullName: string; firstName: string; lastName: string;
  position: string; departmentId: string; department: string; accountStatus: string;
};
type Department = { departmentId: string; departmentName: string; isActive: boolean };
type RequestRecord = Record<string, string>;
type Permissions = {
  canSubmitTransfer: boolean; canReviewTransfer: boolean;
  canSubmitTermination: boolean; canReviewTermination: boolean;
  canExecuteTermination: boolean;
};
type Attachment = { fileName: string; mimeType: string; base64Data: string };

const initialPermissions: Permissions = {
  canSubmitTransfer: false, canReviewTransfer: false,
  canSubmitTermination: false, canReviewTermination: false,
  canExecuteTermination: false,
};
const fieldStyle: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", padding: "11px 12px",
  border: "1px solid var(--border-color, #444)", borderRadius: 8,
  background: "var(--input-background, #171717)", color: "inherit",
  font: "inherit",
};
const labelStyle: React.CSSProperties = {
  display: "block", fontSize: 13, fontWeight: 600, marginBottom: 7,
};
const buttonStyle: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", justifyContent: "center",
  gap: 7, padding: "9px 12px", borderRadius: 8,
  border: "1px solid var(--border-color, #444)", background: "transparent",
  color: "inherit", cursor: "pointer", font: "inherit", fontSize: 13,
};
const modalOverlay: React.CSSProperties = {
  position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,.68)",
  display: "flex", alignItems: "center", justifyContent: "center",
  padding: 16, overflowY: "auto",
};
const modalStyle: React.CSSProperties = {
  width: "min(620px, 100%)", maxHeight: "90vh", overflowY: "auto",
  border: "1px solid var(--border-color, #444)", borderRadius: 14,
  padding: 24, background: "var(--card-background, #181818)",
  boxShadow: "0 20px 70px rgba(0,0,0,.4)",
};

function statusStyle(status: string): React.CSSProperties {
  const value = status.toLowerCase();
  const color = value.includes("pending") || value.includes("awaiting")
    ? "#d9a85b" : value.includes("denied") || value.includes("declined")
      ? "#df7777" : value.includes("accepted") || value.includes("executed")
        ? "#65b88b" : "var(--text-secondary, #aaa)";
  return { color, fontWeight: 700, fontSize: 12 };
}
function encodeFile(file: File): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Unable to read the selected attachment."));
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64Data = result.includes(",") ? result.slice(result.indexOf(",") + 1) : result;
      resolve({ fileName: file.name, mimeType: file.type, base64Data });
    };
    reader.readAsDataURL(file);
  });
}

export default function PersonnelRequests({ departmentId = "" }: { departmentId?: string }) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [transfers, setTransfers] = useState<RequestRecord[]>([]);
  const [terminations, setTerminations] = useState<RequestRecord[]>([]);
  const [permissions, setPermissions] = useState<Permissions>(initialPermissions);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [modal, setModal] = useState<"transfer" | "termination" | null>(null);
  const [employeeId, setEmployeeId] = useState("");
  const [destinationId, setDestinationId] = useState("");
  const [reason, setReason] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [decisionRequest, setDecisionRequest] = useState("");
  const [decisionReason, setDecisionReason] = useState("");

  const selectedEmployee = employees.find((item) => item.employeeId === employeeId);
  const visibleTransfers = useMemo(() => transfers.filter((item) =>
    !departmentId || item.FromDepartmentID === departmentId || item.ToDepartmentID === departmentId
  ), [transfers, departmentId]);
  const visibleTerminations = useMemo(() => terminations.filter((item) =>
    !departmentId || item.EmployeeDepartmentID === departmentId
  ), [terminations, departmentId]);

  const getToken = useCallback(async () => {
    if (!auth.currentUser) throw new Error("Please sign in again.");
    return auth.currentUser.getIdToken();
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const token = await getToken();
      const headers = { Authorization: `Bearer ${token}` };
      const [requestResponse, employeeResponse, departmentResponse] = await Promise.all([
        fetch("/.netlify/functions/personnel-requests", { headers }),
        fetch("/.netlify/functions/get-employees", { headers }),
        fetch("/.netlify/functions/get-departments", { headers }),
      ]);
      const [requestData, employeeData, departmentData] = await Promise.all([
        requestResponse.json(), employeeResponse.json(), departmentResponse.json(),
      ]);
      if (!requestResponse.ok || !requestData.success) throw new Error(requestData.error || "Unable to load personnel requests.");
      if (!employeeResponse.ok) throw new Error(employeeData.error || "Unable to load employees.");
      if (!departmentResponse.ok) throw new Error(departmentData.error || "Unable to load departments.");
      setTransfers(requestData.transfers || []);
      setTerminations(requestData.terminations || []);
      setPermissions({ ...initialPermissions, ...(requestData.permissions || {}) });
      setEmployees((employeeData.employees || []).filter((item: Employee) => item.accountStatus?.toLowerCase() === "active"));
      setDepartments((departmentData.departments || []).filter((item: Department) => item.isActive));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load personnel requests.");
    } finally { setLoading(false); }
  }, [getToken]);

  useEffect(() => { void load(); }, [load]);

  const availableEmployees = employees.filter((item) => !departmentId || item.departmentId === departmentId);
  const pendingTransfer = (item: RequestRecord) => item.Status?.toLowerCase() === "pending";
  const pendingTermination = (item: RequestRecord) => item.Status?.toLowerCase() === "pending review";
  const approvedTermination = (item: RequestRecord) => item.Status === "Approved - Awaiting Execution";

  function openModal(kind: "transfer" | "termination") {
    setEmployeeId(""); setDestinationId(""); setReason(""); setAttachments([]);
    setError(""); setSuccess(""); setModal(kind);
  }
  function closeModal() {
    if (busy) return;
    setModal(null); setDecisionRequest(""); setDecisionReason("");
  }

  async function sendAction(action: string, values: Record<string, unknown>) {
    setBusy(true); setError(""); setSuccess("");
    try {
      const token = await getToken();
      const response = await fetch("/.netlify/functions/personnel-requests", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...values }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "The request could not be completed.");
      setSuccess(data.message || "The request was updated successfully.");
      setModal(null); setDecisionRequest(""); setDecisionReason("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The request could not be completed.");
    } finally { setBusy(false); }
  }

  async function submitTransfer(event: React.FormEvent) {
    event.preventDefault();
    if (!employeeId || !destinationId || !reason.trim()) { setError("Select an employee, destination department, and provide a reason."); return; }
    await sendAction("submit-transfer", { employeeId, toDepartmentId: destinationId, reason });
  }
  async function submitTermination(event: React.FormEvent) {
    event.preventDefault();
    if (!employeeId || !reason.trim() || attachments.length === 0) { setError("Complete all required fields and attach at least one disciplinary record."); return; }
    await sendAction("submit-termination", { employeeId, reason, attachedDisciplinaryRecords: attachments });
  }
  async function handleFiles(files: FileList | null) {
    if (!files) return;
    try {
      const selected = Array.from(files);
      if (attachments.length + selected.length > 3) throw new Error("You can attach up to three files.");
      if (selected.some((file) => file.size > 5 * 1024 * 1024)) throw new Error("Each attachment must be 5 MB or smaller.");
      const allowed = [".pdf", ".doc", ".docx", ".txt"];
      if (selected.some((file) => !allowed.some((ext) => file.name.toLowerCase().endsWith(ext)))) throw new Error("Only PDF, DOC, DOCX, and TXT files are supported.");
      const encoded = await Promise.all(selected.map(encodeFile));
      setAttachments((current) => [...current, ...encoded]);
      setError("");
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to add attachments."); }
  }
  async function downloadAttachment(requestId: string, fileId: string) {
    setError("");
    try {
      const token = await getToken();
      const response = await fetch("/.netlify/functions/personnel-requests", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "download-termination-attachment", requestId, fileId }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Unable to download the attachment.");
      const bytes = Uint8Array.from(atob(data.base64Data), (character) => character.charCodeAt(0));
      const buffer = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(buffer).set(bytes);
      const blob = new Blob([buffer], { type: data.mimeType || "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = data.fileName || "disciplinary-record";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to download the attachment.");
    }
  }

  async function decideTransfer(requestId: string, decision: "accept" | "decline") {
    if (decision === "decline") { setDecisionRequest(requestId); setDecisionReason(""); return; }
    await sendAction("decide-transfer", { requestId, decision });
  }

  if (loading) return <section className="panel"><div className="empty-state"><RefreshCw size={22} /><strong>Loading Personnel Requests</strong></div></section>;

  return (
    <section className="panel" style={{ marginTop: 22 }}>
      <div className="panel-heading" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div><h2>Personnel Requests</h2><p>Manage department transfers and termination requests.</p></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" style={buttonStyle} onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
          {permissions.canSubmitTransfer && <button type="button" className="secondary-button" onClick={() => openModal("transfer")}><ArrowRightLeft size={15} /> Transfer Request</button>}
          {permissions.canSubmitTermination && <button type="button" className="primary-button" onClick={() => openModal("termination")}><ShieldAlert size={15} /> Termination Request</button>}
        </div>
      </div>
      {error && <div className="login-error" style={{ marginBottom: 12 }}>{error}</div>}
      {success && <div style={{ padding: 12, marginBottom: 12, borderRadius: 8, background: "rgba(80,170,120,.12)", color: "#65b88b" }}>{success}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 16 }}>
        <div style={{ minWidth: 0 }}>
          <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}><ArrowRightLeft size={18} /> Transfer Requests</h3>
          {visibleTransfers.length === 0 ? <p style={{ opacity: .65, fontSize: 13 }}>No transfer requests for this department.</p> : visibleTransfers.map((item) => (
            <article key={item.RequestID} style={{ border: "1px solid var(--border-color, #444)", borderRadius: 10, padding: 13, marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><strong>{item.EmployeeName}</strong><span style={statusStyle(item.Status)}>{item.Status}</span></div>
              <p style={{ margin: "7px 0", fontSize: 13, opacity: .8 }}>{item.FromDepartmentName} → {item.ToDepartmentName}</p>
              <p style={{ margin: "6px 0", fontSize: 12, opacity: .7 }}>Initiated by {item.InitiatedByName} · {item.InitiatedAt ? new Date(item.InitiatedAt).toLocaleString() : ""}</p>
              {item.DecisionReason && <p style={{ fontSize: 12 }}>Decision reason: {item.DecisionReason}</p>}
              {permissions.canReviewTransfer && pendingTransfer(item) && item.ToDepartmentID === departmentId && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                  <button type="button" className="primary-button" disabled={busy} onClick={() => void decideTransfer(item.RequestID, "accept")}><Check size={14} /> Accept Transfer</button>
                  <button type="button" style={buttonStyle} disabled={busy} onClick={() => void decideTransfer(item.RequestID, "decline")}><Ban size={14} /> Decline Transfer</button>
                </div>
              )}
              {decisionRequest === item.RequestID && <form onSubmit={(event) => { event.preventDefault(); void sendAction("decide-transfer", { requestId: item.RequestID, decision: "decline", reason: decisionReason }); }} style={{ marginTop: 10 }}>
                <label style={labelStyle}>Reason for declining *</label><textarea required value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} style={{ ...fieldStyle, minHeight: 75 }} />
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}><button className="primary-button" disabled={busy}>Submit Decline</button><button type="button" style={buttonStyle} onClick={() => setDecisionRequest("")}>Cancel</button></div>
              </form>}
            </article>
          ))}
        </div>
        <div style={{ minWidth: 0 }}>
          <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}><ShieldAlert size={18} /> Termination Requests</h3>
          {visibleTerminations.length === 0 ? <p style={{ opacity: .65, fontSize: 13 }}>No termination requests for this department.</p> : visibleTerminations.map((item) => {
            let files: { fileId: string; fileName: string; mimeType: string }[] = [];
            try { files = JSON.parse(item.AttachedDisciplinaryRecords || "[]"); } catch { /* Ignore malformed legacy data. */ }
            return <article key={item.RequestID} style={{ border: "1px solid var(--border-color, #444)", borderRadius: 10, padding: 13, marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><strong>{item.EmployeeName}</strong><span style={statusStyle(item.Status)}>{item.Status}</span></div>
              <p style={{ margin: "7px 0", fontSize: 13, opacity: .8 }}>{item.EmployeePosition} · {item.EmployeeDepartmentName}</p>
              <p style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>{item.Reason}</p>
              <p style={{ fontSize: 12, opacity: .7 }}>Submitted by {item.InitiatedByName}</p>
              {files.length > 0 && <div style={{ fontSize: 12, margin: "8px 0", display: "grid", gap: 6 }}>
                <strong>Attachments</strong>
                {files.map((file) => <div key={file.fileId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span>{file.fileName}</span>
                  {permissions.canReviewTermination && <button type="button" style={buttonStyle} onClick={() => void downloadAttachment(item.RequestID, file.fileId)}>Download</button>}
                </div>)}
              </div>}
              {item.ReviewReason && <p style={{ fontSize: 12 }}>Review notes: {item.ReviewReason}</p>}
              {permissions.canReviewTermination && pendingTermination(item) && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="primary-button" disabled={busy} onClick={() => void sendAction("review-termination", { requestId: item.RequestID, decision: "approve" })}><Check size={14} /> Approve</button>
                <button type="button" style={buttonStyle} disabled={busy} onClick={() => { setDecisionRequest(item.RequestID); setDecisionReason(""); }}><Ban size={14} /> Deny</button>
              </div>}
              {decisionRequest === item.RequestID && pendingTermination(item) && <form onSubmit={(event) => { event.preventDefault(); void sendAction("review-termination", { requestId: item.RequestID, decision: "deny", reason: decisionReason }); }} style={{ marginTop: 10 }}>
                <label style={labelStyle}>Reason for denial *</label><textarea required value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} style={{ ...fieldStyle, minHeight: 75 }} />
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}><button className="primary-button" disabled={busy}>Submit Denial</button><button type="button" style={buttonStyle} onClick={() => setDecisionRequest("")}>Cancel</button></div>
              </form>}
              {permissions.canExecuteTermination && approvedTermination(item) && <button type="button" className="primary-button" disabled={busy} style={{ marginTop: 10 }} onClick={() => { if (window.confirm("Execute this approved termination? The employee account will be disabled.")) void sendAction("execute-termination", { requestId: item.RequestID }); }}><Check size={14} /> Execute Termination</button>}
            </article>;
          })}
        </div>
      </div>

      {modal && <div style={modalOverlay} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}>
        <div role="dialog" aria-modal="true" aria-labelledby="personnel-modal-title" style={modalStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div><h2 id="personnel-modal-title" style={{ margin: 0 }}>{modal === "transfer" ? "Employee Transfer Request" : "Termination Request"}</h2><p style={{ margin: "5px 0 0", fontSize: 13, opacity: .7 }}>Complete all required fields.</p></div>
            <button type="button" aria-label="Close" style={buttonStyle} onClick={closeModal}><X size={17} /></button>
          </div>
          <form onSubmit={modal === "transfer" ? submitTransfer : submitTermination} style={{ display: "grid", gap: 14, marginTop: 20 }}>
            <div><label style={labelStyle}>Employee Name *</label><select required value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} style={fieldStyle}><option value="">Select employee</option>{availableEmployees.map((person) => <option key={person.employeeId} value={person.employeeId}>{person.fullName} — {person.position}</option>)}</select></div>
            {modal === "termination" ? <>
              <div><label style={labelStyle}>Employee Position *</label><input readOnly value={selectedEmployee?.position || ""} placeholder="Automatically populated" style={fieldStyle} /></div>
              <div><label style={labelStyle}>Employee Department *</label><input readOnly value={selectedEmployee?.department || ""} placeholder="Automatically populated" style={fieldStyle} /></div>
            </> : <div><label style={labelStyle}>Destination Department *</label><select required value={destinationId} onChange={(event) => setDestinationId(event.target.value)} style={fieldStyle}><option value="">Select receiving department</option>{departments.filter((item) => item.departmentId !== selectedEmployee?.departmentId).map((item) => <option key={item.departmentId} value={item.departmentId}>{item.departmentName}</option>)}</select></div>}
            <div><label style={labelStyle}>Reason *</label><textarea required maxLength={4000} value={reason} onChange={(event) => setReason(event.target.value)} placeholder={modal === "transfer" ? "Explain why this transfer is being requested..." : "Explain the reason for requesting termination..."} style={{ ...fieldStyle, minHeight: 100, resize: "vertical" }} /></div>
            {modal === "termination" && <div><label style={labelStyle}>Attached Disciplinary Records *</label><label style={{ ...buttonStyle, display: "flex", padding: 16, borderStyle: "dashed", cursor: "pointer" }}><Upload size={18} /> Select files (PDF, DOC, DOCX, TXT)<input type="file" multiple accept=".pdf,.doc,.docx,.txt" onChange={(event) => void handleFiles(event.target.files)} style={{ display: "none" }} /></label><p style={{ fontSize: 12, opacity: .65 }}>At least one file required. Up to 3 files, 5 MB each.</p>{attachments.map((file, index) => <div key={file.fileName + index} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, padding: 7, borderBottom: "1px solid var(--border-color, #444)" }}>{file.fileName}<button type="button" style={buttonStyle} onClick={() => setAttachments((current) => current.filter((_, i) => i !== index))}>Remove</button></div>)}</div>}
            {error && <div className="login-error">{error}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}><button type="button" style={buttonStyle} onClick={closeModal} disabled={busy}>Cancel</button><button type="submit" className="primary-button" disabled={busy}>{busy ? "Submitting..." : modal === "transfer" ? "Submit Transfer Request" : "Submit Termination Request"}</button></div>
          </form>
        </div>
      </div>}
    </section>
  );
}
