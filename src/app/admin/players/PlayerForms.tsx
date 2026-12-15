"use client";
import { useActionState } from "react";
import { createPlayer, resetPin, type PlayerActionState } from "../actions";
import { SubmitButton } from "@/components/SubmitButton";

function Credentials({ state }: { state: PlayerActionState }) {
  if (state.error) return <p className="text-sm font-medium text-coral-600" role="alert">{state.error}</p>;
  if (!state.credentials) return null;
  const c = state.credentials;
  const message = `Digu League login for ${c.name}\nCode: ${c.code}\nPIN: ${c.pin}`;
  return (
    <div className="rounded-xl bg-lagoon-100 p-3 text-sm space-y-2" role="status">
      <p className="font-semibold">{state.ok} Share these now — the PIN won&apos;t be shown again.</p>
      <div className="font-mono text-base">
        Code <b>{c.code}</b> · PIN <b className="tracking-widest">{c.pin}</b>
      </div>
      <button type="button" className="btn-ghost" onClick={() => navigator.clipboard?.writeText(message)}>
        Copy login message
      </button>
    </div>
  );
}

export function AddPlayerForm() {
  const [state, action] = useActionState(createPlayer, {});
  return (
    <form action={action} className="card p-4 space-y-3">
      <h2 className="font-bold">Add player</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="display_name">Name</label>
          <input id="display_name" name="display_name" className="input" required />
        </div>
        <div>
          <label className="label" htmlFor="code">Code (optional)</label>
          <input id="code" name="code" className="input uppercase" placeholder="Auto" maxLength={16} />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm min-h-11">
        <input type="checkbox" name="role" value="admin" className="h-5 w-5 accent-lagoon-800" />
        Organiser (admin access)
      </label>
      <Credentials state={state} />
      <SubmitButton pendingText="Adding…">Add player &amp; create PIN</SubmitButton>
    </form>
  );
}

export function ResetPinButton({ playerId }: { playerId: string }) {
  const [state, action] = useActionState(resetPin, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="player_id" value={playerId} />
      <SubmitButton className="btn-ghost" pendingText="Resetting…">Reset PIN</SubmitButton>
      <Credentials state={state} />
    </form>
  );
}
