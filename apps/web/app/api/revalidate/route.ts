// On-demand ISR invalidation called by the API after any creator write (invariant #4, AC-1.3).
import { revalidateTag } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';

export async function POST(req: NextRequest) {
  const secret = process.env.WEB_REVALIDATE_SECRET;
  if (!secret || req.headers.get('x-revalidate-secret') !== secret) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  // The API aborts after 2 s; a cut-off body must be a 400, not an unhandled exception.
  const { tag } = ((await req.json().catch(() => ({}))) ?? {}) as { tag?: string };
  if (!tag || !/^page:[a-z0-9_.]{3,30}$/.test(tag)) return NextResponse.json({ ok: false }, { status: 422 });
  revalidateTag(tag);
  return NextResponse.json({ ok: true, tag });
}
