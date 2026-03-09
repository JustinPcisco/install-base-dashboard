import { useMemo, useState } from "react";
import { parseWorkbook } from "./lib/workbookParser";
import type { CustomerWorkbook, AggregatedRow, SupportStatus } from "./lib/types";

//test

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
  const [isLoading, setIsLoading] = useState(false);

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

  async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;

    setIsLoading(true);
    try {
      const parsed = await Promise.all(files.map(parseWorkbook));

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
    } finally {
      setIsLoading(false);
      event.target.value = "";
    }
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
    <div style={{ minHeight: "100vh", background: "#0f172a", color: "white", padding: 24 }}>
      <div style={{ maxWidth: 1700, margin: "0 auto" }}>
        <h1 style={{ fontSize: 32, marginBottom: 8 }}>Install Base Dashboard</h1>
        <p style={{ color: "#94a3b8", marginBottom: 20 }}>
          Upload customer Excel files and review chassis products from the Powered by Cisco Ready sheet.
        </p>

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