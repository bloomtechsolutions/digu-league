export function Brand({ size = "md" }: { size?: "md" | "lg" }) {
  const big = size === "lg";
  return (
    <div className="flex items-center gap-3">
      <div
        className={`grid place-items-center rounded-xl bg-coral-500 text-white font-black ${big ? "h-14 w-11 text-xl" : "h-9 w-7 text-sm"} -rotate-6 shadow`}
        aria-hidden
      >
        ♠
      </div>
      <div className="leading-tight">
        <div className={`font-black tracking-tight ${big ? "text-3xl" : "text-lg"}`}>Digu League</div>
        <div className={`uppercase tracking-[0.25em] opacity-70 ${big ? "text-xs" : "text-[10px]"}`}>3 · 3 · 4</div>
      </div>
    </div>
  );
}
