import { Fragment } from 'react';
import { Play, Sparkles, Volume2 } from 'lucide-react';
import { VOCAB_MAP } from '../data/vocabBank';
import { getVocabLevel } from '../hooks/useStorage';
import type { LyricLine, Song, VocabProgressMap, WordEntry } from '../types';

interface Props {
  song: Song;
  effectiveTime: number;
  activeIndex: number;
  isPlaying: boolean;
  hasStarted: boolean;
  carLockMode: boolean;
  vocabProgress: VocabProgressMap;
  selectedWord: WordEntry | null;
  recentToast: { word: WordEntry; count: number } | null;
  onStartPlay: () => void;
  onSelectWord: (word: WordEntry | null) => void;
  onSpeakWord: (word: WordEntry) => void;
}

function renderHighlightedJp(
  jp: string,
  wordIds: string[],
  onSelectWord: (word: WordEntry) => void
) {
  if (wordIds.length === 0) return jp;

  // Build non-overlapping highlights for matched dictionary terms
  const matches: Array<{ start: number; end: number; word: WordEntry }> = [];
  for (const id of wordIds) {
    const word = VOCAB_MAP[id];
    if (!word) continue;
    const terms = [word.jp, ...(word.aliases ?? [])].sort((a, b) => b.length - a.length);
    for (const term of terms) {
      const idx = jp.indexOf(term);
      if (idx >= 0) {
        const end = idx + term.length;
        const overlaps = matches.some((m) => idx < m.end && end > m.start);
        if (!overlaps) {
          matches.push({ start: idx, end, word });
        }
        break;
      }
    }
  }

  if (matches.length === 0) return jp;
  matches.sort((a, b) => a.start - b.start);

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  for (const m of matches) {
    if (m.start > cursor) {
      nodes.push(<Fragment key={`t-${cursor}`}>{jp.slice(cursor, m.start)}</Fragment>);
    }
    nodes.push(
      <button
        key={`w-${m.start}-${m.word.id}`}
        type="button"
        className="jp-vocab-token"
        onClick={(e) => {
          e.stopPropagation();
          onSelectWord(m.word);
        }}
      >
        {jp.slice(m.start, m.end)}
      </button>
    );
    cursor = m.end;
  }
  if (cursor < jp.length) {
    nodes.push(<Fragment key={`t-end`}>{jp.slice(cursor)}</Fragment>);
  }
  return nodes;
}

export function KtvLyricsOverlay({
  song,
  effectiveTime,
  activeIndex,
  isPlaying,
  hasStarted,
  carLockMode,
  vocabProgress,
  selectedWord,
  recentToast,
  onStartPlay,
  onSelectWord,
  onSpeakWord,
}: Props) {
  const lines = song.lines;
  const activeLine: LyricLine | undefined = activeIndex >= 0 ? lines[activeIndex] : undefined;
  const nextLine: LyricLine | undefined =
    activeIndex + 1 < lines.length ? lines[activeIndex + 1] : undefined;

  const isBeforeFirstLine = activeIndex === -1 && lines.length > 0;
  const secondsUntilNext =
    nextLine !== undefined ? Math.max(0, nextLine.time - effectiveTime) : null;
  const isInterlude =
    !isBeforeFirstLine &&
    activeLine !== undefined &&
    nextLine !== undefined &&
    nextLine.time - activeLine.time > 10 &&
    effectiveTime - activeLine.time > 5.5 &&
    secondsUntilNext !== null &&
    secondsUntilNext > 0.5;

  const songUniqueWordIds = Array.from(new Set(lines.flatMap((l) => l.wordIds)));
  const previewWords = songUniqueWordIds
    .slice(0, 4)
    .map((id) => VOCAB_MAP[id])
    .filter(Boolean);

  return (
    <div className={`ktv-stage ${carLockMode ? 'car-lock' : ''}`}>
      {/* Unobtrusive live vocab encounter toast */}
      {recentToast && (
        <button
          type="button"
          className="vocab-toast"
          onClick={(e) => {
            e.stopPropagation();
            onSelectWord(recentToast.word);
          }}
        >
          <Sparkles size={15} />
          <span className="vocab-toast-jp">{recentToast.word.jp}</span>
          <span className="vocab-toast-roma">{recentToast.word.romaji}</span>
          <span className="vocab-toast-zh">{recentToast.word.meaning}</span>
          <span className="vocab-toast-count">×{recentToast.count}</span>
        </button>
      )}

      {/* Pre-play hero start prompt */}
      {!hasStarted && !isPlaying && (
        <div className="start-hero" onClick={(e) => e.stopPropagation()}>
          <div className="start-song-meta">
            <span className="pill-badge">夜行车载 KTV · 零基础拆拍罗马音</span>
            <h1>{song.title}</h1>
            <p>{song.artist}</p>
          </div>

          <button type="button" className="start-play-btn" onClick={onStartPlay}>
            <Play size={26} fill="currentColor" />
            <span>点击开唱（播 MV + 拆拍歌词）</span>
          </button>

          <p className="start-hint">
            iPhone 无线投屏建议横屏观看 · 若画面未自动启动，可直接轻点背景视频
          </p>

          {previewWords.length > 0 && (
            <div className="start-vocab-preview">
              <span className="preview-label">本曲抢先混脸熟：</span>
              <div className="preview-chips">
                {previewWords.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className="preview-chip"
                    onClick={() => onSelectWord(w)}
                  >
                    <strong>{w.jp}</strong>
                    <span>{w.romaji}</span>
                    <em>{w.meaning}</em>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Active lyrics display */}
      {(hasStarted || isPlaying) && (
        <div className="lyrics-core">
          {lines.length === 0 ? (
            <div className="empty-lyrics-notice">
              <p>这首歌还没有时间轴歌词</p>
              <span>点击右上角「加歌 / 歌词」粘贴日文歌词，自动生成拆拍罗马音</span>
            </div>
          ) : isBeforeFirstLine ? (
            <div className="intro-block">
              <div className="countdown-pill">
                前奏进行中 ·{' '}
                {secondsUntilNext !== null && secondsUntilNext <= 5
                  ? `准备入唱 ${Math.ceil(secondsUntilNext)}...`
                  : `还有 ${Math.max(1, Math.ceil(lines[0].time - effectiveTime))} 秒入唱`}
              </div>
              <div className="next-line-preview prominent">
                <span className="next-tag">第一句预告</span>
                <div className="romaji-next">{lines[0].romaji}</div>
                <div className="jp-next">{lines[0].jp}</div>
              </div>
            </div>
          ) : isInterlude && nextLine ? (
            <div className="intro-block">
              <div className="countdown-pill">
                间奏中 ·{' '}
                {secondsUntilNext !== null && secondsUntilNext <= 5
                  ? `准备接唱 ${Math.ceil(secondsUntilNext)}...`
                  : `距离下句还有 ${Math.ceil(secondsUntilNext ?? 0)} 秒`}
              </div>
              <div className="next-line-preview prominent">
                <span className="next-tag">下一句预告</span>
                <div className="romaji-next">{nextLine.romaji}</div>
                <div className="jp-next">{nextLine.jp}</div>
              </div>
            </div>
          ) : (
            activeLine && (
              <div className="active-lyric-block">
                <div className="romaji-hero">{activeLine.romaji}</div>
                <div className="jp-sub">
                  {renderHighlightedJp(activeLine.jp, activeLine.wordIds, (w) =>
                    onSelectWord(w)
                  )}
                </div>
                {activeLine.zh && <div className="zh-sub">{activeLine.zh}</div>}

                {/* Matched vocab quick chips for current line */}
                {!carLockMode && activeLine.wordIds.length > 0 && (
                  <div className="line-vocab-strip">
                    {activeLine.wordIds.slice(0, 3).map((id) => {
                      const w = VOCAB_MAP[id];
                      if (!w) return null;
                      const stat = vocabProgress[id];
                      const count = stat?.count ?? 0;
                      const { label, tier } = getVocabLevel(count);
                      return (
                        <button
                          key={id}
                          type="button"
                          className={`inline-vocab-pill tier-${tier}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectWord(w);
                          }}
                        >
                          <strong>{w.jp}</strong>
                          <span>{w.meaning}</span>
                          <small>
                            {label} · {count}次
                          </small>
                        </button>
                      );
                    })}
                  </div>
                )}

                {nextLine && (
                  <div className="next-line-preview">
                    <span className="next-tag">NEXT</span>
                    <span className="romaji-next">{nextLine.romaji}</span>
                  </div>
                )}
              </div>
            )
          )}
        </div>
      )}

      {/* Quick Word Card Popup */}
      {selectedWord && (
        <div
          className="word-card-pop"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="word-card-header">
            <div>
              <span className="word-card-jp">{selectedWord.jp}</span>
              <span className="word-card-kana">{selectedWord.reading}</span>
            </div>
            <button
              type="button"
              className="word-speak-btn"
              onClick={() => onSpeakWord(selectedWord)}
              title="听日语发音"
            >
              <Volume2 size={18} />
              <span>听读音</span>
            </button>
          </div>
          <div className="word-card-roma">{selectedWord.romaji}</div>
          <div className="word-card-zh">{selectedWord.meaning}</div>
          <div className="word-card-footer">
            {(() => {
              const count = vocabProgress[selectedWord.id]?.count ?? 0;
              const { label, tier } = getVocabLevel(count);
              return (
                <span className={`level-badge tier-${tier}`}>
                  {label} · 已听歌遇见 {count} 次
                </span>
              );
            })()}
            <button
              type="button"
              className="word-close-btn"
              onClick={() => onSelectWord(null)}
            >
              关闭
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
