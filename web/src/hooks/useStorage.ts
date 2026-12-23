import { useCallback, useEffect, useState } from 'react';
import { STARTER_SONGS } from '../data/starterSongs';
import type { Song, VocabProgressMap } from '../types';

const SONGS_KEY = 'jpktv_songs_v1';
const VOCAB_KEY = 'jpktv_vocab_v1';
const ACTIVE_SONG_KEY = 'jpktv_active_song_v1';

function safeLoad<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useSongLibrary() {
  const [songs, setSongs] = useState<Song[]>(() => {
    const saved = safeLoad<Song[]>(SONGS_KEY, []);
    if (saved.length === 0) return STARTER_SONGS;
    // Ensure curated starter song always exists if user hasn't explicitly replaced it
    const hasStarter = saved.some((s) => s.videoId === STARTER_SONGS[0].videoId);
    return hasStarter ? saved : [...STARTER_SONGS, ...saved];
  });

  const [activeSongId, setActiveSongId] = useState<string>(() => {
    const savedId = localStorage.getItem(ACTIVE_SONG_KEY);
    return savedId || STARTER_SONGS[0].id;
  });

  useEffect(() => {
    try {
      localStorage.setItem(SONGS_KEY, JSON.stringify(songs));
    } catch {
      // ignore storage quota errors
    }
  }, [songs]);

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_SONG_KEY, activeSongId);
    } catch {
      // ignore
    }
  }, [activeSongId]);

  const activeSong = songs.find((s) => s.id === activeSongId) || songs[0] || STARTER_SONGS[0];

  const upsertSong = useCallback((song: Song) => {
    setSongs((prev) => {
      const idx = prev.findIndex((s) => s.id === song.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = song;
        return next;
      }
      return [song, ...prev];
    });
    setActiveSongId(song.id);
  }, []);

  const updateSongOffset = useCallback((songId: string, deltaSec: number) => {
    setSongs((prev) =>
      prev.map((s) =>
        s.id === songId
          ? { ...s, offsetSec: Number((s.offsetSec + deltaSec).toFixed(2)) }
          : s
      )
    );
  }, []);

  const resetSongOffset = useCallback((songId: string) => {
    setSongs((prev) =>
      prev.map((s) => (s.id === songId ? { ...s, offsetSec: 0 } : s))
    );
  }, []);

  const removeSong = useCallback(
    (songId: string) => {
      setSongs((prev) => {
        const filtered = prev.filter((s) => s.id !== songId);
        return filtered.length > 0 ? filtered : STARTER_SONGS;
      });
      if (activeSongId === songId) {
        setActiveSongId(STARTER_SONGS[0].id);
      }
    },
    [activeSongId]
  );

  return {
    songs,
    activeSong,
    setActiveSongId,
    upsertSong,
    updateSongOffset,
    resetSongOffset,
    removeSong,
  };
}

export function useVocabProgress() {
  const [progress, setProgress] = useState<VocabProgressMap>(() =>
    safeLoad<VocabProgressMap>(VOCAB_KEY, {})
  );

  useEffect(() => {
    try {
      localStorage.setItem(VOCAB_KEY, JSON.stringify(progress));
    } catch {
      // ignore
    }
  }, [progress]);

  const recordEncounter = useCallback((wordIds: string[], songId: string) => {
    if (wordIds.length === 0) return;
    const now = Date.now();
    setProgress((prev) => {
      const next = { ...prev };
      for (const id of wordIds) {
        const existing = next[id];
        if (existing) {
          const songIds = existing.songIds.includes(songId)
            ? existing.songIds
            : [...existing.songIds, songId];
          next[id] = {
            count: existing.count + 1,
            lastSeenAt: now,
            songIds,
          };
        } else {
          next[id] = {
            count: 1,
            lastSeenAt: now,
            songIds: [songId],
          };
        }
      }
      return next;
    });
  }, []);

  return { progress, recordEncounter };
}

export function getVocabLevel(count: number): {
  label: string;
  tier: 'locked' | 'spark' | 'familiar' | 'master';
} {
  if (count <= 0) return { label: '未解锁', tier: 'locked' };
  if (count <= 2) return { label: '初遇', tier: 'spark' };
  if (count <= 7) return { label: '眼熟', tier: 'familiar' };
  return { label: '熟词', tier: 'master' };
}
