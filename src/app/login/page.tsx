"use client";
import { useActionState } from "react";
import { signIn } from "./actions";
import { Brand } from "@/components/Brand";
import { FormMessage } from "@/components/FormMessage";
import { SubmitButton } from "@/components/SubmitButton";

export default function LoginPage() {
  const [state, action] = useActionState(signIn, undefined);
  return (
    <main className="min-h-dvh grid place-items-center bg-lagoon-900 p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-sand-50"><Brand size="lg" /></div>
        <form action={action} className="card p-5 space-y-4">
          <div>
            <label className="label" htmlFor="code">Player code</label>
            <input id="code" name="code" className="input uppercase" autoCapitalize="characters" autoComplete="username" required />
          </div>
          <div>
            <label className="label" htmlFor="pin">PIN</label>
            <input id="pin" name="pin" className="input tracking-[0.4em]" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="current-password" required />
          </div>
          <FormMessage state={state} />
          <SubmitButton className="btn-coral w-full" pendingText="Signing in…">Sign in</SubmitButton>
        </form>
        <p className="text-center text-xs text-sand-100/70">Your code and PIN come from the league organiser.</p>
      </div>
    </main>
  );
}
