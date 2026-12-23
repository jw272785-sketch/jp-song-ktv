import { useState } from 'react';
import { Check, Link2, Loader2, Search, Sparkles, X } from 'lucide-react';
import type { LrcCandidate, LyricLine, ResolveYoutubeResponse, Song } from '../types';
import { parseLyricsHybrid, resolveYoutubeSong } from '../utils/clientLyricsResolver';

interface Props {
  onClose: () => void;
  onSaveSong: (song: Song) => void;
}

export function AddSongModal({ onClose, onSaveSong }: Props) {
  const [urlInput, setUrlInput] = useState('');
  const [customQuery, setCustomQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [resolved, setResolved] = useState<ResolveYoutubeResponse | null>(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [candidates, setCandidates] = useState<LrcCandidate[]>([]);
  const [selectedCandidateId, setSelectedCandidateId] = useState<number | null>(null);

  const [showManual, setShowManual] = useState(false);
  const [manualLyrics, setManualLyrics] = useState('');
  const [manualZh, setManualZh] = useState('');

  async function handleResolve(overrideQuery?: string) {
    if (!urlInput.trim()) {
      setError('请先粘贴一个 YouTube 视频链接');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const typed = await resolveYoutubeSong(
        urlInput.trim(),
        overrideQuery ?? (customQuery.trim() || undefined)
      );
      setResolved(typed);
      setTitle(typed.title);
      setArtist(typed.artist);
      setLines(typed.lines);
      setCandidates(typed.candidates);
      setSelectedCandidateId(typed.matchedTrack?.id ?? null);
      if (typed.lines.length === 0) {
        setShowManual(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '网络请求失败');
    } finally {
      setLoading(false);
    }
  }

  async function handlePickCandidate(candidate: LrcCandidate) {
    const raw = candidate.syncedLyrics || candidate.plainLyrics || '';
    if (!raw) return;
    setLoading(true);
    setError(null);
    try {
      const parsed = await parseLyricsHybrid(raw, manualZh || undefined);
      setLines(parsed);
      setSelectedCandidateId(candidate.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : '歌词转换失败');
    } finally {
      setLoading(false);
    }
  }

  async function handleParseManual() {
    if (!manualLyrics.trim()) {
      setError('请粘贴日文歌词（支持带 [00:12.34] 时间轴 LRC 或纯文本）');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const parsed = await parseLyricsHybrid(manualLyrics, manualZh.trim() || undefined);
      setLines(parsed);
      setShowManual(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '解析歌词失败');
    } finally {
      setLoading(false);
    }
  }

  function handleConfirmSave() {
    if (!resolved) return;
    const song: Song = {
      id: `yt:${resolved.videoId}`,
      videoId: resolved.videoId,
      title: title.trim() || resolved.title,
      artist: artist.trim() || resolved.artist,
      thumbnail: resolved.thumbnail,
      offsetSec: 0,
      lines,
      source: showManual ? 'manual' : lines.length > 0 ? 'lrclib' : 'manual',
      addedAt: Date.now(),
    };
    onSaveSong(song);
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <Link2 size={20} />
            <h2>贴 YouTube 链接一键加歌</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <div className="field-group">
            <label>YouTube 链接或视频 ID</label>
            <div className="input-row">
              <input
                type="url"
                placeholder="https://www.youtube.com/watch?v=..."
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleResolve();
                }}
              />
              <button
                type="button"
                className="primary-btn"
                disabled={loading}
                onClick={() => handleResolve()}
              >
                {loading ? <Loader2 size={18} className="spin" /> : <Sparkles size={18} />}
                <span>自动找歌词</span>
              </button>
            </div>
          </div>

          {error && <div className="error-banner">{error}</div>}

          {resolved && (
            <div className="resolved-card">
              <div className="resolved-meta">
                {resolved.thumbnail && (
                  <img src={resolved.thumbnail} alt={title} className="resolved-thumb" />
                )}
                <div className="resolved-fields">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="歌曲名"
                  />
                  <input
                    type="text"
                    value={artist}
                    onChange={(e) => setArtist(e.target.value)}
                    placeholder="歌手"
                  />
                </div>
              </div>

              {/* Search override when YouTube title is noisy */}
              <div className="re-search-row">
                <input
                  type="text"
                  placeholder="歌词不对？输入准确日文歌名重搜（如 Lemon 米津玄師）"
                  value={customQuery}
                  onChange={(e) => setCustomQuery(e.target.value)}
                />
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={loading}
                  onClick={() => handleResolve(customQuery)}
                >
                  <Search size={16} />
                  <span>重搜歌词</span>
                </button>
              </div>

              {/* LRCLIB candidates */}
              {candidates.length > 0 && (
                <div className="candidates-box">
                  <div className="section-mini-title">
                    自动匹配到 {candidates.length} 个歌词版本（点选可切换）：
                  </div>
                  <div className="candidates-list">
                    {candidates.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`candidate-chip ${
                          selectedCandidateId === c.id ? 'active' : ''
                        }`}
                        onClick={() => handlePickCandidate(c)}
                      >
                        <span className="cand-name">
                          {c.trackName} — {c.artistName}
                        </span>
                        <span className="cand-tag">
                          {c.hasSynced ? '时间轴' : '纯文本'} ·{' '}
                          {c.duration ? `${Math.floor(c.duration / 60)}:${String(Math.round(c.duration % 60)).padStart(2, '0')}` : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Preview parsed lines */}
              {lines.length > 0 && (
                <div className="lyrics-preview-box">
                  <div className="section-mini-title">
                    已生成 {lines.length} 句拆拍罗马音歌词（预览前 4 句）：
                  </div>
                  <div className="preview-lines">
                    {lines.slice(0, 4).map((l, idx) => (
                      <div key={idx} className="preview-line-item">
                        <div className="p-roma">{l.romaji}</div>
                        <div className="p-jp">{l.jp}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Toggle manual paste */}
              <button
                type="button"
                className="text-link-btn"
                onClick={() => setShowManual((v) => !v)}
              >
                {showManual ? '收起手动粘贴歌词' : '没找到合适歌词 / 想补中文翻译？点这里手动粘贴'}
              </button>

              {showManual && (
                <div className="manual-box">
                  <textarea
                    rows={5}
                    placeholder="粘贴带时间轴 LRC（如 [00:28.22] 報酬は入社後並行線で）或纯日文歌词..."
                    value={manualLyrics}
                    onChange={(e) => setManualLyrics(e.target.value)}
                  />
                  <textarea
                    rows={3}
                    placeholder="（可选）按行粘贴对应中文翻译..."
                    value={manualZh}
                    onChange={(e) => setManualZh(e.target.value)}
                  />
                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={loading}
                    onClick={handleParseManual}
                  >
                    <Sparkles size={16} />
                    <span>生成拆拍罗马音</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {resolved && (
          <div className="modal-footer">
            <button type="button" className="primary-btn full" onClick={handleConfirmSave}>
              <Check size={18} />
              <span>加入歌单并立即开唱（{lines.length} 句歌词）</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
