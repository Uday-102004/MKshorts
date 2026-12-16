import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Type } from '@google/genai';
import { config } from '../config.js';
import type { FocalKeyframe, FramingMode } from '../types.js';
import { extractSingleFrame } from './ffmpegService.js';
import { generateWithGeminiFallback } from './geminiService.js';

export interface ClipTrackInput {
  clipIndex: number;
  start: number;
  end: number;
}

export interface ClipTrackingResult {
  clipIndex: number;
  keyframes: FocalKeyframe[];
  avgFocalX: number;
  avgFocalY: number;
  peopleDetected: number;
  summary: string;
}

interface FrameSample {
  clipIndex: number;
  sampleIndex: number;
  relTime: number;
  absTime: number;
  framePath: string;
}

const SAMPLE_FRACTIONS = [0.08, 0.28, 0.5, 0.72, 0.92];

function clampNorm(val: number, min = 0.1, max = 0.9): number {
  if (!Number.isFinite(val)) return 0.5;
  return Math.min(max, Math.max(min, val));
}

/**
 * Smooths raw keyframe coordinates with a deadzone, 3-point filter, and velocity cap
 * so the camera pans smoothly without sudden jumps or jitter.
 */
export function smoothKeyframes(raw: FocalKeyframe[]): FocalKeyframe[] {
  if (raw.length === 0) return [];
  const sorted = [...raw].sort((a, b) => a.time - b.time);
  if (sorted.length === 1) return sorted;

  // 1. Suppress tiny jitter (< 0.045) relative to previous accepted point
  const deadzoned: FocalKeyframe[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const prev = deadzoned[deadzoned.length - 1];
    const cur = sorted[i];
    const nextX = Math.abs(cur.focalX - prev.focalX) < 0.045 ? prev.focalX : cur.focalX;
    const nextY = Math.abs(cur.focalY - prev.focalY) < 0.045 ? prev.focalY : cur.focalY;
    deadzoned.push({ ...cur, focalX: nextX, focalY: nextY });
  }

  // 2. Weighted 3-point moving average [0.25, 0.5, 0.25]
  const averaged = deadzoned.map((item, idx) => {
    const left = deadzoned[Math.max(0, idx - 1)];
    const right = deadzoned[Math.min(deadzoned.length - 1, idx + 1)];
    return {
      ...item,
      focalX: Number((0.25 * left.focalX + 0.5 * item.focalX + 0.25 * right.focalX).toFixed(3)),
      focalY: Number((0.25 * left.focalY + 0.5 * item.focalY + 0.25 * right.focalY).toFixed(3)),
    };
  });

  // 3. Velocity clamp (max 0.16 normalized units per second) to guarantee smooth camera-follow motion
  const maxRatePerSec = 0.16;
  const clamped: FocalKeyframe[] = [averaged[0]];
  for (let i = 1; i < averaged.length; i++) {
    const prev = clamped[clamped.length - 1];
    const cur = averaged[i];
    const dt = Math.max(0.5, cur.time - prev.time);
    const maxStep = maxRatePerSec * dt;
    const dx = Math.max(-maxStep, Math.min(maxStep, cur.focalX - prev.focalX));
    const dy = Math.max(-maxStep, Math.min(maxStep, cur.focalY - prev.focalY));
    clamped.push({
      ...cur,
      focalX: Number(clampNorm(prev.focalX + dx).toFixed(3)),
      focalY: Number(clampNorm(prev.focalY + dy, 0.15, 0.85).toFixed(3)),
    });
  }

  return clamped;
}

async function detectWithLocalOpenCV(
  samples: FrameSample[],
  framingMode: FramingMode
): Promise<Map<string, { focalX: number; focalY: number; peopleCount: number }> | null> {
  if (samples.length === 0) return null;

  const pythonBin = process.platform === 'win32' ? 'python' : 'python3';
  const pyScript = `
import json, sys
try:
    import cv2
except Exception:
    sys.exit(2)

mode = sys.argv[1]
paths = json.loads(sys.argv[2])
face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
upper_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_upperbody.xml')
hog = cv2.HOGDescriptor()
hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())

results = []
for item in paths:
    img = cv2.imread(item['framePath'])
    if img is None:
        continue
    h, w = img.shape[:2]
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    faces = face_cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=4, minSize=(24, 24))
    boxes = list(faces) if len(faces) > 0 else []
    if len(boxes) == 0 and mode != 'face_focus':
        uppers = upper_cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=3, minSize=(40, 40))
        boxes = list(uppers) if len(uppers) > 0 else []
    if len(boxes) == 0:
        rects, _ = hog.detectMultiScale(img, winStride=(8, 8), padding=(8, 8), scale=1.05)
        boxes = list(rects) if len(rects) > 0 else []
    if len(boxes) > 0:
        if len(boxes) >= 2:
            xs = [x + bw / 2.0 for (x, y, bw, bh) in boxes[:2]]
            ys = [y + bh * (0.45 if mode == 'face_focus' else 0.5) for (x, y, bw, bh) in boxes[:2]]
            fx = sum(xs) / len(xs) / w
            fy = sum(ys) / len(ys) / h
        else:
            x, y, bw, bh = max(boxes, key=lambda b: b[2] * b[3])
            fx = (x + bw / 2.0) / w
            fy = (y + bh * (0.42 if mode == 'face_focus' else 0.5)) / h
        results.append({
            'key': item['key'],
            'focalX': round(float(fx), 3),
            'focalY': round(float(fy), 3),
            'peopleCount': int(len(boxes))
        })
print(json.dumps(results))
`.trim();

  const payload = JSON.stringify(
    samples.map((s) => ({
      key: `${s.clipIndex}:${s.sampleIndex}`,
      framePath: s.framePath,
    }))
  );

  return await new Promise((resolve) => {
    const child = spawn(pythonBin, ['-c', pyScript, framingMode, payload], { windowsHide: true });
    let stdout = '';
    const timer = setTimeout(() => {
      child.kill();
      resolve(null);
    }, 15000);

    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString('utf8');
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0 || !stdout.trim()) {
        resolve(null);
        return;
      }
      try {
        const parsed = JSON.parse(stdout) as Array<{
          key: string;
          focalX: number;
          focalY: number;
          peopleCount: number;
        }>;
        const map = new Map<string, { focalX: number; focalY: number; peopleCount: number }>();
        for (const item of parsed) {
          map.set(item.key, {
            focalX: clampNorm(item.focalX),
            focalY: clampNorm(item.focalY, 0.15, 0.85),
            peopleCount: Math.max(0, item.peopleCount || 1),
          });
        }
        resolve(map);
      } catch {
        resolve(null);
      }
    });
  });
}

async function detectWithGeminiVision(
  samples: FrameSample[],
  framingMode: FramingMode
): Promise<Map<string, { focalX: number; focalY: number; peopleCount: number }>> {
  const result = new Map<string, { focalX: number; focalY: number; peopleCount: number }>();
  if (samples.length === 0 || !config.geminiApiKey || config.geminiApiKey.startsWith('your_')) {
    return result;
  }

  const modeInstruction =
    framingMode === 'face_focus'
      ? `MODE: FACE FOCUS.
- Locate the active speaker or primary person's FACE (eyes/head center).
- Return focalX (0.0=left..1.0=right) and focalY (0.0=top..1.0=bottom) centered squarely on the face so the head and eyes are never cut off.`
      : framingMode === 'conversation'
        ? `MODE: CONVERSATION MODE.
- Detect all speakers/participants having a conversation in the frame.
- If 2+ people are conversing, position focalX/focalY so both faces & upper bodies stay visible inside a vertical frame; if one person is clearly speaking/prominent and far apart, prioritize the active speaker without cutting off their head.`
        : `MODE: AI SMART CENTER.
- Locate the main human character, their face, upper body, and primary action/object.
- Keep the character's head, face, and key action comfortably centered without cutting off the head.
- If 2 people are having a conversation, set focalX/focalY to keep BOTH people visible whenever possible.`;

  const batchSize = 10;
  for (let i = 0; i < samples.length; i += batchSize) {
    const batch = samples.slice(i, i + batchSize);
    try {
      const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];
      for (const item of batch) {
        const buf = await fs.readFile(item.framePath);
        parts.push({ text: `Frame id="${item.clipIndex}:${item.sampleIndex}":` });
        parts.push({
          inlineData: {
            mimeType: 'image/jpeg',
            data: buf.toString('base64'),
          },
        });
      }

      parts.push({
        text: `${modeInstruction}

For each labeled video frame above, return:
- id: exact frame id string
- focalX: normalized horizontal subject center in [0.12, 0.88] (0.5 = horizontal center)
- focalY: normalized vertical subject/face center in [0.18, 0.80] (0.38 = upper-center human head/torso)
- peopleCount: integer number of visible people/characters (0 if none)

Return JSON matching: {"items":[{"id":"1:0","focalX":0.5,"focalY":0.38,"peopleCount":1}]}.`,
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
                    id: { type: Type.STRING },
                    focalX: { type: Type.NUMBER },
                    focalY: { type: Type.NUMBER },
                    peopleCount: { type: Type.INTEGER },
                  },
                  required: ['id', 'focalX', 'focalY', 'peopleCount'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const parsed = JSON.parse(rawJson || '{}') as {
        items?: Array<{ id: string; focalX: number; focalY: number; peopleCount: number }>;
      };

      for (const item of parsed.items ?? []) {
        if (item.id && Number.isFinite(item.focalX)) {
          result.set(item.id, {
            focalX: clampNorm(item.focalX, 0.12, 0.88),
            focalY: clampNorm(item.focalY ?? 0.4, 0.18, 0.82),
            peopleCount: Math.max(0, Math.round(item.peopleCount ?? 1)),
          });
        }
      }
    } catch {
      // Allow OpenCV or centered fallback for this batch
    }
  }

  return result;
}

/**
 * Tracks the primary character / speaker across multiple keyframes per Short clip,
 * producing smooth camera-follow trajectories for FFmpeg crop panning.
 */
export async function trackClipsSubjects(params: {
  sourcePath: string;
  clips: ClipTrackInput[];
  framesDir: string;
  framingMode: FramingMode;
  manualFocalX?: number;
  manualFocalY?: number;
}): Promise<Map<number, ClipTrackingResult>> {
  const {
    sourcePath,
    clips,
    framesDir,
    framingMode,
    manualFocalX = 0.5,
    manualFocalY = 0.45,
  } = params;

  const results = new Map<number, ClipTrackingResult>();

  if (framingMode === 'manual') {
    const mx = clampNorm(manualFocalX, 0.05, 0.95);
    const my = clampNorm(manualFocalY, 0.05, 0.95);
    for (const clip of clips) {
      results.set(clip.clipIndex, {
        clipIndex: clip.clipIndex,
        keyframes: [{ time: 0, focalX: mx, focalY: my }],
        avgFocalX: mx,
        avgFocalY: my,
        peopleDetected: 0,
        summary: `Manual framing (${Math.round(mx * 100)}% X, ${Math.round(my * 100)}% Y)`,
      });
    }
    return results;
  }

  await fs.mkdir(framesDir, { recursive: true });
  const samples: FrameSample[] = [];

  // Extract 5 evenly spaced keyframes per clip in parallel (max 6 workers)
  const tasks: FrameSample[] = [];
  for (const clip of clips) {
    const dur = Math.max(1, clip.end - clip.start);
    SAMPLE_FRACTIONS.forEach((frac, sampleIndex) => {
      const relTime = Number((dur * frac).toFixed(2));
      const absTime = clip.start + relTime;
      tasks.push({
        clipIndex: clip.clipIndex,
        sampleIndex,
        relTime,
        absTime,
        framePath: path.join(framesDir, `track_c${clip.clipIndex}_f${sampleIndex}.jpg`),
      });
    });
  }

  let cursor = 0;
  const workers = Array.from({ length: Math.min(6, tasks.length) }, async () => {
    while (cursor < tasks.length) {
      const item = tasks[cursor++];
      try {
        await extractSingleFrame(sourcePath, item.absTime, item.framePath);
        samples.push(item);
      } catch {
        // Ignore single frame failure
      }
    }
  });
  await Promise.all(workers);

  let detections = await detectWithGeminiVision(samples, framingMode);

  // If Gemini Vision returned no detections (or key missing), try optional OpenCV local fallback
  const missingSamples = samples.filter((s) => !detections.has(`${s.clipIndex}:${s.sampleIndex}`));
  if (missingSamples.length > 0) {
    const cvDetections = await detectWithLocalOpenCV(missingSamples, framingMode);
    if (cvDetections) {
      for (const [k, v] of cvDetections.entries()) {
        detections.set(k, v);
      }
    }
  }

  for (const clip of clips) {
    const clipSamples = samples
      .filter((s) => s.clipIndex === clip.clipIndex)
      .sort((a, b) => a.relTime - b.relTime);

    const rawKeyframes: FocalKeyframe[] = [];
    let maxPeople = 0;

    for (const s of clipSamples) {
      const det = detections.get(`${s.clipIndex}:${s.sampleIndex}`);
      if (det) {
        maxPeople = Math.max(maxPeople, det.peopleCount);
        rawKeyframes.push({
          time: s.relTime,
          focalX: det.focalX,
          focalY: det.focalY,
          peopleCount: det.peopleCount,
        });
      }
    }

    if (rawKeyframes.length === 0) {
      // Graceful fallback to centered framing
      results.set(clip.clipIndex, {
        clipIndex: clip.clipIndex,
        keyframes: [{ time: 0, focalX: 0.5, focalY: 0.42, peopleCount: 0 }],
        avgFocalX: 0.5,
        avgFocalY: 0.42,
        peopleDetected: 0,
        summary: 'Centered fallback framing (no clear face/subject detected)',
      });
      continue;
    }

    const smoothed = smoothKeyframes(rawKeyframes);
    const avgX = Number(
      (smoothed.reduce((sum, k) => sum + k.focalX, 0) / smoothed.length).toFixed(3)
    );
    const avgY = Number(
      (smoothed.reduce((sum, k) => sum + k.focalY, 0) / smoothed.length).toFixed(3)
    );

    const modeLabel =
      framingMode === 'face_focus'
        ? 'Face Focus'
        : framingMode === 'conversation'
          ? 'Conversation Mode'
          : 'AI Smart Center';
    const peopleText =
      maxPeople >= 2
        ? `${maxPeople} speakers tracked smoothly`
        : maxPeople === 1
          ? 'Main character tracked smoothly'
          : 'Subject centered';

    results.set(clip.clipIndex, {
      clipIndex: clip.clipIndex,
      keyframes: smoothed,
      avgFocalX: avgX,
      avgFocalY: avgY,
      peopleDetected: maxPeople,
      summary: `${modeLabel}: ${peopleText}`,
    });
  }

  return results;
}
