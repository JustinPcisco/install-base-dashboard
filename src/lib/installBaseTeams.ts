import { apiJson } from "./apiRequest"
import type { InstallBaseTeam, InstallBaseFile } from "./installBaseTypes"

export async function loadInstallBaseTeams(): Promise<InstallBaseTeam[]> {
  return apiJson<InstallBaseTeam[]>("/teams")
}

export async function createInstallBaseTeam(name: string): Promise<InstallBaseTeam> {
  return apiJson<InstallBaseTeam>("/teams", {
    method: "POST",
    body: JSON.stringify({ name }),
  })
}

export async function loadInstallBaseFiles(teamId: string): Promise<InstallBaseFile[]> {
  return apiJson<InstallBaseFile[]>(`/teams/${encodeURIComponent(teamId)}/files`)
}

export async function loadInstallBaseRowsForFile(fileId: string) {
  return apiJson<Record<string, unknown>[]>(
    `/files/${encodeURIComponent(fileId)}/rows`
  )
}
