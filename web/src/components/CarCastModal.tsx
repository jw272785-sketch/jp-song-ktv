import { useEffect, useRef, useState } from 'react';
import {
  Cast,
  Check,
  Copy,
  ExternalLink,
  Film,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  Server,
  Upload,
  X,
} from 'lucide-react';
import { VOCAB_MAP } from '../data/vocabBank';
import type { Song } from '../types';

const RENDER_API_KEY = 'jpktv_render_api_base_v1';
const DEFAULT_RENDER_API = 'https://ktv-api.808885.xyz';

interface RenderJobResponse {
  jobId: string;
  status: 'queued' | 'downloading' | 'rendering' | 'ready' | 'error';
  progressText: string;
  mediaUrl?: string;
  fileSizeBytes?: number;
  error?: string;
}

interface CookiesStatus {
  configured: boolean;
  sizeBytes?: number;
  updatedAt?: number;
}

interface Props {
  song: Song;
  dimLevel: number;
  onClose: () => void;
}

function getInitialApiBase(): string {
  const saved = localStorage.getItem(RENDER_API_KEY);
  if (saved) return saved;
  if (
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1' &&
    !window.location.hostname.endsWith('github.io') &&
    window.location.hostname !== 'ktv.808885.xyz'
  ) {
    return window.location.origin;
  }
  return DEFAULT_RENDER_API;
}

export function CarCastModal({ song, dimLevel, onClose }: Props) {
  const [apiBase, setApiBase] = useState<string>(getInitialApiBase);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [sourceUrl, setSourceUrl] = useState('');
  const [cookiesStatus, setCookiesStatus] = useState<CookiesStatus | null>(null);
  const [uploadingCookies, setUploadingCookies] = useState(false);
  const [cookiesMsg, setCookiesMsg] = useState<string | null>(null);

  const [job, setJob] = useState<RenderJobResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [uploading, setUploading] = useState(false);

  const pollTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cookiesInputRef = useRef<HTMLInputElement | null>(null);

  const cleanBase = apiBase.trim().replace(/\/$/, '');

  useEffect(() => {
    try {
      localStorage.setItem(RENDER_API_KEY, apiBase);
    } catch {
      // ignore
    }
  }, [apiBase]);

  useEffect(() => {
    if (!cleanBase) return;
    let cancelled = false;
    fetch(`${cleanBase}/api/cookies/status`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.configured === 'boolean') {
          setCookiesStatus(data as CookiesStatus);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [cleanBase]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current);
    };
  }, []);

  async function pollStatus(jobId: string) {
    try {
      const res = await fetch(`${cleanBase}/api/render/status/${encodeURIComponent(jobId)}`);
      const data = (await res.json()) as RenderJobResponse;
      setJob(data);
      if (data.status === 'ready' || data.status === 'error') {
        setLoading(false);
        if (data.status === 'error') {
          setError(data.error || '合成失败');
        }
        return;
      }
      pollTimerRef.current = window.setTimeout(() => {
        void pollStatus(jobId);
      }, 2500);
    } catch {
      setLoading(false);
      setError('轮询合成进度时连接中断，请检查合成服务器是否在线');
    }
  }

  async function handleStartRender(force = false) {
    if (!cleanBase) {
      setError('请先填写你的合成服务器地址（如 https://ktv-api.808885.xyz）');
      setShowServerConfig(true);
      return;
    }
    if (song.lines.length === 0) {
      setError('这首歌还没有歌词，无法烧录字幕');
      return;
    }

    if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current);
    setLoading(true);
    setError(null);

    try {
      const payload = {
        videoId: song.videoId,
        sourceUrl: sourceUrl.trim() || undefined,
        title: song.title,
        artist: song.artist,
        offsetSec: song.offsetSec,
        dimLevel,
        force,
        lines: song.lines.map((l) => ({
          time: l.time,
          jp: l.jp,
          romaji: l.romaji,
          zh: l.zh,
          highlightTerms: l.wordIds
            .flatMap((id) => {
              const w = VOCAB_MAP[id];
              return w ? [w.jp, ...(w.aliases ?? [])] : [];
            })
            .filter(Boolean),
        })),
      };

      const res = await fetch(`${cleanBase}/api/render`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as RenderJobResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `服务器返回 ${res.status}`);
      }

      setJob(data);
      if (data.status === 'ready') {
        setLoading(false);
      } else if (data.status === 'error') {
        setLoading(false);
        setError(data.error || '合成失败');
      } else {
        pollTimerRef.current = window.setTimeout(() => {
          void pollStatus(data.jobId);
        }, 2000);
      }
    } catch (err) {
      setLoading(false);
      setError(
        err instanceof Error
          ? `连接合成服务失败：${err.message}`
          : '连接合成服务失败'
      );
    }
  }

  async function handleUploadCookies(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCookies(true);
    setCookiesMsg(null);
    setError(null);
    try {
      const text = await file.text();
      const res = await fetch(`${cleanBase}/api/cookies`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        body: text,
      });
      const data = (await res.json()) as { ok?: boolean; sizeBytes?: number; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || '上传 cookies.txt 失败');
      }
      setCookiesStatus({
        configured: true,
        sizeBytes: data.sizeBytes,
        updatedAt: Date.now(),
      });
      setCookiesMsg('YouTube cookies.txt 上传成功！现在可直接点「一键合成」拉取 YouTube 视频');
    } catch (err) {
      setError(err instanceof Error ? err.message : '上传 cookies.txt 失败');
    } finally {
      setUploadingCookies(false);
      e.target.value = '';
    }
  }

  async function handleUploadSource(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const isAudio =
        file.type.startsWith('audio/') || /\.(mp3|m4a|wav|flac|aac|ogg)$/i.test(file.name);
      const upRes = await fetch(
        `${cleanBase}/api/render/upload-raw?videoId=${encodeURIComponent(
          song.videoId
        )}&kind=${isAudio ? 'audio' : 'video'}`,
        {
          method: 'POST',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: file,
        }
      );
      const upData = (await upRes.json()) as { ok?: boolean; error?: string };
      if (!upRes.ok || !upData.ok) {
        throw new Error(upData.error || '上传失败');
      }
      setSourceUrl('');
      setUploading(false);
      await handleStartRender(true);
    } catch (err) {
      setUploading(false);
      setError(err instanceof Error ? `上传源视频失败：${err.message}` : '上传源视频失败');
    } finally {
      e.target.value = '';
    }
  }

  async function handleCopyUrl() {
    if (!job?.mediaUrl) return;
    try {
      await navigator.clipboard.writeText(job.mediaUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  }

  const sizeMb = job?.fileSizeBytes ? (job.fileSizeBytes / 1024 / 1024).toFixed(1) : null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <Cast size={20} />
            <h2>车载 DLNA 投屏视频（真 KTV MP4）</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <div className="cast-intro">
            <p>
              把 <strong>《{song.title}》</strong> 的 MV + 拆拍罗马音 + 高亮词 + 中文译文
              <strong>合成为 720p H.264 车载 MP4</strong>（当前歌词偏移：
              <code>{song.offsetSec >= 0 ? `+${song.offsetSec}` : song.offsetSec}s</code>），
              合成后可直接像 B 站一样通过 DLNA 投屏到车机，上车不用开梯子。
            </p>
            <button
              type="button"
              className="text-link-btn"
              onClick={() => setShowServerConfig((v) => !v)}
            >
              <Server size={14} style={{ verticalAlign: '-2px', marginRight: 4 }} />
              {showServerConfig ? '隐藏服务器地址设置' : `合成服务器：${cleanBase}`}
            </button>
          </div>

          {showServerConfig && (
            <div className="field-group">
              <label>Oracle ARM 合成服务器地址（例如 https://ktv-api.808885.xyz）</label>
              <input
                type="url"
                value={apiBase}
                onChange={(e) => setApiBase(e.target.value)}
                placeholder="https://ktv-api.808885.xyz"
              />
            </div>
          )}

          {/* Optional Bilibili Video Source Input */}
          <div className="cast-source-box">
            <label className="cast-source-label">
              <Link2 size={15} />
              <span>视频源（可选：贴 B 站链接免 YouTube 限制；留空默认拉当前 YouTube MV）</span>
            </label>
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="例如 https://www.bilibili.com/video/BV...（留空则拉当前 YouTube）"
            />
          </div>

          {/* YouTube Cookies Status & 1-Click Upload */}
          <div className="cookies-bar">
            <div className="cookies-info">
              <KeyRound size={16} />
              <div>
                <div className="cookies-title">
                  YouTube 登录凭证（cookies.txt）：
                  {cookiesStatus?.configured ? (
                    <span className="cookies-badge ok">已就绪</span>
                  ) : (
                    <span className="cookies-badge warn">未配置</span>
                  )}
                </div>
                <div className="cookies-hint">
                  Chrome 装 <code>Get cookies.txt LOCALLY</code> 插件，在 youtube.com 导出一次上传，之后所有 YouTube 视频全自动拉取
                </div>
              </div>
            </div>
            <input
              ref={cookiesInputRef}
              type="file"
              accept=".txt,text/plain"
              style={{ display: 'none' }}
              onChange={handleUploadCookies}
            />
            <button
              type="button"
              className="ghost-btn"
              disabled={uploadingCookies}
              onClick={() => cookiesInputRef.current?.click()}
            >
              {uploadingCookies ? <Loader2 size={15} className="spin" /> : <Upload size={15} />}
              <span>{cookiesStatus?.configured ? '更新 cookies.txt' : '上传 cookies.txt'}</span>
            </button>
          </div>

          {cookiesMsg && <div className="success-banner">{cookiesMsg}</div>}

          <div className="cast-action-row">
            <button
              type="button"
              className="primary-btn"
              disabled={loading || uploading}
              onClick={() => handleStartRender(false)}
            >
              {loading ? <Loader2 size={18} className="spin" /> : <Film size={18} />}
              <span>
                {loading
                  ? job?.progressText || '正在云端合成车载 KTV 视频...'
                  : sourceUrl.trim()
                  ? '从该链接一键合成车载 MP4'
                  : job?.status === 'ready'
                  ? '检查 / 读取车载 MP4'
                  : '一键合成车载 KTV 视频 (MP4)'}
              </span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="video/*,audio/*,.mp4,.mp3,.m4a"
              style={{ display: 'none' }}
              onChange={handleUploadSource}
            />
            <button
              type="button"
              className="ghost-btn"
              disabled={loading || uploading}
              onClick={() => fileInputRef.current?.click()}
              title="直接上传本地 MP4/MP3 烧录拆拍罗马音"
            >
              {uploading ? <Loader2 size={16} className="spin" /> : <Upload size={16} />}
              <span>{uploading ? '上传中...' : '上传本地 MV/MP3 烧录'}</span>
            </button>

            {job?.status === 'ready' && (
              <button
                type="button"
                className="ghost-btn"
                disabled={loading || uploading}
                onClick={() => handleStartRender(true)}
                title="调整过歌词偏移后可强制重新压制"
              >
                <RefreshCw size={16} />
                <span>重新合成</span>
              </button>
            )}
          </div>

          {error && <div className="error-banner">{error}</div>}

          {job?.status === 'ready' && job.mediaUrl && (
            <div className="cast-ready-box">
              <div className="cast-ready-meta">
                <span>已生成车载兼容 H.264 MP4{sizeMb ? ` · ${sizeMb} MB` : ''}</span>
                <span className="cast-badge-ok">DLNA / AirPlay 就绪</span>
              </div>

              <video
                className="cast-video-player"
                src={job.mediaUrl}
                controls
                playsInline
                preload="metadata"
              />

              <div className="cast-share-row">
                <button type="button" className="primary-btn" onClick={handleCopyUrl}>
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                  <span>{copied ? '已复制 MP4 直链' : '复制视频直链（给 DLNA 投屏用）'}</span>
                </button>
                <a
                  className="ghost-btn"
                  href={job.mediaUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ textDecoration: 'none' }}
                >
                  <ExternalLink size={16} />
                  <span>打开 / 保存视频</span>
                </a>
              </div>
            </div>
          )}

          <div className="cast-guide">
            <h3>上车像 B 站一样 DLNA 投屏 3 步法</h3>
            <ol>
              <li>
                <strong>连车机 Wi-Fi</strong>：iPhone 连上车机热点（或车机连 iPhone 热点，保持同局域网）。
              </li>
              <li>
                <strong>打开投屏神器</strong>：在 App Store 下免费工具 <strong>Web Video Caster</strong>，在内置浏览器打开 <code>ktv.808885.xyz</code> 点进本页，或把上面复制的 MP4 直链贴进去。
              </li>
              <li>
                <strong>点右上角 TV 图标选车机</strong>：和 B 站投屏完全一样，车机硬件直接播这条烧好拆拍罗马音的 KTV 视频，而且<strong>上车不用开梯子</strong>！
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
