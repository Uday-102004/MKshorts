import fs from 'node:fs/promises';
import type {
  CaptionAnimSpeed,
  CaptionCue,
  CaptionFontWeight,
  CaptionStyle,
  CompilationMoment,
  TranscriptSegment,
  TranscriptWord,
} from '../types.js';

function formatAssTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const centis = Math.floor((clamped - Math.floor(clamped)) * 100);
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\r?\n/g, '\\N');
}

export function normalizeHexColor(raw?: string, fallback = '#FFE600'): string {
  if (!raw) return fallback;
  const cleaned = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  return fallback;
}

/**
 * Converts #RRGGBB into ASS color format &HAABBGGRR.
 */
function hexToAssColor(hex: string, alphaHex = '00'): string {
  const normalized = normalizeHexColor(hex);
  const r = normalized.slice(1, 3);
  const g = normalized.slice(3, 5);
  const b = normalized.slice(5, 7);
  return `&H${alphaHex.toUpperCase()}${b}${g}${r}`;
}

function selectFontForLanguage(languageCode: string, preferredFont?: string): string {
  // Indic scripts require a Unicode font that supports Telugu/Devanagari/Tamil/Kannada/Malayalam glyphs
  const indicCodes = new Set(['hi', 'te', 'ta', 'kn', 'ml']);
  if (indicCodes.has(languageCode)) {
    return 'Nirmala UI';
  }
  if (languageCode === 'ja') return 'Yu Gothic UI';
  if (languageCode === 'ko') return 'Malgun Gothic';
  if (languageCode === 'zh') return 'Microsoft YaHei';
  if (languageCode === 'ar') return 'Segoe UI';

  const allowedFonts = new Set([
    'Segoe UI',
    'Arial',
    'DejaVu Sans',
    'Nirmala UI',
    'Georgia',
    'Impact',
    'Trebuchet MS',
  ]);
  if (preferredFont && allowedFonts.has(preferredFont.trim())) {
    return preferredFont.trim();
  }
  return 'Segoe UI';
}

interface StyleSpec {
  fontSize: number;
  bold: number;
  primaryColor: string;
  secondaryColor: string;
  outlineColor: string;
  backColor: string;
  borderStyle: number;
  outline: number;
  shadow: number;
  alignment: number;
  marginV: number;
  uppercase: boolean;
  highlightAssColor: string;
  upcomingAssColor: string;
  blurTag: string;
  popMs: number;
}

function computePlacement(
  playResY: number,
  captionYPercent: number,
  fontSize: number
): { alignment: number; marginV: number } {
  const clampedY = Math.min(88, Math.max(12, Number.isFinite(captionYPercent) ? captionYPercent : 80));
  if (clampedY <= 48) {
    const rawMargin = Math.round(playResY * (clampedY / 100) - fontSize * 0.45);
    return { alignment: 8, marginV: Math.max(24, rawMargin) };
  }
  const rawMargin = Math.round(playResY * ((100 - clampedY) / 100) - fontSize * 0.45);
  return { alignment: 2, marginV: Math.max(24, rawMargin) };
}

function getStyleSpec(params: {
  style: CaptionStyle;
  playResY: number;
  captionColor: string;
  captionBgColor: string;
  captionFontSize: number;
  captionFontWeight: CaptionFontWeight;
  captionAnimSpeed: CaptionAnimSpeed;
  captionYPercent: number;
}): StyleSpec {
  const {
    style,
    playResY,
    captionColor,
    captionBgColor,
    captionFontSize,
    captionFontWeight,
    captionAnimSpeed,
    captionYPercent,
  } = params;

  const scale = playResY / 1920;
  const basePx = Math.min(92, Math.max(34, Number.isFinite(captionFontSize) ? captionFontSize : 64));
  const scaled = (px: number) => Math.max(18, Math.round(px * scale));
  const userFontSize = scaled(basePx);
  const boldFlag = captionFontWeight === 'normal' ? 0 : -1;
  const popMs = captionAnimSpeed === 'fast' ? 55 : captionAnimSpeed === 'slow' ? 140 : 90;

  const safeHex = normalizeHexColor(captionColor, '#FFE600');
  const safeBgHex = normalizeHexColor(captionBgColor, '#11121D');
  const chosenAss = hexToAssColor(safeHex, '00');
  const viralActiveAss = safeHex === '#FFFFFF' ? '&H0000EAFF' : chosenAss;

  const { alignment, marginV } = computePlacement(playResY, captionYPercent, userFontSize);

  switch (style) {
    case 'karaoke':
      return {
        fontSize: userFontSize,
        bold: boldFlag,
        primaryColor: '&H00FFFFFF',
        secondaryColor: viralActiveAss,
        outlineColor: '&H00000000',
        backColor: hexToAssColor(safeBgHex, '88'),
        borderStyle: 1,
        outline: Math.max(3, Math.round(6 * scale)),
        shadow: Math.max(2, Math.round(4 * scale)),
        alignment,
        marginV,
        uppercase: false,
        highlightAssColor: viralActiveAss,
        upcomingAssColor: '&H00D4D4DD',
        blurTag: '',
        popMs,
      };
    case 'viral':
      return {
        fontSize: userFontSize,
        bold: boldFlag,
        primaryColor: '&H00FFFFFF',
        secondaryColor: viralActiveAss,
        outlineColor: '&H00000000',
        backColor: hexToAssColor(safeBgHex, '90'),
        borderStyle: 1,
        outline: Math.max(3, Math.round(6 * scale)),
        shadow: Math.max(2, Math.round(4 * scale)),
        alignment,
        marginV,
        uppercase: false,
        highlightAssColor: viralActiveAss,
        upcomingAssColor: '&H00FFFFFF',
        blurTag: '',
        popMs,
      };
    case 'word_pop':
      return {
        fontSize: Math.round(userFontSize * 1.12),
        bold: -1,
        primaryColor: chosenAss,
        secondaryColor: '&H00FFFFFF',
        outlineColor: '&H00000000',
        backColor: hexToAssColor(safeBgHex, '95'),
        borderStyle: 1,
        outline: Math.max(4, Math.round(8 * scale)),
        shadow: Math.max(2, Math.round(5 * scale)),
        alignment,
        marginV,
        uppercase: true,
        highlightAssColor: viralActiveAss,
        upcomingAssColor: '&H00FFFFFF',
        blurTag: '',
        popMs,
      };
    case 'bold':
      return {
        fontSize: Math.round(userFontSize * 1.08),
        bold: -1,
        primaryColor: chosenAss,
        secondaryColor: '&H00FFFFFF',
        outlineColor: '&H000D0812',
        backColor: hexToAssColor(safeBgHex, 'AA'),
        borderStyle: 1,
        outline: Math.max(4, Math.round(7 * scale)),
        shadow: Math.max(2, Math.round(5 * scale)),
        alignment,
        marginV,
        uppercase: true,
        highlightAssColor: chosenAss,
        upcomingAssColor: '&H00FFFFFF',
        blurTag: '',
        popMs,
      };
    case 'neon':
      return {
        fontSize: userFontSize,
        bold: boldFlag,
        primaryColor: '&H00FFFFFF',
        secondaryColor: chosenAss,
        outlineColor: hexToAssColor(safeHex, '25'),
        backColor: hexToAssColor(safeHex, '80'),
        borderStyle: 1,
        outline: Math.max(4, Math.round(7 * scale)),
        shadow: Math.max(2, Math.round(4 * scale)),
        alignment,
        marginV,
        uppercase: true,
        highlightAssColor: chosenAss,
        upcomingAssColor: '&H00FFFFFF',
        blurTag: '{\\blur2}',
        popMs,
      };
    case 'karaoke_box':
      return {
        fontSize: userFontSize,
        bold: boldFlag,
        primaryColor: '&H00FFFFFF',
        secondaryColor: chosenAss,
        outlineColor: hexToAssColor(safeBgHex, '18'),
        backColor: hexToAssColor(safeBgHex, 'D8'),
        borderStyle: 3,
        outline: Math.max(4, Math.round(12 * scale)),
        shadow: 0,
        alignment,
        marginV,
        uppercase: false,
        highlightAssColor: viralActiveAss,
        upcomingAssColor: '&H00D4D4DD',
        blurTag: '',
        popMs,
      };
    case 'outlined':
      return {
        fontSize: Math.round(userFontSize * 1.06),
        bold: -1,
        primaryColor: chosenAss,
        secondaryColor: '&H00FFFFFF',
        outlineColor: '&H00000000',
        backColor: '&H00000000',
        borderStyle: 1,
        outline: Math.max(6, Math.round(10 * scale)),
        shadow: Math.max(3, Math.round(5 * scale)),
        alignment,
        marginV,
        uppercase: true,
        highlightAssColor: chosenAss,
        upcomingAssColor: '&H00FFFFFF',
        blurTag: '',
        popMs,
      };
    case 'clean':
      return {
        fontSize: Math.round(userFontSize * 0.85),
        bold: boldFlag,
        primaryColor: chosenAss,
        secondaryColor: '&H00FFFFFF',
        outlineColor: hexToAssColor(safeBgHex, '20'),
        backColor: hexToAssColor(safeBgHex, 'B8'),
        borderStyle: 3,
        outline: Math.max(2, Math.round(10 * scale)),
        shadow: 0,
        alignment,
        marginV,
        uppercase: false,
        highlightAssColor: chosenAss,
        upcomingAssColor: '&H00FFFFFF',
        blurTag: '',
        popMs,
      };
    case 'typewriter':
      return {
        fontSize: Math.round(userFontSize * 0.84),
        bold: boldFlag,
        primaryColor: chosenAss,
        secondaryColor: '&H00FFFFFF',
        outlineColor: '&H0008080D',
        backColor: hexToAssColor(safeBgHex, '80'),
        borderStyle: 1,
        outline: Math.max(2, Math.round(4 * scale)),
        shadow: Math.max(3, Math.round(6 * scale)),
        alignment,
        marginV,
        uppercase: false,
        highlightAssColor: chosenAss,
        upcomingAssColor: '&H00FFFFFF',
        blurTag: '',
        popMs,
      };
    case 'minimal':
    case 'none':
    default:
      return {
        fontSize: Math.round(userFontSize * 0.78),
        bold: 0,
        primaryColor: chosenAss,
        secondaryColor: chosenAss,
        outlineColor: '&H0008080D',
        backColor: hexToAssColor(safeBgHex, '55'),
        borderStyle: 1,
        outline: Math.max(2, Math.round(3 * scale)),
        shadow: Math.max(1, Math.round(2 * scale)),
        alignment,
        marginV,
        uppercase: false,
        highlightAssColor: chosenAss,
        upcomingAssColor: chosenAss,
        blurTag: '',
        popMs,
      };
  }
}

function buildKaraokeOrWordHighlightLines(
  cue: CaptionCue,
  style: CaptionStyle,
  spec: StyleSpec
): string[] {
  const emojiSuffix = cue.emoji ? ` ${cue.emoji}` : '';

  // Word-by-word pop mode: displays each word individually with punchy scale animation
  if (style === 'word_pop' && cue.words && cue.words.length > 0) {
    const events: string[] = [];
    for (let i = 0; i < cue.words.length; i++) {
      const w = cue.words[i];
      const wStart = Math.max(cue.start, w.start);
      const wEnd =
        i < cue.words.length - 1
          ? Math.max(wStart + 0.05, cue.words[i + 1].start)
          : Math.max(wStart + 0.08, cue.end);
      const token = escapeAssText(spec.uppercase ? w.word.toUpperCase() : w.word);
      const trailingEmoji = i === cue.words.length - 1 && emojiSuffix ? escapeAssText(emojiSuffix) : '';
      const pop = `{\\fscx88\\fscy88\\t(0,${spec.popMs},\\fscx106\\fscy106)}`;
      events.push(
        `Dialogue: 0,${formatAssTime(wStart)},${formatAssTime(wEnd)},Default,,0,0,0,,${pop}${token}${trailingEmoji}`
      );
    }
    return events;
  }

  // Karaoke Highlight / Viral / Karaoke Box with true word-level timestamps:
  // Previous words remain visible in white, active spoken word highlights in color + pops,
  // upcoming words remain visible in subtle light tint so speech reads naturally.
  if (
    (style === 'karaoke' || style === 'viral' || style === 'karaoke_box') &&
    cue.words &&
    cue.words.length > 1
  ) {
    const words = cue.words;
    const events: string[] = [];

    for (let activeIdx = 0; activeIdx < words.length; activeIdx++) {
      const activeWord = words[activeIdx];
      const wStart = Math.max(cue.start, activeWord.start);
      const wEnd =
        activeIdx < words.length - 1
          ? Math.max(wStart + 0.05, words[activeIdx + 1].start)
          : Math.max(wStart + 0.08, cue.end);

      const renderedTokens = words.map((w, idx) => {
        const token = escapeAssText(spec.uppercase ? w.word.toUpperCase() : w.word);
        if (idx === activeIdx) {
          return `{\\c${spec.highlightAssColor}&\\fscx108\\fscy108}${token}{\\c${spec.primaryColor}&\\fscx100\\fscy100}`;
        }
        if (idx > activeIdx && style === 'karaoke') {
          return `{\\c${spec.upcomingAssColor}&}${token}{\\c${spec.primaryColor}&}`;
        }
        return token;
      });

      const line = `${spec.blurTag}${renderedTokens.join(' ')}${emojiSuffix ? escapeAssText(emojiSuffix) : ''}`;
      events.push(`Dialogue: 0,${formatAssTime(wStart)},${formatAssTime(wEnd)},Default,,0,0,0,,${line}`);
    }

    return events;
  }

  // Segment/cue-level fallback when true word timestamps are unavailable
  const rawText = spec.uppercase ? cue.text.toUpperCase() : cue.text;
  const fullText = `${rawText}${emojiSuffix}`.trim();
  const popTag =
    style === 'karaoke' ||
    style === 'viral' ||
    style === 'word_pop' ||
    style === 'bold' ||
    style === 'outlined' ||
    style === 'neon'
      ? `{\\fscx94\\fscy94\\t(0,${spec.popMs},\\fscx100\\fscy100)}`
      : '';
  return [
    `Dialogue: 0,${formatAssTime(cue.start)},${formatAssTime(cue.end)},Default,,0,0,0,,${spec.blurTag}${popTag}${escapeAssText(fullText)}`,
  ];
}

export async function writeAssSubtitleFile(params: {
  outPath: string;
  cues: CaptionCue[];
  style: CaptionStyle;
  languageCode: string;
  playResX: number;
  playResY: number;
  captionColor?: string;
  captionBgColor?: string;
  captionFontFamily?: string;
  captionFontSize?: number;
  captionFontWeight?: CaptionFontWeight;
  captionAnimSpeed?: CaptionAnimSpeed;
  captionYPercent?: number;
}): Promise<void> {
  const {
    outPath,
    cues,
    style,
    languageCode,
    playResX,
    playResY,
    captionColor = '#FFE600',
    captionBgColor = '#11121D',
    captionFontFamily = 'Segoe UI',
    captionFontSize = 64,
    captionFontWeight = 'bold',
    captionAnimSpeed = 'normal',
    captionYPercent = 80,
  } = params;
  const fontName = selectFontForLanguage(languageCode, captionFontFamily);
  const spec = getStyleSpec({
    style,
    playResY,
    captionColor,
    captionBgColor,
    captionFontSize,
    captionFontWeight,
    captionAnimSpeed,
    captionYPercent,
  });
  const marginH = Math.max(36, Math.round(playResX * 0.08));

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${playResX}`,
    `PlayResY: ${playResY}`,
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,${fontName},${spec.fontSize},${spec.primaryColor},${spec.secondaryColor},${spec.outlineColor},${spec.backColor},${spec.bold},0,0,0,100,100,0,0,${spec.borderStyle},${spec.outline},${spec.shadow},${spec.alignment},${marginH},${marginH},${spec.marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const dialogueLines: string[] = [];
  for (const cue of cues) {
    if (!cue.text.trim()) continue;
    dialogueLines.push(...buildKaraokeOrWordHighlightLines(cue, style, spec));
  }

  await fs.writeFile(outPath, [...header, ...dialogueLines, ''].join('\n'), 'utf-8');
}

export function splitTranscriptIntoCues(
  words: TranscriptWord[] | undefined,
  fallbackText: string,
  clipStart: number,
  clipEnd: number,
  wordsPerLine = 4
): CaptionCue[] {
  const clipDuration = Math.max(0.5, clipEnd - clipStart);
  const maxWords = Math.min(8, Math.max(2, Math.round(wordsPerLine || 4)));

  if (words && words.length > 0) {
    const clipWords = words
      .filter((w) => w.end > clipStart && w.start < clipEnd)
      .map((w) => {
        const start = Math.max(0, w.start - clipStart);
        const end = Math.min(clipDuration, Math.max(start + 0.06, w.end - clipStart));
        return {
          word: w.word.trim(),
          start,
          end,
        };
      })
      .filter((w) => w.word.length > 0 && w.start < clipDuration)
      .sort((a, b) => a.start - b.start);

    if (clipWords.length > 0) {
      const cues: CaptionCue[] = [];
      let bucket: TranscriptWord[] = [];

      const flushBucket = () => {
        if (bucket.length === 0) return;
        const start = bucket[0].start;
        const end = Math.min(clipDuration, Math.max(start + 0.2, bucket[bucket.length - 1].end));
        if (cues.length > 0 && cues[cues.length - 1].end > start) {
          cues[cues.length - 1].end = Math.max(cues[cues.length - 1].start + 0.08, start);
        }
        cues.push({
          start,
          end,
          text: bucket.map((item) => item.word).join(' '),
          words: bucket,
        });
        bucket = [];
      };

      for (let i = 0; i < clipWords.length; i++) {
        const w = clipWords[i];
        bucket.push(w);
        const charLen = bucket.reduce((sum, item) => sum + item.word.length + 1, 0);
        const endsSentence = /[.!?।]$/.test(w.word);
        const nextGap = i < clipWords.length - 1 ? clipWords[i + 1].start - w.end : 0;

        if (bucket.length >= maxWords || charLen >= maxWords * 7 || endsSentence || nextGap > 0.55) {
          flushBucket();
        }
      }

      flushBucket();
      return cues;
    }
  }

  // Segment-level fallback (no word timestamps pretended)
  const rawTokens = fallbackText.trim().split(/\s+/).filter(Boolean);
  if (rawTokens.length === 0) return [];

  const chunks: string[] = [];
  for (let i = 0; i < rawTokens.length; i += maxWords) {
    chunks.push(rawTokens.slice(i, i + maxWords).join(' '));
  }

  const slot = clipDuration / chunks.length;
  return chunks.map((text, idx) => ({
    start: idx * slot,
    end: (idx + 1) * slot,
    text,
  }));
}

/**
 * Remaps transcript words/segments across multiple compilation moments into a unified [0..totalDur] timeline.
 */
export function buildCompilationCues(params: {
  allWords: TranscriptWord[];
  segments: TranscriptSegment[];
  moments: CompilationMoment[];
  wordsPerLine: number;
}): CaptionCue[] {
  const { allWords, segments, moments, wordsPerLine } = params;
  const mergedCues: CaptionCue[] = [];
  let timelineOffset = 0;

  for (const moment of moments) {
    const segDur = Math.max(0.5, moment.end - moment.start);
    const segText = segments
      .filter((s) => s.end > moment.start && s.start < moment.end)
      .map((s) => s.text)
      .join(' ');

    const localCues = splitTranscriptIntoCues(
      allWords,
      segText,
      moment.start,
      moment.end,
      wordsPerLine
    );

    for (const cue of localCues) {
      mergedCues.push({
        start: Number((cue.start + timelineOffset).toFixed(3)),
        end: Number((cue.end + timelineOffset).toFixed(3)),
        text: cue.text,
        emoji: cue.emoji,
        words: cue.words?.map((w) => ({
          word: w.word,
          start: Number((w.start + timelineOffset).toFixed(3)),
          end: Number((w.end + timelineOffset).toFixed(3)),
        })),
      });
    }

    timelineOffset += segDur;
  }

  return mergedCues;
}
