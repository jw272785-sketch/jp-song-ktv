import path from 'node:path';
import { createRequire } from 'node:module';
import { matchVocabInLine } from '../src/data/vocabBank';
import type { LyricLine } from '../src/types';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const kuromoji = require('kuromoji') as any;

interface KuromojiToken {
  surface_form: string;
  pos: string;
  basic_form: string;
  reading?: string;
}

interface KuromojiTokenizer {
  tokenize(text: string): KuromojiToken[];
}

let tokenizerPromise: Promise<KuromojiTokenizer> | null = null;

function getTokenizer(): Promise<KuromojiTokenizer> {
  if (!tokenizerPromise) {
    const dicPath = path.join(path.dirname(require.resolve('kuromoji/package.json')), 'dict');
    tokenizerPromise = new Promise((resolve, reject) => {
      kuromoji.builder({ dicPath }).build((err: Error | null, tokenizer: KuromojiTokenizer) => {
        if (err) reject(err);
        else resolve(tokenizer);
      });
    });
  }
  return tokenizerPromise;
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

/**
 * 把片假名转成按音拍拆分的罗马音（如 トウキョウ -> to-u-kyo-u，ラット -> ra-tto）
 * 支持跨词素传递促音 ッ（例如 持っ + て -> mo-tte）
 */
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
      if (prev) {
        const lastVowel = prev.match(/[aeiou]$/)?.[0];
        if (lastVowel) {
          syllables.push(lastVowel);
        }
      }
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
        if (roma.startsWith('ch')) {
          roma = `t${roma}`;
        } else if (/^[bcdfghjklmnpqrstvwxyz]/.test(roma)) {
          roma = `${roma[0]}${roma}`;
        }
        geminate = false;
      }
      syllables.push(roma);
    } else {
      geminate = false;
      if (ch.trim()) {
        syllables.push(ch);
      }
    }
  }

  return { text: syllables.join('-'), trailingGeminate: geminate };
}

function isPunctuation(surface: string): boolean {
  return /^[、。,.!?！？「」『』()（）\[\]【】・…〜~♪♡★☆\-—]+$/.test(surface);
}

export async function japaneseToPacedRomaji(text: string): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return '';

  // Pure ASCII / English line
  if (/^[\x20-\x7E]+$/.test(trimmed)) {
    return trimmed;
  }

  const tokenizer = await getTokenizer();
  const tokens = tokenizer.tokenize(trimmed);
  const parts: string[] = [];
  let carryGeminate = false;

  for (const token of tokens) {
    const surface = token.surface_form;
    if (!surface.trim() || isPunctuation(surface)) {
      carryGeminate = false;
      continue;
    }

    // Pure Latin/numbers kept intact
    if (/^[A-Za-z0-9'’]+$/.test(surface)) {
      carryGeminate = false;
      parts.push(surface);
      continue;
    }

    // Particle pronunciation overrides
    if (token.pos === '助詞') {
      if (surface === 'は') {
        carryGeminate = false;
        parts.push('wa');
        continue;
      }
      if (surface === 'へ') {
        carryGeminate = false;
        parts.push('e');
        continue;
      }
      if (surface === 'を') {
        carryGeminate = false;
        parts.push('o');
        continue;
      }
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

export async function parseLyricsText(
  rawLyrics: string,
  zhLines?: string[]
): Promise<LyricLine[]> {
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

  let baseRows: Array<{ time: number; jp: string }>;
  if (timedRows.length > 0) {
    baseRows = timedRows.sort((a, b) => a.time - b.time);
  } else {
    // Plain lyrics fallback: space evenly every 4.5s starting at 10s
    baseRows = plainRows.map((jp, idx) => ({
      time: Number((10 + idx * 4.5).toFixed(2)),
      jp,
    }));
  }

  const result: LyricLine[] = [];
  for (let i = 0; i < baseRows.length; i++) {
    const item = baseRows[i];
    const romaji = await japaneseToPacedRomaji(item.jp);
    const zh = zhLines?.[i]?.trim() || undefined;
    result.push({
      time: item.time,
      jp: item.jp,
      romaji,
      zh,
      wordIds: matchVocabInLine(item.jp),
    });
  }

  return result;
}
