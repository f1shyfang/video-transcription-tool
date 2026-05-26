// app/api/sessions/[id]/route.ts
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import db from '@/lib/db';

export const runtime = 'nodejs';

export async function DELETE(
  _req: NextRequest,
  ctx: RouteContext<'/api/sessions/[id]'>,
) {
  const { id } = await ctx.params;
  db.prepare('DELETE FROM sessions WHERE id = ?').run(Number(id));
  return new NextResponse(null, { status: 204 });
}
