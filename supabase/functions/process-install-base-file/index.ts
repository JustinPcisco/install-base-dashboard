import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import * as XLSX from "npm:xlsx";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};


type RawRow = Record<string, unknown>;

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

function coerceNumber(value: unknown) {
  if (value == null || value === "") return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;

  const cleaned = String(value).replace(/,/g, "").trim();
  const result = Number(cleaned);
  return Number.isFinite(result) ? result : 0;
}

function normalizeProductType(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

function excelDateToJsDate(value: unknown): Date | null {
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

function formatDateForDb(date: Date | null) {
  if (!date) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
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

function getSupportStatus(daysToSupportEnd: number | null) {
  if (daysToSupportEnd == null) return "Unknown";
  if (daysToSupportEnd < 0) return "Expired";
  if (daysToSupportEnd <= 365) return "0-12 Months";
  if (daysToSupportEnd <= 730) return "12-24 Months";
  return "24+ Months";
}

function aggregateCiscoReady(rows: RawRow[]) {
  if (!rows.length) {
    return {
      rows: [] as Array<{
        product_id: string;
        description: string;
        business_entity: string;
        covered_line_status: string;
        total_quantity: number;
        last_date_of_support: string | null;
        support_status: string;
      }>,
      rawRowCount: 0,
      sourceSheetName: "Powered by Cisco Ready",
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

  if (
    !productIdCol ||
    !descriptionCol ||
    !businessEntityCol ||
    !coverageCol ||
    !itemQuantityCol ||
    !productTypeCol ||
    !lastDateOfSupportCol
  ) {
    throw new Error("Missing one or more required columns on the Cisco Ready sheet.");
  }

  const chassisRows = rows.filter(
    (row) => normalizeProductType(row[productTypeCol]) === "chassis"
  );

  const grouped = new Map<
    string,
    {
      product_id: string;
      description: string;
      business_entity: string;
      covered_line_status: string;
      total_quantity: number;
      support_date: Date | null;
    }
  >();

  for (const row of chassisRows) {
    const productId = String(row[productIdCol] ?? "").trim();
    if (!productId) continue;

    const description = String(row[descriptionCol] ?? "").trim();
    const businessEntity = String(row[businessEntityCol] ?? "").trim();
    const coverage = String(row[coverageCol] ?? "").trim();
    const quantity = coerceNumber(row[itemQuantityCol]);
    const supportDate = excelDateToJsDate(row[lastDateOfSupportCol]);

    const key = `${productId}||${description}||${businessEntity}`;

    const existing = grouped.get(key) ?? {
      product_id: productId,
      description,
      business_entity: businessEntity,
      covered_line_status: coverage,
      total_quantity: 0,
      support_date: null,
    };

    existing.total_quantity += quantity;
    existing.support_date = getEarlierDate(existing.support_date, supportDate);

    grouped.set(key, existing);
  }

  const parsedRows = Array.from(grouped.values()).map((row) => {
    const daysToSupportEnd = getDaysToSupportEnd(row.support_date);
    return {
      product_id: row.product_id,
      description: row.description,
      business_entity: row.business_entity,
      covered_line_status: row.covered_line_status,
      total_quantity: row.total_quantity,
      last_date_of_support: formatDateForDb(row.support_date),
      support_status: getSupportStatus(daysToSupportEnd),
    };
  });

  return {
    rows: parsedRows,
    rawRowCount: rows.length,
    sourceSheetName: "Powered by Cisco Ready",
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return new Response("Method not allowed", { status: 405, headers: corsHeaders });
    }

    const { fileId } = await req.json();

    console.log("Processing install base file", { fileId });

    if (!fileId) {
      return Response.json({ error: "Missing fileId" }, { status: 400, headers: corsHeaders });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: fileRecord, error: fileError } = await supabase
      .from("install_base_files")
      .select("*")
      .eq("id", fileId)
      .single();

      console.log("Loaded file record", fileRecord);

    if (fileError || !fileRecord) {
      throw new Error(fileError?.message || "File record not found.");
    }

    await supabase
      .from("install_base_files")
      .update({
        parse_status: "processing",
        parse_error: null,
      })
      .eq("id", fileId);

    const { data: downloadedFile, error: downloadError } = await supabase.storage
      .from(fileRecord.storage_bucket)
      .download(fileRecord.storage_path);

    if (downloadError || !downloadedFile) {
      throw new Error(downloadError?.message || "Failed to download file from storage.");
    }

    const buffer = await downloadedFile.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array", cellDates: true });

    const sheetName = workbook.SheetNames.find((name) =>
      CISCO_READY_SHEET_ALIASES.includes(normalizeHeader(name))
    );

    console.log("Workbook sheet names", workbook.SheetNames);
console.log("Matched sheet name", sheetName);

    if (!sheetName) {
      throw new Error('No Cisco Ready sheet was found. Expected something like "Powered by Cisco Ready".');
    }

    const sheet = workbook.Sheets[sheetName];
    const rawRows = XLSX.utils.sheet_to_json<RawRow>(sheet, {
      defval: "",
      raw: true,
    });

    const { rows, rawRowCount, sourceSheetName } = aggregateCiscoReady(rawRows);

    await supabase
      .from("install_base_rows")
      .delete()
      .eq("install_base_file_id", fileId);

    if (rows.length > 0) {
      const payload = rows.map((row) => ({
        install_base_file_id: fileRecord.id,
        team_id: fileRecord.team_id,
        customer_name: fileRecord.customer_name,
        product_id: row.product_id,
        description: row.description,
        business_entity: row.business_entity,
        covered_line_status: row.covered_line_status,
        total_quantity: row.total_quantity,
        last_date_of_support: row.last_date_of_support,
        support_status: row.support_status,
        source_sheet_name: sourceSheetName,
      }));

      const { error: insertRowsError } = await supabase
        .from("install_base_rows")
        .insert(payload);

      if (insertRowsError) {
        throw new Error(insertRowsError.message);
      }
    }

    await supabase
      .from("install_base_files")
      .update({
        parse_status: "completed",
        parse_error: null,
        source_sheet_name: sourceSheetName,
        raw_row_count: rawRowCount,
        parsed_row_count: rows.length,
        last_processed_at: new Date().toISOString(),
      })
      .eq("id", fileId);

    return Response.json(
  {
    success: true,
    fileId,
    parsedRowCount: rows.length,
    rawRowCount,
  },
  { headers: corsHeaders }
);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";

    const requestClone = req.clone();
    try {
      const body = await requestClone.json();
      const fileId = body?.fileId;

      if (fileId) {
        const supabase = createClient(
          Deno.env.get("SUPABASE_URL")!,
          Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
        );

        await supabase
          .from("install_base_files")
          .update({
            parse_status: "failed",
            parse_error: message,
            last_processed_at: new Date().toISOString(),
          })
          .eq("id", fileId);
      }
    } catch {
      // ignore secondary failure
    }

    console.error("process-install-base-file failed", {
  message,
});

    return Response.json({ error: message }, { status: 500, headers: corsHeaders });
  }
});