import { matchVocabInLine } from '../data/vocabBank';
import type { LrcCandidate, LyricLine, ResolveYoutubeResponse } from '../types';

interface KuromojiToken {
  surface_form: string;
  pos: string;
  basic_form: string;
  reading?: string;
}

interface KuromojiTokenizer {
  tokenize(text: string): KuromojiToken[];
}

declare global {
  interface Window {
    kuromoji?: {
      builder(opts: { dicPath: string }): {
        build(cb: (err: Error | null, tokenizer: KuromojiTokenizer) => void): void;
      };
    };
  }
}

const KUROMOJI_JS_CDN = 'https://cdn.jsdelivr.net/npm/kuromoji@0.1.2/build/kuromoji.js';
const KUROMOJI_DICT_CDN = 'https://cdn.jsdelivr.net/npm/kuromoji@0.1.2/dict/';

let browserTokenizerPromise: Promise<KuromojiTokenizer> | null = null;

function loadBrowserTokenizer(): Promise<KuromojiTokenizer> {
  if (browserTokenizerPromise) return browserTokenizerPromise;
  browserTokenizerPromise = new Promise<KuromojiTokenizer>((resolve, reject) => {
    const startBuild = () => {
      if (!window.kuromoji) {
        reject(new Error('kuromoji 加载失败'));
        return;
      }
      window.kuromoji.builder({ dicPath: KUROMOJI_DICT_CDN }).build((err, tokenizer) => {
        if (err) reject(err);
        else resolve(tokenizer);
      });
    };

    if (window.kuromoji) {
      startBuild();
      return;
    }

    const script = document.createElement('script');
    script.src = KUROMOJI_JS_CDN;
    script.async = true;
    script.onload = startBuild;
    script.onerror = () => reject(new Error('无法加载日语分词库，请检查网络连接'));
    document.head.appendChild(script);
  });
  return browserTokenizerPromise;
}

const DIGRAPH_MAP: Record<string, string> = {
  キャ: 'kya', キュ: 'kyu', キョ: 'kyo',
  ギャ: 'gya', ギュ: 'gyu', ギョ: 'gyo',
  シャ: 'sha', シュ: 'shu', ショ: 'sho', シェ: 'she',
  ジャ: 'ja',  ジュ: 'ju',  ジョ: 'jo',  ジェ: 'je',
  チャ: 'cha', チュ: 'chu', チョ: 'cho', チェ: 'che',
  ニャ: 'nya', ニュ: 'nyu', ニョ: 'nyo',
  ヒャ: 'hya', ヒュ: 'hyu', ヒョ: 'hyo',
  ビャ: 'bya', ビュ: 'byu', ビョ: 'byo',
  ピャ: 'pya', ピュ: 'pyu', ピョ: 'pyo',
  ミャ: 'mya', ミュ: 'myu', ミョ: 'myo',
  リャ: 'rya', リュ: 'ryu', リョ: 'ryo',
  ティ: 'ti',  ディ: 'di',  トゥ: 'tu',  ドゥ: 'du',
  ファ: 'fa',  フィ: 'fi',  フェ: 'fe',  フォ: 'fo',
  ウィ: 'wi',  ウェ: 'we',  ウォ: 'wo',
  ヴァ: 'va',  ヴィ: 'vi',  ヴェ: 've',  ヴォ: 'vo',
  ツァ: 'tsa', ツィ: 'tsi', ツェ: 'tse', ツォ: 'tso',
};

const MONOGRAPH_MAP: Record<string, string> = {
  ア: 'a',  イ: 'i',  ウ: 'u',  エ: 'e',  オ: 'o',
  カ: 'ka', キ: 'ki', ク: 'ku', ケ: 'ke', コ: 'ko',
  ガ: 'ga', ギ: 'gi', グ: 'gu', ゲ: 'ge', ゴ: 'go',
  サ: 'sa', シ: 'shi', ス: 'su', セ: 'se', ソ: 'so',
  ザ: 'za', ジ: 'ji', ズ: 'zu', ゼ: 'ze', ゾ: 'zo',
  タ: 'ta', チ: 'chi', ツ: 'tsu', テ: 'te', ト: 'to',
  ダ: 'da', ヂ: 'ji', ヅ: 'zu', デ: 'de', ド: 'do',
  ナ: 'na', ニ: 'ni', ヌ: 'nu', ネ: 'ne', ノ: 'no',
  ハ: 'ha', ヒ: 'hi', フ: 'fu', ヘ: 'he', ホ: 'ho',
  バ: 'ba', ビ: 'bi', ブ: 'bu', ベ: 'be', ボ: 'bo',
  パ: 'pa', ピ: 'pi', プ: 'pu', ペ: 'pe', ポ: 'po',
  マ: 'ma', ミ: 'mi', ム: 'mu', メ: 'me', モ: 'mo',
  ヤ: 'ya', ユ: 'yu', ヨ: 'yo',
  ラ: 'ra', リ: 'ri', ル: 'ru', レ: 're', ロ: 'ro',
  ワ: 'wa', ヲ: 'o',  ン: 'n',  ヴ: 'vu',
  ァ: 'a',  ィ: 'i',  ゥ: 'u',  ェ: 'e',  ォ: 'o',
  ャ: 'ya', ュ: 'yu', ョ: 'yo',
};

function hiraganaToKatakana(str: string): string {
  return str.replace(/[\u3041-\u3096]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) + 0x60)
  );
}

function katakanaToPacedRomaji(
  input: string,
  initialGeminate = false
): { text: string; trailingGeminate: boolean } {
  const kana = hiraganaToKatakana(input);
  const syllables: string[] = [];
  let geminate = initialGeminate;

  for (let i = 0; i < kana.length; i++) {
    const ch = kana[i];
    if (ch === 'ッ') {
      geminate = true;
      continue;
    }
    if (ch === 'ー') {
      const prev = syllables[syllables.length - 1];
      const lastVowel = prev?.match(/[aeiou]$/)?.[0];
      if (lastVowel) syllables.push(lastVowel);
      continue;
    }
    const pair = kana.slice(i, i + 2);
    let roma = DIGRAPH_MAP[pair];
    if (roma) {
      i += 1;
    } else {
      roma = MONOGRAPH_MAP[ch];
    }
    if (roma) {
      if (geminate) {
        if (roma.startsWith('ch')) roma = `t${roma}`;
        else if (/^[bcdfghjklmnpqrstvwxyz]/.test(roma)) roma = `${roma[0]}${roma}`;
        geminate = false;
      }
      syllables.push(roma);
    } else {
      geminate = false;
      if (ch.trim()) syllables.push(ch);
    }
  }
  return { text: syllables.join('-'), trailingGeminate: geminate };
}

function isPunctuation(surface: string): boolean {
  return /^[、。,.!?！？「」『』()（）\[\]【】・…〜~♪♡★☆\-—]+$/.test(surface);
}

async function japaneseToPacedRomajiClient(text: string): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (/^[\x20-\x7E]+$/.test(trimmed)) return trimmed;

  const tokenizer = await loadBrowserTokenizer();
  const tokens = tokenizer.tokenize(trimmed);
  const parts: string[] = [];
  let carryGeminate = false;

  for (const token of tokens) {
    const surface = token.surface_form;
    if (!surface.trim() || isPunctuation(surface)) {
      carryGeminate = false;
      continue;
    }
    if (/^[A-Za-z0-9'’]+$/.test(surface)) {
      carryGeminate = false;
      parts.push(surface);
      continue;
    }
    if (token.pos === '助詞') {
      if (surface === 'は') { carryGeminate = false; parts.push('wa'); continue; }
      if (surface === 'へ') { carryGeminate = false; parts.push('e'); continue; }
      if (surface === 'を') { carryGeminate = false; parts.push('o'); continue; }
    }
    const kanaSource = token.reading && token.reading !== '*' ? token.reading : surface;
    const { text: paced, trailingGeminate } = katakanaToPacedRomaji(kanaSource, carryGeminate);
    if (paced) {
      if (carryGeminate && parts.length > 0) {
        parts[parts.length - 1] = `${parts[parts.length - 1]}-${paced}`;
      } else {
        parts.push(paced);
      }
    }
    carryGeminate = trailingGeminate;
  }

  return parts.join('  ');
}

const LRC_TIME_RE = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

async function parseLyricsLocal(rawLyrics: string, zhText?: string): Promise<LyricLine[]> {
  const rawRows = rawLyrics.split(/\r?\n/);
  const timedRows: Array<{ time: number; jp: string }> = [];
  const plainRows: string[] = [];

  for (const row of rawRows) {
    const matches = [...row.matchAll(LRC_TIME_RE)];
    if (matches.length > 0) {
      const text = row.replace(LRC_TIME_RE, '').trim();
      if (!text) continue;
      for (const m of matches) {
        const min = Number(m[1]);
        const sec = Number(m[2]);
        const fracRaw = m[3] ?? '0';
        const frac = Number(fracRaw) / Math.pow(10, fracRaw.length);
        timedRows.push({ time: Number((min * 60 + sec + frac).toFixed(2)), jp: text });
      }
    } else {
      const cleaned = row.trim();
      if (cleaned && !/^\[(ti|ar|al|by|offset):/i.test(cleaned)) {
        plainRows.push(cleaned);
      }
    }
  }

  const baseRows =
    timedRows.length > 0
      ? timedRows.sort((a, b) => a.time - b.time)
      : plainRows.map((jp, idx) => ({ time: Number((10 + idx * 4.5).toFixed(2)), jp }));

  const zhLines = zhText
    ? zhText
        .split(/\r?\n/)
        .map((l) => l.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '').trim())
        .filter(Boolean)
    : undefined;

  const result: LyricLine[] = [];
  for (let i = 0; i < baseRows.length; i++) {
    const item = baseRows[i];
    const romaji = await japaneseToPacedRomajiClient(item.jp);
    result.push({
      time: item.time,
      jp: item.jp,
      romaji,
      zh: zhLines?.[i] || undefined,
      wordIds: matchVocabInLine(item.jp),
    });
  }
  return result;
}

function extractYoutubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.slice(1).split('/')[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.endsWith('youtube.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx >= 0 && parts[embedIdx + 1] && /^[A-Za-z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

function cleanVideoTitle(rawTitle: string): { query: string; title: string; artist: string } {
  const stripped = rawTitle
    .replace(/【[^】]*】/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(
      /\((?:official|mv|music video|lyric|lyrics|audio|live|cover|フル|full|歌詞付|歌詞|高音質)[^)]*\)/gi,
      ' '
    )
    .replace(/（(?:フル|歌詞付|歌詞|カバー|cover|live|公式|mv)[^）]*）/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const quoteMatch = stripped.match(/(.+?)[「『](.+?)[」』]/);
  if (quoteMatch) {
    return {
      artist: quoteMatch[1].trim(),
      title: quoteMatch[2].trim(),
      query: `${quoteMatch[2].trim()} ${quoteMatch[1].trim()}`,
    };
  }
  const dashParts = stripped.split(/\s[-–—/／|]\s/).map((s) => s.trim()).filter(Boolean);
  if (dashParts.length >= 2) {
    return { title: dashParts[0], artist: dashParts[1], query: `${dashParts[0]} ${dashParts[1]}` };
  }
  return { title: stripped || rawTitle, artist: '', query: stripped || rawTitle };
}

async function searchLrcLibClient(query: string): Promise<LrcCandidate[]> {
  if (!query.trim()) return [];
  const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query.trim())}`);
  if (!res.ok) return [];
  const data = (await res.json()) as Array<{
    id: number;
    trackName?: string;
    artistName?: string;
    duration?: number;
    syncedLyrics?: string;
    plainLyrics?: string;
  }>;
  if (!Array.isArray(data)) return [];
  const hasJapanese = (txt?: string) => Boolean(txt && /[\u3040-\u30ff\u4e00-\u9faf]/.test(txt));
  const ranked = [...data].sort((a, b) => {
    const score = (x: typeof a) =>
      (x.syncedLyrics ? 10 : 0) + (hasJapanese(x.syncedLyrics || x.plainLyrics) ? 5 : 0);
    return score(b) - score(a);
  });
  return ranked.slice(0, 6).map((item) => ({
    id: item.id,
    trackName: item.trackName || 'Unknown',
    artistName: item.artistName || 'Unknown',
    duration: item.duration || 0,
    hasSynced: Boolean(item.syncedLyrics),
    syncedLyrics: item.syncedLyrics || undefined,
    plainLyrics: item.plainLyrics || undefined,
  }));
}

/**
 * 优先走服务端 /api/resolve-youtube（本地或 Vercel）；
 * 若部署在纯静态站点（如 GitHub Pages 返回 404），无缝切换至纯前端 CORS + 浏览器分词引擎。
 */
export async function resolveYoutubeSong(
  url: string,
  customQuery?: string
): Promise<ResolveYoutubeResponse> {
  try {
    const apiRes = await fetch('/api/resolve-youtube', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, customQuery }),
    });
    const contentType = apiRes.headers.get('content-type') || '';
    if (apiRes.ok && contentType.includes('application/json')) {
      return (await apiRes.json()) as ResolveYoutubeResponse;
    }
    if (apiRes.status === 400 && contentType.includes('application/json')) {
      const errData = (await apiRes.json()) as { error?: string };
      throw new Error(errData.error || '链接无效');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('有效')) throw err;
    // Fallback to pure client mode below
  }

  const videoId = extractYoutubeVideoId(url);
  if (!videoId) {
    throw new Error('请输入有效的 YouTube 视频链接或 11 位视频 ID');
  }

  let rawTitle = `YouTube Video (${videoId})`;
  let authorName = '';
  let thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  try {
    const metaRes = await fetch(
      `https://noembed.com/embed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`
      )}`
    );
    if (metaRes.ok) {
      const meta = (await metaRes.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      if (meta.title) rawTitle = meta.title;
      if (meta.author_name) authorName = meta.author_name;
      if (meta.thumbnail_url) thumbnail = meta.thumbnail_url;
    }
  } catch {
    // ignore metadata fetch failure
  }

  const cleaned = cleanVideoTitle(rawTitle);
  const searchQuery = customQuery?.trim() || cleaned.query;

  let candidates = await searchLrcLibClient(searchQuery);
  if (candidates.length === 0 && cleaned.title && cleaned.title !== searchQuery) {
    candidates = await searchLrcLibClient(cleaned.title);
  }

  const best = candidates.find((c) => c.syncedLyrics) || candidates[0];
  const bestText = best?.syncedLyrics || best?.plainLyrics || '';
  const lines = bestText ? await parseLyricsLocal(bestText) : [];

  return {
    videoId,
    title: cleaned.title || rawTitle,
    artist: cleaned.artist || authorName || 'YouTube',
    thumbnail,
    matchedTrack: best
      ? {
          id: best.id,
          trackName: best.trackName,
          artistName: best.artistName,
          duration: best.duration,
        }
      : undefined,
    candidates,
    lines,
    source: lines.length > 0 ? 'lrclib' : 'none',
  };
}

export async function parseLyricsHybrid(
  rawLyrics: string,
  zhText?: string
): Promise<LyricLine[]> {
  try {
    const apiRes = await fetch('/api/parse-lyrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawLyrics, zhText }),
    });
    const contentType = apiRes.headers.get('content-type') || '';
    if (apiRes.ok && contentType.includes('application/json')) {
      const data = (await apiRes.json()) as { lines: LyricLine[] };
      return data.lines;
    }
  } catch {
    // Fallback to client parser
  }
  return parseLyricsLocal(rawLyrics, zhText);
}
