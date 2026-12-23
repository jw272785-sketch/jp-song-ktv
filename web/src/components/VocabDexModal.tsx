import { useMemo, useState } from 'react';
import { BookOpen, Sparkles, Volume2, X } from 'lucide-react';
import { VOCAB_BANK } from '../data/vocabBank';
import { getVocabLevel } from '../hooks/useStorage';
import type { Song, VocabCategory, VocabProgressMap, WordEntry } from '../types';

interface Props {
  activeSong: Song;
  allSongs: Song[];
  progress: VocabProgressMap;
  onClose: () => void;
  onSpeakWord: (word: WordEntry) => void;
}

const CATEGORY_LABELS: Record<VocabCategory | 'all', string> = {
  all: '全部',
  city: '城市夜景',
  emotion: '情绪人际',
  time: '时间频率',
  daily: '日常名词',
  action: '高频动词',
};

export function VocabDexModal({
  activeSong,
  allSongs,
  progress,
  onClose,
  onSpeakWord,
}: Props) {
  const [tab, setTab] = useState<'unlocked' | 'song' | 'all'>('unlocked');
  const [category, setCategory] = useState<VocabCategory | 'all'>('all');

  const songWordSet = useMemo(
    () => new Set(activeSong.lines.flatMap((l) => l.wordIds)),
    [activeSong]
  );

  const songMap = useMemo(
    () => Object.fromEntries(allSongs.map((s) => [s.id, s])),
    [allSongs]
  );

  const stats = useMemo(() => {
    let unlocked = 0;
    let familiar = 0;
    let master = 0;
    let totalHits = 0;
    for (const w of VOCAB_BANK) {
      const c = progress[w.id]?.count ?? 0;
      totalHits += c;
      if (c >= 1) unlocked += 1;
      if (c >= 3 && c < 8) familiar += 1;
      if (c >= 8) master += 1;
    }
    return { unlocked, familiar, master, totalHits, total: VOCAB_BANK.length };
  }, [progress]);

  const displayedWords = useMemo(() => {
    let list = VOCAB_BANK;
    if (tab === 'unlocked') {
      list = list.filter((w) => (progress[w.id]?.count ?? 0) > 0);
    } else if (tab === 'song') {
      list = list.filter((w) => songWordSet.has(w.id));
    }
    if (category !== 'all') {
      list = list.filter((w) => w.category === category);
    }
    return [...list].sort((a, b) => (progress[b.id]?.count ?? 0) - (progress[a.id]?.count ?? 0));
  }, [tab, category, progress, songWordSet]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <BookOpen size={20} />
            <h2>歌词词典图鉴</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={20} />
          </button>
        </div>

        <div className="dex-summary">
          <div className="dex-stat">
            <strong>
              {stats.unlocked}
              <small>/{stats.total}</small>
            </strong>
            <span>已解锁词汇</span>
          </div>
          <div className="dex-stat">
            <strong>{stats.familiar}</strong>
            <span>眼熟词 (3~7次)</span>
          </div>
          <div className="dex-stat">
            <strong>{stats.master}</strong>
            <span>熟词 (8次+)</span>
          </div>
          <div className="dex-stat">
            <strong>{stats.totalHits}</strong>
            <span>累计听歌遇见</span>
          </div>
        </div>

        <div className="dex-controls">
          <div className="segmented-tabs">
            <button
              type="button"
              className={tab === 'unlocked' ? 'active' : ''}
              onClick={() => setTab('unlocked')}
            >
              已解锁 ({stats.unlocked})
            </button>
            <button
              type="button"
              className={tab === 'song' ? 'active' : ''}
              onClick={() => setTab('song')}
            >
              本曲词 ({songWordSet.size})
            </button>
            <button
              type="button"
              className={tab === 'all' ? 'active' : ''}
              onClick={() => setTab('all')}
            >
              全部图鉴 ({stats.total})
            </button>
          </div>

          <div className="category-pills">
            {(Object.keys(CATEGORY_LABELS) as Array<VocabCategory | 'all'>).map((cat) => (
              <button
                key={cat}
                type="button"
                className={`cat-pill ${category === cat ? 'active' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        <div className="modal-body">
          {displayedWords.length === 0 ? (
            <div className="empty-dex">
              <Sparkles size={28} />
              <p>播放歌曲并唱过含高频词的歌词，图鉴就会自动点亮！</p>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => setTab('song')}
              >
                先看看本曲将遇见的词
              </button>
            </div>
          ) : (
            <div className="dex-grid">
              {displayedWords.map((w) => {
                const stat = progress[w.id];
                const count = stat?.count ?? 0;
                const { label, tier } = getVocabLevel(count);
                const heardSongs = (stat?.songIds ?? [])
                  .map((sid) => songMap[sid]?.title)
                  .filter(Boolean);
                const nextGoal = count < 3 ? 3 : count < 8 ? 8 : 8;
                const pct = Math.min(100, Math.round((count / nextGoal) * 100));

                return (
                  <div key={w.id} className={`dex-card tier-${tier}`}>
                    <div className="dex-card-top">
                      <div>
                        <div className="dex-jp">{w.jp}</div>
                        <div className="dex-kana">{w.reading}</div>
                      </div>
                      <button
                        type="button"
                        className="dex-speak-btn"
                        onClick={() => onSpeakWord(w)}
                        title="听发音"
                      >
                        <Volume2 size={16} />
                      </button>
                    </div>
                    <div className="dex-roma">{w.romaji}</div>
                    <div className="dex-zh">{w.meaning}</div>

                    <div className="dex-progress-row">
                      <span className={`level-badge tier-${tier}`}>
                        {label} · {count}次
                      </span>
                      <div className="dex-bar">
                        <div className="dex-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    {heardSongs.length > 0 && (
                      <div className="dex-songs">
                        遇见过：{heardSongs.slice(0, 2).join('、')}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
