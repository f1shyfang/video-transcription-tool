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

type QueueItem = {
  id: string;
  file: File;
  status: 'pending' | 'transcribing' | 'done' | 'error';
  error?: string;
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

function sizeMb(file: File) {
  return (file.size / 1024 / 1024).toFixed(1);
}

export default function Home() {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [processing, setProcessing] = useState(false);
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
      // non-fatal
    }
  }

  function addFiles(files: FileList) {
    const items: QueueItem[] = Array.from(files).map((file) => ({
      id: crypto.randomUUID(),
      file,
      status: 'pending',
    }));
    setQueue((q) => [...q, ...items]);
  }

  function removeQueueItem(id: string) {
    setQueue((q) => q.filter((item) => item.id !== id));
  }

  function clearPending() {
    setQueue((q) => q.filter((item) => item.status !== 'pending'));
  }

  async function runQueue() {
    setProcessing(true);
    const pending = queue.filter((item) => item.status === 'pending');

    for (const item of pending) {
      setQueue((q) =>
        q.map((i) => (i.id === item.id ? { ...i, status: 'transcribing' } : i)),
      );

      try {
        const fd = new FormData();
        fd.append('file', item.file);
        const transcribeRes = await fetch('/api/transcribe', {
          method: 'POST',
          body: fd,
        });
        const data = await transcribeRes.json();

        if (!transcribeRes.ok) {
          throw new Error(data.error ?? `Request failed (${transcribeRes.status})`);
        }

        const saveRes = await fetch('/api/sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: item.file.name,
            text: data.text,
            language: data.language,
            durationInSeconds: data.durationInSeconds,
            segments: data.segments,
          }),
        });
        if (!saveRes.ok) throw new Error('Failed to save session.');

        setQueue((q) =>
          q.map((i) => (i.id === item.id ? { ...i, status: 'done' } : i)),
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Transcription failed.';
        setQueue((q) =>
          q.map((i) =>
            i.id === item.id ? { ...i, status: 'error', error: message } : i,
          ),
        );
      }
    }

    setProcessing(false);
    fetchSessions();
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

  const hasPending = queue.some((i) => i.status === 'pending');
  const canTranscribe = hasPending && !processing;

  function statusBadge(item: QueueItem) {
    if (item.status === 'pending')
      return (
        <span className="text-xs text-zinc-500 dark:text-zinc-400">Pending</span>
      );
    if (item.status === 'transcribing')
      return (
        <span className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-500" />
          Transcribing…
        </span>
      );
    if (item.status === 'done')
      return (
        <span className="text-xs text-green-600 dark:text-green-400">Done</span>
      );
    return (
      <span
        className="text-xs text-red-600 dark:text-red-400"
        title={item.error}
      >
        Error
      </span>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <main className="mx-auto flex max-w-3xl flex-col gap-8 px-6 py-12 sm:py-20">
        <header className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Video → Text
          </h1>
          <p className="text-zinc-600 dark:text-zinc-400">
            Upload video or audio files and get transcripts via OpenAI Whisper.
            Max 25 MB per file.
          </p>
        </header>

        <div className="space-y-4">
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
              {queue.length > 0 ? 'Add more files' : 'Choose video or audio files'}
            </span>
            <span className="text-sm text-zinc-500 dark:text-zinc-400">
              mp3, mp4, m4a, wav, webm, mov, mpeg… · multiple files OK
            </span>
            <input
              ref={inputRef}
              id="file"
              type="file"
              accept="audio/*,video/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) addFiles(e.target.files);
                if (inputRef.current) inputRef.current.value = '';
              }}
            />
          </label>

          {queue.length > 0 && (
            <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
              {queue.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-3 px-4 py-3 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{item.file.name}</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {sizeMb(item.file)} MB
                      {item.status === 'error' && item.error
                        ? ` · ${item.error}`
                        : ''}
                    </p>
                  </div>
                  {statusBadge(item)}
                  {item.status === 'pending' && (
                    <button
                      onClick={() => removeQueueItem(item.id)}
                      aria-label="Remove"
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
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-center gap-3">
            <button
              onClick={runQueue}
              disabled={!canTranscribe}
              className="inline-flex h-11 items-center justify-center rounded-md bg-zinc-900 px-5 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {processing ? 'Transcribing…' : 'Transcribe All'}
            </button>
            {hasPending && !processing && (
              <button
                onClick={clearPending}
                className="inline-flex h-11 items-center justify-center rounded-md px-3 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
            {error}
          </div>
        )}

        {result && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-500 dark:text-zinc-400">
                {result.language && <span>Language: {result.language}</span>}
                {typeof result.durationInSeconds === 'number' && (
                  <span>
                    Duration: {formatTimestamp(result.durationInSeconds)}
                  </span>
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
