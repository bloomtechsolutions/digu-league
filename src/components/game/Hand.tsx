"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Card } from "@/lib/game/cards";
import { groupByOrder, moveCard } from "@/lib/game/arrange";
import { PlayingCard } from "./PlayingCard";

interface DragState {
  card: Card;
  pointerId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  moved: boolean;
  dropIndex: number;
  overDiscard: boolean;
}

/**
 * The player's hand as a fanned arc. Drag a card sideways to rearrange it;
 * drag it up onto the face-up pile to throw it; tap to select it.
 * Cards that sit in a meld get a coloured tab (gold = run, teal = set).
 */
export function Hand({
  order,
  onReorder,
  selected,
  onSelect,
  canDiscard,
  forbidden,
  newCards,
  discardTarget,
  onDiscardHover,
  onDropOnDiscard,
  cardWidth,
}: {
  order: Card[];
  onReorder: (next: Card[]) => void;
  selected: Card | null;
  onSelect: (card: Card | null) => void;
  canDiscard: boolean;
  forbidden: Card | null;
  newCards: Set<Card>;
  discardTarget: React.RefObject<HTMLElement | null>;
  onDiscardHover: (over: boolean) => void;
  onDropOnDiscard: (card: Card) => void;
  cardWidth: number;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(700);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Meld tabs follow the player's own arrangement.
  const meldOf = useMemo(() => {
    const m = new Map<Card, "run" | "set">();
    for (const g of groupByOrder(order)) if (g.kind) for (const c of g.cards) m.set(c, g.kind);
    return m;
  }, [order]);

  const n = order.length;
  const cardW = cardWidth;
  const cardH = Math.round(cardW * 1.4);
  // Spread cards across the width; overlap as needed, but keep ≥ 34% of each card visible.
  const step = n > 1 ? Math.max(cardW * 0.34, Math.min(cardW * 0.78, (width - cardW) / (n - 1))) : 0;
  const fanWidth = cardW + step * Math.max(0, n - 1);
  const start = (width - fanWidth) / 2;
  const mid = (n - 1) / 2;
  const angleStep = n > 1 ? Math.min(3.2, 26 / (n - 1)) : 0; // degrees between neighbours
  const lift = (i: number) => Math.pow(i - mid, 2) * (cardH * 0.012); // arc

  const indexAt = (clientX: number) => {
    const row = rowRef.current?.getBoundingClientRect();
    if (!row || n < 2) return 0;
    const x = clientX - row.left - start;
    return Math.max(0, Math.min(n, Math.round(x / step)));
  };

  /**
   * Throw zone: anywhere on the table above the hand (or on the face-up pile).
   * Sideways drags inside the hand still rearrange.
   */
  const isOverDiscard = (x: number, y: number) => {
    const row = rowRef.current?.getBoundingClientRect();
    if (row && y < row.top + cardH * 0.05) return true;
    const r = discardTarget.current?.getBoundingClientRect();
    if (!r) return false;
    const pad = 30;
    return x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
  };

  // Window-level listeners for the active drag. Phones (iOS Safari especially) don't
  // reliably deliver pointerup to a card that moved under the finger, which left the
  // drag "stuck" — so we follow the finger on the window and always clean up.
  const detach = useRef<(() => void) | null>(null);
  useEffect(() => () => detach.current?.(), []);

  const onMove = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    e.preventDefault();
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const moved = d.moved || Math.hypot(dx, dy) > 8;
    if (moved && !d.moved) document.documentElement.classList.add("dragging");
    const overDiscard = moved && canDiscardRef.current && d.card !== forbiddenRef.current && isOverDiscard(e.clientX, e.clientY);
    if (overDiscard !== d.overDiscard) onDiscardHover(overDiscard);
    const next = { ...d, dx, dy, moved, overDiscard, dropIndex: moved ? indexAt(e.clientX) : d.dropIndex };
    dragRef.current = next;
    setDrag(next);
  };

  const finish = (e: PointerEvent | null, cancelled: boolean) => {
    const d = dragRef.current;
    if (!d || (e && e.pointerId !== d.pointerId)) return;
    dragRef.current = null;
    detach.current?.();
    detach.current = null;
    document.documentElement.classList.remove("dragging");
    onDiscardHover(false);
    setDrag(null);
    if (cancelled) return;
    if (!d.moved) {
      if (canDiscardRef.current && d.card !== forbiddenRef.current) onSelect(selectedRef.current === d.card ? null : d.card);
      return;
    }
    if (d.overDiscard) {
      onDropOnDiscard(d.card);
      return;
    }
    const current = orderRef.current;
    const reordered = moveCard(current, d.card, d.dropIndex);
    if (reordered.join() !== current.join()) onReorder(reordered);
  };

  // Latest values for the window listeners (they outlive a single render).
  const orderRef = useRef(order);
  const selectedRef = useRef(selected);
  const canDiscardRef = useRef(canDiscard);
  const forbiddenRef = useRef(forbidden);
  const handlers = useRef({ onMove, finish });
  orderRef.current = order;
  selectedRef.current = selected;
  canDiscardRef.current = canDiscard;
  forbiddenRef.current = forbidden;
  handlers.current = { onMove, finish };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>, card: Card) => {
    if ((e.pointerType === "mouse" && e.button !== 0) || dragRef.current) return;
    const d: DragState = { card, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, dx: 0, dy: 0, moved: false, dropIndex: order.indexOf(card), overDiscard: false };
    dragRef.current = d;
    setDrag(d);
    const move = (ev: PointerEvent) => handlers.current.onMove(ev);
    const up = (ev: PointerEvent) => handlers.current.finish(ev, false);
    const cancel = (ev: PointerEvent) => handlers.current.finish(ev, true);
    const bail = () => handlers.current.finish(null, true);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", bail);
    document.addEventListener("visibilitychange", bail);
    detach.current = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", bail);
      document.removeEventListener("visibilitychange", bail);
    };
  };

  // Gap marker where the dragged card will land.
  const from = drag ? order.indexOf(drag.card) : -1;
  const showMarker = drag?.moved && !drag.overDiscard && drag.dropIndex !== from && drag.dropIndex !== from + 1;
  const markerX = drag ? start + drag.dropIndex * step - 3 : 0;

  return (
    <div ref={rowRef} className="relative w-full no-select" style={{ height: cardH + cardH * 0.18 }} aria-label="Your hand">
      {order.map((card, i) => {
        const isDragging = drag?.card === card && drag.moved;
        const angle = (i - mid) * angleStep;
        const meld = meldOf.get(card);
        const sel = selected === card && !isDragging;
        return (
          <div
            key={card}
            data-card={card}
            onPointerDown={(e) => onPointerDown(e, card)}
            onContextMenu={(e) => e.preventDefault()}
            className="drag-handle absolute bottom-0"
            style={{
              left: start + i * step,
              zIndex: isDragging ? 60 : i + 1,
              transformOrigin: "50% 120%",
              rotate: isDragging ? "0deg" : `${angle}deg`,
              translate: isDragging ? `${drag.dx}px ${drag.dy - lift(i)}px` : `0 ${-lift(i) - (sel ? cardH * 0.16 : 0)}px`,
              scale: isDragging ? (drag.overDiscard ? "0.8" : "1.06") : undefined,
              transition: isDragging ? "none" : "translate 150ms ease, rotate 150ms ease, scale 150ms ease",
            }}
          >
            <PlayingCard
              card={card}
              width={cardW}
              selected={sel}
              dim={canDiscard && card === forbidden}
              label={`${card}${canDiscard && card !== forbidden ? " — tap to pick, or drag up to the pile" : ""}`}
            />
            {meld && !isDragging && (
              <span
                aria-hidden
                className={`absolute rounded-r-md px-1 py-0.5 text-[9px] font-black uppercase leading-none tracking-wider ${meld === "run" ? "bg-gold-400 text-ink" : "bg-lagoon-500 text-white"}`}
                style={{ left: 0, top: cardH * 0.5 }}
              >
                {meld}
              </span>
            )}
            {newCards.has(card) && !isDragging && (
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#46e85a] px-2 text-[10px] font-black text-ink shadow">NEW</span>
            )}
          </div>
        );
      })}
      {showMarker && (
        <div aria-hidden className="pointer-events-none absolute bottom-[8%] z-[55] w-1.5 rounded-full bg-[#46e85a] shadow-[0_0_10px_#46e85a]"
          style={{ left: markerX, height: cardH * 0.9 }} />
      )}
    </div>
  );
}
