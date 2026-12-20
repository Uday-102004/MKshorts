import fs from 'node:fs/promises';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config.js';
import {
  getJobDir,
  getJobRenderContext,
  getJobState,
  registerShortFile,
  registerThumbnailFile,
  setJobRenderContext,
  updateJobState,
  type CompilationMomentTrack,
  type ShortRenderContext,
} from '../jobs/jobStore.js';
import type {
  CaptionAnimSpeed,
  CaptionCue,
  CaptionFontWeight,
  CaptionStyle,
  FrameAspectRatio,
  FramingMode,
  GenerateJobRequest,
  GeneratedShort,
  ThumbnailOption,
  TranscriptWord,
} from '../types.js';
import {
  computeTargetResolution,
  detectSceneChanges,
  extractAudioChunks,
  extractSingleFrame,
  generateVerticalThumbnails,
  probeVideo,
  renderCompilationClip,
  renderShortClip,
} from './ffmpegService.js';
import {
  enrichCaptionsBatch,
  selectCompilationMomentsWithGemini,
  selectHighlightsWithGemini,
} from './geminiService.js';
import {
  buildFallbackSocialPack,
  generateSocialPacksBatch,
  regenerateSocialPackForShort,
} from './socialService.js';
import {
  buildCompilationCues,
  normalizeHexColor,
  splitTranscriptIntoCues,
  writeAssSubtitleFile,
} from './subtitleService.js';
import { trackClipsSubjects } from './trackingService.js';
import { transcribeAudioChunks } from './transcriptionService.js';

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, idx: number) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

function buildThumbnailOptions(
  jobId: string,
  shortId: string,
  specs: Array<{ index: 1 | 2 | 3; styleName: string; label: string; timestamp: number }>,
  cacheBust?: number
): ThumbnailOption[] {
  const qs = cacheBust ? `?v=${cacheBust}` : '';
  return specs.map((s) => ({
    index: s.index,
    styleName: s.styleName,
    label: s.label,
    timestamp: s.timestamp,
    url: `/api/jobs/${jobId}/shorts/${shortId}/thumbnails/${s.index}${qs}`,
    downloadUrl: `/api/jobs/${jobId}/shorts/${shortId}/thumbnails/${s.index}?download=1${cacheBust ? `&v=${cacheBust}` : ''}`,
  }));
}

function pickThumbnailTimestamps(start: number, end: number, offsetShift = 0): [number, number, number] {
  const dur = Math.max(2, end - start);
  const f1 = Math.min(0.88, Math.max(0.06, 0.14 + offsetShift));
  const f2 = Math.min(0.92, Math.max(0.12, 0.48 + offsetShift));
  const f3 = Math.min(0.95, Math.max(0.18, 0.82 - offsetShift));
  return [
    Number((start + dur * f1).toFixed(2)),
    Number((start + dur * f2).toFixed(2)),
    Number((start + dur * f3).toFixed(2)),
  ];
}

export async function runShortsPipeline(
  jobId: string,
  req: GenerateJobRequest,
  uploadedFilePath?: string,
  uploadedOriginalName?: string
): Promise<void> {
  const jobDir = getJobDir(jobId);
  const workDir = path.join(jobDir, 'work');
  const outputsDir = path.join(jobDir, 'shorts');
  const thumbsRoot = path.join(jobDir, 'thumbnails');

  await fs.mkdir(workDir, { recursive: true });
  await fs.mkdir(outputsDir, { recursive: true });
  await fs.mkdir(thumbsRoot, { recursive: true });

  try {
    // Stage 1: Validating uploaded source video
    if (!uploadedFilePath) {
      throw new Error('Uploaded video file could not be located.');
    }
    const sourcePath = uploadedFilePath;
    const sourceTitle = uploadedOriginalName;

    // Stage 2: Analysing complete video metadata
    updateJobState(jobId, {
      stage: 'probing',
      stageLabel: 'Analysing complete video',
      progress: 18,
      message: 'Inspecting resolution, audio tracks, and full timeline...',
    });

    const probe = await probeVideo(sourcePath);
    if (!probe.hasAudio) {
      throw new Error(
        'This video has no audio track. AI speech transcription requires spoken audio in the video.'
      );
    }

    updateJobState(jobId, {
      sourceInfo: {
        title: sourceTitle,
        duration: probe.duration,
        width: probe.width,
        height: probe.height,
      },
    });

    // Stage 3: Extracting audio
    updateJobState(jobId, {
      stage: 'extracting_audio',
      stageLabel: 'Extracting audio',
      progress: 22,
      message: 'Extracting full-length audio for speech recognition...',
    });

    const audioDir = path.join(workDir, 'audio');
    const chunks = await extractAudioChunks(sourcePath, probe.duration, audioDir);

    // Stage 4: Transcribing speech
    updateJobState(jobId, {
      stage: 'transcribing',
      stageLabel: 'Transcribing speech',
      progress: 26,
      message: 'Running speech-to-text with language detection across entire video...',
    });

    const transcript = await transcribeAudioChunks({
      chunks,
      spokenLanguage: req.spokenLanguage,
      workDir: audioDir,
      onProgress: (frac) => {
        updateJobState(jobId, {
          stage: 'transcribing',
          stageLabel: 'Transcribing speech',
          progress: Math.round(26 + frac * 14),
          message: `Transcribing full video audio (${Math.round(frac * 100)}%)...`,
        });
      },
    });

    updateJobState(jobId, {
      detectedLanguage: transcript.detectedLanguageName,
      detail: `Language: ${transcript.detectedLanguageName} (${transcript.provider})${transcript.hasWordTimestamps ? ' · Word-synced' : ' · Segment-level'}`,
    });

    // Stage 5: Detecting scenes & sampling timeline keyframes across the FULL video
    updateJobState(jobId, {
      stage: 'scene_detecting',
      stageLabel: 'Detecting scenes',
      progress: 42,
      message: 'Scanning scene transitions and sampling timeline frames from start to end...',
    });

    const timelineFrameDir = path.join(workDir, 'timeline_frames');
    const timelineFractions = [0.08, 0.25, 0.42, 0.58, 0.75, 0.91];
    const [sceneTimestamps, timelineFrames] = await Promise.all([
      detectSceneChanges(sourcePath, probe.duration, 40),
      (async () => {
        const frames: Array<{ time: number; framePath: string }> = [];
        for (let i = 0; i < timelineFractions.length; i++) {
          const t = Math.max(0.5, Math.min(probe.duration - 0.5, probe.duration * timelineFractions[i]));
          const fp = path.join(timelineFrameDir, `tl_${i}.jpg`);
          try {
            await extractSingleFrame(sourcePath, t, fp);
            frames.push({ time: t, framePath: fp });
          } catch {
            // Ignore frame extraction failures
          }
        }
        return frames;
      })(),
    ]);

    updateJobState(jobId, {
      sceneCount: sceneTimestamps.length,
    });

    // Stage 6 & 7: Finding important moments & ranking viral potential across ENTIRE video
    updateJobState(jobId, {
      stage: 'analyzing',
      stageLabel: 'Finding important moments & ranking',
      progress: 48,
      message: `Analyzing ${transcript.segments.length} speech segments & ${sceneTimestamps.length} scenes to rank top ${req.shortsCount} Shorts...`,
    });

    const { highlights, availabilityNotice } = await selectHighlightsWithGemini({
      segments: transcript.segments,
      videoDuration: probe.duration,
      requestedCount: req.shortsCount,
      minClipDuration: req.minClipDuration,
      maxClipDuration: req.maxClipDuration,
      sceneTimestamps,
      timelineFrames,
      videoTitle: sourceTitle,
    });

    // Independently select moments for Bonus 30s Ultimate Viral Compilation whenever >1 Short requested
    const shouldBuildCompilation = req.shortsCount > 1;
    const compilationPlan = shouldBuildCompilation
      ? await selectCompilationMomentsWithGemini({
          segments: transcript.segments,
          videoDuration: probe.duration,
          sceneTimestamps,
          videoTitle: sourceTitle,
        })
      : null;

    updateJobState(jobId, {
      totalShortsCount: highlights.length,
      availabilityNotice,
      compilationNotice: compilationPlan?.insufficientMaterialNote,
      progress: 54,
      message: `Ranked ${highlights.length} top non-overlapping moments${shouldBuildCompilation ? ' + curated 30s bonus compilation' : ''}.`,
    });

    // Flatten words for word-level karaoke sync
    const allWords: TranscriptWord[] = [];
    for (const seg of transcript.segments) {
      if (seg.words && seg.words.length > 0) {
        allWords.push(...seg.words);
      }
    }

    const targetRes = computeTargetResolution(
      probe.width,
      probe.height,
      req.quality,
      req.frameAspect,
      '9:16'
    );
    const sourceResLabel = `${probe.width}×${probe.height}`;
    const captionsEnabled = req.captionStyle !== 'none';
    const captionColor = normalizeHexColor(req.captionColor, '#FFE600');
    const captionBgColor = normalizeHexColor(req.captionBgColor, '#11121D');
    const videoBgColor = normalizeHexColor(req.videoBgColor, '#000000');
    const captionYPercent = Math.min(88, Math.max(12, Math.round(req.captionYPercent || 80)));
    const wordsPerLine = Math.min(8, Math.max(2, Math.round(req.captionWordsPerLine || 4)));

    // Stage 8: Generating synchronized captions & emojis
    let cuesByClip = new Map<number, CaptionCue[]>();
    let effectiveLanguageCode = transcript.detectedLanguageCode;
    let effectiveLanguageName = transcript.detectedLanguageName;

    updateJobState(jobId, {
      stage:
        captionsEnabled &&
        req.captionLanguage !== 'original' &&
        req.captionLanguage !== transcript.detectedLanguageCode
          ? 'translating'
          : 'reframing',
      stageLabel: captionsEnabled ? 'Generating synchronized captions' : 'Preparing clip cues',
      progress: 57,
      message: `Preparing ${req.captionStyle} captions across ${highlights.length} Shorts...`,
    });

    const baseClipCues = highlights.map((clip) => {
      const clipSegmentText = transcript.segments
        .filter((s) => s.end > clip.start && s.start < clip.end)
        .map((s) => s.text)
        .join(' ');
      return {
        clipIndex: clip.index,
        cues: splitTranscriptIntoCues(allWords, clipSegmentText, clip.start, clip.end, wordsPerLine),
      };
    });

    if (captionsEnabled || req.captionLanguage !== 'original') {
      const enriched = await enrichCaptionsBatch({
        clipCues: baseClipCues,
        spokenLanguageCode: transcript.detectedLanguageCode,
        captionLanguageCode: req.captionLanguage,
        captionStyle: req.captionStyle,
      });

      cuesByClip = enriched.updatedByClip;
      effectiveLanguageCode = enriched.effectiveLanguageCode;
      effectiveLanguageName = enriched.effectiveLanguageName;
    } else {
      for (const item of baseClipCues) {
        cuesByClip.set(item.clipIndex, item.cues);
      }
    }

    // Prepare compilation cues independently across compilation moments
    let compilationCues: CaptionCue[] = [];
    if (compilationPlan && compilationPlan.moments.length > 0) {
      const rawCompCues = buildCompilationCues({
        allWords,
        segments: transcript.segments,
        moments: compilationPlan.moments,
        wordsPerLine,
      });
      if (captionsEnabled || req.captionLanguage !== 'original') {
        const enrichedComp = await enrichCaptionsBatch({
          clipCues: [{ clipIndex: 999, cues: rawCompCues }],
          spokenLanguageCode: transcript.detectedLanguageCode,
          captionLanguageCode: req.captionLanguage,
          captionStyle: req.captionStyle,
        });
        compilationCues = enrichedComp.updatedByClip.get(999) ?? rawCompCues;
      } else {
        compilationCues = rawCompCues;
      }
    }

    // Stage 9: Tracking characters & generating AI social copy
    updateJobState(jobId, {
      stage: 'tracking',
      stageLabel: 'Tracking characters',
      progress: 61,
      message: `Tracking subjects & generating alternative social captions across ${highlights.length} Shorts...`,
    });

    const clipTranscriptMap = new Map<number, string>();
    for (const clip of highlights) {
      const clipText = transcript.segments
        .filter((s) => s.end > clip.start && s.start < clip.end)
        .map((s) => s.text)
        .join(' ');
      clipTranscriptMap.set(clip.index, clipText);
    }

    const compTranscriptText = compilationPlan
      ? compilationPlan.moments
          .map((m) =>
            transcript.segments
              .filter((s) => s.end > m.start && s.start < m.end)
              .map((s) => s.text)
              .join(' ')
          )
          .join(' ')
      : '';

    const framesDir = path.join(workDir, 'frames');
    const allTrackClips = [
      ...highlights.map((c) => ({ clipIndex: c.index, start: c.start, end: c.end })),
      ...(compilationPlan
        ? compilationPlan.moments.map((m, idx) => ({
            clipIndex: 1000 + idx,
            start: m.start,
            end: m.end,
          }))
        : []),
    ];

    const socialClipsInput = [
      ...highlights.map((c) => ({
        clipIndex: c.index,
        title: c.title,
        hook: c.hook,
        reason: c.reason,
        transcriptText: clipTranscriptMap.get(c.index) ?? '',
      })),
      ...(compilationPlan && compilationPlan.moments.length > 0
        ? [
            {
              clipIndex: 999,
              title: 'Ultimate Viral Highlights (30s Compilation)',
              hook: 'The top viral moments from the entire video in 30 seconds!',
              reason: compilationPlan.reason,
              transcriptText: compTranscriptText,
            },
          ]
        : []),
    ];

    const [trackingByClip, socialByClip] = await Promise.all([
      trackClipsSubjects({
        sourcePath,
        clips: allTrackClips,
        framesDir,
        framingMode: req.framingMode,
        manualFocalX: req.manualFocalX,
        manualFocalY: req.manualFocalY,
      }),
      generateSocialPacksBatch({
        clips: socialClipsInput,
        languageCode: effectiveLanguageCode,
        languageName: effectiveLanguageName,
      }),
    ]);

    // Write all ASS files upfront
    const assPaths = new Map<number, string>();
    if (captionsEnabled) {
      for (const clip of highlights) {
        const cues = cuesByClip.get(clip.index) ?? [];
        if (cues.length > 0) {
          const assPath = path.join(workDir, `short_${clip.index}.ass`);
          await writeAssSubtitleFile({
            outPath: assPath,
            cues,
            style: req.captionStyle,
            languageCode: effectiveLanguageCode,
            playResX: targetRes.width,
            playResY: targetRes.height,
            captionColor,
            captionBgColor,
            captionFontFamily: req.captionFontFamily,
            captionFontSize: req.captionFontSize,
            captionFontWeight: req.captionFontWeight,
            captionAnimSpeed: req.captionAnimSpeed,
            captionYPercent,
          });
          assPaths.set(clip.index, assPath);
        }
      }
    }

    // Stage 10: Generating individual Shorts
    const renderConcurrency = targetRes.height > 1080 ? 2 : 3;
    const generatedShorts: GeneratedShort[] = [];
    const clipFractions = new Map<number, number>();
    const shortRenderContexts = new Map<string, ShortRenderContext>();

    const emitRenderProgress = () => {
      let totalFrac = 0;
      for (const clip of highlights) {
        totalFrac += clipFractions.get(clip.index) ?? 0;
      }
      const avgFrac = highlights.length > 0 ? totalFrac / highlights.length : 1;
      const overallPct = Math.min(86, Math.round(65 + avgFrac * 21));
      updateJobState(jobId, {
        stage: 'rendering',
        stageLabel: `Generating individual Shorts (${generatedShorts.length}/${highlights.length} ready)`,
        progress: overallPct,
        message: `Rendering ${targetRes.label} MP4s (${generatedShorts.length}/${highlights.length} finished)...`,
      });
    };

    emitRenderProgress();

    await runWithConcurrency(highlights, renderConcurrency, async (clip) => {
      const shortId = uuidv4().slice(0, 12);
      const fileName = `short-${String(clip.index).padStart(2, '0')}.mp4`;
      const outPath = path.join(outputsDir, fileName);
      const assPath = assPaths.get(clip.index);
      const trackInfo = trackingByClip.get(clip.index);
      const focalX = trackInfo?.avgFocalX ?? 0.5;
      const focalY = trackInfo?.avgFocalY ?? 0.45;
      const keyframes = trackInfo?.keyframes ?? [{ time: 0, focalX, focalY }];
      const cues = cuesByClip.get(clip.index) ?? [];
      const clipTranscriptText = clipTranscriptMap.get(clip.index) ?? '';
      const socialPack =
        socialByClip.get(clip.index) ??
        buildFallbackSocialPack({
          title: clip.title,
          hook: clip.hook,
          reason: clip.reason,
          transcriptText: clipTranscriptText,
          languageCode: effectiveLanguageCode,
        });

      await renderShortClip({
        sourcePath,
        outPath,
        assPath,
        start: clip.start,
        end: clip.end,
        sourceW: probe.width,
        sourceH: probe.height,
        hasAudio: probe.hasAudio,
        focalX,
        focalY,
        keyframes,
        resolution: targetRes,
        videoBgColor,
        onProgress: (frac) => {
          clipFractions.set(clip.index, frac);
          emitRenderProgress();
        },
      });

      clipFractions.set(clip.index, 1);
      const renderedProbe = await probeVideo(outPath);
      const stat = await fs.stat(outPath);
      registerShortFile(jobId, shortId, outPath);

      const hasCaptions = captionsEnabled && cues.length > 0;
      const transcriptSnippet = hasCaptions
        ? cues
            .slice(0, 3)
            .map((c) => `${c.text}${c.emoji ? ` ${c.emoji}` : ''}`)
            .join(' ')
        : clip.hook;

      const thumbDir = path.join(thumbsRoot, shortId);
      const shortObj: GeneratedShort = {
        id: shortId,
        index: clip.index,
        clipType: 'short',
        title: clip.title,
        hook: clip.hook,
        reason: clip.reason,
        category: clip.category,
        viralScore: clip.viralScore,
        scoreBreakdown: clip.scoreBreakdown,
        startTime: clip.start,
        endTime: clip.end,
        duration: Number(renderedProbe.duration.toFixed(1)),
        width: renderedProbe.width,
        height: renderedProbe.height,
        resolutionLabel: targetRes.label,
        sourceResolution: sourceResLabel,
        frameAspect: req.frameAspect,
        outputAspect: '9:16',
        framingMode: req.framingMode,
        focalX,
        focalY,
        peopleDetected: trackInfo?.peopleDetected,
        framingSummary: trackInfo?.summary,
        hasCaptions,
        wordSyncAccurate: transcript.hasWordTimestamps && effectiveLanguageCode === transcript.detectedLanguageCode,
        spokenLanguage: transcript.detectedLanguageName,
        captionLanguage: hasCaptions ? effectiveLanguageName : 'None',
        captionStyle: req.captionStyle,
        captionColor,
        captionBgColor,
        videoBgColor,
        captionFontFamily: req.captionFontFamily,
        captionFontSize: req.captionFontSize,
        captionFontWeight: req.captionFontWeight,
        captionAnimSpeed: req.captionAnimSpeed,
        captionWordsPerLine: wordsPerLine,
        captionYPercent,
        fileSizeBytes: stat.size,
        previewUrl: `/api/jobs/${jobId}/shorts/${shortId}/preview`,
        downloadUrl: `/api/jobs/${jobId}/shorts/${shortId}/download`,
        transcriptSnippet,
        thumbnails: [],
        selectedThumbnailIndex: 1,
        thumbnailsAllUrl: `/api/jobs/${jobId}/shorts/${shortId}/thumbnails-all`,
        social: socialPack,
      };

      shortRenderContexts.set(shortId, {
        shortId,
        index: clip.index,
        clipType: 'short',
        title: clip.title,
        hook: clip.hook,
        reason: clip.reason,
        transcriptText: clipTranscriptText,
        start: clip.start,
        end: clip.end,
        framingMode: req.framingMode,
        focalX,
        focalY,
        keyframes,
        cues,
        outPath,
        frameAspect: req.frameAspect,
        outputAspect: '9:16',
        videoBgColor,
        thumbDir,
      });

      generatedShorts.push(shortObj);
      const ordered = [...generatedShorts].sort((a, b) => a.index - b.index);
      updateJobState(jobId, {
        shorts: ordered,
        completedShortsCount: ordered.length,
      });
      emitRenderProgress();
    });

    // Stage 11: Creating 30-second Bonus Compilation
    let compilationShort: GeneratedShort | undefined;
    if (compilationPlan && compilationPlan.moments.length > 0) {
      updateJobState(jobId, {
        stage: 'compiling',
        stageLabel: 'Creating bonus compilation',
        progress: 89,
        message: 'Assembling 30s AI Ultimate Viral Compilation across full video...',
      });

      const compId = uuidv4().slice(0, 12);
      const compPath = path.join(outputsDir, 'bonus-ultimate-compilation.mp4');
      const compThumbDir = path.join(thumbsRoot, compId);

      let compAssPath: string | undefined;
      if (captionsEnabled && compilationCues.length > 0) {
        compAssPath = path.join(workDir, 'compilation.ass');
        await writeAssSubtitleFile({
          outPath: compAssPath,
          cues: compilationCues,
          style: req.captionStyle,
          languageCode: effectiveLanguageCode,
          playResX: targetRes.width,
          playResY: targetRes.height,
          captionColor,
          captionBgColor,
          captionFontFamily: req.captionFontFamily,
          captionFontSize: req.captionFontSize,
          captionFontWeight: req.captionFontWeight,
          captionAnimSpeed: req.captionAnimSpeed,
          captionYPercent,
        });
      }

      const compTracks: CompilationMomentTrack[] = compilationPlan.moments.map((m, idx) => {
        const ti = trackingByClip.get(1000 + idx);
        const fx = ti?.avgFocalX ?? 0.5;
        const fy = ti?.avgFocalY ?? 0.45;
        return {
          start: m.start,
          end: m.end,
          focalX: fx,
          focalY: fy,
          keyframes: ti?.keyframes ?? [{ time: 0, focalX: fx, focalY: fy }],
        };
      });

      await renderCompilationClip({
        sourcePath,
        outPath: compPath,
        workDir,
        assPath: compAssPath,
        segments: compTracks,
        sourceW: probe.width,
        sourceH: probe.height,
        hasAudio: probe.hasAudio,
        resolution: targetRes,
        videoBgColor,
      });

      const compProbe = await probeVideo(compPath);
      const compStat = await fs.stat(compPath);
      registerShortFile(jobId, compId, compPath);

      const compAvgX = Number(
        (compTracks.reduce((s, t) => s + t.focalX, 0) / compTracks.length).toFixed(3)
      );
      const compAvgY = Number(
        (compTracks.reduce((s, t) => s + t.focalY, 0) / compTracks.length).toFixed(3)
      );

      const compSocial =
        socialByClip.get(999) ??
        buildFallbackSocialPack({
          title: 'AI Ultimate Viral Compilation',
          hook: 'Top highlights from the entire video in 30 seconds!',
          reason: compilationPlan.reason,
          transcriptText: compTranscriptText,
          languageCode: effectiveLanguageCode,
        });

      const compHasCaptions = captionsEnabled && compilationCues.length > 0;
      const compSnippet = compHasCaptions
        ? compilationCues
            .slice(0, 3)
            .map((c) => `${c.text}${c.emoji ? ` ${c.emoji}` : ''}`)
            .join(' ')
        : compilationPlan.reason;

      compilationShort = {
        id: compId,
        index: highlights.length + 1,
        clipType: 'compilation',
        isBonusCompilation: true,
        compilationSegments: compilationPlan.moments,
        compilationNote: compilationPlan.insufficientMaterialNote,
        title: 'AI Ultimate Viral Compilation – Bonus Video',
        hook: 'Best moments across the entire video combined in ≤ 30 seconds',
        reason: compilationPlan.reason,
        category: 'Ultimate Compilation',
        viralScore: compilationPlan.viralScore,
        scoreBreakdown: compilationPlan.scoreBreakdown,
        startTime: compilationPlan.moments[0].start,
        endTime: compilationPlan.moments[compilationPlan.moments.length - 1].end,
        duration: Number(Math.min(30, compProbe.duration).toFixed(1)),
        width: compProbe.width,
        height: compProbe.height,
        resolutionLabel: targetRes.label,
        sourceResolution: sourceResLabel,
        frameAspect: req.frameAspect,
        outputAspect: '9:16',
        framingMode: req.framingMode,
        focalX: compAvgX,
        focalY: compAvgY,
        peopleDetected: undefined,
        framingSummary: `Compilation of ${compilationPlan.moments.length} tracked moments`,
        hasCaptions: compHasCaptions,
        wordSyncAccurate: transcript.hasWordTimestamps && effectiveLanguageCode === transcript.detectedLanguageCode,
        spokenLanguage: transcript.detectedLanguageName,
        captionLanguage: compHasCaptions ? effectiveLanguageName : 'None',
        captionStyle: req.captionStyle,
        captionColor,
        captionBgColor,
        videoBgColor,
        captionFontFamily: req.captionFontFamily,
        captionFontSize: req.captionFontSize,
        captionFontWeight: req.captionFontWeight,
        captionAnimSpeed: req.captionAnimSpeed,
        captionWordsPerLine: wordsPerLine,
        captionYPercent,
        fileSizeBytes: compStat.size,
        previewUrl: `/api/jobs/${jobId}/shorts/${compId}/preview`,
        downloadUrl: `/api/jobs/${jobId}/shorts/${compId}/download`,
        transcriptSnippet: compSnippet,
        thumbnails: [],
        selectedThumbnailIndex: 1,
        thumbnailsAllUrl: `/api/jobs/${jobId}/shorts/${compId}/thumbnails-all`,
        social: compSocial,
      };

      shortRenderContexts.set(compId, {
        shortId: compId,
        index: compilationShort.index,
        clipType: 'compilation',
        title: compilationShort.title,
        hook: compilationShort.hook,
        reason: compilationShort.reason,
        transcriptText: compTranscriptText,
        start: compilationShort.startTime,
        end: compilationShort.endTime,
        framingMode: req.framingMode,
        focalX: compAvgX,
        focalY: compAvgY,
        keyframes: [],
        compilationTracks: compTracks,
        compilationMoments: compilationPlan.moments,
        cues: compilationCues,
        outPath: compPath,
        frameAspect: req.frameAspect,
        outputAspect: '9:16',
        videoBgColor,
        thumbDir: compThumbDir,
      });
    }

    // Stage 12: Creating 3 vertical 9:16 thumbnails per video
    updateJobState(jobId, {
      stage: 'thumbnails',
      stageLabel: 'Creating thumbnails',
      progress: 94,
      message: 'Generating 3 vertical 9:16 thumbnail variations per video...',
    });

    const allShortsToThumb = [
      ...generatedShorts,
      ...(compilationShort ? [compilationShort] : []),
    ];

    await runWithConcurrency(allShortsToThumb, 3, async (item) => {
      const ctx = shortRenderContexts.get(item.id);
      if (!ctx) return;

      let timestamps: [number, number, number];
      if (item.clipType === 'compilation' && ctx.compilationMoments && ctx.compilationMoments.length > 0) {
        const m = ctx.compilationMoments;
        const m0 = m[0];
        const mMid = m[Math.floor(m.length / 2)];
        const mLast = m[m.length - 1];
        timestamps = [
          Number(((m0.start + m0.end) / 2).toFixed(2)),
          Number(((mMid.start + mMid.end) / 2).toFixed(2)),
          Number(((mLast.start + mLast.end) / 2).toFixed(2)),
        ];
      } else {
        timestamps = pickThumbnailTimestamps(ctx.start, ctx.end);
      }

      try {
        const specs = await generateVerticalThumbnails({
          sourcePath,
          outDir: ctx.thumbDir,
          timestamps,
          sourceW: probe.width,
          sourceH: probe.height,
          focalX: ctx.focalX,
          focalY: ctx.focalY,
        });
        for (const sp of specs) {
          registerThumbnailFile(jobId, item.id, sp.index, sp.filePath);
        }
        item.thumbnails = buildThumbnailOptions(jobId, item.id, specs);
      } catch {
        // Leave thumbnails empty if frame grab fails
      }
    });

    const finalOrderedShorts = [...generatedShorts].sort((a, b) => a.index - b.index);

    // Save render context so post-generation caption, framing, aspect ratio & thumbnail controls work until TTL expires
    setJobRenderContext(jobId, {
      sourcePath,
      uploadedFilePath,
      sourceW: probe.width,
      sourceH: probe.height,
      hasAudio: probe.hasAudio,
      quality: req.quality,
      frameAspect: req.frameAspect,
      resolution: targetRes,
      languageCode: effectiveLanguageCode,
      languageName: effectiveLanguageName,
      workDir,
      shorts: shortRenderContexts,
    });

    // Clean up intermediate audio & frame folders while keeping source video until job TTL expires
    await fs.rm(audioDir, { recursive: true, force: true }).catch(() => {});
    await fs.rm(framesDir, { recursive: true, force: true }).catch(() => {});
    await fs.rm(timelineFrameDir, { recursive: true, force: true }).catch(() => {});

    updateJobState(jobId, {
      shorts: finalOrderedShorts,
      compilationShort,
      status: 'completed',
      stage: 'completed',
      stageLabel: 'All Shorts & Compilation ready',
      progress: 100,
      message: `Successfully generated ${finalOrderedShorts.length} AI Short${finalOrderedShorts.length === 1 ? '' : 's'}${compilationShort ? ' + 1 Bonus 30s Compilation' : ''}.`,
      downloadAllUrl: `/api/jobs/${jobId}/download-all`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected processing failure.';
    updateJobState(jobId, {
      status: 'failed',
      stage: 'failed',
      stageLabel: 'Processing failed',
      message,
      error: message,
    });

    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

function replaceShortInJobState(jobId: string, shortId: string, updater: (s: GeneratedShort) => GeneratedShort): GeneratedShort {
  const job = getJobState(jobId);
  if (!job) throw new Error('Job not found.');

  if (job.compilationShort && job.compilationShort.id === shortId) {
    const nextComp = updater(job.compilationShort);
    updateJobState(jobId, { compilationShort: nextComp });
    return nextComp;
  }

  let updatedShort: GeneratedShort | undefined;
  const nextShorts = job.shorts.map((s) => {
    if (s.id !== shortId) return s;
    updatedShort = updater(s);
    return updatedShort;
  });

  if (!updatedShort) {
    throw new Error('Short metadata not found.');
  }
  updateJobState(jobId, { shorts: nextShorts });
  return updatedShort;
}

function findShortInJob(jobId: string, shortId: string): GeneratedShort | undefined {
  const job = getJobState(jobId);
  if (!job) return undefined;
  if (job.compilationShort?.id === shortId) return job.compilationShort;
  return job.shorts.find((s) => s.id === shortId);
}

export async function restyleShortClip(params: {
  jobId: string;
  shortId: string;
  captionStyle: CaptionStyle;
  captionColor: string;
  captionBgColor?: string;
  captionFontFamily?: string;
  captionFontSize?: number;
  captionFontWeight?: CaptionFontWeight;
  captionAnimSpeed?: CaptionAnimSpeed;
  captionWordsPerLine?: number;
  captionYPercent: number;
}): Promise<GeneratedShort> {
  const { jobId, shortId, captionStyle } = params;
  const ctx = getJobRenderContext(jobId);
  const existing = findShortInJob(jobId, shortId);
  const shortCtx = ctx?.shorts.get(shortId);

  if (!ctx || !shortCtx || !existing) {
    throw new Error('This Short can no longer be re-rendered because its session expired.');
  }

  const safeColor = normalizeHexColor(params.captionColor, '#FFE600');
  const safeBgColor = normalizeHexColor(params.captionBgColor ?? existing.captionBgColor, '#11121D');
  const safeFontFamily = params.captionFontFamily || existing.captionFontFamily || 'Segoe UI';
  const safeFontSize = Math.min(92, Math.max(34, params.captionFontSize ?? existing.captionFontSize ?? 64));
  const safeFontWeight = params.captionFontWeight ?? existing.captionFontWeight ?? 'bold';
  const safeAnimSpeed = params.captionAnimSpeed ?? existing.captionAnimSpeed ?? 'normal';
  const safeWordsPerLine = Math.min(8, Math.max(2, params.captionWordsPerLine ?? existing.captionWordsPerLine ?? 4));
  const safeY = Math.min(88, Math.max(12, Math.round(params.captionYPercent)));

  const targetRes = computeTargetResolution(
    ctx.sourceW,
    ctx.sourceH,
    ctx.quality,
    shortCtx.frameAspect,
    '9:16'
  );

  const captionsEnabled = captionStyle !== 'none' && shortCtx.cues.length > 0;
  let assPath: string | undefined;
  if (captionsEnabled) {
    await fs.mkdir(ctx.workDir, { recursive: true });
    assPath = path.join(ctx.workDir, `short_${shortCtx.index}_restyle_${Date.now()}.ass`);
    await writeAssSubtitleFile({
      outPath: assPath,
      cues: shortCtx.cues,
      style: captionStyle,
      languageCode: ctx.languageCode,
      playResX: targetRes.width,
      playResY: targetRes.height,
      captionColor: safeColor,
      captionBgColor: safeBgColor,
      captionFontFamily: safeFontFamily,
      captionFontSize: safeFontSize,
      captionFontWeight: safeFontWeight,
      captionAnimSpeed: safeAnimSpeed,
      captionYPercent: safeY,
    });
  }

  const tmpOutPath = `${shortCtx.outPath}.tmp.${Date.now()}.mp4`;
  if (shortCtx.clipType === 'compilation' && shortCtx.compilationTracks) {
    await renderCompilationClip({
      sourcePath: ctx.sourcePath,
      outPath: tmpOutPath,
      workDir: ctx.workDir,
      assPath,
      segments: shortCtx.compilationTracks,
      sourceW: ctx.sourceW,
      sourceH: ctx.sourceH,
      hasAudio: ctx.hasAudio,
      resolution: targetRes,
      videoBgColor: shortCtx.videoBgColor,
    });
  } else {
    await renderShortClip({
      sourcePath: ctx.sourcePath,
      outPath: tmpOutPath,
      assPath,
      start: shortCtx.start,
      end: shortCtx.end,
      sourceW: ctx.sourceW,
      sourceH: ctx.sourceH,
      hasAudio: ctx.hasAudio,
      focalX: shortCtx.focalX,
      focalY: shortCtx.focalY,
      keyframes: shortCtx.keyframes,
      resolution: targetRes,
      videoBgColor: shortCtx.videoBgColor,
    });
  }

  await fs.rename(tmpOutPath, shortCtx.outPath);
  if (assPath) {
    await fs.rm(assPath, { force: true }).catch(() => {});
  }

  const stat = await fs.stat(shortCtx.outPath);
  const cacheBust = Date.now();

  return replaceShortInJobState(jobId, shortId, (s) => ({
    ...s,
    hasCaptions: captionsEnabled,
    captionLanguage: captionsEnabled ? ctx.languageName : 'None',
    captionStyle,
    captionColor: safeColor,
    captionBgColor: safeBgColor,
    captionFontFamily: safeFontFamily,
    captionFontSize: safeFontSize,
    captionFontWeight: safeFontWeight,
    captionAnimSpeed: safeAnimSpeed,
    captionWordsPerLine: safeWordsPerLine,
    captionYPercent: safeY,
    fileSizeBytes: stat.size,
    previewUrl: `/api/jobs/${jobId}/shorts/${shortId}/preview?v=${cacheBust}`,
    downloadUrl: `/api/jobs/${jobId}/shorts/${shortId}/download?v=${cacheBust}`,
  }));
}

export async function reframeShortClip(params: {
  jobId: string;
  shortId: string;
  framingMode: FramingMode;
  manualFocalX?: number;
  manualFocalY?: number;
}): Promise<GeneratedShort> {
  const { jobId, shortId, framingMode, manualFocalX, manualFocalY } = params;
  const ctx = getJobRenderContext(jobId);
  const existingShort = findShortInJob(jobId, shortId);
  const shortCtx = ctx?.shorts.get(shortId);

  if (!ctx || !shortCtx || !existingShort) {
    throw new Error('This Short can no longer be reframed because its session expired.');
  }

  const targetRes = computeTargetResolution(
    ctx.sourceW,
    ctx.sourceH,
    ctx.quality,
    shortCtx.frameAspect,
    '9:16'
  );

  let nextFocalX = shortCtx.focalX;
  let nextFocalY = shortCtx.focalY;
  let peopleDetected = existingShort.peopleDetected;
  let framingSummary = existingShort.framingSummary;

  if (shortCtx.clipType === 'compilation' && shortCtx.compilationTracks) {
    const trackMap = await trackClipsSubjects({
      sourcePath: ctx.sourcePath,
      clips: shortCtx.compilationTracks.map((t, idx) => ({
        clipIndex: 2000 + idx,
        start: t.start,
        end: t.end,
      })),
      framesDir: path.join(ctx.workDir, 'frames'),
      framingMode,
      manualFocalX,
      manualFocalY,
    });
    shortCtx.compilationTracks = shortCtx.compilationTracks.map((t, idx) => {
      const ti = trackMap.get(2000 + idx);
      const fx = ti?.avgFocalX ?? t.focalX;
      const fy = ti?.avgFocalY ?? t.focalY;
      return {
        ...t,
        focalX: fx,
        focalY: fy,
        keyframes: ti?.keyframes ?? t.keyframes,
      };
    });
    nextFocalX = Number(
      (
        shortCtx.compilationTracks.reduce((sum, t) => sum + t.focalX, 0) /
        shortCtx.compilationTracks.length
      ).toFixed(3)
    );
    nextFocalY = Number(
      (
        shortCtx.compilationTracks.reduce((sum, t) => sum + t.focalY, 0) /
        shortCtx.compilationTracks.length
      ).toFixed(3)
    );
    framingSummary = `Updated compilation framing (${framingMode})`;
  } else {
    const trackMap = await trackClipsSubjects({
      sourcePath: ctx.sourcePath,
      clips: [{ clipIndex: shortCtx.index, start: shortCtx.start, end: shortCtx.end }],
      framesDir: path.join(ctx.workDir, 'frames'),
      framingMode,
      manualFocalX,
      manualFocalY,
    });
    const trackInfo = trackMap.get(shortCtx.index);
    nextFocalX = trackInfo?.avgFocalX ?? shortCtx.focalX;
    nextFocalY = trackInfo?.avgFocalY ?? shortCtx.focalY;
    shortCtx.keyframes = trackInfo?.keyframes ?? shortCtx.keyframes;
    peopleDetected = trackInfo?.peopleDetected;
    framingSummary = trackInfo?.summary;
  }

  shortCtx.framingMode = framingMode;
  shortCtx.focalX = nextFocalX;
  shortCtx.focalY = nextFocalY;

  const captionsEnabled = existingShort.captionStyle !== 'none' && shortCtx.cues.length > 0;
  let assPath: string | undefined;
  if (captionsEnabled) {
    await fs.mkdir(ctx.workDir, { recursive: true });
    assPath = path.join(ctx.workDir, `short_${shortCtx.index}_reframe_${Date.now()}.ass`);
    await writeAssSubtitleFile({
      outPath: assPath,
      cues: shortCtx.cues,
      style: existingShort.captionStyle,
      languageCode: ctx.languageCode,
      playResX: targetRes.width,
      playResY: targetRes.height,
      captionColor: existingShort.captionColor,
      captionBgColor: existingShort.captionBgColor,
      captionFontFamily: existingShort.captionFontFamily,
      captionFontSize: existingShort.captionFontSize,
      captionFontWeight: existingShort.captionFontWeight,
      captionAnimSpeed: existingShort.captionAnimSpeed,
      captionYPercent: existingShort.captionYPercent,
    });
  }

  const tmpOutPath = `${shortCtx.outPath}.reframe.${Date.now()}.mp4`;
  if (shortCtx.clipType === 'compilation' && shortCtx.compilationTracks) {
    await renderCompilationClip({
      sourcePath: ctx.sourcePath,
      outPath: tmpOutPath,
      workDir: ctx.workDir,
      assPath,
      segments: shortCtx.compilationTracks,
      sourceW: ctx.sourceW,
      sourceH: ctx.sourceH,
      hasAudio: ctx.hasAudio,
      resolution: targetRes,
      videoBgColor: shortCtx.videoBgColor,
    });
  } else {
    await renderShortClip({
      sourcePath: ctx.sourcePath,
      outPath: tmpOutPath,
      assPath,
      start: shortCtx.start,
      end: shortCtx.end,
      sourceW: ctx.sourceW,
      sourceH: ctx.sourceH,
      hasAudio: ctx.hasAudio,
      focalX: nextFocalX,
      focalY: nextFocalY,
      keyframes: shortCtx.keyframes,
      resolution: targetRes,
      videoBgColor: shortCtx.videoBgColor,
    });
  }

  await fs.rename(tmpOutPath, shortCtx.outPath);
  if (assPath) {
    await fs.rm(assPath, { force: true }).catch(() => {});
  }
  await fs.rm(path.join(ctx.workDir, 'frames'), { recursive: true, force: true }).catch(() => {});

  const stat = await fs.stat(shortCtx.outPath);
  const cacheBust = Date.now();

  return replaceShortInJobState(jobId, shortId, (s) => ({
    ...s,
    framingMode,
    focalX: nextFocalX,
    focalY: nextFocalY,
    peopleDetected,
    framingSummary,
    fileSizeBytes: stat.size,
    previewUrl: `/api/jobs/${jobId}/shorts/${shortId}/preview?v=${cacheBust}`,
    downloadUrl: `/api/jobs/${jobId}/shorts/${shortId}/download?v=${cacheBust}`,
  }));
}

export async function recolorShortClip(params: {
  jobId: string;
  shortId: string;
  videoBgColor: string;
}): Promise<GeneratedShort> {
  const { jobId, shortId, videoBgColor } = params;
  const ctx = getJobRenderContext(jobId);
  const existingShort = findShortInJob(jobId, shortId);
  const shortCtx = ctx?.shorts.get(shortId);

  if (!ctx || !shortCtx || !existingShort) {
    throw new Error('This Short can no longer be re-colored because its session expired.');
  }

  const safeBg = normalizeHexColor(videoBgColor, '#000000');
  shortCtx.videoBgColor = safeBg;

  const targetRes = computeTargetResolution(
    ctx.sourceW,
    ctx.sourceH,
    ctx.quality,
    shortCtx.frameAspect,
    '9:16'
  );

  const captionsEnabled = existingShort.captionStyle !== 'none' && shortCtx.cues.length > 0;
  let assPath: string | undefined;
  if (captionsEnabled) {
    await fs.mkdir(ctx.workDir, { recursive: true });
    assPath = path.join(ctx.workDir, `short_${shortCtx.index}_bgcolor_${Date.now()}.ass`);
    await writeAssSubtitleFile({
      outPath: assPath,
      cues: shortCtx.cues,
      style: existingShort.captionStyle,
      languageCode: ctx.languageCode,
      playResX: targetRes.width,
      playResY: targetRes.height,
      captionColor: existingShort.captionColor,
      captionBgColor: existingShort.captionBgColor,
      captionFontFamily: existingShort.captionFontFamily,
      captionFontSize: existingShort.captionFontSize,
      captionFontWeight: existingShort.captionFontWeight,
      captionAnimSpeed: existingShort.captionAnimSpeed,
      captionYPercent: existingShort.captionYPercent,
    });
  }

  const tmpOutPath = `${shortCtx.outPath}.bgcolor.${Date.now()}.mp4`;
  if (shortCtx.clipType === 'compilation' && shortCtx.compilationTracks) {
    await renderCompilationClip({
      sourcePath: ctx.sourcePath,
      outPath: tmpOutPath,
      workDir: ctx.workDir,
      assPath,
      segments: shortCtx.compilationTracks,
      sourceW: ctx.sourceW,
      sourceH: ctx.sourceH,
      hasAudio: ctx.hasAudio,
      resolution: targetRes,
      videoBgColor: safeBg,
    });
  } else {
    await renderShortClip({
      sourcePath: ctx.sourcePath,
      outPath: tmpOutPath,
      assPath,
      start: shortCtx.start,
      end: shortCtx.end,
      sourceW: ctx.sourceW,
      sourceH: ctx.sourceH,
      hasAudio: ctx.hasAudio,
      focalX: shortCtx.focalX,
      focalY: shortCtx.focalY,
      keyframes: shortCtx.keyframes,
      resolution: targetRes,
      videoBgColor: safeBg,
    });
  }

  await fs.rename(tmpOutPath, shortCtx.outPath);
  if (assPath) {
    await fs.rm(assPath, { force: true }).catch(() => {});
  }

  const stat = await fs.stat(shortCtx.outPath);
  const cacheBust = Date.now();

  return replaceShortInJobState(jobId, shortId, (s) => ({
    ...s,
    videoBgColor: safeBg,
    fileSizeBytes: stat.size,
    previewUrl: `/api/jobs/${jobId}/shorts/${shortId}/preview?v=${cacheBust}`,
    downloadUrl: `/api/jobs/${jobId}/shorts/${shortId}/download?v=${cacheBust}`,
  }));
}

export async function changeShortOutputAspect(params: {
  jobId: string;
  shortId: string;
  outputAspect: FrameAspectRatio;
}): Promise<GeneratedShort> {
  const { jobId, shortId, outputAspect } = params;
  const ctx = getJobRenderContext(jobId);
  const existingShort = findShortInJob(jobId, shortId);
  const shortCtx = ctx?.shorts.get(shortId);

  if (!ctx || !shortCtx || !existingShort) {
    throw new Error('This Short can no longer be re-rendered because its session expired.');
  }

  // Always keep overall video in 9:16 Instagram Reel / Shorts format, updating the inner video frame ratio
  shortCtx.frameAspect = outputAspect;
  shortCtx.outputAspect = '9:16';
  const targetRes = computeTargetResolution(
    ctx.sourceW,
    ctx.sourceH,
    ctx.quality,
    outputAspect,
    '9:16'
  );

  const captionsEnabled = existingShort.captionStyle !== 'none' && shortCtx.cues.length > 0;
  let assPath: string | undefined;
  if (captionsEnabled) {
    await fs.mkdir(ctx.workDir, { recursive: true });
    assPath = path.join(ctx.workDir, `short_${shortCtx.index}_aspect_${Date.now()}.ass`);
    await writeAssSubtitleFile({
      outPath: assPath,
      cues: shortCtx.cues,
      style: existingShort.captionStyle,
      languageCode: ctx.languageCode,
      playResX: targetRes.width,
      playResY: targetRes.height,
      captionColor: existingShort.captionColor,
      captionBgColor: existingShort.captionBgColor,
      captionFontFamily: existingShort.captionFontFamily,
      captionFontSize: existingShort.captionFontSize,
      captionFontWeight: existingShort.captionFontWeight,
      captionAnimSpeed: existingShort.captionAnimSpeed,
      captionYPercent: existingShort.captionYPercent,
    });
  }

  const tmpOutPath = `${shortCtx.outPath}.aspect.${Date.now()}.mp4`;
  if (shortCtx.clipType === 'compilation' && shortCtx.compilationTracks) {
    await renderCompilationClip({
      sourcePath: ctx.sourcePath,
      outPath: tmpOutPath,
      workDir: ctx.workDir,
      assPath,
      segments: shortCtx.compilationTracks,
      sourceW: ctx.sourceW,
      sourceH: ctx.sourceH,
      hasAudio: ctx.hasAudio,
      resolution: targetRes,
      videoBgColor: shortCtx.videoBgColor,
    });
  } else {
    await renderShortClip({
      sourcePath: ctx.sourcePath,
      outPath: tmpOutPath,
      assPath,
      start: shortCtx.start,
      end: shortCtx.end,
      sourceW: ctx.sourceW,
      sourceH: ctx.sourceH,
      hasAudio: ctx.hasAudio,
      focalX: shortCtx.focalX,
      focalY: shortCtx.focalY,
      keyframes: shortCtx.keyframes,
      resolution: targetRes,
      videoBgColor: shortCtx.videoBgColor,
    });
  }

  await fs.rename(tmpOutPath, shortCtx.outPath);
  if (assPath) {
    await fs.rm(assPath, { force: true }).catch(() => {});
  }

  const stat = await fs.stat(shortCtx.outPath);
  const cacheBust = Date.now();

  return replaceShortInJobState(jobId, shortId, (s) => ({
    ...s,
    width: targetRes.width,
    height: targetRes.height,
    resolutionLabel: targetRes.label,
    frameAspect: outputAspect,
    outputAspect: '9:16',
    fileSizeBytes: stat.size,
    previewUrl: `/api/jobs/${jobId}/shorts/${shortId}/preview?v=${cacheBust}`,
    downloadUrl: `/api/jobs/${jobId}/shorts/${shortId}/download?v=${cacheBust}`,
  }));
}

export async function regenerateShortThumbnails(params: {
  jobId: string;
  shortId: string;
}): Promise<GeneratedShort> {
  const { jobId, shortId } = params;
  const ctx = getJobRenderContext(jobId);
  const existingShort = findShortInJob(jobId, shortId);
  const shortCtx = ctx?.shorts.get(shortId);

  if (!ctx || !shortCtx || !existingShort) {
    throw new Error('This Short session has expired.');
  }

  const shift = ((Date.now() % 5) - 2) * 0.04;
  const timestamps = pickThumbnailTimestamps(shortCtx.start, shortCtx.end, shift);
  const specs = await generateVerticalThumbnails({
    sourcePath: ctx.sourcePath,
    outDir: shortCtx.thumbDir,
    timestamps,
    sourceW: ctx.sourceW,
    sourceH: ctx.sourceH,
    focalX: shortCtx.focalX,
    focalY: shortCtx.focalY,
  });

  for (const sp of specs) {
    registerThumbnailFile(jobId, shortId, sp.index, sp.filePath);
  }

  const cacheBust = Date.now();
  return replaceShortInJobState(jobId, shortId, (s) => ({
    ...s,
    thumbnails: buildThumbnailOptions(jobId, shortId, specs, cacheBust),
  }));
}

export async function regenerateShortSocial(params: {
  jobId: string;
  shortId: string;
  targetLanguage?: string;
}): Promise<GeneratedShort> {
  const { jobId, shortId, targetLanguage } = params;
  const ctx = getJobRenderContext(jobId);
  const existingShort = findShortInJob(jobId, shortId);
  const shortCtx = ctx?.shorts.get(shortId);

  if (!ctx || !shortCtx || !existingShort) {
    throw new Error('This Short session has expired.');
  }

  const langCode = targetLanguage === 'te' ? 'te' : targetLanguage === 'en' ? 'en' : ctx.languageCode;
  const langName = langCode === 'te' ? 'Telugu' : langCode === 'en' ? 'English' : ctx.languageName;

  const nextSocial = await regenerateSocialPackForShort({
    clip: {
      clipIndex: shortCtx.index,
      title: shortCtx.title,
      hook: shortCtx.hook,
      reason: shortCtx.reason,
      transcriptText: shortCtx.transcriptText,
    },
    languageCode: langCode,
    languageName: langName,
  });

  return replaceShortInJobState(jobId, shortId, (s) => ({
    ...s,
    social: nextSocial,
  }));
}

export function getPublicTempHint(): string {
  return config.tempDir;
}
