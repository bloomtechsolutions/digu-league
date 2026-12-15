"use client";
import { useActionState } from "react";
import { createPair } from "../actions";
import { FormMessage } from "@/components/FormMessage";
import { SubmitButton } from "@/components/SubmitButton";

export function CreatePairForm({ players }: { players: { id: string; name: string }[] }) {
  const [state, action] = useActionState(createPair, undefined);
  return (
    <form action={action} className="card p-4 space-y-3">
      <h2 className="font-bold">New pair</h2>
      <p className="text-sm opacity-70">Partners sit opposite each other and combine their points.</p>
      <div>
        <label className="label" htmlFor="name">Pair name</label>
        <input id="name" name="name" className="input" placeholder="e.g. Lagoon Sharks" required maxLength={40} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {[1, 2].map((n) => (
          <div key={n}>
            <label className="label" htmlFor={`player${n}`}>Player {n}</label>
            <select id={`player${n}`} name={`player${n}`} className="input" required defaultValue="">
              <option value="" disabled>Choose…</option>
              {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        ))}
      </div>
      <FormMessage state={state} />
      <SubmitButton>Create pair</SubmitButton>
    </form>
  );
}
