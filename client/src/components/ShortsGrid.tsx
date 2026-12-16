import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Captions,
  Check,
  Clock,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  Flame,
  Focus,
  Loader2,
  Monitor,
  MoveVertical,
  Pause,
  Play,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  reframeGeneratedShort,
  regenerateShortSocial,
  restyleGeneratedShort,
} from '../api';
import {
  CAPTION_COLOR_PRESETS,
  CAPTION_POSITION_PRESETS,
  CAPTION_STYLES,
  getCaptionPreviewStyle,
} from '../captionOptions';
import type {
  CaptionStyle,
  FramingMode,
  GeneratedShort,
  SocialMediaPack,
  SocialPlatform,
} from '../types';
import {
  SOCIAL_PLATFORMS,
  copyTextWithFallback,
  triggerNativeVideoShare,
} from './SocialIcons';

interface ShortsGridProps {
  jobId: string;
  shorts: GeneratedShort[];
  downloadAllUrl?: string;
  isStillProcessing: boolean;
  activePlatform: SocialPlatform;
  onShortUpdated: (updated: GeneratedShort) => void;
}

function formatSize(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildDefaultSocialPack(short: GeneratedShort): SocialMediaPack {
  const baseHook = short.hook || short.title;
  const tags = ['#Shorts', '#ViralShorts', '#Trending'];
  return {
    instagram: {
      caption: `${baseHook} 🔥\n\n${short.transcriptSnippet || short.reason}`,
      hashtags: ['#Reels', '#ViralReels', '#Trending', '#Explore'],
      hook: baseHook,
      cta: 'Save & share this Reel!',
    },
    youtube: {
      title: short.title.slice(0, 95),
      description: `${baseHook}\n\n${short.reason || short.transcriptSnippet}\n\n${tags.join(' ')}`,
      hashtags: tags,
      keywords: ['youtube shorts', 'viral clip', short.title.toLowerCase()],
    },
    whatsapp: {
      message: `${baseHook} 🎬\n${short.transcriptSnippet}`,
    },
    facebook: {
      caption: `${baseHook}\n\n${short.reason || short.transcriptSnippet}`,
      hashtags: tags,
    },
    telegram: {
      description: `${short.title} — ${short.reason || baseHook}`,
    },
    x: {
      text: baseHook.slice(0, 220),
      hashtags: ['#Shorts', '#Trending'],
    },
  };
}

function formatTagsInput(tags: string[]): string {
  return tags.join(' ');
}

function parseTagsInput(raw: string): string[] {
  return raw
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.startsWith('#') ? t : `#${t}`));
}

const ShortCard: React.FC<{
  jobId: string;
  short: GeneratedShort;
  isStillProcessing: boolean;
  globalPlatform: SocialPlatform;
  onShortUpdated: (updated: GeneratedShort) => void;
}> = ({ jobId, short, isStillProcessing, globalPlatform, onShortUpdated }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  // Post-generation caption placement/style/color editor
  const [editingCaptions, setEditingCaptions] = useState(false);
  const [draftStyle, setDraftStyle] = useState<CaptionStyle>(short.captionStyle);
  const [draftColor, setDraftColor] = useState<string>(short.captionColor || '#FFE600');
  const [draftY, setDraftY] = useState<number>(short.captionYPercent ?? 80);
  const [savingCaptions, setSavingCaptions] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Post-generation framing mode / manual X-Y editor
  const [editingFraming, setEditingFraming] = useState(false);
  const [draftFramingMode, setDraftFramingMode] = useState<FramingMode>(
    short.framingMode || 'smart_center'
  );
  const [draftFocalX, setDraftFocalX] = useState<number>(short.focalX ?? 0.5);
  const [draftFocalY, setDraftFocalY] = useState<number>(short.focalY ?? 0.45);
  const [savingFraming, setSavingFraming] = useState(false);
  const [framingError, setFramingError] = useState<string | null>(null);

  // Social Media Sharing & Editable AI Captions state
  const [selectedPlatform, setSelectedPlatform] = useState<SocialPlatform>(globalPlatform);
  const [socialDraft, setSocialDraft] = useState<SocialMediaPack>(
    () => short.social ?? buildDefaultSocialPack(short)
  );
  const [regeneratingSocial, setRegeneratingSocial] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPlatform(globalPlatform);
  }, [globalPlatform]);

  useEffect(() => {
    setDraftStyle(short.captionStyle);
    setDraftColor(short.captionColor || '#FFE600');
    setDraftY(short.captionYPercent ?? 80);
  }, [short.captionStyle, short.captionColor, short.captionYPercent]);

  useEffect(() => {
    setDraftFramingMode(short.framingMode || 'smart_center');
    setDraftFocalX(short.focalX ?? 0.5);
    setDraftFocalY(short.focalY ?? 0.45);
  }, [short.framingMode, short.focalX, short.focalY]);

  useEffect(() => {
    if (short.social) {
      setSocialDraft(short.social);
    }
  }, [short.social]);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play();
    } else {
      vid.pause();
    }
  };

  const handleFrameClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    if (rect.height <= 0 || rect.width <= 0) return;

    if (editingCaptions) {
      const relY = ((e.clientY - rect.top) / rect.height) * 100;
      setDraftY(Math.min(88, Math.max(12, Math.round(relY))));
      setSavedNotice(null);
      return;
    }

    if (editingFraming && draftFramingMode === 'manual') {
      const relX = (e.clientX - rect.left) / rect.width;
      const relY = (e.clientY - rect.top) / rect.height;
      setDraftFocalX(Number(Math.min(0.95, Math.max(0.05, relX)).toFixed(2)));
      setDraftFocalY(Number(Math.min(0.95, Math.max(0.05, relY)).toFixed(2)));
      setSavedNotice(null);
    }
  };

  const handleApplyCaptionSettings = async () => {
    setSaveError(null);
    setSavedNotice(null);
    setSavingCaptions(true);
    try {
      const { short: updated } = await restyleGeneratedShort({
        jobId,
        shortId: short.id,
        captionStyle: draftStyle,
        captionColor: draftColor,
        captionYPercent: draftY,
      });
      onShortUpdated(updated);
      setSavedNotice('Caption placement & style updated.');
      setEditingCaptions(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to update caption placement.');
    } finally {
      setSavingCaptions(false);
    }
  };

  const handleApplyFraming = async () => {
    setFramingError(null);
    setSavedNotice(null);
    setSavingFraming(true);
    try {
      const { short: updated } = await reframeGeneratedShort({
        jobId,
        shortId: short.id,
        framingMode: draftFramingMode,
        manualFocalX: draftFocalX,
        manualFocalY: draftFocalY,
      });
      onShortUpdated(updated);
      setSavedNotice('Character framing re-rendered.');
      setEditingFraming(false);
    } catch (err) {
      setFramingError(err instanceof Error ? err.message : 'Failed to update video framing.');
    } finally {
      setSavingFraming(false);
    }
  };

  const handleDownloadMp4 = async () => {
    setDownloadError(null);
    setDownloading(true);
    try {
      const checkRes = await fetch(short.downloadUrl, { method: 'HEAD' });
      if (!checkRes.ok) {
        if (checkRes.status === 410) {
          throw new Error('Download link has expired. Please regenerate.');
        }
        throw new Error('Video file is unavailable.');
      }

      const link = document.createElement('a');
      link.href = short.downloadUrl;
      link.download = `short-${String(short.index).padStart(2, '0')}.mp4`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyTextWithFallback(value);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } else {
      setShareFeedback({
        tone: 'error',
        text: 'Clipboard permission denied. Select the text manually and press Ctrl+C / Cmd+C.',
      });
    }
  };

  const handleRegenerateSocial = async () => {
    setShareFeedback(null);
    setRegeneratingSocial(true);
    try {
      const { short: updated } = await regenerateShortSocial({
        jobId,
        shortId: short.id,
      });
      if (updated.social) {
        setSocialDraft(updated.social);
      }
      onShortUpdated(updated);
      setShareFeedback({
        tone: 'success',
        text: 'Generated fresh AI captions and hashtags for all 6 platforms.',
      });
    } catch (err) {
      setShareFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not regenerate social captions.',
      });
    } finally {
      setRegeneratingSocial(false);
    }
  };

  const getCurrentPlatformCopy = (platform: SocialPlatform): {
    primaryLabel: string;
    primaryText: string;
    hashtagsText: string;
    fullShareText: string;
  } => {
    switch (platform) {
      case 'instagram': {
        const hashtagsText = formatTagsInput(socialDraft.instagram.hashtags);
        return {
          primaryLabel: 'AI Caption',
          primaryText: socialDraft.instagram.caption,
          hashtagsText,
          fullShareText: `${socialDraft.instagram.caption}\n\n${hashtagsText}`.trim(),
        };
      }
      case 'youtube': {
        const hashtagsText = formatTagsInput(socialDraft.youtube.hashtags);
        return {
          primaryLabel: 'Description',
          primaryText: socialDraft.youtube.description,
          hashtagsText,
          fullShareText: `${socialDraft.youtube.title}\n\n${socialDraft.youtube.description}`.trim(),
        };
      }
      case 'whatsapp':
        return {
          primaryLabel: 'Share Message',
          primaryText: socialDraft.whatsapp.message,
          hashtagsText: '',
          fullShareText: socialDraft.whatsapp.message,
        };
      case 'facebook': {
        const hashtagsText = formatTagsInput(socialDraft.facebook.hashtags);
        return {
          primaryLabel: 'AI Caption',
          primaryText: socialDraft.facebook.caption,
          hashtagsText,
          fullShareText: `${socialDraft.facebook.caption}\n\n${hashtagsText}`.trim(),
        };
      }
      case 'telegram':
        return {
          primaryLabel: 'Video Description',
          primaryText: socialDraft.telegram.description,
          hashtagsText: '',
          fullShareText: socialDraft.telegram.description,
        };
      case 'x': {
        const hashtagsText = formatTagsInput(socialDraft.x.hashtags);
        return {
          primaryLabel: 'X Post Text',
          primaryText: socialDraft.x.text,
          hashtagsText,
          fullShareText: `${socialDraft.x.text} ${hashtagsText}`.trim(),
        };
      }
    }
  };

  const handleSharePlatform = async (platform: SocialPlatform) => {
    setSelectedPlatform(platform);
    setShareFeedback(null);

    const copy = getCurrentPlatformCopy(platform);
    const copied = await copyTextWithFallback(copy.fullShareText);
    const fileName = `short-${String(short.index).padStart(2, '0')}.mp4`;

    // Try native Web Share API with MP4 file on supported browsers/mobile devices
    if (platform !== 'youtube' && platform !== 'x') {
      const shareResult = await triggerNativeVideoShare({
        downloadUrl: short.downloadUrl,
        fileName,
        title: short.title,
        text: copy.fullShareText,
      });

      if (shareResult === 'shared') {
        setShareFeedback({
          tone: 'success',
          text: `Shared Short #${short.index} via your device share sheet!`,
        });
        return;
      }
      if (shareResult === 'cancelled') {
        setShareFeedback({
          tone: 'info',
          text: 'Share dialog closed. Your caption is copied if you want to paste it manually.',
        });
        return;
      }
    }

    const origin = window.location.origin;
    const isPublicOrigin =
      !origin.includes('localhost') && !origin.includes('127.0.0.1');
    const encodedText = encodeURIComponent(copy.fullShareText);

    switch (platform) {
      case 'instagram':
        window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
        setShareFeedback({
          tone: 'info',
          text: `${copied ? 'Caption & hashtags copied! ' : ''}Instagram web cannot auto-upload videos — download the MP4 above, upload it as a Reel on Instagram, and paste the caption.`,
        });
        break;
      case 'youtube':
        window.open('https://studio.youtube.com/channel/UC/videos/upload', '_blank', 'noopener,noreferrer');
        setShareFeedback({
          tone: 'info',
          text: `${copied ? 'Title & description copied! ' : ''}Opened YouTube Studio upload — select your downloaded MP4 Short and paste the AI title, description, and hashtags.`,
        });
        break;
      case 'whatsapp': {
        const waUrl = `https://wa.me/?text=${encodedText}`;
        window.open(waUrl, '_blank', 'noopener,noreferrer');
        setShareFeedback({
          tone: 'info',
          text: 'Opened WhatsApp with your share message. Download the MP4 and attach the video file inside WhatsApp if sharing on desktop.',
        });
        break;
      }
      case 'facebook': {
        const fbUrl = isPublicOrigin
          ? `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(origin)}&quote=${encodedText}`
          : 'https://www.facebook.com/';
        window.open(fbUrl, '_blank', 'noopener,noreferrer');
        setShareFeedback({
          tone: 'info',
          text: `${copied ? 'Caption & hashtags copied! ' : ''}Opened Facebook. Upload your downloaded MP4 Reel/Video manually and paste the caption.`,
        });
        break;
      }
      case 'telegram': {
        const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(isPublicOrigin ? origin : 'https://t.me')}&text=${encodedText}`;
        window.open(tgUrl, '_blank', 'noopener,noreferrer');
        setShareFeedback({
          tone: 'info',
          text: 'Opened Telegram share with your description. Download the MP4 and attach the video directly in your chat/channel.',
        });
        break;
      }
      case 'x': {
        const xUrl = `https://twitter.com/intent/tweet?text=${encodedText}`;
        window.open(xUrl, '_blank', 'noopener,noreferrer');
        setShareFeedback({
          tone: 'info',
          text: 'Opened X composer with your post and hashtags. Download the MP4 and attach the video file directly to your post.',
        });
        break;
      }
    }
  };

  const previewBadgeStyle = getCaptionPreviewStyle(draftStyle, draftColor);
  const currentCopy = getCurrentPlatformCopy(selectedPlatform);
  const framingLabel =
    short.framingMode === 'face_focus'
      ? 'Face Focus'
      : short.framingMode === 'manual'
        ? 'Manual Frame'
        : 'AI Smart Center';

  return (
    <article className="glow-card glow-card-hover flex flex-col overflow-hidden rounded-2xl">
      {/* Vertical 9:16 Video Preview */}
      <div
        ref={frameRef}
        onClick={handleFrameClick}
        className={`relative aspect-[9/16] w-full overflow-hidden bg-black ${
          editingCaptions || (editingFraming && draftFramingMode === 'manual')
            ? 'cursor-crosshair ring-2 ring-inset ring-violet-400/80'
            : ''
        }`}
      >
        <video
          key={short.previewUrl}
          ref={videoRef}
          src={short.previewUrl}
          playsInline
          controls={!editingCaptions && !(editingFraming && draftFramingMode === 'manual')}
          preload="metadata"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          className="h-full w-full object-contain"
        />

        {/* Top Badges */}
        <div className="pointer-events-none absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-md ring-1 ring-white/15">
            #{short.index}
          </span>

          <span className="inline-flex items-center gap-1 rounded-full bg-violet-600/85 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-md">
            <Flame className="h-3 w-3" />
            {short.viralScore}% Viral
          </span>
        </div>

        {/* Interactive Caption Placement Guide Overlay */}
        {editingCaptions && (
          <div className="pointer-events-none absolute inset-0 bg-black/35">
            <div className="absolute inset-x-3 top-12 rounded-lg border border-violet-400/40 bg-black/75 px-2.5 py-1.5 text-center text-[11px] font-medium text-violet-200 backdrop-blur">
              Click anywhere on the frame to position captions ({draftY}% from top)
            </div>

            {draftStyle !== 'none' ? (
              <div
                className="absolute inset-x-4 -translate-y-1/2 border-y border-dashed border-violet-300/70 py-1.5 text-center transition-all duration-100"
                style={{ top: `${draftY}%` }}
              >
                <span
                  className={`inline-block text-sm ${previewBadgeStyle.className}`}
                  style={previewBadgeStyle.inlineStyle}
                >
                  {short.transcriptSnippet ? short.transcriptSnippet.slice(0, 32) : 'Sample Caption 🔥'}
                </span>
              </div>
            ) : (
              <div className="absolute inset-x-4 top-1/2 -translate-y-1/2 text-center">
                <span className="rounded-lg bg-black/75 px-3 py-1 text-xs font-medium text-slate-300">
                  No Captions Selected
                </span>
              </div>
            )}
          </div>
        )}

        {/* Interactive Manual Framing Crosshair Overlay */}
        {editingFraming && draftFramingMode === 'manual' && (
          <div className="pointer-events-none absolute inset-0 bg-black/30">
            <div className="absolute inset-x-3 top-12 rounded-lg border border-blue-400/40 bg-black/75 px-2.5 py-1.5 text-center text-[11px] font-medium text-blue-200 backdrop-blur">
              Click or adjust sliders ({Math.round(draftFocalX * 100)}% X, {Math.round(draftFocalY * 100)}% Y)
            </div>
            <div
              className="absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-blue-300 bg-blue-500/30 shadow-lg"
              style={{
                left: `${Math.round(draftFocalX * 100)}%`,
                top: `${Math.round(draftFocalY * 100)}%`,
              }}
            />
          </div>
        )}

        {/* Center Play/Pause Quick Button */}
        {!isPlaying && !editingCaptions && !(editingFraming && draftFramingMode === 'manual') && (
          <button
            type="button"
            onClick={togglePlay}
            aria-label={`Play ${short.title}`}
            className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white ring-1 ring-white/25 backdrop-blur-md transition hover:scale-110 hover:bg-violet-600/80"
          >
            <Play className="ml-0.5 h-6 w-6 fill-current" />
          </button>
        )}
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
        <div className="space-y-4">
          <div>
            <h3 className="line-clamp-2 font-display text-base font-semibold text-white">
              {short.title}
            </h3>
            <p className="mt-1 line-clamp-2 text-xs text-slate-400">{short.hook}</p>

            <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#08080D] px-2 py-1 text-slate-300">
                <Clock className="h-3 w-3 text-violet-400" />
                {short.duration}s
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#08080D] px-2 py-1 text-slate-300">
                <Monitor className="h-3 w-3 text-blue-400" />
                {short.resolutionLabel}
              </span>
              <span
                title={short.framingSummary || framingLabel}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-500/25 bg-blue-500/10 px-2 py-1 text-blue-200"
              >
                <Focus className="h-3 w-3" />
                {framingLabel}
                {typeof short.peopleDetected === 'number' && short.peopleDetected > 0
                  ? ` · ${short.peopleDetected}p`
                  : ''}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${
                  short.hasCaptions
                    ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                    : 'border-white/10 bg-[#08080D] text-slate-400'
                }`}
              >
                <Captions className="h-3 w-3" />
                {short.hasCaptions
                  ? `${short.captionStyle} · ${short.captionYPercent ?? 80}%`
                  : short.captionStyle === 'none'
                    ? 'No Captions'
                    : 'No Speech'}
              </span>
            </div>
          </div>

          {/* Primary Actions: Download MP4 + Regenerate + Captions + Framing */}
          <div className="space-y-2">
            {downloadError && (
              <div className="flex items-center gap-1.5 text-xs text-rose-300">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{downloadError}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={downloading || savingCaptions || savingFraming}
                onClick={() => void handleDownloadMp4()}
                className="gradient-primary gradient-primary-hover inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/20 transition hover:brightness-110 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                {downloading ? 'Preparing...' : `Download MP4 (${formatSize(short.fileSizeBytes)})`}
              </button>

              <button
                type="button"
                disabled={isStillProcessing || regeneratingSocial}
                onClick={() => void handleRegenerateSocial()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#08080D] px-3 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-violet-400/50 hover:text-white disabled:opacity-50"
              >
                {regeneratingSocial ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-300" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5 text-violet-300" />
                )}
                {regeneratingSocial ? 'Regenerating...' : 'Regenerate'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={togglePlay}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#08080D] px-2.5 py-2 text-xs font-medium text-slate-300 transition hover:border-white/30 hover:text-white"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>

              <button
                type="button"
                disabled={isStillProcessing || savingCaptions || savingFraming}
                onClick={() => {
                  setEditingCaptions((v) => !v);
                  setEditingFraming(false);
                  setSaveError(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition ${
                  editingCaptions
                    ? 'border-violet-400 bg-violet-500/20 text-white'
                    : 'border-white/10 bg-[#08080D] text-slate-300 hover:border-violet-400/50 hover:text-white'
                } disabled:opacity-50`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Captions
              </button>

              <button
                type="button"
                disabled={isStillProcessing || savingFraming || savingCaptions}
                onClick={() => {
                  setEditingFraming((v) => !v);
                  setEditingCaptions(false);
                  setFramingError(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition ${
                  editingFraming
                    ? 'border-blue-400 bg-blue-500/20 text-white'
                    : 'border-white/10 bg-[#08080D] text-slate-300 hover:border-blue-400/50 hover:text-white'
                } disabled:opacity-50`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                Framing
              </button>
            </div>
          </div>

          {/* Caption Placement / Style / Color Editor Drawer */}
          {editingCaptions && (
            <div className="space-y-3 rounded-xl border border-violet-500/30 bg-[#08080D] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-violet-200">
                  <MoveVertical className="h-3.5 w-3.5 text-violet-400" />
                  Caption Position ({draftY}%)
                </span>
                <span className="text-[11px] text-slate-400">or click video above</span>
              </div>

              <div className="flex flex-wrap gap-1">
                {CAPTION_POSITION_PRESETS.map((pos) => (
                  <button
                    key={pos.label}
                    type="button"
                    disabled={savingCaptions}
                    onClick={() => {
                      setDraftY(pos.yPercent);
                      setSavedNotice(null);
                    }}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                      Math.abs(draftY - pos.yPercent) <= 5
                        ? 'border-violet-400 bg-violet-500/25 text-white'
                        : 'border-white/10 bg-[#11121D] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-300">
                  Caption Style
                </label>
                <select
                  value={draftStyle}
                  disabled={savingCaptions}
                  onChange={(e) => {
                    setDraftStyle(e.target.value as CaptionStyle);
                    setSavedNotice(null);
                  }}
                  className="w-full rounded-lg border border-white/10 bg-[#11121D] px-2.5 py-1.5 text-xs text-white outline-none focus:border-violet-500"
                >
                  {CAPTION_STYLES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              {draftStyle !== 'none' && (
                <div>
                  <label className="mb-1.5 block text-[11px] font-medium text-slate-300">
                    Caption Color
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CAPTION_COLOR_PRESETS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        disabled={savingCaptions}
                        title={c.name}
                        onClick={() => {
                          setDraftColor(c.hex);
                          setSavedNotice(null);
                        }}
                        className={`h-6 w-6 rounded-full border-2 ${
                          draftColor.toUpperCase() === c.hex
                            ? 'scale-110 border-white ring-1 ring-violet-400'
                            : 'border-white/20'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                    <input
                      type="color"
                      disabled={savingCaptions}
                      value={draftColor}
                      onChange={(e) => {
                        setDraftColor(e.target.value.toUpperCase());
                        setSavedNotice(null);
                      }}
                      className="h-6 w-8 cursor-pointer rounded border border-white/15 bg-transparent p-0"
                    />
                  </div>
                </div>
              )}

              {saveError && <p className="text-xs text-rose-300">{saveError}</p>}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingCaptions}
                  onClick={() => void handleApplyCaptionSettings()}
                  className="gradient-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
                >
                  {savingCaptions ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Re-rendering...
                    </>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Apply &amp; Save Video
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={savingCaptions}
                  onClick={() => {
                    setEditingCaptions(false);
                    setSaveError(null);
                  }}
                  className="rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Post-generation Character Framing / Manual Reframe Drawer */}
          {editingFraming && (
            <div className="space-y-3 rounded-xl border border-blue-500/30 bg-[#08080D] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-blue-200">
                  <Focus className="h-3.5 w-3.5 text-blue-400" />
                  Framing Mode
                </span>
                <span className="text-[11px] text-slate-400">Re-track or position manually</span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { value: 'smart_center', label: 'AI Center' },
                    { value: 'face_focus', label: 'Face Focus' },
                    { value: 'manual', label: 'Manual' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={savingFraming}
                    onClick={() => setDraftFramingMode(opt.value)}
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                      draftFramingMode === opt.value
                        ? 'border-blue-400 bg-blue-500/25 text-white'
                        : 'border-white/10 bg-[#11121D] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {draftFramingMode === 'manual' && (
                <div className="space-y-2 pt-1">
                  <div>
                    <div className="mb-0.5 flex justify-between text-[11px] text-slate-300">
                      <span>Horizontal (X)</span>
                      <span>{Math.round(draftFocalX * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      disabled={savingFraming}
                      value={Math.round(draftFocalX * 100)}
                      onChange={(e) => setDraftFocalX(Number(e.target.value) / 100)}
                      className="w-full accent-blue-500"
                    />
                  </div>
                  <div>
                    <div className="mb-0.5 flex justify-between text-[11px] text-slate-300">
                      <span>Vertical (Y)</span>
                      <span>{Math.round(draftFocalY * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      disabled={savingFraming}
                      value={Math.round(draftFocalY * 100)}
                      onChange={(e) => setDraftFocalY(Number(e.target.value) / 100)}
                      className="w-full accent-blue-500"
                    />
                  </div>
                </div>
              )}

              {framingError && <p className="text-xs text-rose-300">{framingError}</p>}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingFraming}
                  onClick={() => void handleApplyFraming()}
                  className="gradient-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
                >
                  {savingFraming ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Tracking &amp; Rendering...
                    </>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Apply Framing
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={savingFraming}
                  onClick={() => {
                    setEditingFraming(false);
                    setFramingError(null);
                  }}
                  className="rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {savedNotice && !editingCaptions && !editingFraming && (
            <p className="text-xs font-medium text-emerald-400">{savedNotice}</p>
          )}

          {/* Social Media Sharing Buttons */}
          <div className="border-t border-white/10 pt-3.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Social Media Sharing
              </span>
              <span className="text-[11px] text-slate-400">Click to share &amp; load copy</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {SOCIAL_PLATFORMS.map((platform) => {
                const Logo = platform.Logo;
                const active = selectedPlatform === platform.id;
                return (
                  <button
                    key={platform.id}
                    type="button"
                    onClick={() => void handleSharePlatform(platform.id)}
                    title={`${platform.name} – ${platform.actionLabel}`}
                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-all ${
                      active
                        ? 'border-violet-400 bg-violet-500/15 text-white shadow-sm shadow-violet-500/20'
                        : `border-white/10 bg-[#08080D] text-slate-300 ${platform.accentClass} hover:text-white`
                    }`}
                  >
                    <Logo className="h-4 w-4 shrink-0" />
                    <div className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate text-[11px] font-semibold">{platform.name}</span>
                      <span className="block truncate text-[10px] text-slate-400">
                        {platform.actionLabel}
                      </span>
                    </div>
                    <ExternalLink className="h-3 w-3 shrink-0 text-slate-500" />
                  </button>
                );
              })}
            </div>

            {shareFeedback && (
              <div
                className={`mt-2.5 rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed ${
                  shareFeedback.tone === 'error'
                    ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                    : shareFeedback.tone === 'success'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                      : 'border-blue-500/30 bg-blue-500/10 text-blue-100'
                }`}
              >
                {shareFeedback.text}
              </div>
            )}
          </div>

          {/* Platform-Specific Editable AI Caption & Hashtags */}
          <div className="space-y-3 rounded-xl border border-white/10 bg-[#08080D] p-3">
            {selectedPlatform === 'youtube' && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                    YouTube Title
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleCopy('yt-title', socialDraft.youtube.title)}
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#11121D] px-2 py-0.5 text-[11px] font-medium text-violet-300 hover:border-violet-400/40"
                  >
                    {copiedKey === 'yt-title' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy Title
                      </>
                    )}
                  </button>
                </div>
                <input
                  type="text"
                  value={socialDraft.youtube.title}
                  onChange={(e) =>
                    setSocialDraft((prev) => ({
                      ...prev,
                      youtube: { ...prev.youtube, title: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#11121D] px-2.5 py-1.5 text-xs text-white outline-none focus:border-violet-500"
                />
              </div>
            )}

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  {currentCopy.primaryLabel}
                  {selectedPlatform === 'x' && (
                    <span
                      className={`ml-2 text-[10px] font-normal ${
                        currentCopy.fullShareText.length > 280
                          ? 'text-rose-400'
                          : 'text-slate-400'
                      }`}
                    >
                      ({currentCopy.fullShareText.length}/280)
                    </span>
                  )}
                </label>
                <button
                  type="button"
                  onClick={() => void handleCopy('primary', currentCopy.primaryText)}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#11121D] px-2 py-0.5 text-[11px] font-medium text-violet-300 hover:border-violet-400/40"
                >
                  {copiedKey === 'primary' ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      {selectedPlatform === 'youtube' || selectedPlatform === 'telegram'
                        ? 'Copy Description'
                        : 'Copy Caption'}
                    </>
                  )}
                </button>
              </div>
              <textarea
                rows={3}
                value={currentCopy.primaryText}
                onChange={(e) => {
                  const val = e.target.value;
                  setSocialDraft((prev) => {
                    switch (selectedPlatform) {
                      case 'instagram':
                        return { ...prev, instagram: { ...prev.instagram, caption: val } };
                      case 'youtube':
                        return { ...prev, youtube: { ...prev.youtube, description: val } };
                      case 'whatsapp':
                        return { ...prev, whatsapp: { message: val } };
                      case 'facebook':
                        return { ...prev, facebook: { ...prev.facebook, caption: val } };
                      case 'telegram':
                        return { ...prev, telegram: { description: val } };
                      case 'x':
                        return { ...prev, x: { ...prev.x, text: val } };
                    }
                  });
                }}
                className="w-full resize-y rounded-lg border border-white/10 bg-[#11121D] px-2.5 py-1.5 text-xs leading-relaxed text-slate-100 outline-none focus:border-violet-500"
              />
            </div>

            {selectedPlatform !== 'whatsapp' && selectedPlatform !== 'telegram' && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                    AI Hashtags
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleCopy('tags', currentCopy.hashtagsText)}
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#11121D] px-2 py-0.5 text-[11px] font-medium text-blue-300 hover:border-blue-400/40"
                  >
                    {copiedKey === 'tags' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy Hashtags
                      </>
                    )}
                  </button>
                </div>
                <input
                  type="text"
                  value={currentCopy.hashtagsText}
                  onChange={(e) => {
                    const tags = parseTagsInput(e.target.value);
                    setSocialDraft((prev) => {
                      switch (selectedPlatform) {
                        case 'instagram':
                          return { ...prev, instagram: { ...prev.instagram, hashtags: tags } };
                        case 'youtube':
                          return { ...prev, youtube: { ...prev.youtube, hashtags: tags } };
                        case 'facebook':
                          return { ...prev, facebook: { ...prev.facebook, hashtags: tags } };
                        case 'x':
                          return { ...prev, x: { ...prev.x, hashtags: tags } };
                        default:
                          return prev;
                      }
                    });
                  }}
                  className="w-full rounded-lg border border-white/10 bg-[#11121D] px-2.5 py-1.5 text-xs text-violet-200 outline-none focus:border-violet-500"
                />
              </div>
            )}

            {selectedPlatform === 'youtube' && socialDraft.youtube.keywords.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {socialDraft.youtube.keywords.map((kw, idx) => (
                  <span
                    key={idx}
                    className="rounded-md border border-white/10 bg-[#11121D] px-2 py-0.5 text-[10px] text-slate-400"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};

export const ShortsGrid: React.FC<ShortsGridProps> = ({
  jobId,
  shorts,
  downloadAllUrl,
  isStillProcessing,
  activePlatform,
  onShortUpdated,
}) => {
  const [zipError, setZipError] = useState<string | null>(null);

  if (shorts.length === 0) return null;

  const handleDownloadAll = async () => {
    if (!downloadAllUrl) return;
    setZipError(null);
    try {
      const link = document.createElement('a');
      link.href = downloadAllUrl;
      link.download = 'viral-shorts.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      setZipError('Failed to start ZIP download.');
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">
            Generated AI Shorts ({shorts.length})
          </h2>
          <p className="text-sm text-slate-400">
            {isStillProcessing
              ? 'More Shorts are rendering now — preview, share, and download completed clips below.'
              : 'Preview Shorts, customize caption placement/framing, edit AI social captions, and share anywhere.'}
          </p>
        </div>

        {downloadAllUrl && !isStillProcessing && (
          <button
            type="button"
            onClick={() => void handleDownloadAll()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-violet-400/40 bg-violet-500/15 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-600/15 transition hover:bg-violet-500/25"
          >
            <Archive className="h-4 w-4 text-violet-300" />
            Download All (ZIP)
          </button>
        )}
      </div>

      {zipError && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {zipError}
        </div>
      )}

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {shorts.map((short) => (
          <ShortCard
            key={short.id}
            jobId={jobId}
            short={short}
            isStillProcessing={isStillProcessing}
            globalPlatform={activePlatform}
            onShortUpdated={onShortUpdated}
          />
        ))}
      </div>
    </section>
  );
};
