"use client";
import { useActionState } from "react";
import { createSeason, generateFixtures } from "./actions";
import { FormMessage } from "@/components/FormMessage";
import { SubmitButton } from "@/components/SubmitButton";

export function CreateSeasonForm() {
  const [state, action] = useActionState(createSeason, undefined);
  return (
    <form action={action} className="card p-4 space-y-3">
      <h2 className="font-bold">Start a season</h2>
      <p className="text-sm opacity-70">Pairs league · 3 rounds per match · Win 2, draw 1, loss 0 · tiebreaker: total game points.</p>
      <div>
        <label className="label" htmlFor="name">Season name</label>
        <input id="name" name="name" className="input" placeholder="Digu League 2027" required />
      </div>
      <FormMessage state={state} />
      <SubmitButton>Start season</SubmitButton>
    </form>
  );
}

export function GenerateFixturesForm({ pairCount }: { pairCount: number }) {
  const [state, action] = useActionState(generateFixtures, undefined);
  const matches = (pairCount * (pairCount - 1)) / 2;
  return (
    <form action={action} className="card p-4 space-y-3">
      <h2 className="font-bold">Generate fixtures</h2>
      <p className="text-sm opacity-70">
        {pairCount} pairs → {matches} matches (each pair plays every other pair once). Pairs are locked after this.
      </p>
      <label className="flex items-center gap-2 text-sm min-h-11">
        <input type="checkbox" name="double" className="h-5 w-5 accent-lagoon-800" />
        Play each other twice (home and away) — {matches * 2} matches
      </label>
      <FormMessage state={state} />
      <SubmitButton pendingText="Generating…" className="btn-coral">Generate fixtures</SubmitButton>
    </form>
  );
}
