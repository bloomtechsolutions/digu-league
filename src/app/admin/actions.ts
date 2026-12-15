"use server";
import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAdmin, codeToEmail } from "@/lib/auth";
import { createSupabaseAdmin, createSupabaseServer } from "@/lib/supabase/server";
import { getActiveSeason } from "@/lib/data";
import { generateRoundRobin } from "@/lib/league/fixtures";
import { localInputToIso } from "@/lib/format";
import type { ActionState } from "@/components/FormMessage";

const newPin = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

async function audit(actorId: string, action: string, entity: string, entityId: string, details: object = {}) {
  await createSupabaseAdmin()
    .from("audit_log")
    .insert({ actor_id: actorId, action, entity, entity_id: entityId, details });
}

function refreshAll() {
  revalidatePath("/", "layout");
}

// ─────────────────────────── Seasons ───────────────────────────

export async function createSeason(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const name = text(form, "name");
  if (!name) return { error: "Give the season a name." };
  const db = await createSupabaseServer();
  if (await getActiveSeason(db)) return { error: "There is already an active season. Complete it first." };
  const { data, error } = await db
    .from("seasons")
    .insert({ name, status: "active", rounds_per_match: 3, points_win: 2, points_draw: 1, points_loss: 0 })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await audit(admin.id, "season.created", "season", data.id, { name });
  refreshAll();
  return { ok: `Season “${name}” started.` };
}

export async function completeSeason(form: FormData) {
  const admin = await requireAdmin();
  const id = text(form, "season_id");
  const db = await createSupabaseServer();
  await db.from("seasons").update({ status: "completed" }).eq("id", id);
  await audit(admin.id, "season.completed", "season", id);
  refreshAll();
}

// ─────────────────────────── Players ───────────────────────────

export interface PlayerActionState {
  ok?: string;
  error?: string;
  credentials?: { name: string; code: string; pin: string };
}

function suggestCode(name: string) {
  const letters = name.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return (letters || "PLAYER").slice(0, 8);
}

export async function createPlayer(_prev: PlayerActionState, form: FormData): Promise<PlayerActionState> {
  const admin = await requireAdmin();
  const name = text(form, "display_name");
  let code = text(form, "code").toUpperCase();
  const role = text(form, "role") === "admin" ? "admin" : "player";
  if (!name) return { error: "Enter the player's name." };
  if (!code) code = suggestCode(name);
  if (!/^[A-Z0-9]{3,16}$/.test(code)) return { error: "Code must be 3–16 letters or digits." };

  const sb = createSupabaseAdmin();
  // Make the code unique by adding a number if needed.
  const base = code.slice(0, 14);
  for (let i = 2; i < 100; i++) {
    const { count } = await sb.from("profiles").select("id", { count: "exact", head: true }).eq("code", code);
    if (!count) break;
    code = `${base}${i}`;
  }

  const pin = newPin();
  const { data: created, error } = await sb.auth.admin.createUser({
    email: codeToEmail(code),
    password: pin,
    email_confirm: true,
    user_metadata: { display_name: name },
  });
  if (error || !created.user) return { error: error?.message ?? "Could not create the player." };

  const { error: profileError } = await sb
    .from("profiles")
    .insert({ id: created.user.id, code, display_name: name, role });
  if (profileError) {
    await sb.auth.admin.deleteUser(created.user.id);
    return { error: profileError.message };
  }

  await audit(admin.id, "player.created", "profile", created.user.id, { code, role });
  refreshAll();
  return { ok: "Player added.", credentials: { name, code, pin } };
}

export async function resetPin(_prev: PlayerActionState, form: FormData): Promise<PlayerActionState> {
  const admin = await requireAdmin();
  const id = text(form, "player_id");
  const sb = createSupabaseAdmin();
  const { data: profile } = await sb.from("profiles").select("code, display_name").eq("id", id).single();
  if (!profile) return { error: "Player not found." };
  const pin = newPin();
  const { error } = await sb.auth.admin.updateUserById(id, { password: pin });
  if (error) return { error: error.message };
  await audit(admin.id, "player.pin_reset", "profile", id);
  return { ok: "PIN reset.", credentials: { name: profile.display_name, code: profile.code, pin } };
}

export async function setPlayerActive(form: FormData) {
  const admin = await requireAdmin();
  const id = text(form, "player_id");
  const active = text(form, "active") === "true";
  if (id === admin.id && !active) return; // don't lock yourself out
  const db = await createSupabaseServer();
  await db.from("profiles").update({ active }).eq("id", id);
  // Block sign-in for deactivated players as well.
  await createSupabaseAdmin().auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
  await audit(admin.id, active ? "player.activated" : "player.deactivated", "profile", id);
  refreshAll();
}

// ─────────────────────────── Pairs ───────────────────────────

export async function createPair(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const name = text(form, "name");
  const p1 = text(form, "player1");
  const p2 = text(form, "player2");
  if (!name) return { error: "Name the pair." };
  if (!p1 || !p2) return { error: "Pick two players." };
  if (p1 === p2) return { error: "Pick two different players." };

  const db = await createSupabaseServer();
  const season = await getActiveSeason(db);
  if (!season) return { error: "Start a season first." };

  const { count } = await db.from("fixtures").select("id", { count: "exact", head: true }).eq("season_id", season.id);
  if (count) return { error: "Fixtures are already generated — pairs are locked for this season." };

  const { data: pair, error } = await db.from("pairs").insert({ season_id: season.id, name }).select("id").single();
  if (error) return { error: error.code === "23505" ? "A pair with that name already exists." : error.message };

  const { error: memberError } = await db.from("pair_members").insert([
    { pair_id: pair.id, season_id: season.id, player_id: p1, seat: 1 },
    { pair_id: pair.id, season_id: season.id, player_id: p2, seat: 2 },
  ]);
  if (memberError) {
    await db.from("pairs").delete().eq("id", pair.id);
    return {
      error: memberError.code === "23505" ? "One of those players is already in a pair this season." : memberError.message,
    };
  }
  await audit(admin.id, "pair.created", "pair", pair.id, { name, players: [p1, p2] });
  refreshAll();
  return { ok: `Pair “${name}” created.` };
}

export async function deletePair(form: FormData) {
  const admin = await requireAdmin();
  const id = text(form, "pair_id");
  const db = await createSupabaseServer();
  const { count } = await db
    .from("fixtures")
    .select("id", { count: "exact", head: true })
    .or(`home_pair_id.eq.${id},away_pair_id.eq.${id}`);
  if (count) return; // locked once fixtures exist
  await db.from("pairs").delete().eq("id", id);
  await audit(admin.id, "pair.deleted", "pair", id);
  refreshAll();
}

// ─────────────────────────── Fixtures ───────────────────────────

export async function generateFixtures(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const double = text(form, "double") === "on";
  const db = await createSupabaseServer();
  const season = await getActiveSeason(db);
  if (!season) return { error: "Start a season first." };

  const { count } = await db.from("fixtures").select("id", { count: "exact", head: true }).eq("season_id", season.id);
  if (count) return { error: "Fixtures already exist for this season." };

  const { data: pairs } = await db.from("pairs").select("id").eq("season_id", season.id);
  const ids = (pairs ?? []).map((p) => p.id as string);
  if (ids.length < 2) return { error: "Create at least two pairs first." };

  // Shuffle so the draw isn't alphabetical.
  for (let i = ids.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const rows = generateRoundRobin(ids, double).map((f) => ({
    season_id: season.id,
    matchday: f.matchday,
    home_pair_id: f.homePairId,
    away_pair_id: f.awayPairId,
  }));
  const { error } = await db.from("fixtures").insert(rows);
  if (error) return { error: error.message };
  await audit(admin.id, "fixtures.generated", "season", season.id, { count: rows.length, double });
  refreshAll();
  return { ok: `${rows.length} fixtures generated across ${Math.max(...rows.map((r) => r.matchday))} matchdays.` };
}

export async function updateFixture(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = text(form, "fixture_id");
  const mode = text(form, "mode") === "online" ? "online" : "in_person";
  const status = text(form, "status");
  const patch: Record<string, unknown> = {
    scheduled_at: localInputToIso(text(form, "scheduled_at")),
    venue: text(form, "venue") || null,
    mode,
  };
  if (status === "scheduled" || status === "in_progress") patch.status = status;

  const db = await createSupabaseServer();
  const { error } = await db.from("fixtures").update(patch).eq("id", id);
  if (error) return { error: error.message };
  await audit(admin.id, "fixture.updated", "fixture", id, patch);
  refreshAll();
  return { ok: "Fixture updated." };
}

export async function recordResult(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = text(form, "fixture_id");
  const roundsCount = Number(text(form, "rounds_count")) || 3;
  const rounds: { round_no: number; home: number; away: number }[] = [];
  for (let r = 1; r <= roundsCount; r++) {
    const h = text(form, `home_${r}`);
    const a = text(form, `away_${r}`);
    if (!/^-?\d{1,4}$/.test(h) || !/^-?\d{1,4}$/.test(a)) {
      return { error: `Enter whole-number points for both pairs in round ${r}.` };
    }
    rounds.push({ round_no: r, home: Number(h), away: Number(a) });
  }
  const db = await createSupabaseServer();
  const { error } = await db.rpc("record_fixture_result", {
    p_fixture_id: id,
    p_rounds: rounds,
    p_reason: text(form, "reason") || null,
  });
  if (error) return { error: error.message };
  refreshAll();
  const home = rounds.reduce((s, r) => s + r.home, 0);
  const away = rounds.reduce((s, r) => s + r.away, 0);
  return { ok: `Result saved: ${home} – ${away}.` };
}

export async function setVoid(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = text(form, "fixture_id");
  const makeVoid = text(form, "void") === "true";
  const reason = text(form, "reason");
  if (!reason) return { error: "Give a reason." };
  const db = await createSupabaseServer();
  const { error } = await db.rpc("set_fixture_void", { p_fixture_id: id, p_void: makeVoid, p_reason: reason });
  if (error) return { error: error.message };
  refreshAll();
  return { ok: makeVoid ? "Fixture voided." : "Fixture restored." };
}
