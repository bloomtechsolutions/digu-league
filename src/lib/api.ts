import "server-only";
import { NextResponse } from "next/server";
import { getProfile, type Profile } from "@/lib/auth";
import { ApiError } from "@/lib/game/server";

/** Wrap a route handler: signed-in active user required, ApiErrors become JSON responses. */
export function handler(fn: (me: Profile, req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<unknown>) {
  return async (req: Request, ctx: { params: Promise<Record<string, string>> }) => {
    try {
      const me = await getProfile();
      if (!me || !me.active) throw new ApiError(401, "Please sign in again.");
      const data = await fn(me, req, ctx);
      return NextResponse.json({ ...((data as object) ?? { ok: true }), serverNow: Date.now() });
    } catch (e) {
      if (e instanceof ApiError) return NextResponse.json({ error: e.message, serverNow: Date.now() }, { status: e.status });
      console.error(e);
      return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
    }
  };
}

export async function body<T>(req: Request): Promise<Partial<T>> {
  try {
    return (await req.json()) as Partial<T>;
  } catch {
    return {};
  }
}
