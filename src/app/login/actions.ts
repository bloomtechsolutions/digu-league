"use server";
import { redirect } from "next/navigation";
import { createSupabaseServer } from "@/lib/supabase/server";
import { codeToEmail } from "@/lib/auth";
import type { ActionState } from "@/components/FormMessage";

export async function signIn(_prev: ActionState, form: FormData): Promise<ActionState> {
  const code = String(form.get("code") ?? "").trim().toUpperCase();
  const pin = String(form.get("pin") ?? "").trim();
  if (!/^[A-Z0-9]{3,16}$/.test(code) || !/^\d{6}$/.test(pin)) {
    return { error: "Enter your player code and 6-digit PIN." };
  }
  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.signInWithPassword({ email: codeToEmail(code), password: pin });
  if (error) return { error: "That code and PIN don't match. Ask the organiser to reset your PIN." };
  redirect("/");
}

export async function signOut() {
  const supabase = await createSupabaseServer();
  await supabase.auth.signOut();
  redirect("/login");
}
