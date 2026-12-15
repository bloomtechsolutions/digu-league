import "server-only";
import { redirect } from "next/navigation";
import { createSupabaseServer } from "@/lib/supabase/server";

export const PLAYER_EMAIL_DOMAIN = "players.digu.local";
export const codeToEmail = (code: string) => `${code.trim().toLowerCase()}@${PLAYER_EMAIL_DOMAIN}`;

export interface Profile {
  id: string;
  code: string;
  display_name: string;
  role: "admin" | "player";
  active: boolean;
}

export async function getProfile(): Promise<Profile | null> {
  const supabase = await createSupabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data } = await supabase
    .from("profiles")
    .select("id, code, display_name, role, active")
    .eq("id", auth.user.id)
    .maybeSingle();
  return (data as Profile | null) ?? null;
}

export async function requirePlayer(): Promise<Profile> {
  const profile = await getProfile();
  if (!profile || !profile.active) redirect("/login");
  return profile;
}

/** Server-side admin gate. UI hiding is never the security boundary. */
export async function requireAdmin(): Promise<Profile> {
  const profile = await requirePlayer();
  if (profile.role !== "admin") redirect("/");
  return profile;
}
