import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import type { FocalKeyframe, FrameAspectRatio, VideoProbeInfo, VideoQuality } from '../types.js';

function runProcess(
  bin: string,
  args: string[],
  onStderrLine?: (line: string) => void
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    let stderrBuf = '';

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stderr += text;
      if (onStderrLine) {
        stderrBuf += text;
        const lines = stderrBuf.split(/[\r\n]+/);
        stderrBuf = lines.pop() ?? '';
        for (const line of lines) {
          if (line.trim()) onStderrLine(line.trim());
        }
      }
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to start ${path.basename(bin)}: ${err.message}`));
    });

    child.on('close', (code) => {
      if (onStderrLine && stderrBuf.trim()) {
        onStderrLine(stderrBuf.trim());
      }
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        const tail = stderr.trim().split('\n').slice(-8).join('\n');
        reject(new Error(`${path.basename(bin)} exited with code ${code}: ${tail}`));
      }
    });
  });
}

function parseFrameRate(raw?: string): number {
  if (!raw) return 30;
  if (raw.includes('/')) {
    const [num, den] = raw.split('/').map(Number);
    if (den > 0 && Number.isFinite(num / den)) return num / den;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
}

export async function probeVideo(videoPath: string): Promise<VideoProbeInfo> {
  const { stdout } = await runProcess(config.ffprobePath, [
    '-v',
    'quiet',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    videoPath,
  ]);

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string; bit_rate?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
      r_frame_rate?: string;
      sample_rate?: string;
      duration?: string;
    }>;
  };

  const streams = parsed.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');

  if (!videoStream || !videoStream.width || !videoStream.height) {
    throw new Error('No valid video stream found in the provided file.');
  }

  const duration = Number(parsed.format?.duration || videoStream.duration || 0);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('Could not determine video duration.');
  }

  return {
    duration,
    width: videoStream.width,
    height: videoStream.height,
    fps: parseFrameRate(videoStream.avg_frame_rate || videoStream.r_frame_rate),
    hasAudio: Boolean(audioStream),
    audioCodec: audioStream?.codec_name,
    sampleRate: audioStream?.sample_rate ? Number(audioStream.sample_rate) : undefined,
    videoCodec: videoStream.codec_name,
    bitrate: parsed.format?.bit_rate ? Number(parsed.format.bit_rate) : undefined,
  };
}

function makeEven(n: number): number {
  const rounded = Math.floor(n);
  return Math.max(2, rounded - (rounded % 2));
}

export interface TargetResolution {
  width: number;
  height: number;
  label: string;
  use45Frame: boolean;
  cropW: number;
  cropH: number;
  fgW: number;
  fgH: number;
  bgCropW: number;
  bgCropH: number;
}

const ASPECT_RATIOS: Record<FrameAspectRatio, number> = {
  '9:16': 9 / 16,
  '4:5': 4 / 5,
  '1:1': 1,
  '4:3': 4 / 3,
  '16:9': 16 / 9,
};

/**
 * Computes genuine output dimensions without upscaling the foreground frame.
 * When outputAspect is '9:16', supports inner frame ratios (9:16 full-bleed, or 4:5 / 1:1 / 4:3 / 16:9 inside blurred 9:16).
 * When outputAspect is '1:1', '4:5', '16:9', or '4:3', produces that true output aspect ratio with subject-centered cropping/fill.
 */
export function computeTargetResolution(
  sourceW: number,
  sourceH: number,
  quality: VideoQuality,
  frameAspect: FrameAspectRatio = '4:5',
  outputAspect: FrameAspectRatio = '9:16'
): TargetResolution {
  const outputRatio = ASPECT_RATIOS[outputAspect] ?? 9 / 16;
  const sourceRatio = sourceW / sourceH;
  const is4kSource = sourceW > 2160 || sourceH > 1200;

  if (outputAspect !== '9:16') {
    const tierMaxLongSide: Record<VideoQuality, number> = {
      '720p': outputRatio >= 1 ? 1280 : 720,
      '1080p': outputRatio >= 1 ? 1920 : 1080,
      '4k': outputRatio >= 1 ? 3840 : 2160,
      max: is4kSource ? (outputRatio >= 1 ? 3840 : 2160) : outputRatio >= 1 ? 1920 : 1080,
    };
    const capW = tierMaxLongSide[quality] ?? 1080;

    // If trying to output a wide ratio (16:9 / 4:3) from a vertical source, use blurred background fill so heads aren't chopped
    const needsBlurredFill = outputRatio > sourceRatio + 0.35;
    if (needsBlurredFill) {
      const bgCropW = makeEven(sourceW);
      const bgCropH = Math.min(makeEven(sourceH), makeEven(bgCropW / outputRatio));
      const outW = makeEven(Math.min(bgCropW, capW));
      const outH = makeEven(Math.round(outW / outputRatio));

      const fgH = outH;
      const fgW = makeEven(Math.min(sourceW, Math.round(fgH * sourceRatio)));
      const label = `${outH}p ${outputAspect} (${outW}×${outH})`;

      return {
        width: outW,
        height: outH,
        label,
        use45Frame: true,
        cropW: makeEven(sourceW),
        cropH: makeEven(sourceH),
        fgW,
        fgH,
        bgCropW,
        bgCropH,
      };
    }

    let cropW: number;
    let cropH: number;
    if (sourceRatio >= outputRatio) {
      cropH = makeEven(sourceH);
      cropW = Math.min(makeEven(sourceW), makeEven(cropH * outputRatio));
    } else {
      cropW = makeEven(sourceW);
      cropH = Math.min(makeEven(sourceH), makeEven(cropW / outputRatio));
    }

    const outW = makeEven(Math.min(cropW, capW));
    const outH = makeEven(Math.min(cropH, Math.round(outW / outputRatio)));
    const label = `${outH}p ${outputAspect} (${outW}×${outH})`;

    return {
      width: outW,
      height: outH,
      label,
      use45Frame: false,
      cropW,
      cropH,
      fgW: outW,
      fgH: outH,
      bgCropW: cropW,
      bgCropH: cropH,
    };
  }

  const targetRatio = ASPECT_RATIOS[frameAspect] ?? 4 / 5;
  const useOverlayFrame = frameAspect !== '9:16';

  const tierMaxWidth: Record<VideoQuality, number> = {
    '720p': 720,
    '1080p': 1080,
    '4k': 2160,
    max: is4kSource ? 2160 : 1080,
  };
  const capW = tierMaxWidth[quality] ?? 1080;

  if (useOverlayFrame) {
    let cropW: number;
    let cropH: number;
    if (sourceRatio >= targetRatio) {
      cropH = makeEven(sourceH);
      cropW = Math.min(makeEven(sourceW), makeEven(cropH * targetRatio));
    } else {
      cropW = makeEven(sourceW);
      cropH = Math.min(makeEven(sourceH), makeEven(cropW / targetRatio));
    }

    let bgCropW: number;
    let bgCropH: number;
    if (sourceRatio >= outputRatio) {
      bgCropH = makeEven(sourceH);
      bgCropW = Math.min(makeEven(sourceW), makeEven(bgCropH * outputRatio));
    } else {
      bgCropW = makeEven(sourceW);
      bgCropH = Math.min(makeEven(sourceH), makeEven(bgCropW / outputRatio));
    }

    const fgW = makeEven(Math.min(cropW, capW));
    const fgH = makeEven(Math.min(cropH, Math.round(fgW / targetRatio)));

    const outW = fgW;
    const outH = makeEven(outW / outputRatio);

    let tierTag: string;
    if (outW >= 2160) {
      tierTag = '4K';
    } else if (outW >= 1080 || fgH >= 1080) {
      tierTag = '1080p';
    } else if (outW >= 720) {
      tierTag = '720p';
    } else {
      tierTag = `${fgH}p`;
    }
    const label = `${tierTag} 9:16 (${outW}×${outH} · ${frameAspect})`;

    return {
      width: outW,
      height: outH,
      label,
      use45Frame: true,
      cropW,
      cropH,
      fgW,
      fgH,
      bgCropW,
      bgCropH,
    };
  }

  // Full-bleed 9:16 output
  let cropW: number;
  let cropH: number;
  if (sourceRatio >= outputRatio) {
    cropH = makeEven(sourceH);
    cropW = makeEven(cropH * outputRatio);
  } else {
    cropW = makeEven(sourceW);
    cropH = makeEven(cropW / outputRatio);
  }
  cropW = Math.min(cropW, makeEven(sourceW));
  cropH = Math.min(cropH, makeEven(sourceH));

  const outW = makeEven(Math.min(cropW, capW));
  const outH = makeEven(Math.min(cropH, Math.round(outW / outputRatio)));

  let label: string;
  if (outW >= 2160 && outH >= 3840) {
    label = `4K 9:16 (${outW}×${outH})`;
  } else if (outH >= 1920 || outW >= 1080) {
    label = `1080p 9:16 (${outW}×${outH})`;
  } else if (outH >= 1080) {
    label = `1080p Native 9:16 (${outW}×${outH})`;
  } else if (outW >= 720 && outH >= 1280) {
    label = `720p 9:16 (${outW}×${outH})`;
  } else {
    label = `${outH}p 9:16 (${outW}×${outH})`;
  }

  return {
    width: outW,
    height: outH,
    label,
    use45Frame: false,
    cropW,
    cropH,
    fgW: outW,
    fgH: outH,
    bgCropW: cropW,
    bgCropH: cropH,
  };
}

/**
 * Extracts compact mono 16kHz MP3 audio, splitting into <= 45-minute chunks so
 * Groq Whisper's 25MB per-request limit is never exceeded even on multi-hour videos.
 */
export async function extractAudioChunks(
  videoPath: string,
  duration: number,
  outDir: string
): Promise<Array<{ path: string; offsetSeconds: number }>> {
  await fs.mkdir(outDir, { recursive: true });
  const chunkSeconds = 40 * 60; // 40 minutes (~14MB at 48kbps)
  const chunks: Array<{ path: string; offsetSeconds: number }> = [];

  const totalChunks = Math.max(1, Math.ceil(duration / chunkSeconds));
  for (let i = 0; i < totalChunks; i++) {
    const start = i * chunkSeconds;
    const len = Math.min(chunkSeconds, duration - start);
    const outPath = path.join(outDir, `audio_chunk_${i}.mp3`);

    await runProcess(config.ffmpegPath, [
      '-y',
      '-ss',
      String(start),
      '-t',
      String(len),
      '-i',
      videoPath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '48k',
      outPath,
    ]);

    chunks.push({ path: outPath, offsetSeconds: start });
  }

  return chunks;
}

export async function extractSingleFrame(
  videoPath: string,
  timestampSeconds: number,
  outPath: string
): Promise<string> {
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await runProcess(config.ffmpegPath, [
    '-y',
    '-ss',
    Math.max(0, timestampSeconds).toFixed(2),
    '-i',
    videoPath,
    '-frames:v',
    '1',
    '-q:v',
    '6',
    '-vf',
    'scale=480:-2',
    outPath,
  ]);
  return outPath;
}

export async function extractKeyframes(
  videoPath: string,
  start: number,
  end: number,
  count: number,
  outDir: string
): Promise<string[]> {
  await fs.mkdir(outDir, { recursive: true });
  const duration = Math.max(1, end - start);
  const paths: string[] = [];

  for (let i = 0; i < count; i++) {
    const t = start + ((i + 0.5) / count) * duration;
    const framePath = path.join(outDir, `frame_${i}.jpg`);
    await runProcess(config.ffmpegPath, [
      '-y',
      '-ss',
      t.toFixed(2),
      '-i',
      videoPath,
      '-frames:v',
      '1',
      '-q:v',
      '4',
      '-vf',
      'scale=640:-2',
      framePath,
    ]);
    paths.push(framePath);
  }

  return paths;
}

function escapeFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
}

function parseTimestampToSeconds(ts: string): number {
  const parts = ts.split(':').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0;
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function buildDynamicCropExpr(
  points: Array<{ time: number; pos: number }>,
  maxOffset: number,
  fallbackPos: number
): string {
  if (maxOffset <= 0) return '0';
  if (points.length <= 1) return String(fallbackPos);

  const distinctMoves = points.some((p) => Math.abs(p.pos - points[0].pos) >= 3);
  if (!distinctMoves) {
    return String(Math.min(maxOffset, Math.max(0, Math.round(points[0].pos))));
  }

  let expr = String(Math.min(maxOffset, Math.max(0, Math.round(points[points.length - 1].pos))));
  for (let i = points.length - 2; i >= 0; i--) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const dt = Math.max(0.1, Number((p1.time - p0.time).toFixed(2)));
    const x0 = Math.min(maxOffset, Math.max(0, Math.round(p0.pos)));
    const x1 = Math.min(maxOffset, Math.max(0, Math.round(p1.pos)));
    const seg =
      x0 === x1
        ? String(x0)
        : `lerp(${x0},${x1},clip((t-${p0.time.toFixed(2)})/${dt},0,1))`;
    expr = `if(lt(t,${p1.time.toFixed(2)}),${seg},${expr})`;
  }

  return `'clip(${expr},0,${maxOffset})'`;
}

export async function renderShortClip(params: {
  sourcePath: string;
  outPath: string;
  assPath?: string;
  start: number;
  end: number;
  sourceW: number;
  sourceH: number;
  hasAudio: boolean;
  focalX: number;
  focalY?: number;
  keyframes?: FocalKeyframe[];
  resolution: TargetResolution;
  onProgress?: (fraction: number) => void;
}): Promise<void> {
  const {
    sourcePath,
    outPath,
    assPath,
    start,
    end,
    sourceW,
    sourceH,
    hasAudio,
    focalX,
    focalY = 0.45,
    keyframes,
    resolution,
    onProgress,
  } = params;

  const duration = Math.max(1, end - start);
  const clampedFocal = Math.min(1, Math.max(0, focalX));
  const clampedFocalY = Math.min(1, Math.max(0, focalY));
  const maxOffsetX = Math.max(0, sourceW - resolution.cropW);
  const maxOffsetY = Math.max(0, sourceH - resolution.cropH);
  const safeCropX = Math.min(
    maxOffsetX,
    Math.max(0, Math.round(clampedFocal * sourceW - resolution.cropW / 2))
  );
  const safeCropY = Math.min(
    maxOffsetY,
    Math.max(0, Math.round(clampedFocalY * sourceH - resolution.cropH / 2))
  );

  const fgXPoints = (keyframes ?? []).map((k) => ({
    time: k.time,
    pos: Math.min(maxOffsetX, Math.max(0, Math.round(k.focalX * sourceW - resolution.cropW / 2))),
  }));
  const fgYPoints = (keyframes ?? []).map((k) => ({
    time: k.time,
    pos: Math.min(maxOffsetY, Math.max(0, Math.round(k.focalY * sourceH - resolution.cropH / 2))),
  }));

  const fgCropXExpr = buildDynamicCropExpr(fgXPoints, maxOffsetX, safeCropX);
  const fgCropYExpr = buildDynamicCropExpr(fgYPoints, maxOffsetY, safeCropY);

  const args = [
    '-y',
    '-fflags',
    '+genpts',
    '-ss',
    Math.max(0, start).toFixed(3),
    '-i',
    sourcePath,
    '-t',
    duration.toFixed(3),
    '-avoid_negative_ts',
    'make_zero',
  ];

  const assFilter = assPath ? `ass='${escapeFilterPath(assPath)}'` : '';

  if (resolution.use45Frame) {
    const bgMaxX = Math.max(0, sourceW - resolution.bgCropW);
    const bgMaxY = Math.max(0, sourceH - resolution.bgCropH);
    const bgCropX = Math.min(bgMaxX, Math.max(0, Math.round(clampedFocal * sourceW - resolution.bgCropW / 2)));
    const bgCropY = Math.min(bgMaxY, Math.max(0, Math.round(clampedFocalY * sourceH - resolution.bgCropH / 2)));
    const tinyW = makeEven(Math.max(64, Math.round(resolution.width / 4)));
    const tinyH = makeEven(Math.max(112, Math.round(resolution.height / 4)));

    const composeChain = `[bg][fg]overlay=(W-w)/2:(H-h)/2${assFilter ? `,${assFilter}` : ''}[vout]`;
    const filterComplex = [
      `[0:v]setpts=PTS-STARTPTS,split=2[bgsrc][fgsrc]`,
      `[bgsrc]crop=${resolution.bgCropW}:${resolution.bgCropH}:${bgCropX}:${bgCropY},scale=${tinyW}:${tinyH}:flags=fast_bilinear,boxblur=10:2,eq=brightness=-0.20:saturation=0.85,scale=${resolution.width}:${resolution.height}:flags=bilinear[bg]`,
      `[fgsrc]crop=${resolution.cropW}:${resolution.cropH}:${fgCropXExpr}:${fgCropYExpr},scale=${resolution.fgW}:${resolution.fgH}:flags=lanczos[fg]`,
      composeChain,
    ].join(';');

    args.push('-filter_complex', filterComplex, '-map', '[vout]');
    if (hasAudio) {
      args.push('-map', '0:a', '-af', 'asetpts=PTS-STARTPTS', '-c:a', 'aac', '-b:a', '192k');
    } else {
      args.push('-an');
    }
  } else {
    const vfParts = [
      'setpts=PTS-STARTPTS',
      `crop=${resolution.cropW}:${resolution.cropH}:${fgCropXExpr}:${fgCropYExpr}`,
      `scale=${resolution.width}:${resolution.height}:flags=lanczos`,
    ];
    if (assFilter) vfParts.push(assFilter);

    args.push('-vf', vfParts.join(','));
    if (hasAudio) {
      args.push('-af', 'asetpts=PTS-STARTPTS', '-c:a', 'aac', '-b:a', '192k');
    } else {
      args.push('-an');
    }
  }

  args.push(
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '19',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    outPath
  );

  await runProcess(config.ffmpegPath, args, (line) => {
    if (!onProgress) return;
    const match = line.match(/time=(\d+:\d+:\d+(?:\.\d+)?)/);
    if (match) {
      const elapsed = parseTimestampToSeconds(match[1]);
      onProgress(Math.min(1, Math.max(0, elapsed / duration)));
    }
  });
}

/**
 * Fast low-res FFmpeg visual scene change detection across the entire source video.
 * Returns sorted transition timestamps in seconds (gracefully returns [] on errors).
 */
export async function detectSceneChanges(
  videoPath: string,
  duration: number,
  maxTimestamps = 40
): Promise<number[]> {
  try {
    // Subsample FPS slightly on long videos so scene scanning completes in seconds
    const fpsFilter = duration > 1200 ? 'fps=1,scale=240:-2,' : 'fps=2,scale=240:-2,';
    const { stderr } = await runProcess(config.ffmpegPath, [
      '-i',
      videoPath,
      '-an',
      '-vf',
      `${fpsFilter}select='gt(scene,0.28)',showinfo`,
      '-f',
      'null',
      '-',
    ]);

    const times: number[] = [];
    const regex = /pts_time:(\d+(?:\.\d+)?)/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(stderr)) !== null) {
      const t = Number(m[1]);
      if (Number.isFinite(t) && t > 1 && t < duration - 1) {
        if (times.length === 0 || t - times[times.length - 1] >= 4) {
          times.push(Number(t.toFixed(1)));
        }
      }
      if (times.length >= maxTimestamps) break;
    }
    return times;
  } catch {
    return [];
  }
}

/**
 * Renders the <= 30-second AI Ultimate Viral Compilation by rendering each sub-moment with
 * character-centered framing, concatenating cleanly with normalized audio, and burning captions.
 */
export async function renderCompilationClip(params: {
  sourcePath: string;
  outPath: string;
  workDir: string;
  assPath?: string;
  segments: Array<{
    start: number;
    end: number;
    focalX: number;
    focalY: number;
    keyframes?: FocalKeyframe[];
  }>;
  sourceW: number;
  sourceH: number;
  hasAudio: boolean;
  resolution: TargetResolution;
}): Promise<void> {
  const {
    sourcePath,
    outPath,
    workDir,
    assPath,
    segments,
    sourceW,
    sourceH,
    hasAudio,
    resolution,
  } = params;

  if (segments.length === 0) {
    throw new Error('No compilation moments provided.');
  }

  const segDir = path.join(workDir, `comp_segs_${Date.now()}`);
  await fs.mkdir(segDir, { recursive: true });

  const segPaths: string[] = [];
  try {
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const segPath = path.join(segDir, `seg_${i}.mp4`);
      await renderShortClip({
        sourcePath,
        outPath: segPath,
        start: seg.start,
        end: seg.end,
        sourceW,
        sourceH,
        hasAudio,
        focalX: seg.focalX,
        focalY: seg.focalY,
        keyframes: seg.keyframes,
        resolution,
      });
      segPaths.push(segPath);
    }

    const args: string[] = ['-y'];
    for (const p of segPaths) {
      args.push('-i', p);
    }

    const assFilter = assPath ? `ass='${escapeFilterPath(assPath)}'` : '';
    const n = segPaths.length;

    if (hasAudio) {
      const inputs = Array.from({ length: n }, (_, i) => `[${i}:v][${i}:a]`).join('');
      const vPost = assFilter ? `[vcat]${assFilter}[vout]` : '[vcat]null[vout]';
      const filterComplex = `${inputs}concat=n=${n}:v=1:a=1[vcat][acat];${vPost};[acat]dynaudnorm[aout]`;
      args.push('-filter_complex', filterComplex, '-map', '[vout]', '-map', '[aout]');
      args.push('-c:a', 'aac', '-b:a', '192k');
    } else {
      const inputs = Array.from({ length: n }, (_, i) => `[${i}:v]`).join('');
      const vPost = assFilter ? `[vcat]${assFilter}[vout]` : '[vcat]null[vout]';
      const filterComplex = `${inputs}concat=n=${n}:v=1:a=0[vcat];${vPost}`;
      args.push('-filter_complex', filterComplex, '-map', '[vout]', '-an');
    }

    args.push(
      '-t',
      '30.0',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '19',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      outPath
    );

    await runProcess(config.ffmpegPath, args);
  } finally {
    await fs.rm(segDir, { recursive: true, force: true }).catch(() => {});
  }
}

export interface VerticalThumbnailSpec {
  index: 1 | 2 | 3;
  styleName: string;
  label: string;
  timestamp: number;
  filePath: string;
}

/**
 * Generates 3 vertical 9:16 thumbnails from real frames of the clip centered on the tracked character.
 */
export async function generateVerticalThumbnails(params: {
  sourcePath: string;
  outDir: string;
  timestamps: [number, number, number];
  sourceW: number;
  sourceH: number;
  focalX: number;
  focalY: number;
}): Promise<VerticalThumbnailSpec[]> {
  const { sourcePath, outDir, timestamps, sourceW, sourceH, focalX, focalY } = params;
  await fs.mkdir(outDir, { recursive: true });

  const outRatio = 9 / 16;
  const sourceRatio = sourceW / sourceH;
  let cropW: number;
  let cropH: number;
  if (sourceRatio >= outRatio) {
    cropH = makeEven(sourceH);
    cropW = Math.min(makeEven(sourceW), makeEven(cropH * outRatio));
  } else {
    cropW = makeEven(sourceW);
    cropH = Math.min(makeEven(sourceH), makeEven(cropW / outRatio));
  }

  const maxOffsetX = Math.max(0, sourceW - cropW);
  const maxOffsetY = Math.max(0, sourceH - cropH);
  const safeX = Math.min(maxOffsetX, Math.max(0, Math.round(focalX * sourceW - cropW / 2)));
  const safeY = Math.min(maxOffsetY, Math.max(0, Math.round(focalY * sourceH - cropH / 2)));

  const targetW = makeEven(Math.min(cropW, 1080));
  const targetH = makeEven(Math.min(cropH, Math.round(targetW / outRatio)));

  const styles: Array<{
    index: 1 | 2 | 3;
    styleName: string;
    label: string;
    grade: string;
  }> = [
    {
      index: 1,
      styleName: 'cinematic_viral',
      label: 'Cinematic Viral',
      grade: 'eq=contrast=1.12:saturation=1.18:brightness=0.02,unsharp=5:5:0.7:5:5:0.0',
    },
    {
      index: 2,
      styleName: 'emotional_dramatic',
      label: 'Emotional / Dramatic',
      grade: 'eq=contrast=1.18:saturation=0.92:brightness=-0.03,colorbalance=rs=-0.04:bs=0.05:rh=0.04',
    },
    {
      index: 3,
      styleName: 'bold_high_impact',
      label: 'Bold High-Impact',
      grade: 'eq=contrast=1.24:saturation=1.28:brightness=0.03,unsharp=5:5:0.9:5:5:0.0',
    },
  ];

  const results: VerticalThumbnailSpec[] = [];
  for (let i = 0; i < styles.length; i++) {
    const st = styles[i];
    const ts = Math.max(0, Number((timestamps[i] ?? timestamps[0]).toFixed(2)));
    const filePath = path.join(outDir, `thumb_${st.index}.jpg`);

    await runProcess(config.ffmpegPath, [
      '-y',
      '-ss',
      ts.toFixed(2),
      '-i',
      sourcePath,
      '-frames:v',
      '1',
      '-vf',
      `crop=${cropW}:${cropH}:${safeX}:${safeY},scale=${targetW}:${targetH}:flags=lanczos,${st.grade}`,
      '-q:v',
      '2',
      filePath,
    ]);

    results.push({
      index: st.index,
      styleName: st.styleName,
      label: st.label,
      timestamp: ts,
      filePath,
    });
  }

  return results;
}
