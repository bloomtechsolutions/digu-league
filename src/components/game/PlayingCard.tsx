import type { Card } from "@/lib/game/cards";

const SUIT = { S: "♠", H: "♥", D: "♦", C: "♣" } as const;
const RANK = (r: string) => (r === "T" ? "10" : r);

export function PlayingCard({
  card,
  size = "md",
  selected,
  dim,
  onClick,
  label,
}: {
  card: Card | null; // null = face down
  size?: "sm" | "md" | "lg";
  selected?: boolean;
  dim?: boolean;
  onClick?: () => void;
  label?: string;
}) {
  const dims = size === "sm" ? "w-8 h-11 text-xs" : size === "lg" ? "w-16 h-[5.5rem] text-xl" : "w-12 h-[4.25rem] text-base";
  const common = `${dims} relative shrink-0 rounded-lg shadow-md select-none transition-transform`;
  if (!card) {
    return (
      <button type="button" onClick={onClick} disabled={!onClick} aria-label={label ?? "Face-down card"}
        className={`${common} bg-coral-500 ring-2 ring-white/80 bg-[repeating-linear-gradient(45deg,transparent_0_6px,rgba(255,255,255,.18)_6px_8px)] ${onClick ? "active:scale-95" : ""}`} />
    );
  }
  const suit = card[1] as keyof typeof SUIT;
  const red = suit === "H" || suit === "D";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-pressed={selected}
      aria-label={label ?? `${RANK(card[0])} of ${({ S: "spades", H: "hearts", D: "diamonds", C: "clubs" })[suit]}`}
      className={`${common} bg-white ring-1 ring-black/10 font-bold leading-none ${red ? "text-coral-600" : "text-ink"} ${selected ? "-translate-y-3 ring-2 ring-lagoon-500" : ""} ${dim ? "opacity-40" : ""} ${onClick ? "active:scale-95" : ""}`}
    >
      <span className="absolute left-1 top-1 flex flex-col items-center">
        <span>{RANK(card[0])}</span>
        <span>{SUIT[suit]}</span>
      </span>
      <span className="absolute bottom-1 right-1 opacity-80">{SUIT[suit]}</span>
    </button>
  );
}
