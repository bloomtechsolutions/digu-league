const TZ = "Indian/Maldives";

export function formatWhen(iso: string | null): string {
  if (!iso) return "Not scheduled";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** "YYYY-MM-DDTHH:mm" (datetime-local, Maldives time) -> ISO string. */
export function localInputToIso(value: string): string | null {
  if (!value) return null;
  return new Date(`${value}:00+05:00`).toISOString();
}

/** ISO -> "YYYY-MM-DDTHH:mm" in Maldives time for datetime-local inputs. */
export function isoToLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 5 * 3600_000);
  return d.toISOString().slice(0, 16);
}

export function isToday(iso: string | null): boolean {
  if (!iso) return false;
  const fmt = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
  return fmt(new Date(iso)) === fmt(new Date());
}
