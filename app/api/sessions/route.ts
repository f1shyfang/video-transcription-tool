// app/api/sessions/route.ts
import { NextResponse } from 'next/server';
import db from '@/lib/db';

export const runtime = 'nodejs';

type SessionRow = {
  id: number;
  filename: string;
  text: string;
  language: string | null;
  duration_seconds: number | null;
  segments: string | null;
  created_at: string;
};

function parseRow(row: SessionRow) {
  return {
    id: row.id,
    filename: row.filename,
    text: row.text,
    language: row.language ?? undefined,
    durationInSeconds: row.duration_seconds ?? undefined,
    segments: row.segments ? JSON.parse(row.segments) : undefined,
    createdAt: row.created_at,
  };
}

export async function GET() {
  const rows = db
    .prepare('SELECT * FROM sessions ORDER BY created_at DESC')
    .all() as SessionRow[];
  return NextResponse.json(rows.map(parseRow));
}

export async function POST(req: Request) {
  let body: {
    filename: string;
    text: string;
    language?: string;
    durationInSeconds?: number;
    segments?: unknown[];
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  if (!body.filename || !body.text) {
    return NextResponse.json(
      { error: 'filename and text are required.' },
      { status: 400 },
    );
  }

  const result = db
    .prepare(
      `INSERT INTO sessions (filename, text, language, duration_seconds, segments)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(
      body.filename,
      body.text,
      body.language ?? null,
      body.durationInSeconds ?? null,
      body.segments ? JSON.stringify(body.segments) : null,
    );

  const row = db
    .prepare('SELECT * FROM sessions WHERE id = ?')
    .get(result.lastInsertRowid) as SessionRow;

  return NextResponse.json(parseRow(row), { status: 201 });
}
