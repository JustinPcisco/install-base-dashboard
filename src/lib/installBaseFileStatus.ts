export async function markInstallBaseFileProcessing(fileId: string) {
  const res = await fetch(`/api/files/${encodeURIComponent(fileId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ parse_status: "processing", parse_error: null }),
  })
  if (!res.ok) {
    throw new Error((await res.text()) || "Failed to mark processing")
  }
}

export async function markInstallBaseFileFailed(fileId: string, message: string) {
  const res = await fetch(`/api/files/${encodeURIComponent(fileId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      parse_status: "failed",
      parse_error: message,
      last_processed_at: new Date().toISOString(),
    }),
  })
  if (!res.ok) {
    throw new Error((await res.text()) || "Failed to mark failed")
  }
}
