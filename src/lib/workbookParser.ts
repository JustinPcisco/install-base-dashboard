import * as XLSX from "xlsx";
import type {
  AggregatedRow,
  CustomerWorkbook,
  RawRow,
  SupportStatus,
} from "./types";

const FIELD_ALIASES = {
  productId: ["product id", "productid", "pid", "base pid"],
  description: ["product description", "description", "product desc"],
  businessEntity: ["business entity", "architecture", "business unit"],
  coverage: ["covered line status", "coveredlinestatus"],
  itemQuantity: ["item quantity", "quantity", "install base quantity"],
  productType: ["product type"],
  lastDateOfSupport: ["last date of support+", "last date of support"],
};

const CISCO_READY_SHEET_ALIASES = [
  "powered by cisco ready",
  "cisco ready",
];

function normalizeHeader(value: string) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\n\r\t]+/g, " ")
    .replace(/\s+/g, " ");
}

function findColumnName(headers: string[], aliases: string[]) {
  const normalizedMap = new Map(headers.map((h) => [normalizeHeader(h), h]));

  for (const alias of aliases) {
    const exact = normalizedMap.get(alias);
    if (exact) return exact;
  }

  for (const header of headers) {
    const normalized = normalizeHeader(header);
    if (aliases.some((alias) => normalized.includes(alias))) return header;
  }

  return null;
}

function coerceNumber(value: any) {
  if (value == null || value === "") return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;

  const cleaned = String(value).replace(/,/g, "").trim();
  const result = Number(cleaned);
  return Number.isFinite(result) ? result : 0;
}

function getCustomerNameFromFile(fileName: string) {
  return fileName.replace(/\.[^.]+$/, "");
}

function normalizeProductType(value: any) {
  return String(value ?? "").trim().toLowerCase();
}

function excelDateToJsDate(value: any): Date | null {
  if (value == null || value === "") return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }

  if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed) return null;
    return new Date(parsed.y, parsed.m - 1, parsed.d);
  }

  const asString = String(value).trim();
  if (!asString) return null;

  const parsedDate = new Date(asString);
  if (Number.isNaN(parsedDate.getTime())) return null;

  return new Date(
    parsedDate.getFullYear(),
    parsedDate.getMonth(),
    parsedDate.getDate()
  );
}

function formatDate(date: Date | null) {
  if (!date) return "";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

function getEarlierDate(current: Date | null, candidate: Date | null) {
  if (!current) return candidate;
  if (!candidate) return current;
  return candidate < current ? candidate : current;
}

function getDaysToSupportEnd(date: Date | null) {
  if (!date) return null;

  const today = new Date();
  const normalizedToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  const diffMs = date.getTime() - normalizedToday.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function getSupportStatus(daysToSupportEnd: number | null): SupportStatus {
  if (daysToSupportEnd == null) return "Unknown";
  if (daysToSupportEnd < 0) return "Expired";
  if (daysToSupportEnd <= 365) return "0-12 Months";
  if (daysToSupportEnd <= 730) return "12-24 Months";
  return "24+ Months";
}

function aggregateCiscoReady(rows: RawRow[]) {
  if (!rows.length) {
    return {
      aggregated: [] as AggregatedRow[],
      filteredChassisCount: 0,
      errors: ["The Powered by Cisco Ready sheet exists but has no usable rows."],
    };
  }

  const headers = Object.keys(rows[0] ?? {});
  const productIdCol = findColumnName(headers, FIELD_ALIASES.productId);
const descriptionCol = findColumnName(headers, FIELD_ALIASES.description);
const businessEntityCol = findColumnName(headers, FIELD_ALIASES.businessEntity);
const coverageCol = findColumnName(headers, FIELD_ALIASES.coverage);
const itemQuantityCol = findColumnName(headers, FIELD_ALIASES.itemQuantity);
const productTypeCol = findColumnName(headers, FIELD_ALIASES.productType);
const lastDateOfSupportCol = findColumnName(headers, FIELD_ALIASES.lastDateOfSupport);

  const errors: string[] = [];

  if (!productIdCol) errors.push("Could not find the Product ID column.");
if (!descriptionCol) errors.push("Could not find the Product Description column.");
if (!businessEntityCol) errors.push("Could not find the Business Entity column.");
if (!coverageCol) errors.push('Could not find the "Covered Line Status" column.');
if (!itemQuantityCol) errors.push("Could not find the Item Quantity column.");
if (!productTypeCol) errors.push("Could not find the Product Type column.");
if (!lastDateOfSupportCol) errors.push('Could not find the "Last Date of Support+" column.');

  if (
  !productIdCol ||
  !descriptionCol ||
  !businessEntityCol ||
  !coverageCol ||
  !itemQuantityCol ||
  !productTypeCol ||
  !lastDateOfSupportCol
) {
    return {
      aggregated: [] as AggregatedRow[],
      filteredChassisCount: 0,
      errors,
    };
  }

  const chassisRows = rows.filter(
    (row) => normalizeProductType(row[productTypeCol]) === "chassis"
  );

  const grouped = new Map<
  string,
  {
    productId: string;
    description: string;
    businessEntity: string;
    coverage: string;
    totalQuantity: number;
    supportDate: Date | null;
  }
>();

  chassisRows.forEach((row) => {
    const productId = String(row[productIdCol] ?? "").trim();
    if (!productId) return;

    const description = String(row[descriptionCol] ?? "").trim();
const businessEntity = String(row[businessEntityCol] ?? "").trim();
const coverage = String(row[coverageCol] ?? "").trim();
const quantity = coerceNumber(row[itemQuantityCol]);
const supportDate = excelDateToJsDate(row[lastDateOfSupportCol]);

    const key = `${productId}||${description}||${businessEntity}`;

    const existing = grouped.get(key) ?? {
  productId,
  description,
  businessEntity,
  coverage,
  totalQuantity: 0,
  supportDate: null,
};

    existing.totalQuantity += quantity;
    existing.supportDate = getEarlierDate(existing.supportDate, supportDate);

    grouped.set(key, existing);
  });

  const aggregated: AggregatedRow[] = Array.from(grouped.values())
    .map((row) => {
      const daysToSupportEnd = getDaysToSupportEnd(row.supportDate);
      return {
  productId: row.productId,
  description: row.description,
  businessEntity: row.businessEntity,
  coverage: row.coverage,
  totalQuantity: row.totalQuantity,
  lastDateOfSupport: formatDate(row.supportDate),
  supportStatus: getSupportStatus(daysToSupportEnd),
  daysToSupportEnd,
};
    })
    .sort((a, b) => {
      if (a.daysToSupportEnd == null && b.daysToSupportEnd == null) return 0;
      if (a.daysToSupportEnd == null) return 1;
      if (b.daysToSupportEnd == null) return -1;
      return a.daysToSupportEnd - b.daysToSupportEnd;
    });

  return {
    aggregated,
    filteredChassisCount: chassisRows.length,
    errors,
  };
}

export async function parseWorkbook(file: File): Promise<CustomerWorkbook> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
  const availableSheets = workbook.SheetNames;
  const customerName = getCustomerNameFromFile(file.name);

  const sheetName = availableSheets.find((name) =>
    CISCO_READY_SHEET_ALIASES.includes(normalizeHeader(name))
  );

  if (!sheetName) {
    return {
      id: `${file.name}-${file.lastModified}`,
      customerName,
      fileName: file.name,
      availableSheets,
      ciscoReadyRows: [],
      rawCiscoReadyCount: 0,
      filteredChassisCount: 0,
      errors: ['No Cisco Ready sheet was found. Expected something like "Powered by Cisco Ready".'],
    };
  }

  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<RawRow>(sheet, {
    defval: "",
    raw: true,
  });

  const { aggregated, filteredChassisCount, errors } = aggregateCiscoReady(rows);

  return {
    id: `${file.name}-${file.lastModified}`,
    customerName,
    fileName: file.name,
    availableSheets,
    ciscoReadyRows: aggregated,
    rawCiscoReadyCount: rows.length,
    filteredChassisCount,
    errors,
  };
}