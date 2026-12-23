import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  deleteCookiesFile,
  ensureDirs,
  getCookiesStatus,
  getJob,
  getMediaFilePath,
  getRawVideoPath,
  listRenderedVideos,
  saveCookiesText,
  saveUploadedMediaForVideo,
  startRenderJob,
  type RenderRequestPayload,
} from './renderManager.js';

const PORT = Number(process.env.PORT || 3456);
const STATIC_DIR = process.env.STATIC_DIR || path.resolve(process.cwd(), 'public-web');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
};

function setCors(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS, HEAD');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  setCors(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as T) : ({} as T);
}

function getPublicBaseUrl(req: IncomingMessage): string {
  if (process.env.PUBLIC_BASE_URL) {
    return process.env.PUBLIC_BASE_URL.replace(/\/$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

/**
 * 标准 HTTP Range 流式传输 MP4（DLNA 车机播放器强依赖 Accept-Ranges: bytes！）
 */
async function serveMp4WithRange(
  req: IncomingMessage,
  res: ServerResponse,
  filePath: string
): Promise<void> {
  setCors(res);
  let stat: fs.Stats;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    res.statusCode = 404;
    res.end('Video not found');
    return;
  }

  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=86400');

  if (req.method === 'HEAD') {
    res.statusCode = 200;
    res.setHeader('Content-Length', String(fileSize));
    res.end();
    return;
  }

  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    if (!match) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${fileSize}`);
      res.end();
      return;
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
    if (start > end || start >= fileSize) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${fileSize}`);
      res.end();
      return;
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', String(end - start + 1));
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.statusCode = 200;
    res.setHeader('Content-Length', String(fileSize));
    fs.createReadStream(filePath).pipe(res);
  }
}

async function serveStaticFrontend(reqPath: string, res: ServerResponse): Promise<boolean> {
  try {
    const cleanPath = reqPath === '/' ? '/index.html' : reqPath;
    const candidate = path.normalize(path.join(STATIC_DIR, cleanPath));
    if (!candidate.startsWith(STATIC_DIR)) return false;

    let target = candidate;
    try {
      const st = await fsp.stat(target);
      if (st.isDirectory()) target = path.join(target, 'index.html');
    } catch {
      target = path.join(STATIC_DIR, 'index.html');
    }

    const data = await fsp.readFile(target);
    const ext = path.extname(target).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    res.end(data);
    return true;
  } catch {
    return false;
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    setCors(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  // Health check
  if (pathname === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, { ok: true, service: 'jp-song-ktv-render-server' });
    return;
  }

  // YouTube cookies.txt status & upload
  if (pathname === '/api/cookies/status' && req.method === 'GET') {
    const status = await getCookiesStatus();
    sendJson(res, 200, status);
    return;
  }

  if (pathname === '/api/cookies' && req.method === 'POST') {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      }
      const text = Buffer.concat(chunks).toString('utf8');
      const info = await saveCookiesText(text);
      sendJson(res, 200, { ok: true, ...info });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : '保存 cookies.txt 失败' });
    }
    return;
  }

  if (pathname === '/api/cookies' && req.method === 'DELETE') {
    await deleteCookiesFile();
    sendJson(res, 200, { ok: true });
    return;
  }

  // List already-rendered KTV MP4s
  if (pathname === '/api/render/list' && req.method === 'GET') {
    try {
      const base = getPublicBaseUrl(req);
      const items = await listRenderedVideos();
      sendJson(res, 200, {
        items: items.map((x) => ({
          ...x,
          mediaUrl: `${base}/media/${x.filename}`,
        })),
      });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : '读取列表失败' });
    }
    return;
  }

  // Upload local MP4/MP3/M4A source media for a song (bypasses datacenter YouTube bot checks cleanly)
  if (pathname === '/api/render/upload-raw' && req.method === 'POST') {
    try {
      const videoId = url.searchParams.get('videoId') || '';
      const kind = url.searchParams.get('kind') || 'video';
      const target = getRawVideoPath(videoId);
      if (!target) {
        sendJson(res, 400, { error: '无效的 videoId' });
        return;
      }
      await ensureDirs();
      const tmpPath = `${target}.upload.${Date.now()}`;
      await new Promise<void>((resolve, reject) => {
        const ws = fs.createWriteStream(tmpPath);
        req.pipe(ws);
        ws.on('finish', () => resolve());
        ws.on('error', reject);
        req.on('error', reject);
      });
      await saveUploadedMediaForVideo(videoId, tmpPath, kind === 'audio');
      sendJson(res, 200, { ok: true, videoId });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : '上传源媒体失败' });
    }
    return;
  }

  // Trigger a new Car-KTV MP4 render job
  if (pathname === '/api/render' && req.method === 'POST') {
    try {
      const body = await readJsonBody<RenderRequestPayload>(req);
      const job = await startRenderJob(body, getPublicBaseUrl(req));
      sendJson(res, 200, job);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : '创建合成任务失败' });
    }
    return;
  }

  // Poll render job status
  if (pathname.startsWith('/api/render/status/') && req.method === 'GET') {
    const jobId = decodeURIComponent(pathname.replace('/api/render/status/', ''));
    const job = getJob(jobId);
    if (!job) {
      sendJson(res, 404, { error: '找不到该合成任务' });
      return;
    }
    sendJson(res, 200, job);
    return;
  }

  // Stream rendered MP4 with full HTTP Range support for car DLNA receivers
  if (pathname.startsWith('/media/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const filename = decodeURIComponent(pathname.replace('/media/', ''));
    const filePath = getMediaFilePath(filename);
    if (!filePath) {
      res.statusCode = 400;
      res.end('Invalid filename');
      return;
    }
    await serveMp4WithRange(req, res, filePath);
    return;
  }

  // Serve built web frontend if present (all-in-one Docker mode)
  const served = await serveStaticFrontend(pathname, res);
  if (!served) {
    sendJson(res, 404, { error: 'Not found' });
  }
});

ensureDirs().then(() => {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[jp-song-ktv-render-server] listening on http://0.0.0.0:${PORT}`);
  });
});
