export type InstallBaseTeam = {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
};

export type InstallBaseFile = {
  id: string;
  team_id: string;
  uploaded_by: string | null;
  customer_name: string;
  original_filename: string;
  storage_bucket: string;
  storage_path: string;
  source_sheet_name: string | null;
  file_extension: string | null;
  file_size_bytes: number | null;
  parse_status: "pending" | "processing" | "completed" | "failed";
  parse_error: string | null;
  raw_row_count: number;
  parsed_row_count: number;
  uploaded_at: string;
  last_processed_at: string | null;
};