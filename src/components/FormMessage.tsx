export type ActionState = { ok?: string; error?: string } | undefined;

export function FormMessage({ state }: { state: ActionState }) {
  if (!state) return null;
  if (state.error) return <p className="text-sm font-medium text-coral-600" role="alert">{state.error}</p>;
  if (state.ok) return <p className="text-sm font-medium text-lagoon-700" role="status">{state.ok}</p>;
  return null;
}
