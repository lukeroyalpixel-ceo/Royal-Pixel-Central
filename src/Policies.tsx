import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Download,
  FileText,
  LockKeyhole,
  RefreshCw,
  Search,
  ShieldCheck,
  ExternalLink,
  CalendarDays,
} from "lucide-react";
import { auth } from "./firebase";
import "./Policies.css";

type PolicyDocument = {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  description: string;
  size: string;
  category: "General" | "Executive Office & HR";
};

type PoliciesResponse = {
  success: boolean;
  documents?: PolicyDocument[];
  permissions?: { canViewConfidential?: boolean };
  syncedAt?: string;
  error?: string;
};

type CategoryFilter = "All Policies" | "General" | "Executive Office & HR";

function formatDate(value: string) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function formatSize(value: string) {
  const bytes = Number(value);
  if (!bytes || !Number.isFinite(bytes)) return "PDF available";
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

export default function Policies() {
  const [documents, setDocuments] = useState<PolicyDocument[]>([]);
  const [canViewConfidential, setCanViewConfidential] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("All Policies");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [syncedAt, setSyncedAt] = useState("");
  const [activeDocument, setActiveDocument] = useState("");

  async function getToken() {
    const user = auth.currentUser;
    if (!user) throw new Error("You must be signed in to access company policies.");
    return user.getIdToken();
  }

  async function loadPolicies(isRefresh = false) {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");

    try {
      const token = await getToken();
      const response = await fetch("/.netlify/functions/get-policies", {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const data = (await response.json()) as PoliciesResponse;
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Unable to load company policies.");
      }
      setDocuments(data.documents || []);
      setCanViewConfidential(Boolean(data.permissions?.canViewConfidential));
      setSyncedAt(data.syncedAt || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void loadPolicies();
  }, []);

  const filteredDocuments = useMemo(() => {
    const term = search.trim().toLowerCase();
    return documents.filter((document) => {
      const matchesSearch = !term || [document.name, document.description, document.category]
        .join(" ").toLowerCase().includes(term);
      const matchesCategory = category === "All Policies" || document.category === category;
      return matchesSearch && matchesCategory;
    });
  }, [documents, search, category]);

  async function retrieveDocument(document: PolicyDocument, mode: "open" | "download") {
    if (activeDocument) return;
    setActiveDocument(document.id);
    setError("");

    // Open a blank tab immediately so popup blockers do not suppress the
    // protected PDF viewer while the authenticated request is running.
    const previewWindow = mode === "open"
      ? window.open("about:blank", "_blank")
      : null;

    try {
      const token = await getToken();
      const response = await fetch(
        `/.netlify/functions/download-policy?fileId=${encodeURIComponent(document.id)}&inline=${mode === "open" ? "true" : "false"}`,
        { method: "GET", headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
      );

      if (!response.ok) {
        let message = "The policy document could not be retrieved.";
        try {
          const data = await response.json();
          if (data?.error) message = data.error;
        } catch {
          // Keep the safe default error.
        }
        throw new Error(message);
      }

      const blob = await response.blob();
      if (!blob.size) throw new Error("The downloaded policy document was empty.");
      const url = window.URL.createObjectURL(blob);

      if (mode === "open") {
        if (previewWindow) {
          previewWindow.location.href = url;
        } else {
          window.open(url, "_blank", "noopener,noreferrer");
        }
        window.setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
      } else {
        const link = window.document.createElement("a");
        link.href = url;
        link.download = document.name.replace(/[\\/:*?"<>|]/g, "_") + ".pdf";
        window.document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(url), 10_000);
      }
    } catch (err) {
      if (previewWindow && !previewWindow.closed) previewWindow.close();
      setError(err instanceof Error ? err.message : "The policy document could not be retrieved.");
    } finally {
      setActiveDocument("");
    }
  }

  return (
    <div className="policies-page">
      <section className="panel policies-intro">
        <div className="policies-intro-copy">
          <div className="eyebrow">COMPANY RESOURCES / GOVERNANCE</div>
          <h2>Policies &amp; Procedures</h2>
          <p>
            Access the official Royal Pixel policies, procedures, and internal
            guidance. Documents are synchronized directly from the company
            Google Drive library.
          </p>
          <div className="policies-access-note">
            <ShieldCheck size={16} />
            <span>
              {canViewConfidential
                ? "Your department access includes the confidential Executive Office & HR library."
                : "General policies are available to all active employees."}
            </span>
          </div>
        </div>
        <div className="policies-intro-icon"><BookOpen size={25} /></div>
      </section>

      <section className="policies-toolbar panel">
        <div className="policies-search">
          <Search size={17} />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search policies and procedures..."
            aria-label="Search policies"
          />
        </div>
        <select
          value={category}
          onChange={(event) => setCategory(event.target.value as CategoryFilter)}
          aria-label="Filter policy category"
          className="policies-filter"
        >
          <option>All Policies</option>
          <option>General</option>
          {canViewConfidential && <option>Executive Office &amp; HR</option>}
        </select>
        <button
          type="button"
          className="secondary-button policies-refresh"
          onClick={() => void loadPolicies(true)}
          disabled={loading || refreshing}
        >
          <RefreshCw size={16} className={refreshing ? "policies-spinning" : ""} />
          {refreshing ? "Syncing..." : "Sync Drive"}
        </button>
      </section>

      <div className="policies-results-heading">
        <div>
          <div className="eyebrow">DOCUMENT LIBRARY</div>
          <h3>Available Documents</h3>
          <p>
            {loading ? "Connecting to Google Drive..." : `${filteredDocuments.length} ${filteredDocuments.length === 1 ? "document" : "documents"} found`}
            {syncedAt && !loading ? ` · Synced ${new Date(syncedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""}
          </p>
        </div>
        <div className="policies-count-icon"><FileText size={20} /></div>
      </div>

      {error && (
        <div className="policies-message policies-error" role="alert">
          <strong>Unable to load policy documents</strong>
          <span>{error}</span>
          <button type="button" className="secondary-button" onClick={() => void loadPolicies(true)}>Try Again</button>
        </div>
      )}

      {loading ? (
        <div className="panel policies-empty">
          <RefreshCw size={23} className="policies-spinning" />
          <strong>Loading policy library</strong>
          <span>Retrieving the latest documents from Google Drive.</span>
        </div>
      ) : !error && filteredDocuments.length === 0 ? (
        <div className="panel policies-empty">
          <FileText size={25} />
          <strong>{documents.length ? "No matching policies" : "No policy documents found"}</strong>
          <span>{documents.length ? "Try another search term or category." : "The connected policy folders do not currently contain supported Google Docs or PDF files."}</span>
        </div>
      ) : (
        <div className="policies-grid">
          {filteredDocuments.map((document) => {
            const isConfidential = document.category !== "General";
            const busy = activeDocument === document.id;
            return (
              <article className="panel policy-card" key={document.id}>
                <div className="policy-card-top">
                  <div className="policy-file-icon"><FileText size={21} /></div>
                  <span className={isConfidential ? "policy-category confidential" : "policy-category"}>
                    {isConfidential ? <LockKeyhole size={12} /> : <ShieldCheck size={12} />}
                    {document.category}
                  </span>
                </div>
                <h4>{document.name}</h4>
                <p className="policy-description">
                  {document.description || (isConfidential
                    ? "Internal policy documentation for authorized Executive Office and Human Resources personnel."
                    : "Official company policy or procedure available to all active employees.")}
                </p>
                <div className="policy-card-meta">
                  <span><CalendarDays size={13} /> Updated {formatDate(document.modifiedTime)}</span>
                  <span>{document.mimeType === "application/pdf" ? formatSize(document.size) : "Google Docs"}</span>
                </div>
                <div className="policy-card-actions">
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => void retrieveDocument(document, "open")}
                    disabled={Boolean(activeDocument)}
                  >
                    <ExternalLink size={15} />
                    {busy ? "Opening..." : "Open PDF"}
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => void retrieveDocument(document, "download")}
                    disabled={Boolean(activeDocument)}
                    aria-label={`Download ${document.name} as PDF`}
                  >
                    <Download size={16} />
                    Download
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="policies-footer-note">
        <LockKeyhole size={15} />
        <span>Confidential documents are filtered and protected by server-side employee department authorization for every library and PDF request.</span>
      </div>
    </div>
  );
}
