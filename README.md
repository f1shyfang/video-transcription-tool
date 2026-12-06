# Video → Text

> **Bulk-transcribe video and audio files, then keep the transcripts.**

A local-first transcription console: queue up several audio or video files, let the server strip the video track with ffmpeg, send the extracted audio to OpenAI Whisper, and auto-save every finished transcript to a local SQLite database. Built with Next.js App Router, the Vercel AI SDK, and better-sqlite3.

[![Next.js](https://img.shields.io/badge/Next.js-16.2-FF5A29?style=flat-square)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19.2-blue?style=flat-square)](https://react.dev)
[![Whisper](https://img.shields.io/badge/Model-whisper--1-412991?style=flat-square)](https://platform.openai.com/docs/guides/speech-to-text)
[![Runtime](https://img.shields.io/badge/Runtime-Node.js%20%2B%20ffmpeg-black?style=flat-square)](https://ffmpeg.org)
[![Language](https://img.shields.io/badge/Language-TypeScript%205-3178C6?style=flat-square)](https://www.typescriptlang.org)
[![Tests](https://img.shields.io/badge/Tests-none%20yet-lightgrey?style=flat-square)](#testing)

---

## Demo & Visual Preview

<p align="center">
  <img src="docs/demo.gif" alt="Two video files are added to the queue as Pending rows, then a saved session is reopened and its transcript copied" width="100%">
  <br>
  <sub><b>▶ Two files queue up as Pending rows, then a previously saved session is reopened and copied.</b><br>
  Recorded against the real app; the transcription step itself needs a working <code>OPENAI_API_KEY</code> — regenerate with <code>node scripts/record-demo.mjs</code>.</sub>
</p>

---

## The Vision

Most transcription tools are single-shot: one file in, one blob of text out, nothing kept. That breaks down the moment you have a folder of interview recordings, lectures, or meeting captures — you re-upload, re-pay, and lose the results when the tab closes.

**Video → Text** changes that:

1. **Batch-first:** add as many files as you want in any number of passes, then run them as one sequential queue with per-item status, error collection, and a retry button.
2. **Video-aware:** ffmpeg strips the video stream and re-encodes audio to a small VBR MP3 before anything leaves your machine, so large phone recordings become cheap Whisper requests — and the 25 MB limit applies to the audio, not the container.
3. **Durable by default:** every successful transcription is written to `data/sessions.db`, listed with language and duration, clickable to reload the full transcript, and deletable when you are done.

---

## Architecture

```mermaid
flowchart TD
    subgraph Client ["Client / Frontend"]
        UI["React queue UI<br/>app/page.tsx"]
    end

    subgraph Core ["Next.js server (nodejs runtime)"]
        API["POST /api/transcribe"]
        FF["ffmpeg audio extraction<br/>video dropped, MP3 VBR"]
        SES["/api/sessions<br/>GET · POST · DELETE /:id"]
        DB[("SQLite<br/>data/sessions.db")]
    end

    subgraph External ["External Model"]
        MOD["OpenAI Whisper<br/>whisper-1"]
    end

    UI -->|multipart file| API
    API -->|write temp file| FF
    FF -->|audio bytes ≤ 25 MB| MOD
    MOD -->|text · language · duration · segments| API
    API -->|JSON| UI
    UI -->|auto-save| SES
    SES --> DB
    DB -->|saved sessions| UI
```

---

## Features

- **Multi-file queue** — additive selection (`multiple` on the file input), per-item `pending → transcribing → done | error` badges, "Retry errors" and "Clear queue".
- **Server-side preprocessing** — `app/api/transcribe/route.ts` writes the upload to `os.tmpdir()`, runs `ffmpeg -vn -acodec libmp3lame -q:a 4`, then deletes both temp files in a `finally` block.
- **Honest size errors** — if the *extracted* audio still exceeds 25 MB, the API returns a 413 naming the actual size instead of a generic failure.
- **Rich transcript view** — full text, detected language, duration, and a collapsible list of timestamped segments.
- **Export** — copy to clipboard or download as `.txt` named after the source file.
- **Session persistence** — transcripts are auto-saved on success and listed newest-first under "Saved sessions"; clicking one restores it, the ✕ deletes it.

---

## Getting Started

### Prerequisites

- Node.js 20+ (developed on 26.x)
- `ffmpeg` on `PATH` — `ffmpeg -version` should succeed. Install with `brew install ffmpeg` / `sudo apt install ffmpeg`.
- An OpenAI API key with access to `whisper-1`.

### Setup

```bash
npm install
cp .env.local.example .env.local   # then set OPENAI_API_KEY
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), add files, click **Transcribe All**.

```bash
npm run build   # production build
npm run lint    # eslint
```

### Configuration

| Variable | Required | Purpose |
|---|---|---|
| `OPENAI_API_KEY` | yes | Server-side Whisper calls. The route returns a 500 explaining this if it is missing. |

The SQLite file is created automatically at `data/sessions.db` on first import of `lib/db.ts`; `better-sqlite3` is marked as a `serverExternalPackages` entry in `next.config.ts` so Turbopack does not bundle the native binding.

### Limits

- `MAX_AUDIO_BYTES` is 25 MB, enforced on the extracted MP3 (Whisper's own cap).
- `maxDuration` is 300 s on the transcribe route — long files need a host that allows it.

---

## API

| Method | Route | Description |
|---|---|---|
| `POST` | `/api/transcribe` | `multipart/form-data` with a `file` field. Returns `{ text, language, durationInSeconds, segments }`. Errors: `400` invalid/empty/missing file, `413` audio too large, `500` missing key or model failure. |
| `GET` | `/api/sessions` | All saved sessions, newest first. |
| `POST` | `/api/sessions` | Body `{ filename, text, language?, durationInSeconds?, segments? }`. Returns the created row with `201`. |
| `DELETE` | `/api/sessions/[id]` | Deletes one session, `204`. |

Schema (`sessions`): `id`, `filename`, `text`, `language`, `duration_seconds`, `segments` (JSON string), `created_at`.

---

## Project Layout

```
app/
  page.tsx                  queue UI, transcript view, saved sessions
  api/transcribe/route.ts   ffmpeg extraction → Whisper
  api/sessions/route.ts     list + create
  api/sessions/[id]/route.ts delete
lib/db.ts                   better-sqlite3 connection + schema
docs/                       design specs and implementation plans
```

---

## Testing

There is no automated test suite yet — no test runner is configured, so there is nothing to report as passing. The current verification path is manual: run a short clip and a long one, confirm the extracted-audio 413, and check that a saved session reloads and deletes cleanly. Adding Vitest plus a route-level test against a mocked transcription call is the natural first step.

---

## Roadmap

- Split long audio into chunks instead of rejecting files over 25 MB.
- Search/filter across saved sessions.
- Real drag-and-drop (the drop zone is currently click-to-select only).
- Choose between local and remote transcription backends.
