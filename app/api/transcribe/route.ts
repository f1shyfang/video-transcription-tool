import { openai } from '@ai-sdk/openai';
import { experimental_transcribe as transcribe } from 'ai';
import { execFile } from 'child_process';
import { unlink, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { promisify } from 'util';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 300;

const execFileAsync = promisify(execFile);

// Accept up to 500 MB input; ffmpeg will reduce it before sending to Whisper
const MAX_INPUT_BYTES = 500 * 1024 * 1024;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

async function extractAudio(inputPath: string, outputPath: string): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-i', inputPath,
    '-vn',                   // drop video stream
    '-acodec', 'libmp3lame',
    '-q:a', '4',             // ~165 kbps VBR
    '-y',
    outputPath,
  ]);
}

export async function POST(req: Request) {
  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: 'OPENAI_API_KEY is not set on the server.' },
      { status: 500 },
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid form data.' }, { status: 400 });
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'No file uploaded.' }, { status: 400 });
  }

  if (file.size === 0) {
    return NextResponse.json({ error: 'File is empty.' }, { status: 400 });
  }

  if (file.size > MAX_INPUT_BYTES) {
    return NextResponse.json(
      { error: `File is ${(file.size / 1024 / 1024).toFixed(0)} MB. Maximum input size is 500 MB.` },
      { status: 413 },
    );
  }

  const id = crypto.randomUUID();
  const ext = file.name.split('.').pop() ?? 'bin';
  const inputPath = join(tmpdir(), `${id}-input.${ext}`);
  const audioPath = join(tmpdir(), `${id}-audio.mp3`);

  try {
    await writeFile(inputPath, new Uint8Array(await file.arrayBuffer()));
    await extractAudio(inputPath, audioPath);

    const audioBytes = new Uint8Array(
      await (await import('fs/promises')).readFile(audioPath),
    );

    if (audioBytes.byteLength > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        {
          error: `Extracted audio is ${(audioBytes.byteLength / 1024 / 1024).toFixed(1)} MB. Whisper accepts at most 25 MB. Try a shorter clip.`,
        },
        { status: 413 },
      );
    }

    const result = await transcribe({
      model: openai.transcription('whisper-1'),
      audio: audioBytes,
    });

    return NextResponse.json({
      text: result.text,
      language: result.language,
      durationInSeconds: result.durationInSeconds,
      segments: result.segments,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Transcription failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    await unlink(inputPath).catch(() => {});
    await unlink(audioPath).catch(() => {});
  }
}
