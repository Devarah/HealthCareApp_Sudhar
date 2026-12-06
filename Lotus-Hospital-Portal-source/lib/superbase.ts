import { createClient } from "@supabase/supabase-js";

declare global {
  interface ImportMetaEnv {
    readonly VITE_SUPABASE_URL: string;
    readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}

const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!url || !publishableKey) {
  throw new Error("Supabase environment variables are missing");
}

export const supabase = createClient(url, publishableKey);

export async function checkSupabaseConnection(): Promise<boolean> {
  const response = await fetch(`${url}/rest/v1/rpc/connection_check`, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      "content-type": "application/json",
    },
    body: "{}",
  });

  if (!response.ok) return false;
  return (await response.json()) === true;
}