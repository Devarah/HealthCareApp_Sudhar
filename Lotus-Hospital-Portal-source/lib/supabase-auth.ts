import { supabase } from "./superbase";

export type PortalRole = "patient" | "doctor" | "admin";

export type SupabaseProfile = {
  id: string;
  full_name: string;
  role: PortalRole;
  email: string;
};

const portalRoles: PortalRole[] = ["patient", "doctor", "admin"];

async function getProfile(userId: string, email = ""): Promise<SupabaseProfile> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .eq("id", userId)
    .single();

  if (error || !data) {
    throw new Error("Your account has no profile. Contact the hospital administrator.");
  }

  if (!portalRoles.includes(data.role as PortalRole)) {
    throw new Error("Your account has an invalid portal role. Contact the hospital administrator.");
  }

  return {
    id: data.id,
    full_name: data.full_name ?? "",
    role: data.role as PortalRole,
    email,
  };
}

export async function signInWithSupabase(email: string, password: string): Promise<SupabaseProfile> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });

  if (error || !data.user) {
    throw new Error("Email or password is incorrect, or the email has not been confirmed.");
  }

  try {
    return await getProfile(data.user.id, data.user.email ?? email);
  } catch (profileError) {
    await supabase.auth.signOut();
    throw profileError;
  }
}

export async function getCurrentSupabaseProfile(): Promise<SupabaseProfile | null> {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    throw new Error("Unable to restore the Supabase session.");
  }

  if (!data.session?.user) {
    return null;
  }

  return getProfile(data.session.user.id, data.session.user.email ?? "");
}

export async function signOutFromSupabase(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error("Unable to sign out. Please try again.");
}