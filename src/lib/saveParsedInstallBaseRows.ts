import type { CustomerWorkbook } from "./types"

export async function saveParsedInstallBaseRows(
  teamId: string,
  fileId: string,
  workbook: CustomerWorkbook
) {
  const res = await fetch(`/api/files/${encodeURIComponent(fileId)}/save-parsed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ teamId, workbook }),
  })
  if (!res.ok) {
    throw new Error((await res.text()) || "Save failed")
  }
}
