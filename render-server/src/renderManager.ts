import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { buildCarKtvAss, type RenderLyricLine } from './assGenerator.js';

export type RenderStatus = 'queued' | 'downloading' | 'rendering' | 'ready' | 'error';

export interface RenderJob {
  jobId: string;
  videoId: string;
  title: string;
  artist: string;
  status: RenderStatus;
  progressText: string;
  mediaUrl?: string;
  fileSizeBytes?: number;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

export interface RenderRequestPayload {
  videoId: string;
  title: string;
  artist: string;
  offsetSec?: number;
  dimLevel?: number;
  lines: RenderLyricLine[];
  force?: boolean;
}

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const RAW_DIR = path.join(DATA_DIR, 'raw');
const MEDIA_DIR = path.join(DATA_DIR, 'media');
const SUB_DIR = path.join(DATA_DIR, 'subs');

const jobs = new Map<string, RenderJob>();

export async function ensureDirs(): Promise<void> {
  await fs.mkdir(RAW_DIR, { recursive: true });
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  await fs.mkdir(SUB_DIR, { recursive: true });
}

export function getRawVideoPath(videoId: string): string | null {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return null;
  return path.join(RAW_DIR, `${videoId}.mp4`);
}

export async function saveUploadedMediaForVideo(
  videoId: string,
  tempFilePath: string,
  isAudioOnly: boolean
): Promise<string> {
  await ensureDirs();
  const targetPath = getRawVideoPath(videoId);
  if (!targetPath) throw new Error('无效的 videoId');

  if (isAudioOnly) {
    // Turn audio-only upload (MP3/M4A/WAV/FLAC) into a clean Midnight Neon 1280x720 MP4
    const tmpMp4 = `${targetPath}.conv.mp4`;
    await runProcess('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x0d0a18:s=1280x720:r=24',
      '-i',
      tempFilePath,
      '-shortest',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'ultrafast',
      '-crf',
      '26',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
      tmpMp4,
    ]);
    await fs.unlink(tempFilePath).catch(() => {});
    await fs.rename(tmpMp4, targetPath);
  } else {
    await fs.rename(tempFilePath, targetPath);
  }
  return targetPath;
}

export function getMediaFilePath(filename: string): string | null {
  const safe = path.basename(filename);
  if (!/^[A-Za-z0-9._-]+\.mp4$/.test(safe)) return null;
  return path.join(MEDIA_DIR, safe);
}

export function getJob(jobId: string): RenderJob | undefined {
  return jobs.get(jobId);
}

export async function listRenderedVideos(): Promise<
  Array<{ filename: string; sizeBytes: number; updatedAt: number }>
> {
  await ensureDirs();
  const files = await fs.readdir(MEDIA_DIR);
  const result: Array<{ filename: string; sizeBytes: number; updatedAt: number }> = [];
  for (const f of files) {
    if (!f.endsWith('.mp4')) continue;
    const st = await fs.stat(path.join(MEDIA_DIR, f));
    result.push({ filename: f, sizeBytes: st.size, updatedAt: st.mtimeMs });
  }
  return result.sort((a, b) => b.updatedAt - a.updatedAt);
}

function runProcess(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderrTail = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2000);
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited with code ${code}: ${stderrTail.slice(-400)}`));
    });
  });
}

async function fileExists(p: string): Promise<boolean> {
  try {
    const st = await fs.stat(p);
    return st.size > 1024;
  } catch {
    return false;
  }
}

export function computeOutputFilename(payload: RenderRequestPayload): string {
  const hash = crypto
    .createHash('sha1')
    .update(
      JSON.stringify({
        v: 1,
        videoId: payload.videoId,
        offsetSec: payload.offsetSec ?? 0,
        dimLevel: payload.dimLevel ?? 0.65,
        linesCount: payload.lines.length,
        firstRomaji: payload.lines[0]?.romaji ?? '',
      })
    )
    .digest('hex')
    .slice(0, 8);
  return `${payload.videoId}_${hash}.mp4`;
}

export async function startRenderJob(
  payload: RenderRequestPayload,
  publicBaseUrl: string
): Promise<RenderJob> {
  await ensureDirs();

  if (!/^[A-Za-z0-9_-]{11}$/.test(payload.videoId)) {
    throw new Error('无效的 YouTube 视频 ID');
  }

  const outFilename = computeOutputFilename(payload);
  const outPath = path.join(MEDIA_DIR, outFilename);
  const mediaUrl = `${publicBaseUrl.replace(/\/$/, '')}/media/${outFilename}`;
  const jobId = outFilename.replace(/\.mp4$/, '');

  // Return cached render instantly if already ready
  if (!payload.force && (await fileExists(outPath))) {
    const st = await fs.stat(outPath);
    const cached: RenderJob = {
      jobId,
      videoId: payload.videoId,
      title: payload.title,
      artist: payload.artist,
      status: 'ready',
      progressText: '命中已合成缓存，可直接投屏！',
      mediaUrl,
      fileSizeBytes: st.size,
      createdAt: st.mtimeMs,
      updatedAt: Date.now(),
    };
    jobs.set(jobId, cached);
    return cached;
  }

  const existing = jobs.get(jobId);
  if (existing && (existing.status === 'downloading' || existing.status === 'rendering')) {
    return existing;
  }

  const job: RenderJob = {
    jobId,
    videoId: payload.videoId,
    title: payload.title,
    artist: payload.artist,
    status: 'queued',
    progressText: '任务已创建，准备拉取 MV...',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  jobs.set(jobId, job);

  // Run pipeline asynchronously
  void executeRenderPipeline(job, payload, outPath, mediaUrl);
  return job;
}

async function executeRenderPipeline(
  job: RenderJob,
  payload: RenderRequestPayload,
  outPath: string,
  mediaUrl: string
): Promise<void> {
  const update = (patch: Partial<RenderJob>) => {
    Object.assign(job, patch, { updatedAt: Date.now() });
  };

  try {
    const rawVideoPath = path.join(RAW_DIR, `${payload.videoId}.mp4`);

    // Step 1: Download YouTube MV (cached per videoId so re-rendering offset is super fast)
    if (!(await fileExists(rawVideoPath))) {
      update({ status: 'downloading', progressText: '正在从 YouTube 拉取 720p MV 源视频...' });
      const ytUrl = `https://www.youtube.com/watch?v=${payload.videoId}`;
      const ytdlpArgs = [
        '--no-playlist',
        '-f',
        'bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720][ext=mp4]/best[height<=720]',
        '--merge-output-format',
        'mp4',
        '-o',
        rawVideoPath,
        ytUrl,
      ];
      if (process.env.YTDLP_COOKIES && (await fileExists(process.env.YTDLP_COOKIES))) {
        ytdlpArgs.unshift('--cookies', process.env.YTDLP_COOKIES);
      }
      await runProcess('yt-dlp', ytdlpArgs);
    }

    // Step 2: Generate ASS Car-KTV subtitle file
    update({ status: 'rendering', progressText: '正在生成拆拍罗马音卡拉OK字幕并压制车载 MP4...' });
    const assContent = buildCarKtvAss({
      title: payload.title,
      artist: payload.artist,
      offsetSec: payload.offsetSec ?? 0,
      lines: payload.lines,
    });
    const assPath = path.join(SUB_DIR, `${job.jobId}.ass`);
    await fs.writeFile(assPath, assContent, 'utf8');

    // Step 3: FFmpeg burn-in (1280x720 H.264 + AAC + faststart for universal car DLNA playback)
    const tmpOutPath = `${outPath}.tmp.mp4`;
    const dimAlpha = Math.max(0.35, Math.min(0.85, (payload.dimLevel ?? 0.68) * 0.85));
    const escapedAssPath = assPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");

    const vf = [
      'scale=1280:720:force_original_aspect_ratio=increase',
      'crop=1280:720',
      'eq=brightness=-0.08:contrast=0.96',
      `drawbox=x=0:y=ih*0.50:w=iw:h=ih*0.50:color=black@${dimAlpha.toFixed(2)}:t=fill`,
      `ass='${escapedAssPath}'`,
    ].join(',');

    await runProcess('ffmpeg', [
      '-y',
      '-i',
      rawVideoPath,
      '-vf',
      vf,
      '-c:v',
      'libx264',
      '-profile:v',
      'high',
      '-level',
      '4.0',
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-movflags',
      '+faststart',
      tmpOutPath,
    ]);

    await fs.rename(tmpOutPath, outPath);
    const st = await fs.stat(outPath);

    update({
      status: 'ready',
      progressText: '车载 KTV 视频合成完成，可以一键 DLNA 投屏！',
      mediaUrl,
      fileSizeBytes: st.size,
    });
  } catch (err) {
    update({
      status: 'error',
      progressText: '合成失败',
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
