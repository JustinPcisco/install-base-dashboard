import { useMemo, useState } from "react";
import type { CustomerWorkbook} from "./lib/types";
import { useEffect } from "react";
import type { InstallBaseTeam, InstallBaseFile } from "./lib/installBaseTypes";
import {
  createInstallBaseTeam,
  loadInstallBaseFiles,
  loadInstallBaseRowsForFile,
  loadInstallBaseTeams,
} from "./lib/installBaseTeams";
import {
  deleteInstallBaseTeamFile,
  uploadWorkbookToInstallBaseTeam,
} from "./lib/installBaseStorage";
import { parseWorkbook } from "./lib/workbookParser";
import { saveParsedInstallBaseRows } from "./lib/saveParsedInstallBaseRows";
import {
  markInstallBaseFileFailed,
  markInstallBaseFileProcessing,
} from "./lib/installBaseFileStatus";


type SortKey =
  | "productId"
  | "description"
  | "businessEntity"
  | "coverage"
  | "totalQuantity"
  | "lastDateOfSupport"
  | "supportStatus";

type SortDirection = "asc" | "desc";

export default function App() {
  const [customers, setCustomers] = useState<CustomerWorkbook[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [search, setSearch] = useState("");
  const [businessEntityFilter, setBusinessEntityFilter] = useState("All");
  const [coverageFilter, setCoverageFilter] = useState("All");
  const [sortKey, setSortKey] = useState<SortKey>("lastDateOfSupport");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [isLoading] = useState(false);
  const [installBaseTeams, setInstallBaseTeams] = useState<InstallBaseTeam[]>([]);
  const [selectedInstallBaseTeamId, setSelectedInstallBaseTeamId] = useState("");
  const [teamFiles, setTeamFiles] = useState<InstallBaseFile[]>([]);
  const [newTeamName, setNewTeamName] = useState("");
  const [isCreatingTeam, setIsCreatingTeam] = useState(false);
  const [isUploadingToTeam, setIsUploadingToTeam] = useState(false);
  const [deletingFileId, setDeletingFileId] = useState("");
  const [teamError, setTeamError] = useState("");
  const [tableMode, setTableMode] = useState<"none" | "local" | "saved">("none");
  const [activeSavedFileId, setActiveSavedFileId] = useState("");
  const [activeSavedFileName, setActiveSavedFileName] = useState("");
  const [teamSectionTab, setTeamSectionTab] = useState<"setup" | "files">("setup");


  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? customers[0] ?? null,
    [customers, selectedCustomerId]
  );

  const businessEntities = useMemo(() => {
    if (!selectedCustomer) return [];
    return Array.from(
      new Set(
        selectedCustomer.ciscoReadyRows
          .map((row) => row.businessEntity)
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b));
  }, [selectedCustomer]);

const coverageValues = useMemo(() => {
  if (!selectedCustomer) return [];
  return Array.from(
    new Set(
      selectedCustomer.ciscoReadyRows
        .map((row) => row.coverage)
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));
}, [selectedCustomer]);


  const filteredRows = useMemo(() => {
  if (!selectedCustomer) return [];

  const q = search.trim().toLowerCase();

  return selectedCustomer.ciscoReadyRows.filter((row) => {
    const matchesSearch =
      !q ||
      [row.productId, row.description, row.businessEntity, row.coverage].some((value) =>
        value.toLowerCase().includes(q)
      );

    const matchesEntity =
      businessEntityFilter === "All" ||
      row.businessEntity === businessEntityFilter;

    const matchesCoverage =
      coverageFilter === "All" ||
      row.coverage === coverageFilter;

    return matchesSearch && matchesEntity && matchesCoverage;
  });
}, [selectedCustomer, search, businessEntityFilter, coverageFilter]);

  const sortedRows = useMemo(() => {
    const rows = [...filteredRows];

    rows.sort((a, b) => {
      let result = 0;

      switch (sortKey) {
        case "productId":
          result = a.productId.localeCompare(b.productId);
          break;
        case "description":
          result = a.description.localeCompare(b.description);
          break;
        case "businessEntity":
          result = a.businessEntity.localeCompare(b.businessEntity);
          break;

        case "coverage":
          result = a.coverage.localeCompare(b.coverage);
          break;  
        case "totalQuantity":
          result = a.totalQuantity - b.totalQuantity;
          break;
        case "lastDateOfSupport": {
          const aVal = a.daysToSupportEnd ?? Number.POSITIVE_INFINITY;
          const bVal = b.daysToSupportEnd ?? Number.POSITIVE_INFINITY;
          result = aVal - bVal;
          break;
        }
        case "supportStatus":
          result = a.supportStatus.localeCompare(b.supportStatus);
          break;
      }

      return sortDirection === "asc" ? result : -result;
    });

    return rows;
  }, [filteredRows, sortDirection, sortKey]);

  const selectedInstallBaseTeam = useMemo(
  () =>
    installBaseTeams.find((team) => team.id === selectedInstallBaseTeamId) ?? null,
  [installBaseTeams, selectedInstallBaseTeamId]
);

useEffect(() => {
  async function run() {
    try {
      setTeamError("");
      const teams = await loadInstallBaseTeams();
      setInstallBaseTeams(teams);
      if (teams.length > 0) {
        setSelectedInstallBaseTeamId((current) => current || teams[0].id);
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Failed to load install base teams.";
      setTeamError(
        /failed to fetch|networkerror|load failed/i.test(msg)
          ? `${msg} Start the SQLite API with npm run dev (API + Vite) or npm run server.`
          : msg
      );
    }
  }

  run();
}, []);

useEffect(() => {
  async function run() {
    if (!selectedInstallBaseTeamId) {
      setTeamFiles([]);
      return;
    }

    try {
      setTeamError("");
      const files = await loadInstallBaseFiles(selectedInstallBaseTeamId);
      setTeamFiles(files);
    } catch (error: any) {
      setTeamError(error.message || "Failed to load team files.");
    }
  }

  run();
}, [selectedInstallBaseTeamId]);

const summary = useMemo(() => {
  if (!selectedCustomer) {
    return {
      distinctProducts: 0,
      originalRows: 0,
      chassisRows: 0,
      totalUnits: 0,
      expiredProducts: 0,
    };
  }

  return {
    distinctProducts: selectedCustomer.ciscoReadyRows.length,
    originalRows: selectedCustomer.rawCiscoReadyCount,
    chassisRows: selectedCustomer.filteredChassisCount,
    totalUnits: selectedCustomer.ciscoReadyRows.reduce(
      (sum, row) => sum + row.totalQuantity,
      0
    ),
    expiredProducts: selectedCustomer.ciscoReadyRows.filter(
      (row) => row.supportStatus === "Expired"
    ).length,
  };
}, [selectedCustomer]);


function mapSavedRowsToCustomerWorkbook(fileName: string, rows: any[]): CustomerWorkbook {
  return {
    id: `saved-${fileName}`,
    customerName: fileName.replace(/\.[^.]+$/, ""),
    fileName,
    availableSheets: ["Powered by Cisco Ready"],
    rawCiscoReadyCount: rows.length,
    filteredChassisCount: rows.length,
    errors: [],
    ciscoReadyRows: rows.map((row) => ({
      productId: row.product_id ?? "",
      description: row.description ?? "",
      businessEntity: row.business_entity ?? "",
      coverage: row.covered_line_status ?? "",
      totalQuantity: row.total_quantity ?? 0,
      lastDateOfSupport: formatDbDateToUi(row.last_date_of_support),
      supportStatus: row.support_status ?? "Unknown",
      daysToSupportEnd: calculateDaysToSupportEndFromDb(row.last_date_of_support),
    })),
  };
}

function formatDbDateToUi(value: string | null) {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return "";
  return `${month}/${day}/${year}`;
}

function calculateDaysToSupportEndFromDb(value: string | null) {
  if (!value) return null;

  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;

  const today = new Date();
  const normalizedToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  const diffMs = date.getTime() - normalizedToday.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}


async function handleCreateInstallBaseTeam() {
  if (!newTeamName.trim()) return;

  try {
    setIsCreatingTeam(true);
    setTeamError("");

    const created = await createInstallBaseTeam(newTeamName.trim());

    setInstallBaseTeams((prev) => [created, ...prev]);
    setSelectedInstallBaseTeamId(created.id);
    setNewTeamName("");
  } catch (error: any) {
    setTeamError(error.message || "Failed to create install base team.");
  } finally {
    setIsCreatingTeam(false);
  }
}

async function handleUploadToInstallBaseTeam(
  event: React.ChangeEvent<HTMLInputElement>
) {
  console.log("NEW TEAM UPLOAD HANDLER RUNNING");
  const files = Array.from(event.target.files ?? []);
  if (!files.length || !selectedInstallBaseTeamId) return;

  const supportedFiles = files.filter((file) => {
    const name = file.name.toLowerCase();
    return (
      name.endsWith(".xlsx") ||
      name.endsWith(".xls") ||
      name.endsWith(".xlsb") ||
      name.endsWith(".csv")
    );
  });

  if (!supportedFiles.length) return;

  try {
    setIsUploadingToTeam(true);
    setTeamError("");

    console.log("Starting team upload loop", {
      selectedInstallBaseTeamId,
      fileCount: supportedFiles.length,
    });

    for (const file of supportedFiles) {
      console.log("Uploading file to team", { fileName: file.name });

      const fileRecord = await uploadWorkbookToInstallBaseTeam(
        selectedInstallBaseTeamId,
        file
      );

      console.log("Created install_base_files record", fileRecord);

      try {
        console.log("About to mark file as processing", { fileId: fileRecord.id });

        await markInstallBaseFileProcessing(fileRecord.id);

        console.log("About to parse workbook", { fileName: file.name });
        const parsedWorkbook = await parseWorkbook(file);
        console.log("Parsed workbook successfully", {
          customerName: parsedWorkbook.customerName,
          rawCiscoReadyCount: parsedWorkbook.rawCiscoReadyCount,
          parsedRows: parsedWorkbook.ciscoReadyRows.length,
          errors: parsedWorkbook.errors,
        });

        console.log("About to save parsed rows", { fileId: fileRecord.id });
        await saveParsedInstallBaseRows(
          selectedInstallBaseTeamId,
          fileRecord.id,
          parsedWorkbook
        );
        console.log("Saved parsed rows successfully", { fileId: fileRecord.id });
      } catch (parseError: any) {
        console.error("Team file parse/save failed", parseError);

        try {
          await markInstallBaseFileFailed(
            fileRecord.id,
            parseError instanceof Error
              ? parseError.message
              : "Failed to parse workbook."
          );
        } catch (e) {
          console.error("Failed to mark file as failed:", e);
        }
      }
    }

    console.log("Refreshing team files list");
    const refreshedFiles = await loadInstallBaseFiles(selectedInstallBaseTeamId);
    console.log("Refreshed team files", refreshedFiles);
    setTeamFiles(refreshedFiles);
  } catch (error: any) {
    console.error("Install base team upload failed:", error);
    setTeamError(error.message || "Failed to upload files to install base team.");
  } finally {
    setIsUploadingToTeam(false);
    event.target.value = "";
  }
}

async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
  const files = Array.from(event.target.files ?? []);
  if (!files.length) return;

  const supportedFiles = files.filter((file) => {
    const name = file.name.toLowerCase();
    return (
      name.endsWith(".xlsx") ||
      name.endsWith(".xls") ||
      name.endsWith(".xlsb") ||
      name.endsWith(".csv")
    );
  });

  if (!supportedFiles.length) return;

  try {
    const parsed = await Promise.all(supportedFiles.map(parseWorkbook));

    setCustomers((prev) => {
      const next = [...prev];
      for (const workbook of parsed) {
        const index = next.findIndex((c) => c.id === workbook.id);
        if (index >= 0) next[index] = workbook;
        else next.push(workbook);
      }
      return next;
    });

    setSelectedCustomerId((current) => current || parsed[0]?.id || "");
    setTableMode("local");
    setActiveSavedFileId("");
    setActiveSavedFileName("");
  } finally {
    event.target.value = "";
  }
}


async function handleDeleteInstallBaseFile(file: InstallBaseFile) {
  const confirmed = window.confirm(
    `Delete "${file.original_filename}" from this team?`
  );

  if (!confirmed) return;

  try {
    setDeletingFileId(file.id);
    setTeamError("");

    await deleteInstallBaseTeamFile(file);

    setTeamFiles((prev) => prev.filter((item) => item.id !== file.id));
  } catch (error: any) {
    console.error("Failed to delete install base team file:", error);
    setTeamError(error.message || "Failed to delete team file.");
  } finally {
    setDeletingFileId("");
  }
}

async function handleShowSavedFileInTable(file: InstallBaseFile) {
  try {
    setTeamError("");

    const rows = await loadInstallBaseRowsForFile(file.id);
    const mappedWorkbook = mapSavedRowsToCustomerWorkbook(
      file.original_filename,
      rows
    );

    setCustomers([mappedWorkbook]);
    setSelectedCustomerId(mappedWorkbook.id);
    setTableMode("saved");
    setActiveSavedFileId(file.id);
    setActiveSavedFileName(file.original_filename);
  } catch (error: any) {
    console.error("Failed to load saved file into table:", error);
    setTeamError(error.message || "Failed to load saved file into table.");
  }
}

function handleClearMainTable() {
  setCustomers([]);
  setSelectedCustomerId("");
  setTableMode("none");
  setActiveSavedFileId("");
  setActiveSavedFileName("");
}


function toggleSort(key: SortKey) {
  if (sortKey === key) {
    setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
  } else {
    setSortKey(key);
    setSortDirection("asc");
  }
}

  function exportToCsv() {
    if (!selectedCustomer) return;

    const headers = [
  "Product ID",
  "Description",
  "Business Entity",
  "Coverage",
  "Total Qty",
  "Last Date of Support+",
  "Support Status",
];

    const rows = sortedRows.map((row) => [
  row.productId,
  row.description,
  row.businessEntity,
  row.coverage,
  row.totalQuantity,
  row.lastDateOfSupport,
  row.supportStatus,
]);

    const csv = [headers, ...rows]
      .map((row) =>
        row
          .map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${selectedCustomer.customerName}-chassis-dashboard.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        width: "100%",
        boxSizing: "border-box",
        background: "#0f172a",
        color: "white",
        padding: 24,
      }}
    >
      <div style={{ width: "100%", maxWidth: "100%", margin: 0, boxSizing: "border-box" }}>
        <div
  style={{
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 20,
    flexWrap: "wrap",
  }}
>
  <div>
    <h1 style={{ fontSize: 32, marginBottom: 8 }}>Install Base Dashboard</h1>
    <p style={{ color: "#94a3b8", marginBottom: 0 }}>
      Upload customer Excel files and review chassis products from the Powered by Cisco Ready sheet.
    </p>
  </div>

</div>

    <div
  style={{
    border: "1px solid #334155",
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    background: "#111827",
  }}
>
  <h2 style={{ marginTop: 0, marginBottom: 10 }}>Install Base Teams</h2>

  <div
    role="tablist"
    aria-label="Install base team sections"
    style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}
  >
    <button
      type="button"
      role="tab"
      aria-selected={teamSectionTab === "setup"}
      onClick={() => setTeamSectionTab("setup")}
      style={teamSectionTab === "setup" ? tabActiveStyle : tabInactiveStyle}
    >
      Team & upload
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={teamSectionTab === "files"}
      onClick={() => setTeamSectionTab("files")}
      style={teamSectionTab === "files" ? tabActiveStyle : tabInactiveStyle}
    >
      Saved files ({teamFiles.length})
    </button>
  </div>

  {teamSectionTab === "setup" ? (
  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
    <input
      type="text"
      placeholder="New install base team name"
      value={newTeamName}
      onChange={(e) => setNewTeamName(e.target.value)}
      style={{
        padding: 10,
        borderRadius: 10,
        border: "1px solid #334155",
        background: "#0f172a",
        color: "white",
        minWidth: 260,
      }}
    />

    <button
      onClick={handleCreateInstallBaseTeam}
      disabled={isCreatingTeam || !newTeamName.trim()}
      style={buttonStyle}
    >
      {isCreatingTeam ? "Creating..." : "Create Team"}
    </button>

    <select
      value={selectedInstallBaseTeamId}
      onChange={(e) => setSelectedInstallBaseTeamId(e.target.value)}
      style={{
        padding: 10,
        borderRadius: 10,
        border: "1px solid #334155",
        background: "#0f172a",
        color: "white",
        minWidth: 260,
      }}
    >
      <option value="">Select install base team</option>
      {installBaseTeams.map((team) => (
        <option key={team.id} value={team.id}>
          {team.name}
        </option>
      ))}
    </select>

    <label
      style={{
        display: "inline-flex",
        flexDirection: "column",
        gap: 6,
        color: "#94a3b8",
        fontSize: 13,
        cursor: !selectedInstallBaseTeamId || isUploadingToTeam ? "not-allowed" : "pointer",
      }}
    >
      <span>Batch upload for team (saved to SQLite)</span>
      <input
        type="file"
        accept=".xlsx,.xls,.xlsb,.csv"
        multiple
        onChange={handleUploadToInstallBaseTeam}
        disabled={!selectedInstallBaseTeamId || isUploadingToTeam}
      />
    </label>
  </div>
  ) : null}

  {teamSectionTab === "setup" && selectedInstallBaseTeam ? (
    <div style={{ color: "#cbd5e1", fontSize: 14, marginBottom: 8 }}>
      Selected Team: <strong>{selectedInstallBaseTeam.name}</strong>
    </div>
  ) : null}

  {teamSectionTab === "setup" && !selectedInstallBaseTeam ? (
    <div style={{ color: "#94a3b8", fontSize: 14, marginBottom: 8 }}>
      Choose a team to save install base files.
    </div>
  ) : null}

  {teamError ? (
    <div
      style={{
        border: "1px solid #7f1d1d",
        background: "#450a0a",
        color: "#fecaca",
        borderRadius: 10,
        padding: 10,
        marginBottom: 12,
      }}
    >
      {teamError}
    </div>
  ) : null}

  {teamSectionTab === "files" ? (
  <div role="tabpanel" aria-label="Saved team files">
    <p style={{ color: "#94a3b8", fontSize: 13, marginTop: 0, marginBottom: 10 }}>
      Files for the selected team. Scroll if the list is long.
    </p>
    {!selectedInstallBaseTeamId ? (
      <div style={{ color: "#94a3b8", fontSize: 14 }}>Select a team first.</div>
    ) : teamFiles.length === 0 ? (
      <div style={{ color: "#94a3b8", fontSize: 14 }}>
        No saved files for this install base team yet.
      </div>
    ) : (
      <div
        style={{
          maxHeight: "min(360px, 42vh)",
          overflowY: "auto",
          overflowX: "hidden",
          paddingRight: 6,
          display: "grid",
          gap: 8,
          border: "1px solid #1e293b",
          borderRadius: 10,
          padding: 10,
          background: "#0f172a",
        }}
      >
        {teamFiles.map((file) => (
          <div
            key={file.id}
            style={{
              border: "1px solid #334155",
              borderRadius: 8,
              padding: 10,
              background: "#111827",
            }}
          >
            <div style={{ fontWeight: 600, fontSize: 14 }}>{file.customer_name}</div>
            <div style={{ color: "#cbd5e1", fontSize: 12 }}>{file.original_filename}</div>
            <div style={{ color: "#94a3b8", fontSize: 11, marginTop: 4 }}>
              Status: {file.parse_status}
            </div>

            {file.parse_error ? (
              <div style={{ color: "#fecaca", fontSize: 11, marginTop: 6 }}>
                Error: {file.parse_error}
              </div>
            ) : null}

            <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => handleShowSavedFileInTable(file)}
                style={{
                  ...buttonStyle,
                  padding: "8px 12px",
                  fontSize: 13,
                  background: activeSavedFileId === file.id ? "#1e3a8a" : "#111827",
                  border:
                    activeSavedFileId === file.id
                      ? "1px solid #3b82f6"
                      : "1px solid #334155",
                }}
              >
                {activeSavedFileId === file.id ? "Showing in Table" : "Show in Table"}
              </button>

              <button
                type="button"
                onClick={() => handleDeleteInstallBaseFile(file)}
                disabled={deletingFileId === file.id}
                style={{
                  ...buttonStyle,
                  padding: "8px 12px",
                  fontSize: 13,
                  background: "#450a0a",
                  border: "1px solid #7f1d1d",
                  color: "#fecaca",
                }}
              >
                {deletingFileId === file.id ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
  ) : null}
</div>
        

        <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 20, flexWrap: "wrap" }}>
          <input
            type="file"
            accept=".xlsx,.xls,.xlsb,.csv"
            multiple
            onChange={handleUpload}
          />

          <button onClick={exportToCsv} style={buttonStyle} disabled={!selectedCustomer}>
            Export CSV
          </button>
        </div>

        {isLoading && <p>Loading workbooks...</p>}

        <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: 24 }}>
          <div style={{ border: "1px solid #334155", borderRadius: 12, padding: 16 }}>
            <h2 style={{ marginTop: 0 }}>Customers</h2>

            {customers.length === 0 && (
              <p style={{ color: "#94a3b8" }}>
                Upload one or more Excel workbooks. Each file becomes a customer view.
              </p>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {customers.map((customer) => {
                const isActive = selectedCustomer?.id === customer.id;
                return (
                  <button
                    key={customer.id}
                    onClick={() => setSelectedCustomerId(customer.id)}
                    style={{
                      textAlign: "left",
                      padding: 12,
                      borderRadius: 10,
                      border: "1px solid #334155",
                      background: isActive ? "#1d4ed8" : "#111827",
                      color: "white",
                      cursor: "pointer",
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>{customer.customerName}</div>
                    <div style={{ fontSize: 12, color: "#cbd5e1" }}>{customer.fileName}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, marginBottom: 20 }}>
              <div style={cardStyle}>
                <div style={labelStyle}>Distinct Products</div>
                <div style={valueStyle}>{summary.distinctProducts}</div>
              </div>
              <div style={cardStyle}>
                <div style={labelStyle}>Chassis Rows</div>
                <div style={valueStyle}>{summary.chassisRows}</div>
              </div>
              <div style={cardStyle}>
                <div style={labelStyle}>Total Qty</div>
                <div style={valueStyle}>{summary.totalUnits}</div>
              </div>
              <div style={cardStyle}>
                <div style={labelStyle}>Expired Products</div>
                <div style={valueStyle}>{summary.expiredProducts}</div>
              </div>
            </div>

{tableMode !== "none" ? (
  <div
    style={{
      border: "1px solid #334155",
      borderRadius: 12,
      padding: 12,
      marginBottom: 16,
      background: "#111827",
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 12,
      flexWrap: "wrap",
    }}
  >
    <div style={{ color: "#cbd5e1", fontSize: 14 }}>
      {tableMode === "saved" ? (
        <>
          Viewing saved team file: <strong>{activeSavedFileName}</strong>
        </>
      ) : (
        <>Viewing local uploaded file</>
      )}
    </div>

    <button onClick={handleClearMainTable} style={buttonStyle}>
      Clear Table
    </button>
  </div>
) : null}

            {selectedCustomer ? (
              <>
                <div style={{ display: "flex", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
                  <input
                    type="text"
                    placeholder="Search Product ID, description, business entity"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{
                      width: 420,
                      maxWidth: "100%",
                      padding: 10,
                      borderRadius: 10,
                      border: "1px solid #334155",
                      background: "#111827",
                      color: "white",
                    }}
                  />

                  <select
                    value={businessEntityFilter}
                    onChange={(e) => setBusinessEntityFilter(e.target.value)}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      border: "1px solid #334155",
                      background: "#111827",
                      color: "white",
                    }}
                  >
                    <option value="All">All Business Entities</option>
                    {businessEntities.map((entity) => (
                      <option key={entity} value={entity}>
                        {entity}
                      </option>
                    ))}
                  </select>

                  <select
                    value={coverageFilter}
                    onChange={(e) => setCoverageFilter(e.target.value)}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      border: "1px solid #334155",
                      background: "#111827",
                      color: "white",
                      }}
                    >
                    <option value="All">All Coverage</option>
                    {coverageValues.map((coverage) => (
                      <option key={coverage} value={coverage}>
                        {coverage}
                      </option>
                    ))}
                    </select>    
                  
                </div>

                {selectedCustomer.errors.length > 0 && (
                  <div
                    style={{
                      marginBottom: 16,
                      border: "1px solid #92400e",
                      background: "#451a03",
                      color: "#fde68a",
                      padding: 12,
                      borderRadius: 10,
                    }}
                  >
                    {selectedCustomer.errors.map((error) => (
                      <div key={error}>{error}</div>
                    ))}
                  </div>
                )}

               <div
  style={{
    border: "1px solid #334155",
    borderRadius: 12,
    background: "#111827",
    overflow: "hidden",
  }}
>
  <div
    style={{
      maxHeight: "70vh",
      overflowY: "auto",
      overflowX: "hidden",
    }}
  >
    <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
    <thead>
      <tr style={{ background: "#1f2937" }}>
        <th style={{ ...clickableThStyle, width: "14%" }} onClick={() => toggleSort("productId")}>Product ID</th>
        <th style={{ ...clickableThStyle, width: "30%" }} onClick={() => toggleSort("description")}>Description</th>
        <th style={{ ...clickableThStyle, width: "14%" }} onClick={() => toggleSort("businessEntity")}>Business Entity</th>
        <th style={{ ...clickableThStyle, width: "14%" }} onClick={() => toggleSort("coverage")}>Covered Line Status</th>
        <th style={{ ...clickableThStyle, width: "8%" }} onClick={() => toggleSort("totalQuantity")}>Total Qty</th>
        <th style={{ ...clickableThStyle, width: "10%" }} onClick={() => toggleSort("lastDateOfSupport")}>Last Date of Support</th>
        <th style={{ ...clickableThStyle, width: "10%" }} onClick={() => toggleSort("supportStatus")}>LDOS Status</th>
      </tr>
    </thead>
    <tbody>
      {sortedRows.map((row) => (
        <tr
  key={`${row.productId}-${row.description}-${row.businessEntity}`}
  style={{ background: "transparent" }}
  onMouseEnter={(e) => {
    e.currentTarget.style.background = "#1e293b";
  }}
  onMouseLeave={(e) => {
    e.currentTarget.style.background = "transparent";
  }}
>
          <td style={tdStyle}>{row.productId}</td>
          <td style={{ ...tdStyle, wordBreak: "break-word" }}>{row.description}</td>
          <td style={tdStyle}>{row.businessEntity}</td>
          <td style={tdStyle}>
            <span style={getCoverageBadgeStyle(row.coverage)}>
              {formatCoverageLabel(row.coverage)}
            </span>
          </td>
          <td style={tdStyle}>{row.totalQuantity}</td>
          <td style={tdStyle}>{row.lastDateOfSupport || "—"}</td>
          <td style={tdStyle}>
  <span style={getSupportBadgeStyle(row.supportStatus)}>
    {row.supportStatus}
  </span>
</td>
        </tr>
      ))}

      {sortedRows.length === 0 && (
        <tr>
          <td colSpan={7} style={{ padding: 20, textAlign: "center", color: "#94a3b8" }}>
            No rows match the current filters.
          </td>
        </tr>
      )}
    </tbody>
  </table>
</div>
</div>
              </>
            ) : (
              <div
                style={{
                  border: "1px solid #334155",
                  borderRadius: 12,
                  padding: 24,
                  color: "#94a3b8",
                }}
              >
                Upload a workbook to get started.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function getSupportBadgeStyle(status: string): React.CSSProperties {
  switch (status) {
    case "Expired":
      return {
        background: "#7f1d1d",
        color: "#fecaca",
        padding: "4px 10px",
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 700,
        display: "inline-block",
        whiteSpace: "nowrap",
      };
    case "0-12 Months":
      return {
        background: "#78350f",
        color: "#fde68a",
        padding: "4px 10px",
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 700,
        display: "inline-block",
        whiteSpace: "nowrap",
      };
    case "12-24 Months":
      return {
        background: "#1e3a8a",
        color: "#bfdbfe",
        padding: "4px 10px",
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 700,
        display: "inline-block",
        whiteSpace: "nowrap",
      };
    case "24+ Months":
      return {
        background: "#14532d",
        color: "#bbf7d0",
        padding: "4px 10px",
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 700,
        display: "inline-block",
        whiteSpace: "nowrap",
      };
    default:
      return {
        background: "#374151",
        color: "#e5e7eb",
        padding: "4px 10px",
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 700,
        display: "inline-block",
        whiteSpace: "nowrap",
      };
  }
}


function getCoverageBadgeStyle(value: string): React.CSSProperties {
  const normalized = String(value ?? "").trim().toLowerCase();

  if (!normalized || normalized === "unknown") {
    return {
      background: "#374151",
      color: "#e5e7eb",
      padding: "4px 10px",
      borderRadius: 999,
      fontSize: 12,
      fontWeight: 700,
      display: "inline-block",
      whiteSpace: "nowrap",
    };
  }

  if (normalized.includes("signed")) {
    return {
      background: "#1e3a8a",
      color: "#bfdbfe",
      padding: "4px 10px",
      borderRadius: 999,
      fontSize: 12,
      fontWeight: 700,
      display: "inline-block",
      whiteSpace: "nowrap",
    };
  }

  if (normalized === "active") {
    return {
      background: "#14532d",
      color: "#bbf7d0",
      padding: "4px 10px",
      borderRadius: 999,
      fontSize: 12,
      fontWeight: 700,
      display: "inline-block",
      whiteSpace: "nowrap",
    };
  }

  return {
    background: "#7f1d1d",
    color: "#fecaca",
    padding: "4px 10px",
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 700,
    display: "inline-block",
    whiteSpace: "nowrap",
  };
}

function formatCoverageLabel(value: string): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "Unknown";

  const normalized = raw.toLowerCase();

  if (normalized === "active") return "Active";
  if (normalized.includes("signed")) return "Signed";
  if (normalized.includes("never covered")) return "Never Covered";
  if (normalized.includes("not covered")) return "Not Covered";
  if (normalized.includes("terminated")) return "Terminated";
  if (normalized.includes("expired")) return "Expired";
  if (normalized === "unknown") return "Unknown";

  return raw;
}

const cardStyle: React.CSSProperties = {
  border: "1px solid #334155",
  borderRadius: 12,
  padding: 16,
};

const labelStyle: React.CSSProperties = {
  color: "#94a3b8",
  fontSize: 14,
};

const valueStyle: React.CSSProperties = {
  fontSize: 28,
  fontWeight: 700,
};

const buttonStyle: React.CSSProperties = {
  padding: "10px 14px",
  borderRadius: 10,
  border: "1px solid #334155",
  background: "#111827",
  color: "white",
  cursor: "pointer",
};

const tabInactiveStyle: React.CSSProperties = {
  padding: "8px 14px",
  borderRadius: 8,
  border: "1px solid #334155",
  background: "#0f172a",
  color: "#94a3b8",
  cursor: "pointer",
  fontSize: 14,
};

const tabActiveStyle: React.CSSProperties = {
  ...tabInactiveStyle,
  color: "#fff",
  background: "#1e3a8a",
  border: "1px solid #3b82f6",
};

const clickableThStyle: React.CSSProperties = {
  padding: 12,
  textAlign: "left",
  borderBottom: "1px solid #334155",
  cursor: "pointer",
  position: "sticky",
  top: 0,
  background: "#1f2937",
  zIndex: 2,
};

const tdStyle: React.CSSProperties = {
  padding: 12,
  borderBottom: "1px solid #1e293b",
};