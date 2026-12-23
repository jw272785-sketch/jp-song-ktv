export interface RenderLyricLine {
  time: number;
  jp: string;
  romaji: string;
  zh?: string;
  highlightTerms?: string[];
}

export interface AssBuildOptions {
  title: string;
  artist: string;
  offsetSec: number;
  lines: RenderLyricLine[];
}

function formatAssTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const centis = Math.floor((clamped - Math.floor(clamped)) * 100);
  return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(
    centis
  ).padStart(2, '0')}`;
}

function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\r?\n/g, '\\N');
}

function highlightJpForAss(jp: string, highlightTerms?: string[]): string {
  const escaped = escapeAssText(jp);
  if (!highlightTerms || highlightTerms.length === 0) return escaped;

  // Apply warm amber highlight to matched vocab terms in ASS BGR format (&H0055BEFF&)
  let output = escaped;
  const uniqueTerms = [...new Set(highlightTerms)].sort((a, b) => b.length - a.length);
  for (const term of uniqueTerms) {
    if (!term || term.length === 0) continue;
    const safeTerm = escapeAssText(term);
    if (output.includes(safeTerm)) {
      output = output.replace(safeTerm, `{\\c&H0055BEFF&\\b1}${safeTerm}{\\r}`);
    }
  }
  return output;
}

/**
 * 生成 1280x720 车载夜行 KTV 专属 ASS 字幕脚本：
 * - 超大字音节拆拍罗马音（主视觉）
 * - 日文原文（图鉴词琥珀金高亮）
 * - 中文翻译
 * - 底部 NEXT 下一句预告 & 前奏/间奏入唱倒计时
 */
export function buildCarKtvAss(opts: AssBuildOptions): string {
  const { title, artist, offsetSec, lines } = opts;

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1280
PlayResY: 720
ScaledBorderAndShadow: yes
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: RomajiHero,Noto Sans CJK SC,54,&H00FFFFFF,&H0055BEFF,&H00120B18,&H90000000,-1,0,0,0,100,100,1.2,0,1,3.5,2.2,2,48,48,150,1
Style: JpSub,Noto Sans CJK JP,32,&H00E8F4FF,&H0055BEFF,&H00100A14,&H88000000,-1,0,0,0,100,100,0.6,0,1,2.5,1.8,2,48,48,100,1
Style: ZhSub,Noto Sans CJK SC,26,&H00D8D4D0,&H00FFFFFF,&H000D0912,&H88000000,0,0,0,0,100,100,0.4,0,1,2.2,1.5,2,48,48,60,1
Style: NextLine,Noto Sans CJK SC,22,&H48FFE2A8,&H00FFFFFF,&H000A0A10,&H80000000,0,0,0,0,100,100,0.4,0,1,1.8,1.0,2,48,48,20,1
Style: Countdown,Noto Sans CJK SC,30,&H009BB5FF,&H00FFFFFF,&H00140812,&H80000000,-1,0,0,0,100,100,0.8,0,1,2.5,1.5,2,48,48,225,1
Style: TitleBadge,Noto Sans CJK SC,26,&H18FFFFFF,&H00FFFFFF,&H00100A14,&H80000000,-1,0,0,0,100,100,0.5,0,1,2.0,1.5,7,36,36,28,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events: string[] = [];

  // Opening song badge (0s -> 10s)
  events.push(
    `Dialogue: 0,${formatAssTime(0.5)},${formatAssTime(10.5)},TitleBadge,,0,0,0,,{\\fad(400,600)}${escapeAssText(
      `${title}  ·  ${artist}`
    )}`
  );

  const sorted = [...lines]
    .map((l) => ({
      ...l,
      absTime: Math.max(0, l.time + offsetSec),
    }))
    .sort((a, b) => a.absTime - b.absTime);

  // Intro preview + 3-2-1 countdown before first line
  if (sorted.length > 0 && sorted[0].absTime > 4.5) {
    const first = sorted[0];
    const previewStart = Math.max(1.5, first.absTime - 10);
    events.push(
      `Dialogue: 0,${formatAssTime(previewStart)},${formatAssTime(
        first.absTime - 0.1
      )},NextLine,,0,0,0,,{\\fad(300,200)}第一句预告 ▶  ${escapeAssText(first.romaji)}`
    );
    for (let sec = 3; sec >= 1; sec--) {
      const s = first.absTime - sec;
      if (s > 0.5) {
        events.push(
          `Dialogue: 1,${formatAssTime(s)},${formatAssTime(
            s + 0.95
          )},Countdown,,0,0,0,,准备入唱 · ${sec}`
        );
      }
    }
  }

  for (let i = 0; i < sorted.length; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    const start = Math.max(0, curr.absTime - 0.12);
    const rawEnd = next ? next.absTime - 0.14 : curr.absTime + 6.5;
    // Cap very long interlude gaps at 7.5s so screen clears cleanly during instrumental breaks
    const end = Math.max(start + 1.2, Math.min(rawEnd, start + 7.5));

    // 1. Giant syllable-paced Romaji
    events.push(
      `Dialogue: 2,${formatAssTime(start)},${formatAssTime(
        end
      )},RomajiHero,,0,0,0,,{\\fad(120,120)}${escapeAssText(curr.romaji)}`
    );

    // 2. Highlighted Japanese original
    events.push(
      `Dialogue: 2,${formatAssTime(start)},${formatAssTime(
        end
      )},JpSub,,0,0,0,,{\\fad(120,120)}${highlightJpForAss(curr.jp, curr.highlightTerms)}`
    );

    // 3. Chinese translation
    if (curr.zh?.trim()) {
      events.push(
        `Dialogue: 2,${formatAssTime(start)},${formatAssTime(
          end
        )},ZhSub,,0,0,0,,{\\fad(120,120)}${escapeAssText(curr.zh.trim())}`
      );
    }

    // 4. Next line preview (or interlude countdown if big gap)
    if (next) {
      const gap = next.absTime - curr.absTime;
      if (gap <= 11) {
        events.push(
          `Dialogue: 1,${formatAssTime(start)},${formatAssTime(
            end
          )},NextLine,,0,0,0,,NEXT ▶  ${escapeAssText(next.romaji)}`
        );
      } else {
        // Instrumental interlude preview before next verse
        const resumePreview = Math.max(end + 0.5, next.absTime - 8);
        events.push(
          `Dialogue: 1,${formatAssTime(resumePreview)},${formatAssTime(
            next.absTime - 0.1
          )},NextLine,,0,0,0,,{\\fad(300,200)}下一句预告 ▶  ${escapeAssText(next.romaji)}`
        );
        for (let sec = 3; sec >= 1; sec--) {
          const s = next.absTime - sec;
          if (s > end) {
            events.push(
              `Dialogue: 1,${formatAssTime(s)},${formatAssTime(
                s + 0.95
              )},Countdown,,0,0,0,,间奏结束 · 准备接唱 ${sec}`
            );
          }
        }
      }
    }
  }

  return `${header}${events.join('\n')}\n`;
}
