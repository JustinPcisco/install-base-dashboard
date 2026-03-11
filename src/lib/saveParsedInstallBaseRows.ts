import { supabase } from "./supabase";
import type { CustomerWorkbook } from "./types";

export async function saveParsedInstallBaseRows(
  teamId: string,
  fileId: string,
  workbook: CustomerWorkbook
) {
  console.log("Deleting old install_base_rows", { fileId });

  const { error: deleteError } = await supabase
    .from("install_base_rows")
    .delete()
    .eq("install_base_file_id", fileId);

  if (deleteError) {
    console.error("Delete install_base_rows failed", deleteError);
    throw deleteError;
  }

  const payload = workbook.ciscoReadyRows.map((row) => ({
    install_base_file_id: fileId,
    team_id: teamId,
    customer_name: workbook.customerName,
    product_id: row.productId,
    description: row.description,
    business_entity: row.businessEntity,
    covered_line_status: row.coverage,
    total_quantity: row.totalQuantity,
    last_date_of_support: toDbDate(row.lastDateOfSupport),
    support_status: row.supportStatus,
    source_sheet_name: "Powered by Cisco Ready",
  }));

  console.log("Prepared install_base_rows payload", {
    fileId,
    rowCount: payload.length,
    rawRowCount: workbook.rawCiscoReadyCount,
  });

  if (payload.length > 0) {
    const { error: insertError } = await supabase
      .from("install_base_rows")
      .insert(payload);

    if (insertError) {
      console.error("Insert install_base_rows failed", insertError);
      throw insertError;
    }
  }

  console.log("Marking install_base_files as completed", { fileId });

  const { error: updateError } = await supabase
    .from("install_base_files")
    .update({
      parse_status: "completed",
      parse_error: null,
      source_sheet_name: "Powered by Cisco Ready",
      raw_row_count: workbook.rawCiscoReadyCount,
      parsed_row_count: workbook.ciscoReadyRows.length,
      last_processed_at: new Date().toISOString(),
    })
    .eq("id", fileId);

  if (updateError) {
    console.error("Update install_base_files to completed failed", updateError);
    throw updateError;
  }
}

function toDbDate(value: string) {
  if (!value) return null;
  const parts = value.split("/");
  if (parts.length !== 3) return null;

  const [month, day, year] = parts;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}