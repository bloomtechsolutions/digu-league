"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/admin", label: "Season", icon: "🏆" },
  { href: "/admin/players", label: "Players", icon: "👤" },
  { href: "/admin/pairs", label: "Pairs", icon: "👥" },
  { href: "/admin/fixtures", label: "Fixtures", icon: "📅" },
];

export function AdminTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="mx-auto grid max-w-4xl grid-cols-4 gap-1 px-2 pb-2">
      {tabs.map((t) => {
        const active = t.href === "/admin" ? path === "/admin" : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`flex flex-col items-center rounded-2xl py-2 text-xs font-bold transition ${active ? "bg-gold-400 text-ink" : "bg-white/10 text-white hover:bg-white/20"}`}
          >
            <span className="text-lg" aria-hidden>{t.icon}</span>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
