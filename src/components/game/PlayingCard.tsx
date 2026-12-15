import type { Card } from "@/lib/game/cards";

const SUIT = { S: "♠", H: "♥", D: "♦", C: "♣" } as const;
const SUIT_NAME = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" } as const;
export const rankText = (r: string) => (r === "T" ? "10" : r);

/** A playing card sized by width (height = 1.4×). Face-down when card is null. */
export function PlayingCard({
  card,
  width = 56,
  selected,
  dim,
  glow,
  label,
  className = "",
  style,
}: {
  card: Card | null;
  width?: number;
  selected?: boolean;
  dim?: boolean;
  glow?: boolean;
  label?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const height = Math.round(width * 1.4);
  const radius = Math.max(4, width * 0.08);
  if (!card) {
    return (
      <div role="img" aria-label={label ?? "Face-down card"}
        className={`relative shrink-0 select-none ${glow ? "pile-glow" : ""} ${className}`}
        style={{ width, height, borderRadius: radius, ...style,
          background: "repeating-linear-gradient(45deg, rgba(255,255,255,.16) 0 3px, transparent 3px 8px), radial-gradient(circle at 50% 50%, #5aa7ea 0 28%, #2a6cc0 29% 34%, #3f8ad8 35%)",
          border: `${Math.max(2, width * 0.06)}px solid #f4f6fb`,
          boxShadow: "0 2px 6px rgba(0,0,0,.45)" }} />
    );
  }
  const suit = card[1] as keyof typeof SUIT;
  const red = suit === "H" || suit === "D";
  const fs = Math.round(width * 0.34);
  return (
    <div role="img" aria-label={label ?? `${rankText(card[0])} of ${SUIT_NAME[suit]}`}
      className={`relative shrink-0 select-none overflow-hidden font-black leading-none
        ${red ? "text-[#d0141e]" : "text-[#111]"} ${dim ? "opacity-55" : ""} ${glow ? "pile-glow" : ""} ${className}`}
      style={{
        width, height, borderRadius: radius, ...style,
        background: "linear-gradient(180deg, #ffffff 0%, #eef0f4 100%)",
        boxShadow: selected ? "0 0 0 3px #46e85a, 0 10px 18px rgba(0,0,0,.5)" : "0 2px 6px rgba(0,0,0,.45), inset 0 0 0 1px rgba(0,0,0,.12)",
      }}>
      <span className="absolute flex flex-col items-center" style={{ left: width * 0.07, top: width * 0.06, fontSize: fs }}>
        <span style={{ letterSpacing: card[0] === "T" ? "-0.08em" : undefined }}>{rankText(card[0])}</span>
        <span style={{ fontSize: fs * 0.85, marginTop: fs * 0.05 }}>{SUIT[suit]}</span>
      </span>
      <span className="absolute" style={{ right: -width * 0.04, bottom: -width * 0.1, fontSize: width * 0.78, opacity: 0.95 }}>{SUIT[suit]}</span>
    </div>
  );
}
