export type VocabCategory = 'emotion' | 'city' | 'time' | 'daily' | 'action';

export interface WordEntry {
  id: string;
  jp: string;
  reading: string;
  romaji: string;
  meaning: string;
  category: VocabCategory;
  aliases?: string[];
}

export interface LyricLine {
  time: number;
  jp: string;
  romaji: string;
  zh?: string;
  wordIds: string[];
}

export interface Song {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  thumbnail?: string;
  offsetSec: number;
  lines: LyricLine[];
  source: 'curated' | 'lrclib' | 'manual';
  addedAt: number;
}

export interface VocabStat {
  count: number;
  lastSeenAt: number;
  songIds: string[];
}

export type VocabProgressMap = Record<string, VocabStat>;

export interface LrcCandidate {
  id: number;
  trackName: string;
  artistName: string;
  duration: number;
  hasSynced: boolean;
  syncedLyrics?: string;
  plainLyrics?: string;
}

export interface ResolveYoutubeResponse {
  videoId: string;
  title: string;
  artist: string;
  thumbnail?: string;
  matchedTrack?: {
    id: number;
    trackName: string;
    artistName: string;
    duration: number;
  };
  candidates: LrcCandidate[];
  lines: LyricLine[];
  source: 'lrclib' | 'none';
}
