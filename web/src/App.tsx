import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Car,
  Cast,
  Gauge,
  ListMusic,
  Moon,
  Pause,
  Play,
  Plus,
  Repeat1,
  RotateCcw,
  Sun,
  Unlock,
} from 'lucide-react';
import { VOCAB_BANK, VOCAB_MAP } from './data/vocabBank';
import { useSongLibrary, useVocabProgress } from './hooks/useStorage';
import { YouTubeBackground, type YouTubePlayerHandle } from './components/YouTubeBackground';
import { KtvLyricsOverlay } from './components/KtvLyricsOverlay';
import { AddSongModal } from './components/AddSongModal';
import { VocabDexModal } from './components/VocabDexModal';
import { SongDrawer } from './components/SongDrawer';
import { CarCastModal } from './components/CarCastModal';
import type { WordEntry } from './types';

const DIM_MODES = [
  { label: '氛围', value: 0.42 },
  { label: '标准', value: 0.68 },
  { label: '护眼', value: 0.88 },
];

const SPEED_OPTIONS = [1, 0.85, 0.75];

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const {
    songs,
    activeSong,
    setActiveSongId,
    upsertSong,
    updateSongOffset,
    resetSongOffset,
    removeSong,
  } = useSongLibrary();

  const { progress: vocabProgress, recordEncounter } = useVocabProgress();

  const playerRef = useRef<YouTubePlayerHandle | null>(null);
  const [rawTime, setRawTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);

  const [speedIdx, setSpeedIdx] = useState(0);
  const [dimIdx, setDimIdx] = useState(1); // default 标准 0.68
  const [loopSingleLine, setLoopSingleLine] = useState(false);
  const [carLockMode, setCarLockMode] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);

  const [showAddModal, setShowAddModal] = useState(false);
  const [showDexModal, setShowDexModal] = useState(false);
  const [showDrawer, setShowDrawer] = useState(false);
  const [showCastModal, setShowCastModal] = useState(false);
  const [selectedWord, setSelectedWord] = useState<WordEntry | null>(null);
  const [recentToast, setRecentToast] = useState<{ word: WordEntry; count: number } | null>(null);

  const hudTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const countedLineKeyRef = useRef<string | null>(null);

  const currentSpeed = SPEED_OPTIONS[speedIdx];
  const currentDim = DIM_MODES[dimIdx];

  // Adjusted lyrics timeline: positive offset delays lyrics (shows later), negative shows earlier
  const effectiveTime = rawTime - activeSong.offsetSec;

  const activeIndex = useMemo(() => {
    const lines = activeSong.lines;
    if (lines.length === 0) return -1;
    let found = -1;
    for (let i = 0; i < lines.length; i++) {
      if (effectiveTime >= lines[i].time - 0.15) {
        found = i;
      } else {
        break;
      }
    }
    return found;
  }, [activeSong.lines, effectiveTime]);

  const unlockedCount = useMemo(
    () => VOCAB_BANK.filter((w) => (vocabProgress[w.id]?.count ?? 0) > 0).length,
    [vocabProgress]
  );

  // Reset per-song playback UI state when switching songs
  useEffect(() => {
    setRawTime(0);
    setDuration(0);
    setIsPlaying(false);
    setHasStarted(false);
    setLoopSingleLine(false);
    setPlayerError(null);
    countedLineKeyRef.current = null;
  }, [activeSong.id]);

  // Auto-hide HUD after 5.5s when playing in car mode
  const wakeHud = useCallback(() => {
    setHudVisible(true);
    if (hudTimerRef.current !== null) window.clearTimeout(hudTimerRef.current);
    if (isPlaying && !showAddModal && !showDexModal && !showDrawer) {
      hudTimerRef.current = window.setTimeout(() => {
        if (carLockMode) {
          setHudVisible(false);
        }
      }, 4500);
    }
  }, [isPlaying, carLockMode, showAddModal, showDexModal, showDrawer]);

  useEffect(() => {
    wakeHud();
    return () => {
      if (hudTimerRef.current !== null) window.clearTimeout(hudTimerRef.current);
    };
  }, [wakeHud]);

  // Single-line loop enforcement
  useEffect(() => {
    if (!loopSingleLine || !isPlaying || activeIndex < 0) return;
    const lines = activeSong.lines;
    const current = lines[activeIndex];
    const next = lines[activeIndex + 1];
    const loopEnd = next ? next.time - 0.12 : current.time + 6;
    if (effectiveTime >= loopEnd) {
      playerRef.current?.seekTo(Math.max(0, current.time + activeSong.offsetSec));
    }
  }, [loopSingleLine, isPlaying, activeIndex, activeSong.lines, activeSong.offsetSec, effectiveTime]);

  // Live Word Encyclopedia encounter tracking whenever a new line becomes active during playback
  useEffect(() => {
    if (!isPlaying || activeIndex < 0) return;
    const line = activeSong.lines[activeIndex];
    if (!line || line.wordIds.length === 0) return;
    const key = `${activeSong.id}:${activeIndex}`;
    if (countedLineKeyRef.current === key) return;
    countedLineKeyRef.current = key;

    recordEncounter(line.wordIds, activeSong.id);

    // Pick one word from this line to display a brief subtle toast
    const featuredId = line.wordIds[0];
    const word = VOCAB_MAP[featuredId];
    if (word) {
      const nextCount = (vocabProgress[featuredId]?.count ?? 0) + 1;
      setRecentToast({ word, count: nextCount });
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setRecentToast(null);
      }, 3200);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, isPlaying, activeSong.id]);

  const handleTimeUpdate = useCallback((t: number, d: number) => {
    setRawTime(t);
    if (d > 0) setDuration(d);
  }, []);

  const handlePlayStateChange = useCallback((playing: boolean, started: boolean) => {
    setIsPlaying(playing);
    setHasStarted(started);
    if (playing) setPlayerError(null);
  }, []);

  const handlePlayerError = useCallback((code: number) => {
    if (code === 101 || code === 150) {
      setPlayerError('该 YouTube 视频不允许网页嵌入，请换另一个 MV / Live 链接');
    } else {
      setPlayerError(`视频加载受限（代码 ${code}），请确认梯子已开启或更换链接`);
    }
  }, []);

  const handleStartOrTogglePlay = () => {
    playerRef.current?.togglePlay();
  };

  const handleReplayLine = () => {
    if (activeSong.lines.length === 0) {
      playerRef.current?.seekTo(0);
      return;
    }
    const targetIdx = activeIndex >= 0 ? activeIndex : 0;
    const targetTime = Math.max(0, activeSong.lines[targetIdx].time + activeSong.offsetSec - 0.25);
    playerRef.current?.seekTo(targetTime);
    playerRef.current?.play();
  };

  const handleCycleSpeed = () => {
    const nextIdx = (speedIdx + 1) % SPEED_OPTIONS.length;
    setSpeedIdx(nextIdx);
    playerRef.current?.setPlaybackRate(SPEED_OPTIONS[nextIdx]);
  };

  const handleCycleDim = () => {
    setDimIdx((idx) => (idx + 1) % DIM_MODES.length);
  };

  const handleJumpToLine = (idx: number) => {
    const line = activeSong.lines[idx];
    if (!line) return;
    const seekSec = Math.max(0, line.time + activeSong.offsetSec - 0.2);
    playerRef.current?.seekTo(seekSec);
    playerRef.current?.play();
  };

  const handleSpeakWord = (word: WordEntry) => {
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(word.reading || word.jp);
      utter.lang = 'ja-JP';
      utter.rate = 0.85;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech errors
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (rawTime / duration) * 100) : 0;

  return (
    <div
      className={`app-shell ${carLockMode ? 'mode-car-lock' : ''}`}
      onClick={() => {
        wakeHud();
        if (selectedWord) setSelectedWord(null);
      }}
    >
      {/* Full-bleed YouTube MV Background */}
      <YouTubeBackground
        ref={playerRef}
        videoId={activeSong.videoId}
        dimLevel={currentDim.value}
        allowDirectTouch={!hasStarted && !isPlaying}
        onTimeUpdate={handleTimeUpdate}
        onPlayStateChange={handlePlayStateChange}
        onError={handlePlayerError}
      />

      {/* Top HUD Bar */}
      <header
        className={`top-hud ${hudVisible ? 'visible' : 'hidden'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="song-pill"
          onClick={() => setShowDrawer(true)}
          title="切换歌曲或跳转歌词"
        >
          <ListMusic size={17} />
          <div className="song-pill-text">
            <strong>{activeSong.title}</strong>
            <span>{activeSong.artist}</span>
          </div>
        </button>

        <div className="top-actions">
          <button
            type="button"
            className="hud-chip accent"
            onClick={() => setShowAddModal(true)}
          >
            <Plus size={16} />
            <span>贴链接加歌</span>
          </button>

          <button
            type="button"
            className="hud-chip cast-chip"
            onClick={() => setShowCastModal(true)}
            title="生成车载 DLNA 投屏 KTV 视频"
          >
            <Cast size={16} />
            <span>车载投屏</span>
          </button>

          <button
            type="button"
            className="hud-chip"
            onClick={() => setShowDexModal(true)}
          >
            <BookOpen size={16} />
            <span>
              图鉴 {unlockedCount}/{VOCAB_BANK.length}
            </span>
          </button>

          <button
            type="button"
            className={`hud-chip ${carLockMode ? 'active' : ''}`}
            onClick={() => setCarLockMode((v) => !v)}
            title="车载大字极简模式"
          >
            {carLockMode ? <Unlock size={16} /> : <Car size={16} />}
            <span className="hide-xs">{carLockMode ? '退出车载' : '车载大字'}</span>
          </button>
        </div>
      </header>

      {playerError && (
        <div className="floating-error" onClick={(e) => e.stopPropagation()}>
          {playerError}
        </div>
      )}

      {/* Center-Stage KTV Lyrics Overlay */}
      <KtvLyricsOverlay
        song={activeSong}
        effectiveTime={effectiveTime}
        activeIndex={activeIndex}
        isPlaying={isPlaying}
        hasStarted={hasStarted}
        carLockMode={carLockMode}
        vocabProgress={vocabProgress}
        selectedWord={selectedWord}
        recentToast={recentToast}
        onStartPlay={handleStartOrTogglePlay}
        onSelectWord={setSelectedWord}
        onSpeakWord={handleSpeakWord}
      />

      {/* Bottom Car-Friendly Control Dock */}
      <footer
        className={`bottom-dock ${hudVisible ? 'visible' : 'hidden'}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Scrubbable Progress Bar */}
        <div
          className="progress-track"
          onClick={(e) => {
            if (duration <= 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            playerRef.current?.seekTo(ratio * duration);
          }}
        >
          <div className="progress-fill" style={{ width: `${progressPct}%` }} />
          <div className="progress-times">
            <span>{formatClock(rawTime)}</span>
            <span>{formatClock(duration)}</span>
          </div>
        </div>

        <div className="dock-controls">
          <div className="dock-left">
            <button
              type="button"
              className="dock-btn"
              onClick={handleReplayLine}
              title="重唱当前这句"
            >
              <RotateCcw size={18} />
              <span>重唱本句</span>
            </button>

            <button
              type="button"
              className={`dock-btn ${loopSingleLine ? 'active' : ''}`}
              onClick={() => setLoopSingleLine((v) => !v)}
              title="单句循环练唱"
            >
              <Repeat1 size={18} />
              <span>{loopSingleLine ? '单句循环中' : '单句循环'}</span>
            </button>
          </div>

          <button
            type="button"
            className="dock-play-btn"
            onClick={handleStartOrTogglePlay}
            aria-label={isPlaying ? '暂停' : '播放'}
          >
            {isPlaying ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" />}
          </button>

          <div className="dock-right">
            <button
              type="button"
              className={`dock-btn ${currentSpeed !== 1 ? 'active' : ''}`}
              onClick={handleCycleSpeed}
              title="切换慢速跟唱"
            >
              <Gauge size={18} />
              <span>{currentSpeed.toFixed(2).replace(/\.00$/, '')}x</span>
            </button>

            <div className="offset-control" title="歌词快慢微调（按视频自动记住）">
              <button
                type="button"
                className="offset-step"
                onClick={() => updateSongOffset(activeSong.id, -0.2)}
              >
                -0.2s
              </button>
              <button
                type="button"
                className="offset-val"
                onClick={() => resetSongOffset(activeSong.id)}
                title="点此归零偏移"
              >
                {activeSong.offsetSec === 0
                  ? '同步'
                  : `${activeSong.offsetSec > 0 ? '+' : ''}${activeSong.offsetSec.toFixed(1)}s`}
              </button>
              <button
                type="button"
                className="offset-step"
                onClick={() => updateSongOffset(activeSong.id, 0.2)}
              >
                +0.2s
              </button>
            </div>

            <button
              type="button"
              className="dock-btn"
              onClick={handleCycleDim}
              title="切换 MV 背景暗度"
            >
              {dimIdx === 0 ? <Sun size={18} /> : <Moon size={18} />}
              <span>{currentDim.label}</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Modals & Drawers */}
      {showAddModal && (
        <AddSongModal
          onClose={() => setShowAddModal(false)}
          onSaveSong={(song) => upsertSong(song)}
        />
      )}

      {showDexModal && (
        <VocabDexModal
          activeSong={activeSong}
          allSongs={songs}
          progress={vocabProgress}
          onClose={() => setShowDexModal(false)}
          onSpeakWord={handleSpeakWord}
        />
      )}

      {showCastModal && (
        <CarCastModal
          song={activeSong}
          dimLevel={currentDim.value}
          onClose={() => setShowCastModal(false)}
        />
      )}

      {showDrawer && (
        <SongDrawer
          songs={songs}
          activeSong={activeSong}
          activeLineIndex={activeIndex}
          onSelectSong={(id) => setActiveSongId(id)}
          onDeleteSong={(id) => removeSong(id)}
          onJumpToLine={handleJumpToLine}
          onClose={() => setShowDrawer(false)}
        />
      )}
    </div>
  );
}
