import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { Brand } from "@/components/Brand";
import { AdminTabs } from "./AdminTabs";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await requireAdmin();
  return (
    <div className="min-h-dvh pb-24">
      <header className="bg-casino sticky top-0 z-10 text-sand-50 shadow-lg" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <Brand />
          <div className="flex items-center gap-2 text-sm">
            <span className="hidden opacity-70 sm:inline">{me.display_name} · Organiser</span>
            <Link href="/" className="rounded-full bg-white/15 px-3 py-2 font-semibold">← Play</Link>
          </div>
        </div>
        <AdminTabs />
      </header>
      <main className="mx-auto max-w-4xl space-y-4 p-4">{children}</main>
    </div>
  );
}
