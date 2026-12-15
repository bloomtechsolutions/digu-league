// Creates the first organiser account.
// Usage: node --env-file=.env.local scripts/create-admin.mjs "Your Name" CODE
import { createClient } from "@supabase/supabase-js";
import { randomInt } from "node:crypto";

const [name, rawCode] = process.argv.slice(2);
if (!name || !rawCode) {
  console.error('Usage: node --env-file=.env.local scripts/create-admin.mjs "Your Name" CODE');
  process.exit(1);
}
const code = rawCode.toUpperCase();
if (!/^[A-Z0-9]{3,16}$/.test(code)) {
  console.error("CODE must be 3–16 letters or digits.");
  process.exit(1);
}
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
const { data, error } = await sb.auth.admin.createUser({
  email: `${code.toLowerCase()}@players.digu.local`,
  password: pin,
  email_confirm: true,
});
if (error) throw error;
const { error: pErr } = await sb.from("profiles").insert({ id: data.user.id, code, display_name: name, role: "admin" });
if (pErr) {
  await sb.auth.admin.deleteUser(data.user.id);
  throw pErr;
}
console.log(`Admin created.\n  Code: ${code}\n  PIN:  ${pin}`);
