import fs from 'node:fs/promises';
import { GoogleGenAI, Type, type GenerateContentParameters } from '@google/genai';
import { config } from '../config.js';
import type {
  CaptionCue,
  CaptionStyle,
  CompilationMoment,
  HighlightCandidate,
  TranscriptSegment,
  ViralScoreBreakdown,
} from '../types.js';
import { normalizeLanguageCode } from './transcriptionService.js';

function getGeminiClient(): GoogleGenAI {
  if (!config.geminiApiKey || config.geminiApiKey.startsWith('your_')) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add a valid GEMINI_API_KEY to your .env file to enable AI highlight selection and smart reframing.'
    );
  }
  return new GoogleGenAI({ apiKey: config.geminiApiKey });
}

const FALLBACK_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-3.5-flash',
  'gemini-flash-latest',
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function classifyGeminiError(err: unknown): {
  transient: boolean;
  notFound: boolean;
  message: string;
} {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();

  const notFound =
    lower.includes('404') ||
    lower.includes('not_found') ||
    lower.includes('is no longer available');

  const transient =
    !notFound &&
    (lower.includes('503') ||
      lower.includes('429') ||
      lower.includes('500') ||
      lower.includes('unavailable') ||
      lower.includes('high demand') ||
      lower.includes('overloaded') ||
      lower.includes('resource_exhausted') ||
      lower.includes('rate limit') ||
      lower.includes('timeout'));

  return { transient, notFound, message };
}

export async function generateWithGeminiFallback(
  params: Omit<GenerateContentParameters, 'model'>
): Promise<string> {
  const ai = getGeminiClient();
  const candidates = Array.from(new Set([config.geminiModel, ...FALLBACK_GEMINI_MODELS]));
  let lastError: unknown;

  for (const model of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await ai.models.generateContent({
          ...params,
          model,
        });
        if (res.text) return res.text;
        throw new Error(`Empty response from Gemini model ${model}`);
      } catch (err) {
        lastError = err;
        const info = classifyGeminiError(err);
        if (info.notFound) {
          break;
        }
        if (info.transient && attempt === 0) {
          await sleep(1200 + Math.floor(Math.random() * 600));
          continue;
        }
        if (info.transient) {
          break;
        }
        throw err;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Gemini API is temporarily unavailable. Please try again shortly.');
}

export async function callGroqJsonFallback(prompt: string): Promise<string> {
  if (!config.groqApiKey || config.groqApiKey.startsWith('your_')) {
    throw new Error('Groq fallback key unavailable.');
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.groqApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: 'You are a precise JSON API. Return only valid JSON matching the user instructions.',
          },
          { role: 'user', content: prompt },
        ],
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('Groq LLM fallback returned empty content.');
      }
      return content;
    }

    if (res.status === 429 || res.status >= 500) {
      await sleep(1500 * (attempt + 1));
      continue;
    }

    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`Groq LLM fallback error (${res.status}): ${errText}`);
  }

  throw new Error('Groq LLM fallback failed after retries.');
}

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1).padStart(4, '0');
  return `${m}:${s}`;
}

function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  const overlap = Math.min(aEnd, bEnd) - Math.max(aStart, bStart);
  return overlap > 3.5;
}

/**
 * Compresses very dense Whisper segment lists into ~10-second readable blocks so
 * 20+ minute videos analyze rapidly in a single Gemini call without losing timestamps.
 */
function buildCompactTranscript(segments: TranscriptSegment[]): string {
  if (segments.length <= 160) {
    return segments
      .map((s) => `[${s.start.toFixed(1)}-${s.end.toFixed(1)}] ${s.text}`)
      .join('\n');
  }

  const blocks: string[] = [];
  let curStart = segments[0].start;
  let curEnd = segments[0].end;
  let curText: string[] = [segments[0].text];

  for (let i = 1; i < segments.length; i++) {
    const seg = segments[i];
    if (seg.end - curStart <= 11 && curText.join(' ').length < 220) {
      curEnd = seg.end;
      curText.push(seg.text);
    } else {
      blocks.push(`[${curStart.toFixed(1)}-${curEnd.toFixed(1)}] ${curText.join(' ')}`);
      curStart = seg.start;
      curEnd = seg.end;
      curText = [seg.text];
    }
  }
  blocks.push(`[${curStart.toFixed(1)}-${curEnd.toFixed(1)}] ${curText.join(' ')}`);
  return blocks.join('\n');
}

function findUncoveredRanges(
  existing: HighlightCandidate[],
  videoDuration: number,
  minClip: number
): Array<{ start: number; end: number }> {
  const sorted = [...existing].sort((a, b) => a.start - b.start);
  const gaps: Array<{ start: number; end: number }> = [];
  let cursor = 0;

  for (const item of sorted) {
    if (item.start - cursor >= minClip) {
      gaps.push({ start: Number(cursor.toFixed(1)), end: Number(item.start.toFixed(1)) });
    }
    cursor = Math.max(cursor, item.end);
  }
  if (videoDuration - cursor >= minClip) {
    gaps.push({ start: Number(cursor.toFixed(1)), end: Number(videoDuration.toFixed(1)) });
  }
  return gaps;
}

function clampScore(v: unknown, fallback = 82): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(99, Math.max(40, Math.round(n)));
}

function normalizeBreakdown(raw?: Partial<ViralScoreBreakdown>, overall = 85): ViralScoreBreakdown {
  return {
    hookStrength: clampScore(raw?.hookStrength, overall),
    emotionalIntensity: clampScore(raw?.emotionalIntensity, overall - 2),
    entertainmentValue: clampScore(raw?.entertainmentValue, overall - 1),
    dialogueQuality: clampScore(raw?.dialogueQuality, overall),
    visualInterest: clampScore(raw?.visualInterest, overall - 3),
    unexpectedMoments: clampScore(raw?.unexpectedMoments, overall - 4),
    shareability: clampScore(raw?.shareability, overall),
    contextCompleteness: clampScore(raw?.contextCompleteness, overall + 1),
    retentionPotential: clampScore(raw?.retentionPotential, overall),
  };
}

/**
 * Snaps raw clip timestamps to the nearest natural transcript segment boundary
 * within a small tolerance so clips avoid cutting mid-sentence.
 */
function snapToSegmentBoundaries(
  start: number,
  end: number,
  segments: TranscriptSegment[],
  videoDuration: number,
  minClip: number,
  maxClip: number
): { start: number; end: number } {
  let snappedStart = start;
  let snappedEnd = end;

  let bestStartDiff = 2.6;
  for (const seg of segments) {
    const diff = Math.abs(seg.start - start);
    if (diff < bestStartDiff) {
      bestStartDiff = diff;
      snappedStart = seg.start;
    }
  }

  let bestEndDiff = 2.8;
  for (const seg of segments) {
    const diff = Math.abs(seg.end - end);
    if (diff < bestEndDiff && seg.end - snappedStart >= minClip && seg.end - snappedStart <= maxClip) {
      bestEndDiff = diff;
      snappedEnd = seg.end;
    }
  }

  snappedStart = Math.max(0, snappedStart);
  snappedEnd = Math.min(videoDuration, snappedEnd);
  if (snappedEnd - snappedStart < minClip) {
    snappedEnd = Math.min(videoDuration, snappedStart + minClip);
    if (snappedEnd - snappedStart < minClip) {
      snappedStart = Math.max(0, snappedEnd - minClip);
    }
  } else if (snappedEnd - snappedStart > maxClip) {
    snappedEnd = snappedStart + maxClip;
  }

  return {
    start: Number(snappedStart.toFixed(2)),
    end: Number(snappedEnd.toFixed(2)),
  };
}

/**
 * Builds overlapping timeline chunks for very long videos so the entire source
 * from beginning to end is analyzed without skipping the middle or ending.
 */
function buildTimelineChunks(segments: TranscriptSegment[], chunkMinutes = 12, overlapSec = 45): TranscriptSegment[][] {
  if (segments.length <= 160) return [segments];

  const totalEnd = segments[segments.length - 1].end;
  const chunkDur = chunkMinutes * 60;
  if (totalEnd <= chunkDur + 60) return [segments];

  const chunks: TranscriptSegment[][] = [];
  let cursor = 0;
  while (cursor < totalEnd) {
    const winEnd = cursor + chunkDur;
    const slice = segments.filter((s) => s.end > cursor && s.start < winEnd);
    if (slice.length > 0) chunks.push(slice);
    if (winEnd >= totalEnd) break;
    cursor = winEnd - overlapSec;
  }
  return chunks.length > 0 ? chunks : [segments];
}

export async function selectHighlightsWithGemini(params: {
  segments: TranscriptSegment[];
  videoDuration: number;
  requestedCount: number;
  minClipDuration?: number;
  maxClipDuration?: number;
  sceneTimestamps?: number[];
  timelineFrames?: Array<{ time: number; framePath: string }>;
  videoTitle?: string;
}): Promise<{ highlights: HighlightCandidate[]; availabilityNotice?: string }> {
  const {
    segments,
    videoDuration,
    requestedCount,
    minClipDuration = 30,
    maxClipDuration = 45,
    sceneTimestamps = [],
    timelineFrames = [],
    videoTitle,
  } = params;

  if (segments.length === 0) {
    throw new Error('No spoken dialogue was detected in this video, so AI highlights could not be extracted.');
  }

  const safeMin = Math.max(10, Math.min(60, Math.round(minClipDuration)));
  const safeMax = Math.max(safeMin + 5, Math.min(90, Math.round(maxClipDuration)));
  const minClip =
    videoDuration < safeMin
      ? Math.max(5, Math.floor(videoDuration))
      : requestedCount >= 15 && videoDuration < requestedCount * safeMin
        ? Math.max(18, safeMin - 6)
        : safeMin;
  const maxClip = videoDuration < safeMin ? Math.floor(videoDuration) : safeMax;
  const maxPossibleNonOverlapping = Math.max(1, Math.floor(videoDuration / minClip));
  const targetCount = Math.min(requestedCount, maxPossibleNonOverlapping);

  const sceneHint =
    sceneTimestamps.length > 0
      ? `Detected visual scene transitions (seconds): ${sceneTimestamps.slice(0, 35).join(', ')}.`
      : '';

  const buildContents = async (promptText: string, includeFrames: boolean) => {
    if (!includeFrames || timelineFrames.length === 0) return promptText;
    const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];
    for (const f of timelineFrames.slice(0, 6)) {
      try {
        const buf = await fs.readFile(f.framePath);
        parts.push({ text: `Sampled video frame at t=${f.time.toFixed(1)}s:` });
        parts.push({ inlineData: { mimeType: 'image/jpeg', data: buf.toString('base64') } });
      } catch {
        // Ignore unreadable frame
      }
    }
    parts.push({ text: promptText });
    return parts;
  };

  type RawHighlightItem = {
    title: string;
    hook: string;
    reason: string;
    category?: string;
    viralScore: number;
    scoreBreakdown?: Partial<ViralScoreBreakdown>;
    start: number;
    end: number;
  };

  const requestHighlightBatch = async (
    countNeeded: number,
    transcriptSlice: string,
    constraintNote: string,
    includeFrames = true
  ): Promise<RawHighlightItem[]> => {
    const prompt = `You are a Viral Moment Intelligence Engine analyzing the COMPLETE source video${videoTitle ? ` titled "${videoTitle}"` : ''} (total duration: ${videoDuration.toFixed(1)}s / ${formatSec(videoDuration)}).
${sceneHint}

TASK:
Analyze the ENTIRE timeline (beginning, middle, and ending — NEVER pick clips only from the start) and select ${countNeeded} non-overlapping high-retention moments for vertical Shorts.

EVALUATION CRITERIA (score 0-100 as AI-estimated viral potential):
- hookStrength, emotionalIntensity, entertainmentValue, dialogueQuality, visualInterest, unexpectedMoments, shareability, contextCompleteness, retentionPotential.

STRICT RULES:
1. Return up to ${countNeeded} distinct moments spread across the entire timeline.
2. Each clip MUST be between ${minClip} and ${maxClip} seconds long.
3. Clips MUST start cleanly on an engaging hook / complete sentence and end on a meaningful payoff (never cut mid-sentence).
4. Avoid silent gaps, repetitive moments, or overlapping timestamps.
5. ${constraintNote}
6. Return JSON matching the schema.

TRANSCRIPT:
${transcriptSlice}`;

    let rawJson: string;
    try {
      const contents = await buildContents(prompt, includeFrames);
      rawJson = await generateWithGeminiFallback({
        contents,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              highlights: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    hook: { type: Type.STRING },
                    reason: { type: Type.STRING },
                    category: { type: Type.STRING },
                    viralScore: { type: Type.NUMBER },
                    scoreBreakdown: {
                      type: Type.OBJECT,
                      properties: {
                        hookStrength: { type: Type.NUMBER },
                        emotionalIntensity: { type: Type.NUMBER },
                        entertainmentValue: { type: Type.NUMBER },
                        dialogueQuality: { type: Type.NUMBER },
                        visualInterest: { type: Type.NUMBER },
                        unexpectedMoments: { type: Type.NUMBER },
                        shareability: { type: Type.NUMBER },
                        contextCompleteness: { type: Type.NUMBER },
                        retentionPotential: { type: Type.NUMBER },
                      },
                    },
                    start: { type: Type.NUMBER },
                    end: { type: Type.NUMBER },
                  },
                  required: ['title', 'hook', 'reason', 'viralScore', 'start', 'end'],
                },
              },
            },
            required: ['highlights'],
          },
        },
      });
    } catch (geminiErr) {
      const info = classifyGeminiError(geminiErr);
      if (info.transient && config.groqApiKey && !config.groqApiKey.startsWith('your_')) {
        rawJson = await callGroqJsonFallback(
          `${prompt}\nReturn JSON: {"highlights":[{"title":"...","hook":"...","reason":"...","category":"Emotional","viralScore":90,"start":12.5,"end":46.0}]}`
        );
      } else {
        throw geminiErr;
      }
    }

    const parsed = JSON.parse(rawJson || '{}') as { highlights?: RawHighlightItem[] };
    return parsed.highlights ?? [];
  };

  const candidates: HighlightCandidate[] = [];
  const ingestRaw = (items: RawHighlightItem[]) => {
    for (const item of items) {
      let start = Math.max(0, Number(item.start));
      let end = Math.min(videoDuration, Number(item.end));
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;

      const snapped = snapToSegmentBoundaries(start, end, segments, videoDuration, minClip, maxClip);
      start = snapped.start;
      end = snapped.end;

      const overlaps = candidates.some((v) => intervalsOverlap(start, end, v.start, v.end));
      if (overlaps) continue;

      const score = Math.min(99, Math.max(55, Math.round(item.viralScore || 84)));
      candidates.push({
        index: candidates.length + 1,
        title: (item.title || '').trim() || `Highlight #${candidates.length + 1}`,
        hook: (item.hook || '').trim(),
        reason: (item.reason || '').trim(),
        category: (item.category || '').trim() || 'High Retention',
        viralScore: score,
        scoreBreakdown: normalizeBreakdown(item.scoreBreakdown, score),
        start,
        end,
      });
    }
  };

  const timelineChunks = buildTimelineChunks(segments);
  if (timelineChunks.length === 1) {
    const firstBatch = await requestHighlightBatch(
      targetCount,
      buildCompactTranscript(timelineChunks[0]),
      'Cover the beginning, middle, and climax evenly so you reach the full requested clip count.',
      true
    );
    ingestRaw(firstBatch);
  } else {
    // Analyze overlapping chunks across the entire long video, then rank globally
    const perChunkTarget = Math.max(2, Math.ceil((targetCount + 2) / timelineChunks.length));
    for (let ci = 0; ci < timelineChunks.length; ci++) {
      const chunkSegs = timelineChunks[ci];
      const chunkBatch = await requestHighlightBatch(
        perChunkTarget,
        buildCompactTranscript(chunkSegs),
        `This is timeline segment ${ci + 1} of ${timelineChunks.length} (${chunkSegs[0].start.toFixed(0)}s–${chunkSegs[chunkSegs.length - 1].end.toFixed(0)}s). Pick the strongest non-overlapping moments in this range.`,
        ci === 0
      );
      ingestRaw(chunkBatch);
    }
  }

  // Gap-fill pass if fewer than requested moments were found
  if (candidates.length < targetCount) {
    const gaps = findUncoveredRanges(candidates, videoDuration, minClip);
    if (gaps.length > 0) {
      const remaining = targetCount - candidates.length;
      const gapSegments = segments.filter((s) =>
        gaps.some((g) => s.end > g.start && s.start < g.end)
      );
      if (gapSegments.length > 0) {
        const gapList = gaps.map((g) => `[${g.start}s-${g.end}s]`).join(', ');
        try {
          const extra = await requestHighlightBatch(
            remaining,
            buildCompactTranscript(gapSegments),
            `ONLY pick timestamps inside these uncovered ranges: ${gapList}.`,
            false
          );
          ingestRaw(extra);
        } catch {
          // Keep candidates found so far
        }
      }
    }
  }

  if (candidates.length === 0) {
    throw new Error('AI could not identify valid non-overlapping highlight segments from this video.');
  }

  // Rank highest-to-lowest AI viral potential so Short 1 is #1 ranked moment
  const ranked = [...candidates]
    .sort((a, b) => b.viralScore - a.viralScore)
    .slice(0, targetCount)
    .map((v, idx) => ({ ...v, index: idx + 1 }));

  const availabilityNotice =
    ranked.length < requestedCount
      ? `Generated ${ranked.length} of ${requestedCount} requested Shorts because the source duration (${videoDuration.toFixed(0)}s) only supports ${ranked.length} non-overlapping ${minClip}–${maxClip}s moments.`
      : undefined;

  return { highlights: ranked, availabilityNotice };
}

/**
 * Independently selects 4-6 high-impact punchy moments across the ENTIRE video
 * for the <= 30-second "AI Ultimate Viral Compilation – Bonus Video".
 */
export async function selectCompilationMomentsWithGemini(params: {
  segments: TranscriptSegment[];
  videoDuration: number;
  sceneTimestamps?: number[];
  videoTitle?: string;
}): Promise<{
  viralScore: number;
  scoreBreakdown: ViralScoreBreakdown;
  reason: string;
  moments: CompilationMoment[];
  insufficientMaterialNote?: string;
}> {
  const { segments, videoDuration, sceneTimestamps = [], videoTitle } = params;
  const compactTranscript = buildCompactTranscript(segments);
  const sceneHint =
    sceneTimestamps.length > 0
      ? `Scene transitions (seconds): ${sceneTimestamps.slice(0, 30).join(', ')}.`
      : '';

  const prompt = `You are creating the "AI Ultimate Viral Compilation – Bonus Video" from the COMPLETE source video${videoTitle ? ` titled "${videoTitle}"` : ''} (duration: ${videoDuration.toFixed(1)}s).
${sceneHint}

TASK:
Independently analyze the ENTIRE transcript and select 4 to 6 short, high-impact moments (each 4.0 to 7.5 seconds long) that combine into ONE cohesive, fast-paced 24–30 second highlight trailer!
HARD RULES:
1. Total combined duration of all selected moments MUST NOT exceed 30.0 seconds (aim for 26–29.5s).
2. Moments must be distinct and drawn from DIFFERENT parts of the video (beginning, middle, climax) — do NOT repeat one scene.
3. Prioritize the strongest opening hook first, followed by emotional, funny, surprising, or dramatic peaks, ending on a strong punchline.
4. Keep complete phrases so dialogue makes sense.
5. If the source lacks enough strong moments for ~25-30s, set insufficientMaterialNote honestly rather than padding weak content.

TRANSCRIPT:
${compactTranscript}`;

  let parsed: {
    viralScore?: number;
    scoreBreakdown?: Partial<ViralScoreBreakdown>;
    reason?: string;
    insufficientMaterialNote?: string;
    moments?: Array<{ start: number; end: number; reason?: string }>;
  } = {};

  try {
    const rawJson = await generateWithGeminiFallback({
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            viralScore: { type: Type.NUMBER },
            reason: { type: Type.STRING },
            insufficientMaterialNote: { type: Type.STRING },
            scoreBreakdown: {
              type: Type.OBJECT,
              properties: {
                hookStrength: { type: Type.NUMBER },
                emotionalIntensity: { type: Type.NUMBER },
                entertainmentValue: { type: Type.NUMBER },
                dialogueQuality: { type: Type.NUMBER },
                visualInterest: { type: Type.NUMBER },
                unexpectedMoments: { type: Type.NUMBER },
                shareability: { type: Type.NUMBER },
                contextCompleteness: { type: Type.NUMBER },
                retentionPotential: { type: Type.NUMBER },
              },
            },
            moments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  start: { type: Type.NUMBER },
                  end: { type: Type.NUMBER },
                  reason: { type: Type.STRING },
                },
                required: ['start', 'end', 'reason'],
              },
            },
          },
          required: ['viralScore', 'reason', 'moments'],
        },
      },
    });
    parsed = JSON.parse(rawJson || '{}');
  } catch {
    // Fallback below will construct moments deterministically from segments across start/middle/end
  }

  const chosen: CompilationMoment[] = [];
  let totalDur = 0;

  for (const m of parsed.moments ?? []) {
    if (totalDur >= 29.2) break;
    const s = Math.max(0, Number(m.start));
    let e = Math.min(videoDuration, Number(m.end));
    if (!Number.isFinite(s) || !Number.isFinite(e) || e - s < 2.0) continue;
    if (e - s > 8.5) e = s + 7.0;
    if (totalDur + (e - s) > 30.0) {
      e = s + (30.0 - totalDur);
    }
    if (e - s < 2.2) continue;

    const overlaps = chosen.some((c) => Math.min(c.end, e) - Math.max(c.start, s) > 1.5);
    if (overlaps) continue;

    chosen.push({
      start: Number(s.toFixed(2)),
      end: Number(e.toFixed(2)),
      reason: (m.reason || '').trim() || 'High-impact compilation highlight',
    });
    totalDur += e - s;
  }

  // Deterministic spread fallback if Gemini failed or returned < 2 moments
  if (chosen.length === 0 && segments.length > 0) {
    const sampleIndices = [0, Math.floor(segments.length * 0.35), Math.floor(segments.length * 0.68), segments.length - 1];
    for (const idx of sampleIndices) {
      if (totalDur >= 28.5) break;
      const seg = segments[Math.min(segments.length - 1, Math.max(0, idx))];
      const s = seg.start;
      const maxTake = Math.min(7.0, 30.0 - totalDur, videoDuration - s);
      if (maxTake < 2.5) continue;
      const e = s + maxTake;
      if (chosen.some((c) => Math.min(c.end, e) - Math.max(c.start, s) > 1.0)) continue;
      chosen.push({
        start: Number(s.toFixed(2)),
        end: Number(e.toFixed(2)),
        reason: 'Key spoken moment sampled across timeline',
      });
      totalDur += maxTake;
    }
  }

  const score = clampScore(parsed.viralScore, 91);
  const insufficientNote =
    parsed.insufficientMaterialNote?.trim() ||
    (totalDur < 15
      ? `Source video only provided ${totalDur.toFixed(1)}s of distinct highlight material (kept under the 30s hard limit without padding weak footage).`
      : undefined);

  return {
    viralScore: score,
    scoreBreakdown: normalizeBreakdown(parsed.scoreBreakdown, score),
    reason:
      parsed.reason?.trim() ||
      'Independently curated multi-moment compilation combining the strongest hooks, emotional reactions, and payoffs across the full video.',
    moments: chosen,
    insufficientMaterialNote: insufficientNote,
  };
}

/**
 * Detects horizontal focal centers (0.0 - 1.0) across many clips in batched Vision calls
 * so 20 Shorts take 1-2 fast calls instead of 20 sequential calls.
 */
export async function detectFocalPointsBatch(
  entries: Array<{ clipIndex: number; framePath: string }>
): Promise<Map<number, number>> {
  const result = new Map<number, number>();
  for (const e of entries) {
    result.set(e.clipIndex, 0.5);
  }
  if (entries.length === 0) return result;

  const batchSize = 10;
  for (let i = 0; i < entries.length; i += batchSize) {
    const batch = entries.slice(i, i + batchSize);
    try {
      const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];
      for (const item of batch) {
        const buf = await fs.readFile(item.framePath);
        parts.push({ text: `Frame for clipIndex ${item.clipIndex}:` });
        parts.push({
          inlineData: {
            mimeType: 'image/jpeg',
            data: buf.toString('base64'),
          },
        });
      }

      parts.push({
        text: `For each labeled video frame above, return the horizontal center position (focalX between 0.15 and 0.85) of the primary speaker or main subject so a vertical 9:16 crop keeps them centered (0.0=left edge, 0.5=center, 1.0=right edge).
Return JSON: {"items":[{"clipIndex":1,"focalX":0.5}]}.`,
      });

      const rawJson = await generateWithGeminiFallback({
        contents: parts,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    clipIndex: { type: Type.INTEGER },
                    focalX: { type: Type.NUMBER },
                  },
                  required: ['clipIndex', 'focalX'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const parsed = JSON.parse(rawJson || '{}') as {
        items?: Array<{ clipIndex: number; focalX: number }>;
      };
      for (const item of parsed.items ?? []) {
        if (typeof item.focalX === 'number' && Number.isFinite(item.focalX)) {
          result.set(item.clipIndex, Math.min(0.85, Math.max(0.15, item.focalX)));
        }
      }
    } catch {
      // Keep 0.5 centered fallback if vision fails transiently
    }
  }

  return result;
}

const FALLBACK_EMOJI_RULES: Array<[RegExp, string]> = [
  [/\b(money|million|thousand|dollar|cash|rich|win|won|prize)\b/i, '💰'],
  [/\b(crazy|insane|unbelievable|no way|what|shocking|omg)\b/i, '🤯'],
  [/\b(fire|burn|hot|explode|explosion|boom)\b/i, '🔥'],
  [/\b(win|winner|champion|trophy|beat|first)\b/i, '🏆'],
  [/\b(scared|terrifying|oh no|danger|trap|help)\b/i, '😱'],
  [/\b(laugh|funny|hilarious|haha|joke)\b/i, '😂'],
  [/\b(fast|quick|speed|run|hurry|seconds)\b/i, '⚡'],
  [/\b(love|heart|best|amazing|awesome)\b/i, '❤️'],
];

function applyKeywordEmojiFallback(cues: CaptionCue[]): CaptionCue[] {
  let lastEmojiIdx = -3;
  return cues.map((cue, idx) => {
    if (idx - lastEmojiIdx < 3) return cue;
    for (const [regex, emoji] of FALLBACK_EMOJI_RULES) {
      if (regex.test(cue.text)) {
        lastEmojiIdx = idx;
        return { ...cue, emoji };
      }
    }
    return cue;
  });
}

/**
 * Enriches all clips' captions in 1-2 fast batched calls instead of 20 sequential calls.
 * When spoken & caption languages are both English, Whisper's exact timed words and text
 * are NEVER altered — only tasteful emojis are attached to key cues.
 */
export async function enrichCaptionsBatch(params: {
  clipCues: Array<{ clipIndex: number; cues: CaptionCue[] }>;
  spokenLanguageCode: string;
  captionLanguageCode: string;
  captionStyle: CaptionStyle;
}): Promise<{
  updatedByClip: Map<number, CaptionCue[]>;
  effectiveLanguageCode: string;
  effectiveLanguageName: string;
}> {
  const { clipCues, spokenLanguageCode, captionLanguageCode, captionStyle } = params;
  const updatedByClip = new Map<number, CaptionCue[]>();

  const needsTranslation =
    captionLanguageCode !== 'original' &&
    captionLanguageCode.toLowerCase() !== spokenLanguageCode.toLowerCase();

  const targetLang = normalizeLanguageCode(
    needsTranslation ? captionLanguageCode : spokenLanguageCode
  );

  for (const entry of clipCues) {
    updatedByClip.set(entry.clipIndex, entry.cues);
  }

  // English-to-English path: preserve exact Whisper words & timings; attach emojis in 1 fast batch
  if (!needsTranslation) {
    const compactPayload = clipCues.map((c) => ({
      clipIndex: c.clipIndex,
      cues: c.cues.map((cue, cueIdx) => ({ cueIdx, text: cue.text })),
    }));

    if (compactPayload.every((c) => c.cues.length === 0)) {
      return {
        updatedByClip,
        effectiveLanguageCode: targetLang.code,
        effectiveLanguageName: targetLang.name,
      };
    }

    const prompt = `Pick a single fitting emoji for ONLY the most impactful ~25% of cues across these short video clips (never overload emojis; skip routine cues).
Do NOT rewrite text. Return ONLY cues that should get an emoji.
Return JSON: {"tags":[{"clipIndex":1,"cueIdx":0,"emoji":"🔥"}]}.

Clips:
${JSON.stringify(compactPayload)}`;

    try {
      let rawJson: string;
      try {
        rawJson = await generateWithGeminiFallback({
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                tags: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      clipIndex: { type: Type.INTEGER },
                      cueIdx: { type: Type.INTEGER },
                      emoji: { type: Type.STRING },
                    },
                    required: ['clipIndex', 'cueIdx', 'emoji'],
                  },
                },
              },
              required: ['tags'],
            },
          },
        });
      } catch (err) {
        const info = classifyGeminiError(err);
        if (info.transient && config.groqApiKey && !config.groqApiKey.startsWith('your_')) {
          rawJson = await callGroqJsonFallback(prompt);
        } else {
          throw err;
        }
      }

      const parsed = JSON.parse(rawJson || '{}') as {
        tags?: Array<{ clipIndex: number; cueIdx: number; emoji: string }>;
      };

      const emojiLookup = new Map<string, string>();
      for (const t of parsed.tags ?? []) {
        const clean = (t.emoji || '').trim();
        if (clean) emojiLookup.set(`${t.clipIndex}:${t.cueIdx}`, clean);
      }

      for (const entry of clipCues) {
        updatedByClip.set(
          entry.clipIndex,
          entry.cues.map((cue, cueIdx) => ({
            ...cue,
            emoji: emojiLookup.get(`${entry.clipIndex}:${cueIdx}`),
          }))
        );
      }
    } catch {
      // Never fail or stall on optional emoji tagging; apply fast keyword emoji fallback
      for (const entry of clipCues) {
        updatedByClip.set(entry.clipIndex, applyKeywordEmojiFallback(entry.cues));
      }
    }

    return {
      updatedByClip,
      effectiveLanguageCode: targetLang.code,
      effectiveLanguageName: targetLang.name,
    };
  }

  // Translation path (only when user explicitly selects a different caption language)
  const chunkSize = 6;
  for (let i = 0; i < clipCues.length; i += chunkSize) {
    const batch = clipCues.slice(i, i + chunkSize);
    const payload = batch.map((c) => ({
      clipIndex: c.clipIndex,
      cues: c.cues.map((cue, cueIdx) => ({ cueIdx, text: cue.text })),
    }));

    const prompt = `You are a short-form video caption translator.
Translate all cues from ${normalizeLanguageCode(spokenLanguageCode).name} into ${targetLang.name} (${captionStyle} style), preserving natural punchiness and meaning.
Add a single fitting emoji to ~25% of impactful cues ("" on others).
Return JSON: {"clips":[{"clipIndex":1,"items":[{"cueIdx":0,"text":"...","emoji":""}]}]}.

Input:
${JSON.stringify(payload)}`;

    let rawJson: string;
    try {
      rawJson = await generateWithGeminiFallback({
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              clips: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    clipIndex: { type: Type.INTEGER },
                    items: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          cueIdx: { type: Type.INTEGER },
                          text: { type: Type.STRING },
                          emoji: { type: Type.STRING },
                        },
                        required: ['cueIdx', 'text', 'emoji'],
                      },
                    },
                  },
                  required: ['clipIndex', 'items'],
                },
              },
            },
            required: ['clips'],
          },
        },
      });
    } catch (geminiErr) {
      const info = classifyGeminiError(geminiErr);
      if (info.transient && config.groqApiKey && !config.groqApiKey.startsWith('your_')) {
        rawJson = await callGroqJsonFallback(prompt);
      } else {
        throw geminiErr;
      }
    }

    const parsed = JSON.parse(rawJson || '{}') as {
      clips?: Array<{
        clipIndex: number;
        items: Array<{ cueIdx: number; text: string; emoji: string }>;
      }>;
    };

    for (const clipRes of parsed.clips ?? []) {
      const orig = batch.find((b) => b.clipIndex === clipRes.clipIndex);
      if (!orig) continue;
      const byIdx = new Map(clipRes.items.map((it) => [it.cueIdx, it]));
      updatedByClip.set(
        clipRes.clipIndex,
        orig.cues.map((cue, cueIdx) => {
          const tr = byIdx.get(cueIdx);
          if (!tr) return { ...cue, words: undefined };
          return {
            start: cue.start,
            end: cue.end,
            text: (tr.text || '').trim() || cue.text,
            emoji: tr.emoji?.trim() || undefined,
            words: undefined,
          };
        })
      );
    }
  }

  return {
    updatedByClip,
    effectiveLanguageCode: targetLang.code,
    effectiveLanguageName: targetLang.name,
  };
}
