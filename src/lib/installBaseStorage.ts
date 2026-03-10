import { supabase } from "./supabase";
//import { getCurrentUser } from "./installBaseTeams";
import type { InstallBaseFile } from "./installBaseTypes";

function getCustomerNameFromFile(fileName: string) {
  return fileName.replace(/\.[^.]+$/, "");
}

export async function uploadWorkbookToInstallBaseTeam(
  teamId: string,
  file: File
): Promise<InstallBaseFile> {
  //const user = await getCurrentUser();
  const customerName = getCustomerNameFromFile(file.name);
  const storagePath = `${teamId}/${customerName}/${file.name}`;
  const fileExtension = file.name.split(".").pop()?.toLowerCase() ?? "";

  const { data: uploadData, error: uploadError } = await supabase.storage
  .from("install-base-files")
  .upload(storagePath, file, {
    upsert: true,
    contentType: file.type || "application/octet-stream",
  });

console.log("Storage upload result:", { uploadData, uploadError, storagePath });

if (uploadError) {
  throw new Error(uploadError.message || "Storage upload failed.");
}

console.log("Saving install base file metadata", {
  teamId,
  customerName,
  storagePath,
  fileExtension,
  fileSize: file.size,
});

  const { data, error } = await supabase
  .from("install_base_files")
  .insert({
    team_id: teamId,
    customer_name: customerName,
    original_filename: file.name,
    storage_bucket: "install-base-files",
    storage_path: storagePath,
    file_extension: fileExtension,
    file_size_bytes: file.size,
    parse_status: "pending",
  })
  .select()
  .single();

  if (error) {
  console.error("install_base_files insert failed:", error);
  throw new Error(error.message || "Failed to save file metadata.");
}

  return data;
}