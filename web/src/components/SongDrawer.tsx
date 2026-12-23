import { useState } from 'react';
import { ListMusic, Music2, Trash2, X } from 'lucide-react';
import type { Song } from '../types';

interface Props {
  songs: Song[];
  activeSong: Song;
  activeLineIndex: number;
  onSelectSong: (songId: string) => void;
  onDeleteSong: (songId: string) => void;
  onJumpToLine: (lineIndex: number) => void;
  onClose: () => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function SongDrawer({
  songs,
  activeSong,
  activeLineIndex,
  onSelectSong,
  onDeleteSong,
  onJumpToLine,
  onClose,
}: Props) {
  const [tab, setTab] = useState<'lyrics' | 'songs'>('lyrics');

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="drawer-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="segmented-tabs compact">
            <button
              type="button"
              className={tab === 'lyrics' ? 'active' : ''}
              onClick={() => setTab('lyrics')}
            >
              <ListMusic size={15} />
              <span>歌词跳转</span>
            </button>
            <button
              type="button"
              className={tab === 'songs' ? 'active' : ''}
              onClick={() => setTab('songs')}
            >
              <Music2 size={15} />
              <span>歌单 ({songs.length})</span>
            </button>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          {tab === 'lyrics' ? (
            <div className="lyric-jump-list">
              {activeSong.lines.map((line, idx) => (
                <button
                  key={`${line.time}-${idx}`}
                  type="button"
                  className={`lyric-jump-item ${idx === activeLineIndex ? 'active' : ''}`}
                  onClick={() => {
                    onJumpToLine(idx);
                    onClose();
                  }}
                >
                  <span className="jump-time">{formatTime(line.time)}</span>
                  <div className="jump-texts">
                    <div className="jump-roma">{line.romaji}</div>
                    <div className="jump-jp">{line.jp}</div>
                    {line.zh && <div className="jump-zh">{line.zh}</div>}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="song-list">
              {songs.map((song) => {
                const isActive = song.id === activeSong.id;
                return (
                  <div
                    key={song.id}
                    className={`song-list-item ${isActive ? 'active' : ''}`}
                  >
                    <button
                      type="button"
                      className="song-select-btn"
                      onClick={() => {
                        onSelectSong(song.id);
                        onClose();
                      }}
                    >
                      {song.thumbnail && (
                        <img src={song.thumbnail} alt={song.title} className="song-thumb" />
                      )}
                      <div className="song-info">
                        <strong>{song.title}</strong>
                        <span>
                          {song.artist} · {song.lines.length} 句
                        </span>
                      </div>
                    </button>
                    {songs.length > 1 && (
                      <button
                        type="button"
                        className="icon-btn danger"
                        onClick={() => onDeleteSong(song.id)}
                        title="移除歌曲"
                      >
                        <Trash2 size={16} />
                      </button>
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
