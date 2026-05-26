// lib/db.ts
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const dataDir = path.join(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(path.join(dataDir, 'sessions.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    filename         TEXT    NOT NULL,
    text             TEXT    NOT NULL,
    language         TEXT,
    duration_seconds REAL,
    segments         TEXT,
    created_at       TEXT    NOT NULL DEFAULT (datetime('now'))
  )
`);

export default db;
