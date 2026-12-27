import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownUp,
  ChevronLeft,
  Plus,
  Search,
  Trash2,
  X,
  Database as DatabaseIcon,
} from "lucide-react";

type FieldType = "text" | "number" | "date" | "select" | "checkbox" | "link";

type Field = {
  id: string;
  name: string;
  type: FieldType;
  options?: string[];
  targetTableId?: string;
};

type RecordData = {
  id: string;
  [key: string]: string | number | boolean;
};

type DataTable = {
  id: string;
  name: string;
  department: string;
  description: string;
  fields: Field[];
  records: RecordData[];
};

const starterTables: DataTable[] = [
  {
    id: "staff",
    name: "Staff Directory",
    department: "Human Resources",
    description: "Company personnel and staff information",
    fields: [
      { id: "name", name: "Full Name", type: "text" },
      { id: "position", name: "Position", type: "text" },
      { id: "department", name: "Department", type: "select", options: ["Executive Office", "Human Resources", "Development", "Marketing", "Administration", "Finance"] },
      { id: "status", name: "Status", type: "select", options: ["Active", "On Leave", "Inactive"] },
      { id: "startDate", name: "Start Date", type: "date" },
    ],
    records: [],
  },
  {
    id: "projects",
    name: "Projects",
    department: "Development",
    description: "Game development and project tracking",
    fields: [
      { id: "name", name: "Project Name", type: "text" },
      { id: "type", name: "Game Type", type: "text" },
      { id: "status", name: "Status", type: "select", options: ["Planning", "In Development", "Testing", "Released", "On Hold"] },
      { id: "launchDate", name: "Target Launch", type: "date" },
    ],
    records: [],
  },
  {
    id: "departments",
    name: "Departments",
    department: "Administration",
    description: "Organizational departments and structure",
    fields: [
      { id: "name", name: "Department Name", type: "text" },
      { id: "director", name: "Department Director", type: "text" },
      { id: "active", name: "Active", type: "checkbox" },
    ],
    records: [],
  },
];

const STORAGE_KEY = "royal-pixel-central-database-v1";

function createId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function Database() {
  const [tables, setTables] = useState<DataTable[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) as DataTable[] : starterTables;
    } catch {
      return starterTables;
    }
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [showCreate, setShowCreate] = useState(false);
  const [showField, setShowField] = useState(false);
  const [newTableName, setNewTableName] = useState("");
  const [newDepartment, setNewDepartment] = useState("Administration");
  const [newDescription, setNewDescription] = useState("");
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldType, setNewFieldType] = useState<FieldType>("text");
  const [newFieldOptions, setNewFieldOptions] = useState("");
  const [newFieldLinkedTableId, setNewFieldLinkedTableId] = useState("");
  

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tables));
  }, [tables]);

  const selectedTable = tables.find((table) => table.id === selectedId);

  const visibleRecords = useMemo(() => {
    if (!selectedTable) return [];

    let result = selectedTable.records.filter((record) =>
      selectedTable.fields.some((field) =>
        String(record[field.id] ?? "")
          .toLowerCase()
          .includes(search.toLowerCase())
      )
    );

    if (sortField) {
      result = [...result].sort((a, b) => {
        const first = String(a[sortField] ?? "");
        const second = String(b[sortField] ?? "");
        return sortDirection === "asc"
          ? first.localeCompare(second, undefined, { numeric: true })
          : second.localeCompare(first, undefined, { numeric: true });
      });
    }

    return result;
  }, [selectedTable, search, sortField, sortDirection]);

  function updateTable(id: string, updater: (table: DataTable) => DataTable) {
    setTables((current) =>
      current.map((table) => table.id === id ? updater(table) : table)
    );
  }

  function createTable(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newTableName.trim()) return;

    const table: DataTable = {
      id: createId(),
      name: newTableName.trim(),
      department: newDepartment,
      description: newDescription.trim(),
      fields: [
        { id: createId(), name: "Name", type: "text" },
      ],
      records: [],
    };

    setTables((current) => [...current, table]);
    setSelectedId(table.id);
    setNewTableName("");
    setNewDescription("");
    setShowCreate(false);
  }

  function deleteTable(id: string) {
    if (!window.confirm("Permanently remove this table and its records from this browser?")) return;
    setTables((current) => current.filter((table) => table.id !== id));
    if (selectedId === id) setSelectedId(null);
  }

  function addRecord() {
    if (!selectedTable) return;

    const record: RecordData = { id: createId() };
    selectedTable.fields.forEach((field) => {
      record[field.id] = field.type === "checkbox" ? false : "";
    });

    updateTable(selectedTable.id, (table) => ({
      ...table,
      records: [...table.records, record],
    }));
  }

  function updateCell(recordId: string, fieldId: string, value: string | number | boolean) {
    if (!selectedTable) return;

    updateTable(selectedTable.id, (table) => ({
      ...table,
      records: table.records.map((record) =>
        record.id === recordId ? { ...record, [fieldId]: value } : record
      ),
    }));
  }

  function deleteRecord(recordId: string) {
    if (!selectedTable) return;
    updateTable(selectedTable.id, (table) => ({
      ...table,
      records: table.records.filter((record) => record.id !== recordId),
    }));
  }

  function addField(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTable || !newFieldName.trim()) return;

const field: Field = {
  id: createId(),
  name: newFieldName.trim(),
  type: newFieldType,
  ...(newFieldType === "select"
    ? {
        options: newFieldOptions
          .split(",")
          .map((option) => option.trim())
          .filter(Boolean),
      }
    : {}),
  ...(newFieldType === "link"
    ? { targetTableId: newFieldLinkedTableId }
    : {}),
};

    updateTable(selectedTable.id, (table) => ({
      ...table,
      fields: [...table.fields, field],
      records: table.records.map((record) => ({
        ...record,
        [field.id]: field.type === "checkbox" ? false : "",
      })),
    }));

    setNewFieldName("");
    setNewFieldOptions("");
    setNewFieldType("text");
    setShowField(false);
    setNewFieldLinkedTableId("");
  }

  function renameField(fieldId: string) {
    if (!selectedTable) return;
    const field = selectedTable.fields.find((item) => item.id === fieldId);
    if (!field) return;

    const name = window.prompt("Enter the new column name:", field.name);
    if (!name?.trim()) return;

    updateTable(selectedTable.id, (table) => ({
      ...table,
      fields: table.fields.map((item) =>
        item.id === fieldId ? { ...item, name: name.trim() } : item
      ),
    }));
  }

  function removeField(fieldId: string) {
    if (!selectedTable) return;
    if (!window.confirm("Remove this column and its values from every record?")) return;

    updateTable(selectedTable.id, (table) => ({
      ...table,
      fields: table.fields.filter((field) => field.id !== fieldId),
      records: table.records.map((record) => {
        const updated = { ...record };
        delete updated[fieldId];
        return updated;
      }),
    }));
  }

  function renderCell(record: RecordData, field: Field) {
    const value = record[field.id];

    if (field.type === "checkbox") {
      return (
        <input
          className="database-checkbox"
          type="checkbox"
          checked={Boolean(value)}
          onChange={(event) => updateCell(record.id, field.id, event.target.checked)}
        />
      );
    }
if (field.type === "link") {
  const targetTable = tables.find(
    (table) => table.id === field.targetTableId
  );

  const displayField = targetTable?.fields.find(
    (item) => item.id === "name"
  ) ?? targetTable?.fields[0];

  return (
    <select
      className="database-cell-input"
      value={String(value ?? "")}
      onChange={(event) =>
        updateCell(record.id, field.id, event.target.value)
      }
    >
      <option value="">Select a record...</option>

      {targetTable?.records.map((targetRecord) => (
        <option key={targetRecord.id} value={targetRecord.id}>
          {String(
            displayField
              ? targetRecord[displayField.id] ?? "Unnamed record"
              : "Unnamed record"
          )}
        </option>
      ))}
    </select>
  );
}
    if (field.type === "select") {
      return (
        <select
          className="database-cell-input"
          value={String(value ?? "")}
          onChange={(event) => updateCell(record.id, field.id, event.target.value)}
        >
          <option value="">Select...</option>
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
      );
    }

    return (
      <input
        className="database-cell-input"
        type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
        value={String(value ?? "")}
        onChange={(event) =>
          updateCell(
            record.id,
            field.id,
            field.type === "number" && event.target.value !== ""
              ? Number(event.target.value)
              : event.target.value
          )
        }
        placeholder="Enter value..."
      />
    );
  }

  return (
    <div className="database-page">
      {!selectedTable ? (
        <>
          <div className="database-toolbar">
            <div>
              <div className="eyebrow">CENTRAL DATA MANAGEMENT</div>
              <h2>Your databases</h2>
              <p>Create and organize information across your company.</p>
            </div>
            <button className="primary-button" onClick={() => setShowCreate(true)}>
              <Plus size={17} /> Create Table
            </button>
          </div>

          <div className="database-summary">
            <div className="database-summary-card">
              <DatabaseIcon size={20} />
              <div><strong>{tables.length}</strong><span>Total tables</span></div>
            </div>
            <div className="database-summary-card">
              <DatabaseIcon size={20} />
              <div><strong>{new Set(tables.map((table) => table.department)).size}</strong><span>Departments represented</span></div>
            </div>
            <div className="database-summary-card">
              <DatabaseIcon size={20} />
              <div><strong>{tables.reduce((sum, table) => sum + table.records.length, 0)}</strong><span>Total records</span></div>
            </div>
          </div>

          <div className="database-list-heading">
            <h3>All tables</h3>
            <span>{tables.length} tables</span>
          </div>

          <div className="database-table-grid">
            {tables.map((table) => (
              <div className="database-table-card" key={table.id}>
                <div className="database-card-top">
                  <div className="database-card-icon"><DatabaseIcon size={20} /></div>
                  <button className="delete-table-button" onClick={() => deleteTable(table.id)} aria-label={`Delete ${table.name}`}>
                    <Trash2 size={16} />
                  </button>
                </div>
                <button className="database-table-open" onClick={() => { setSelectedId(table.id); setSearch(""); setSortField(null); }}>
                  <h3>{table.name}</h3>
                  <p>{table.description || "No description provided"}</p>
                </button>
                <div className="database-card-footer">
                  <span>{table.department}</span>
                  <strong>{table.records.length} records</strong>
                </div>
              </div>
            ))}
            <button className="new-table-card" onClick={() => setShowCreate(true)}>
              <Plus size={24} />
              <strong>Create a new table</strong>
              <span>Build a new data collection</span>
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="table-editor-heading">
            <button className="back-to-tables" onClick={() => setSelectedId(null)}>
              <ChevronLeft size={17} /> All tables
            </button>
            <div className="database-toolbar">
              <div>
                <div className="eyebrow">{selectedTable.department.toUpperCase()}</div>
                <h2>{selectedTable.name}</h2>
                <p>{selectedTable.description}</p>
              </div>
              <button className="primary-button" onClick={addRecord}>
                <Plus size={17} /> Add record
              </button>
            </div>
          </div>

          <div className="table-editor-toolbar">
            <div className="table-search">
              <Search size={16} />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search records..." />
            </div>
            <button className="secondary-button" onClick={() => setShowField(true)}>
              <Plus size={15} /> Add field
            </button>
            <span className="record-count">{visibleRecords.length} records</span>
          </div>

          <div className="data-grid-wrap">
            <table className="data-grid">
              <thead>
                <tr>
                  <th className="row-number-heading">#</th>
                  {selectedTable.fields.map((field) => (
                    <th key={field.id}>
                      <div className="field-heading">
                        <button onClick={() => {
                          if (sortField === field.id) {
                            setSortDirection((direction) => direction === "asc" ? "desc" : "asc");
                          } else {
                            setSortField(field.id);
                            setSortDirection("asc");
                          }
                        }}>
                          {field.name}
                          <ArrowDownUp size={12} />
                        </button>
                        <div className="field-actions">
                          <button title="Rename field" onClick={() => renameField(field.id)}>✎</button>
                          <button title="Delete field" onClick={() => removeField(field.id)}><X size={13} /></button>
                        </div>
                      </div>
                      <span className="field-type-label">{field.type}</span>
                    </th>
                  ))}
                  <th className="add-field-heading">
                    <button onClick={() => setShowField(true)} aria-label="Add field"><Plus size={16} /></button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((record, index) => (
                  <tr key={record.id}>
                    <td className="row-number">{index + 1}</td>
                    {selectedTable.fields.map((field) => (
                      <td key={field.id}>{renderCell(record, field)}</td>
                    ))}
                    <td className="record-actions">
                      <button onClick={() => deleteRecord(record.id)} title="Delete record" aria-label="Delete record">
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
                {visibleRecords.length === 0 && (
                  <tr>
                    <td colSpan={selectedTable.fields.length + 2} className="empty-grid">
                      {search ? "No matching records found." : "This table is empty. Select Add record to get started."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <button className="add-record-bottom" onClick={addRecord}>
            <Plus size={15} /> Add record
          </button>
        </>
      )}

      {showCreate && (
        <div className="modal-backdrop">
          <form className="create-modal" onSubmit={createTable}>
            <div className="modal-heading">
              <div><h2>Create a table</h2><p>Set up a new company data collection.</p></div>
              <button type="button" className="modal-close" onClick={() => setShowCreate(false)}><X size={19} /></button>
            </div>
            <label>Table name</label>
            <input value={newTableName} onChange={(event) => setNewTableName(event.target.value)} placeholder="e.g. Game Assets" required />
            <label>Department</label>
            <select value={newDepartment} onChange={(event) => setNewDepartment(event.target.value)}>
              {["Administration", "Executive Office", "Human Resources", "Development", "Marketing", "Finance"].map((name) => <option key={name}>{name}</option>)}
            </select>
            <label>Description</label>
            <textarea value={newDescription} onChange={(event) => setNewDescription(event.target.value)} placeholder="What information will this table contain?" rows={3} />
            <div className="modal-actions">
              <button type="button" className="cancel-button" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" className="primary-button"><Plus size={16} /> Create table</button>
            </div>
          </form>
        </div>
      )}

      {showField && (
        <div className="modal-backdrop">
          <form className="create-modal" onSubmit={addField}>
            <div className="modal-heading">
              <div><h2>Add a field</h2><p>Create a new column in this table.</p></div>
              <button type="button" className="modal-close" onClick={() => setShowField(false)}><X size={19} /></button>
            </div>
            <label>Field name</label>
            <input value={newFieldName} onChange={(event) => setNewFieldName(event.target.value)} placeholder="e.g. Employee ID" required />
            <label>Field type</label>
            <select value={newFieldType} onChange={(event) => setNewFieldType(event.target.value as FieldType)}>
              <option value="text">Text</option>
              <option value="number">Number</option>
              <option value="date">Date</option>
              <option value="select">Single select</option>
              <option value="checkbox">Checkbox</option>
              <option value="link">Linked Record</option>
            </select>
            {newFieldType === "select" && (
              <>
                <label>Options (separate with commas)</label>
                <input value={newFieldOptions} onChange={(event) => setNewFieldOptions(event.target.value)} placeholder="Active, Pending, Inactive" required />
              </>
            )}
            {newFieldType === "link" && (
  <>
    <label>Link to table</label>
    <select
      value={newFieldLinkedTableId}
      onChange={(event) => setNewFieldLinkedTableId(event.target.value)}
      required
    >
      <option value="">Choose a table...</option>
      {tables
        .filter((table) => table.id !== selectedTable?.id)
        .map((table) => (
          <option key={table.id} value={table.id}>
            {table.name}
          </option>
        ))}
    </select>
  </>
)}
            <div className="modal-actions">
              <button type="button" className="cancel-button" onClick={() => setShowField(false)}>Cancel</button>
              <button type="submit" className="primary-button"><Plus size={16} /> Add field</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
