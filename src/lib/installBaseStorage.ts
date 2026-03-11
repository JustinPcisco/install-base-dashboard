import { supabase } from "./supabase";
import type { InstallBaseFile } from "./installBaseTypes";

function getCustomerNameFromFile(fileName: string) {
  return fileName.replace(/\.[^.]+$/, "");
}

function sanitizePathPart(value: string) {
  return value
    .trim()
    .replace(/[\/\\]/g, "-")
    .replace(/[?#%&{}<>*$!'":@+`|=]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

export async function uploadWorkbookToInstallBaseTeam(
  teamId: string,
  file: File
): Promise<InstallBaseFile> {
  const customerName = getCustomerNameFromFile(file.name);
  const safeCustomerName = sanitizePathPart(customerName);
  const safeFileName = sanitizePathPart(file.name);
  const storagePath = `${teamId}/${safeCustomerName}/${safeFileName}`;
  const fileExtension = file.name.split(".").pop()?.toLowerCase() ?? "";

  console.log("Starting team upload", {
    teamId,
    customerName,
    safeCustomerName,
    originalFileName: file.name,
    safeFileName,
    storagePath,
    fileExtension,
    fileSize: file.size,
    fileType: file.type,
  });

  const { data: uploadData, error: uploadError } = await supabase.storage
    .from("install-base-files")
    .upload(storagePath, file, {
      upsert: true,
      contentType: file.type || "application/octet-stream",
    });

  console.log("Storage upload result", {
    uploadData,
    uploadError,
  });

  if (uploadError) {
    throw new Error(`Storage upload failed: ${uploadError.message}`);
  }

  const insertPayload = {
    team_id: teamId,
    customer_name: customerName,
    original_filename: file.name,
    storage_bucket: "install-base-files",
    storage_path: storagePath,
    file_extension: fileExtension,
    file_size_bytes: file.size,
    parse_status: "pending" as const,
  };

  console.log("Attempting install_base_files insert", insertPayload);

  const { data, error } = await supabase
    .from("install_base_files")
    .insert(insertPayload)
    .select()
    .single();

  console.log("install_base_files insert result", {
    data,
    error,
  });

  if (error) {
    throw new Error(`Metadata insert failed: ${error.message}`);
  }

  return data;
}

export async function deleteInstallBaseTeamFile(file: InstallBaseFile) {
  const { error: rowsDeleteError } = await supabase
    .from("install_base_rows")
    .delete()
    .eq("install_base_file_id", file.id);

  if (rowsDeleteError) {
    throw new Error(`Failed to delete parsed rows: ${rowsDeleteError.message}`);
  }

  const { error: storageDeleteError } = await supabase.storage
    .from(file.storage_bucket)
    .remove([file.storage_path]);

  if (storageDeleteError) {
    throw new Error(`Failed to delete storage file: ${storageDeleteError.message}`);
  }

  const { error: metadataDeleteError } = await supabase
    .from("install_base_files")
    .delete()
    .eq("id", file.id);

  if (metadataDeleteError) {
    throw new Error(`Failed to delete file metadata: ${metadataDeleteError.message}`);
  }
}