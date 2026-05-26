# Queue Transcription Design

## Goal

Replace the single-file transcription flow with a multi-file queue. Users add one or more files, click "Transcribe All", and each file is processed sequentially. Completed transcriptions are auto-saved as sessions.

## Data Model

A `QueueItem` lives only in React state — no DB changes needed.

```typescript
type QueueItem = {
  id: string;           // crypto.randomUUID()
  file: File;
  status: 'pending' | 'transcribing' | 'done' | 'error';
  error?: string;
};
```

## User Flow

1. User opens the drop zone and selects one or more files (input accepts `multiple`).
2. Selected files are appended to the queue list as `pending` items.
3. User can add more files before starting (multiple rounds of selection are additive).
4. User clicks **"Transcribe All"**.
5. The processor walks the queue sequentially:
   - Sets item status to `transcribing`
   - POSTs to `/api/transcribe`
   - On success: POSTs to `/api/sessions` (auto-save), sets status to `done`
   - On failure: sets status to `error` with the error message, continues to next item
6. After all items finish, `fetchSessions()` refreshes the saved sessions list.
7. User clicks any saved session in the list below to read the transcript.

## UI Structure

### Drop zone
- Same dashed-border box, now with `multiple` on the `<input type="file">`.
- Clicking or dropping adds files to the queue (does not replace existing items).
- Drop zone shows "Add files" hint when queue already has items.

### Queue list (replaces single filename display)
Shown when queue has ≥1 item. Each row:
```
[filename]  [size]  [status badge]  [× remove (pending only)]
```
Status badges: gray "Pending" · blue "Transcribing…" (pulse) · green "Done" · red "Error: <msg>"

### Action buttons
- **Transcribe All** — enabled when ≥1 pending item and no item currently transcribing
- **Clear** — removes all `pending` items (keeps done/error rows for reference)

### Sessions list (unchanged)
Auto-refreshes after the last item finishes. Clicking a session loads it into the existing result panel.

## Architecture

Only `app/page.tsx` changes. All existing API routes are reused unchanged.

New state:
```
queue: QueueItem[]
processing: boolean
```

Removed state:
```
file: File | null      (replaced by queue)
status: 'idle' | 'transcribing'   (replaced by processing + per-item status)
```

Kept state: `result`, `error`, `copied`, `sessions`, `savedCurrent`, `activeFilename`, `activeSessionId`

The sequential processor is a plain `async function runQueue()` — not a hook, not a useEffect loop. It iterates `queue.filter(i => i.status === 'pending')`, updating each item's status in place via a functional `setQueue` call.

## Error Handling

- Per-item errors are displayed inline in the queue row; processing continues with the next file.
- If auto-save fails after a successful transcription, the item still shows "Done" but the `error` field notes "Saved locally only" — the transcript text is not lost (it would need to be re-transcribed, but this edge case is noted, not special-cased).
- Network errors during transcription mark the item as `error` and move on.

## What Is Not Changing

- `lib/db.ts` — unchanged
- `app/api/sessions/route.ts` — unchanged
- `app/api/sessions/[id]/route.ts` — unchanged
- `app/api/transcribe/route.ts` — unchanged
- `next.config.ts` — unchanged
- The sessions list UI — unchanged
- The result panel — unchanged
