import type { InstallBaseFile } from "./installBaseTypes"

export async function uploadWorkbookToInstallBaseTeam(
  teamId: string,
  file: File
): Promise<InstallBaseFile> {
  const fd = new FormData()
  fd.append("file", file)
  const res = await fetch(`/api/teams/${encodeURIComponent(teamId)}/files`, {
    method: "POST",
    body: fd,
  })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(text || "Upload failed")
  }
  return JSON.parse(text) as InstallBaseFile
}

export async function deleteInstallBaseTeamFile(file: InstallBaseFile) {
  const res = await fetch(`/api/files/${encodeURIComponent(file.id)}`, {
    method: "DELETE",
  })
  if (!res.ok) {
    throw new Error((await res.text()) || "Delete failed")
  }
}
