"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Re-fetches server data on an interval (cheaper and simpler than realtime for a results board). */
export function AutoRefresh({ seconds = 15 }: { seconds?: number }) {
  const router = useRouter();
  const [time, setTime] = useState<string>("");
  useEffect(() => {
    const stamp = () =>
      setTime(new Date().toLocaleTimeString("en-GB", { timeZone: "Indian/Maldives", hour: "2-digit", minute: "2-digit" }));
    stamp();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        router.refresh();
        stamp();
      }
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return <span className="tabular-nums">Updated {time}</span>;
}
