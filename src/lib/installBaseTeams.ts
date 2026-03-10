import { supabase } from "./supabase";
import type { InstallBaseTeam, InstallBaseFile } from "./installBaseTypes";

export async function getCurrentUser() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) throw error;
  if (!user) throw new Error("No authenticated user found.");

  return user;
}

export async function loadInstallBaseTeams(): Promise<InstallBaseTeam[]> {
  const { data, error } = await supabase
    .from("install_base_teams")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function createInstallBaseTeam(name: string): Promise<InstallBaseTeam> {
  const user = await getCurrentUser();

  const { data, error } = await supabase
    .from("install_base_teams")
    .insert({
      name,
      created_by: user.id,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function loadInstallBaseFiles(teamId: string): Promise<InstallBaseFile[]> {
  const { data, error } = await supabase
    .from("install_base_files")
    .select("*")
    .eq("team_id", teamId)
    .order("uploaded_at", { ascending: false });

  if (error) throw error;
  return data ?? [];
}