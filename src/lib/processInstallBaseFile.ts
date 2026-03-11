import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from "@supabase/supabase-js";
import { supabase } from "./supabase";

export async function processInstallBaseFile(fileId: string) {
  const { data, error } = await supabase.functions.invoke(
    "process-install-base-file",
    {
      body: { fileId },
    }
  );

  if (error) {
    if (error instanceof FunctionsHttpError) {
      const context = await error.context.json();
      throw new Error(context?.error || "Function returned an error.");
    }

    if (error instanceof FunctionsRelayError) {
      throw new Error(`Function relay error: ${error.message}`);
    }

    if (error instanceof FunctionsFetchError) {
      throw new Error(`Function fetch error: ${error.message}`);
    }

    throw new Error(error.message || "Failed to process install base file.");
  }

  return data;
}