import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { Brand } from "@/components/Brand";
import { signOut } from "@/app/login/actions";

const nav = [
  { href: "/admin", label: "Season" },
  { href: "/admin/players", label: "Players" },
  { href: "/admin/pairs", label: "Pairs" },
  { href: "/admin/fixtures", label: "Fixtures" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await requireAdmin();
  return (
    <div className="min-h-dvh pb-24">
      <header className="bg-lagoon-900 text-sand-50">
        <div className="mx-auto max-w-4xl px-4 py-3 flex items-center justify-between">
          <Brand />
          <div className="flex items-center gap-2 text-sm">
            <Link href="/" className="opacity-80 hover:opacity-100">Player view</Link>
            <form action={signOut}><button className="opacity-80 hover:opacity-100">Sign out</button></form>
          </div>
        </div>
        <nav className="mx-auto max-w-4xl px-2 flex gap-1 overflow-x-auto">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="px-3 py-2 text-sm font-semibold rounded-t-lg hover:bg-lagoon-800">
              {n.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-4xl p-4 space-y-4">
        <p className="text-xs opacity-60">Signed in as {me.display_name} · Admin</p>
        {children}
      </main>
    </div>
  );
}
