'use client';

import { useEffect, useRef, useState } from 'react';

type Segment = {
  text: string;
  startSecond: number;
  endSecond: number;
};

type TranscriptionResult = {
  text: string;
  language?: string;
  durationInSeconds?: number;
  segments?: Segment[];
};

type SavedSession = {
  id: number;
  filename: string;
  text: string;
  language?: string;
  durationInSeconds?: number;
  segments?: Segment[];
  createdAt: string;
};

function formatTimestamp(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function formatDate(iso: string) {
  return new Date(iso + 'Z').toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<'idle' | 'transcribing'>('idle');
  const [result, setResult] = useState<TranscriptionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  const [savedCurrent, setSavedCurrent] = useState(false);
  const [activeFilename, setActiveFilename] = useState<string>('transcript');
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchSessions();
  }, []);

  async function fetchSessions() {
    try {
      const res = await fetch('/api/sessions');
      if (res.ok) setSessions(await res.json());
    } catch {
      // non-fatal: session list just stays empty
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;

    setStatus('transcribing');
    setError(null);
    setResult(null);
    setCopied(false);
    setSavedCurrent(false);
    setActiveSessionId(null);

    const fd = new FormData();
    fd.append('file', file);

    try {
      const res = await fetch('/api/transcribe', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `Request failed (${res.status})`);
      } else {
        setResult(data);
        setActiveFilename(file.name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setStatus('idle');
    }
  }

  async function saveSession() {
    if (!result) return;
    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: activeFilename,
          text: result.text,
          language: result.language,
          durationInSeconds: result.durationInSeconds,
          segments: result.segments,
        }),
      });
      if (res.ok) {
        setSavedCurrent(true);
        fetchSessions();
      } else {
        setError('Failed to save session.');
      }
    } catch {
      setError('Failed to save session.');
    }
  }

  function loadSession(session: SavedSession) {
    setResult({
      text: session.text,
      language: session.language,
      durationInSeconds: session.durationInSeconds,
      segments: session.segments,
    });
    setActiveFilename(session.filename);
    setActiveSessionId(session.id);
    setSavedCurrent(true);
    setCopied(false);
    setError(null);
  }

  async function deleteSession(id: number) {
    try {
      const res = await fetch(`/api/sessions/${id}`, { method: 'DELETE' });
      if (!res.ok) return;
    } catch {
      return;
    }
    fetchSessions();
    if (activeSessionId === id) {
      setResult(null);
      setSavedCurrent(false);
      setActiveSessionId(null);
    }
  }

  function downloadTxt() {
    if (!result) return;
    const blob = new Blob([result.text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeFilename.replace(/\.[^.]+$/, '')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copyText() {
    if (!result) return;
    await navigator.clipboard.writeText(result.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const sizeMb = file ? (file.size / 1024 / 1024).toFixed(1) : null;
  const tooBig = file ? file.size > 25 * 1024 * 1024 : false;

  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <main className="mx-auto flex max-w-3xl flex-col gap-8 px-6 py-12 sm:py-20">
        <header className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Video → Text
          </h1>
          <p className="text-zinc-600 dark:text-zinc-400">
            Upload a video or audio file and get a transcript via OpenAI Whisper.
            Max 25 MB per file.
          </p>
        </header>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label
            htmlFor="file"
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-zinc-300 bg-white px-6 py-10 text-center transition-colors hover:border-zinc-400 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-zinc-600 dark:hover:bg-zinc-800"
          >
            <svg
              className="h-8 w-8 text-zinc-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
              />
            </svg>
            <span className="font-medium">
              {file ? file.name : 'Choose a video or audio file'}
            </span>
            <span className="text-sm text-zinc-500 dark:text-zinc-400">
              {file
                ? `${sizeMb} MB${tooBig ? ' — too large' : ''}`
                : 'mp3, mp4, m4a, wav, webm, mov, mpeg…'}
            </span>
            <input
              ref={inputRef}
              id="file"
              type="file"
              accept="audio/*,video/*"
              className="hidden"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setError(null);
                setResult(null);
                setSavedCurrent(false);
              }}
            />
          </label>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={!file || tooBig || status === 'transcribing'}
              className="inline-flex h-11 items-center justify-center rounded-md bg-zinc-900 px-5 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {status === 'transcribing' ? 'Transcribing…' : 'Transcribe'}
            </button>
            {file && (
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  setResult(null);
                  setError(null);
                  setSavedCurrent(false);
                  setActiveSessionId(null);
                  if (inputRef.current) inputRef.current.value = '';
                }}
                className="inline-flex h-11 items-center justify-center rounded-md px-3 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Clear
              </button>
            )}
          </div>
        </form>

        {error && (
          <div className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
            {error}
          </div>
        )}

        {status === 'transcribing' && (
          <div className="flex items-center gap-3 text-sm text-zinc-600 dark:text-zinc-400">
            <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-zinc-500" />
            Sending audio to Whisper. Long files take a minute or two.
          </div>
        )}

        {result && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-500 dark:text-zinc-400">
                {result.language && <span>Language: {result.language}</span>}
                {typeof result.durationInSeconds === 'number' && (
                  <span>Duration: {formatTimestamp(result.durationInSeconds)}</span>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={copyText}
                  className="inline-flex h-9 items-center rounded-md border border-zinc-300 px-3 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  onClick={downloadTxt}
                  className="inline-flex h-9 items-center rounded-md border border-zinc-300 px-3 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  Download .txt
                </button>
                {!savedCurrent && (
                  <button
                    onClick={saveSession}
                    className="inline-flex h-9 items-center rounded-md border border-zinc-300 bg-zinc-900 px-3 text-sm text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                  >
                    Save
                  </button>
                )}
                {savedCurrent && (
                  <span className="inline-flex h-9 items-center px-3 text-sm text-zinc-500 dark:text-zinc-400">
                    Saved
                  </span>
                )}
              </div>
            </div>

            <div className="whitespace-pre-wrap rounded-lg border border-zinc-200 bg-white p-5 text-base leading-relaxed dark:border-zinc-800 dark:bg-zinc-900">
              {result.text}
            </div>

            {result.segments && result.segments.length > 0 && (
              <details className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
                  Timestamped segments ({result.segments.length})
                </summary>
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {result.segments.map((seg, i) => (
                    <li key={i} className="flex gap-3 px-4 py-2 text-sm">
                      <span className="shrink-0 font-mono text-zinc-500 dark:text-zinc-400">
                        {formatTimestamp(seg.startSecond)}
                      </span>
                      <span>{seg.text}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}

        {sessions.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Saved sessions
            </h2>
            <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
              {sessions.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-4 px-4 py-3"
                >
                  <button
                    onClick={() => loadSession(s)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-medium">{s.filename}</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {formatDate(s.createdAt)}
                      {s.language ? ` · ${s.language}` : ''}
                      {typeof s.durationInSeconds === 'number'
                        ? ` · ${formatTimestamp(s.durationInSeconds)}`
                        : ''}
                    </p>
                  </button>
                  <button
                    onClick={() => deleteSession(s.id)}
                    aria-label="Delete session"
                    className="shrink-0 rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                  >
                    <svg
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.5}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
