import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  BarChart3,
  Captions,
  Check,
  Clock,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  Film,
  Flame,
  Focus,
  Image as ImageIcon,
  Languages,
  Loader2,
  Monitor,
  MoveVertical,
  Palette,
  Pause,
  Play,
  Ratio,
  RefreshCw,
  Share2,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trophy,
} from 'lucide-react';
import {
  changeShortBgColor,
  changeShortOutputAspect,
  reframeGeneratedShort,
  regenerateShortSocial,
  regenerateShortThumbnails,
  restyleGeneratedShort,
} from '../api';
import {
  CAPTION_ANIM_SPEEDS,
  CAPTION_BG_PRESETS,
  CAPTION_COLOR_PRESETS,
  CAPTION_FONT_OPTIONS,
  CAPTION_FONT_WEIGHTS,
  CAPTION_POSITION_PRESETS,
  CAPTION_STYLES,
  OUTPUT_ASPECT_OPTIONS,
  VIDEO_BG_COLOR_PRESETS,
  getCaptionPreviewStyle,
} from '../captionOptions';
import type {
  CaptionAnimSpeed,
  CaptionFontWeight,
  CaptionStyle,
  FrameAspectRatio,
  FramingMode,
  GeneratedShort,
  SocialCaptionOption,
  SocialMediaPack,
  SocialPlatform,
} from '../types';
import {
  SOCIAL_PLATFORMS,
  copyTextWithFallback,
  triggerNativeVideoShare,
} from './SocialIcons';

interface ResultsDashboardProps {
  jobId: string;
  shorts: GeneratedShort[];
  compilationShort?: GeneratedShort;
  downloadAllUrl?: string;
  isStillProcessing: boolean;
  onShortUpdated: (updated: GeneratedShort) => void;
}

function formatSize(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTs(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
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

function buildDefaultSocialPack(short: GeneratedShort): SocialMediaPack {
  const baseHook = short.hook || short.title;
  const tags = ['#Shorts', '#Reels', '#VideoHighlight'];
  const alts: SocialCaptionOption[] = [
    {
      id: 'viral_hook',
      label: 'Caption 1 – Viral Hook',
      caption: `${baseHook} 🔥\n\n${short.transcriptSnippet || short.reason}`,
      hashtags: tags,
      cta: 'Save & share this clip!',
      platformSuitability: 'Instagram Reels, YouTube Shorts, X',
    },
    {
      id: 'emotional',
      label: 'Caption 2 – Emotional',
      caption: `Some moments speak louder than words. ❤️\n\n${short.transcriptSnippet || short.reason}`,
      hashtags: ['#StoryTime', '#Emotional', '#Reels', '#Shorts'],
      cta: 'Share with someone who relates!',
      platformSuitability: 'Instagram, Facebook, WhatsApp',
    },
  ];
  return {
    languageCode: 'en',
    alternatives: alts,
    instagram: {
      caption: alts[0].caption,
      hashtags: tags,
      hook: baseHook,
      cta: 'Save & share this Reel!',
    },
    youtube: {
      title: short.title.slice(0, 95),
      description: `${baseHook}\n\n${short.reason || short.transcriptSnippet}\n\n${tags.join(' ')}`,
      hashtags: tags,
      keywords: ['youtube shorts', 'highlights', short.title.toLowerCase()],
    },
    whatsapp: {
      message: `${baseHook} 🎬\n${short.transcriptSnippet}`,
    },
    facebook: {
      caption: alts[1].caption,
      hashtags: tags,
    },
    telegram: {
      description: `${short.title} — ${short.reason || baseHook}`,
    },
    x: {
      text: baseHook.slice(0, 220),
      hashtags: ['#Shorts', '#VideoClip'],
    },
  };
}

const VideoShortCard: React.FC<{
  jobId: string;
  short: GeneratedShort;
  isSelected: boolean;
  isStillProcessing: boolean;
  onSelect: () => void;
  onShortUpdated: (updated: GeneratedShort) => void;
}> = ({ jobId, short, isSelected, isStillProcessing, onSelect, onShortUpdated }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [showScoreDetails, setShowScoreDetails] = useState(false);

  // Caption customization drawer
  const [editingCaptions, setEditingCaptions] = useState(false);
  const [draftStyle, setDraftStyle] = useState<CaptionStyle>(short.captionStyle);
  const [draftColor, setDraftColor] = useState<string>(short.captionColor || '#FFE600');
  const [draftBgColor, setDraftBgColor] = useState<string>(short.captionBgColor || '#11121D');
  const [draftFont, setDraftFont] = useState<string>(short.captionFontFamily || 'Segoe UI');
  const [draftFontSize, setDraftFontSize] = useState<number>(short.captionFontSize ?? 64);
  const [draftWeight, setDraftWeight] = useState<CaptionFontWeight>(short.captionFontWeight || 'bold');
  const [draftSpeed, setDraftSpeed] = useState<CaptionAnimSpeed>(short.captionAnimSpeed || 'normal');
  const [draftY, setDraftY] = useState<number>(short.captionYPercent ?? 80);
  const [savingCaptions, setSavingCaptions] = useState(false);
  const [captionErr, setCaptionErr] = useState<string | null>(null);

  // Framing drawer
  const [editingFraming, setEditingFraming] = useState(false);
  const [draftFramingMode, setDraftFramingMode] = useState<FramingMode>(short.framingMode || 'smart_center');
  const [draftFocalX, setDraftFocalX] = useState<number>(short.focalX ?? 0.5);
  const [draftFocalY, setDraftFocalY] = useState<number>(short.focalY ?? 0.45);
  const [savingFraming, setSavingFraming] = useState(false);
  const [framingErr, setFramingErr] = useState<string | null>(null);

  // Aspect ratio drawer
  const [editingRatio, setEditingRatio] = useState(false);
  const [savingRatio, setSavingRatio] = useState(false);
  const [ratioErr, setRatioErr] = useState<string | null>(null);

  // Video background color drawer (post-generation)
  const [editingBgColor, setEditingBgColor] = useState(false);
  const [draftVideoBgColor, setDraftVideoBgColor] = useState<string>(short.videoBgColor || '#000000');
  const [savingBgColor, setSavingBgColor] = useState(false);
  const [bgColorErr, setBgColorErr] = useState<string | null>(null);

  // Per-card quick social share feedback
  const [cardSharePlatform, setCardSharePlatform] = useState<SocialPlatform | null>(null);
  const [cardShareStatus, setCardShareStatus] = useState<string | null>(null);
  const [cardCopiedKey, setCardCopiedKey] = useState<string | null>(null);

  const [cardNotice, setCardNotice] = useState<string | null>(null);

  useEffect(() => {
    setDraftStyle(short.captionStyle);
    setDraftColor(short.captionColor || '#FFE600');
    setDraftBgColor(short.captionBgColor || '#11121D');
    setDraftFont(short.captionFontFamily || 'Segoe UI');
    setDraftFontSize(short.captionFontSize ?? 64);
    setDraftWeight(short.captionFontWeight || 'bold');
    setDraftSpeed(short.captionAnimSpeed || 'normal');
    setDraftY(short.captionYPercent ?? 80);
  }, [
    short.captionStyle,
    short.captionColor,
    short.captionBgColor,
    short.captionFontFamily,
    short.captionFontSize,
    short.captionFontWeight,
    short.captionAnimSpeed,
    short.captionYPercent,
  ]);

  useEffect(() => {
    setDraftFramingMode(short.framingMode || 'smart_center');
    setDraftFocalX(short.focalX ?? 0.5);
    setDraftFocalY(short.focalY ?? 0.45);
    setDraftVideoBgColor(short.videoBgColor || '#000000');
  }, [short.framingMode, short.focalX, short.focalY, short.videoBgColor]);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) void vid.play();
    else vid.pause();
  };

  const handleFrameClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    if (rect.height <= 0 || rect.width <= 0) return;

    if (editingCaptions) {
      const relY = ((e.clientY - rect.top) / rect.height) * 100;
      setDraftY(Math.min(88, Math.max(12, Math.round(relY))));
      setCardNotice(null);
      return;
    }

    if (editingFraming && draftFramingMode === 'manual') {
      const relX = (e.clientX - rect.left) / rect.width;
      const relY = (e.clientY - rect.top) / rect.height;
      setDraftFocalX(Number(Math.min(0.95, Math.max(0.05, relX)).toFixed(2)));
      setDraftFocalY(Number(Math.min(0.95, Math.max(0.05, relY)).toFixed(2)));
      setCardNotice(null);
    }
  };

  const handleApplyCaptions = async () => {
    setCaptionErr(null);
    setCardNotice(null);
    setSavingCaptions(true);
    try {
      const { short: updated } = await restyleGeneratedShort({
        jobId,
        shortId: short.id,
        captionStyle: draftStyle,
        captionColor: draftColor,
        captionBgColor: draftBgColor,
        captionFontFamily: draftFont,
        captionFontSize: draftFontSize,
        captionFontWeight: draftWeight,
        captionAnimSpeed: draftSpeed,
        captionYPercent: draftY,
      });
      onShortUpdated(updated);
      setEditingCaptions(false);
      setCardNotice('Captions updated & re-rendered.');
    } catch (err) {
      setCaptionErr(err instanceof Error ? err.message : 'Failed to update captions.');
    } finally {
      setSavingCaptions(false);
    }
  };

  const handleApplyFraming = async () => {
    setFramingErr(null);
    setCardNotice(null);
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
      setEditingFraming(false);
      setCardNotice('Framing updated & re-rendered.');
    } catch (err) {
      setFramingErr(err instanceof Error ? err.message : 'Failed to reframe clip.');
    } finally {
      setSavingFraming(false);
    }
  };

  const handleChangeRatio = async (ratio: FrameAspectRatio) => {
    setRatioErr(null);
    setCardNotice(null);
    setSavingRatio(true);
    try {
      const { short: updated } = await changeShortOutputAspect({
        jobId,
        shortId: short.id,
        outputAspect: ratio,
      });
      onShortUpdated(updated);
      setEditingRatio(false);
      setCardNotice(`Rendered in ${ratio} aspect ratio.`);
    } catch (err) {
      setRatioErr(err instanceof Error ? err.message : 'Failed to render ratio.');
    } finally {
      setSavingRatio(false);
    }
  };

  const handleApplyVideoBgColor = async (hexOverride?: string) => {
    const nextColor = (hexOverride ?? draftVideoBgColor).toUpperCase();
    setDraftVideoBgColor(nextColor);
    setBgColorErr(null);
    setCardNotice(null);
    setSavingBgColor(true);
    try {
      const { short: updated } = await changeShortBgColor({
        jobId,
        shortId: short.id,
        videoBgColor: nextColor,
      });
      onShortUpdated(updated);
      setEditingBgColor(false);
      setCardNotice(`Updated video background color to ${nextColor}.`);
    } catch (err) {
      setBgColorErr(err instanceof Error ? err.message : 'Failed to update background color.');
    } finally {
      setSavingBgColor(false);
    }
  };

  const cardSocial: SocialMediaPack = short.social ?? buildDefaultSocialPack(short);

  const getCardPlatformBundle = (platform: SocialPlatform) => {
    switch (platform) {
      case 'youtube': {
        const tags = formatTagsInput(cardSocial.youtube.hashtags);
        return {
          title: cardSocial.youtube.title,
          caption: `${cardSocial.youtube.description}\n\n${tags}`.trim(),
          tags,
          fullText: `${cardSocial.youtube.title}\n\n${cardSocial.youtube.description}\n\n${tags}`.trim(),
        };
      }
      case 'instagram': {
        const tags = formatTagsInput(cardSocial.instagram.hashtags);
        return {
          title: short.title,
          caption: cardSocial.instagram.caption,
          tags,
          fullText: `${cardSocial.instagram.caption}\n\n${tags}`.trim(),
        };
      }
      case 'whatsapp':
        return {
          title: short.title,
          caption: cardSocial.whatsapp.message,
          tags: '',
          fullText: cardSocial.whatsapp.message,
        };
      case 'facebook': {
        const tags = formatTagsInput(cardSocial.facebook.hashtags);
        return {
          title: short.title,
          caption: cardSocial.facebook.caption,
          tags,
          fullText: `${cardSocial.facebook.caption}\n\n${tags}`.trim(),
        };
      }
      case 'telegram':
        return {
          title: short.title,
          caption: cardSocial.telegram.description,
          tags: '',
          fullText: cardSocial.telegram.description,
        };
      case 'x': {
        const tags = formatTagsInput(cardSocial.x.hashtags);
        return {
          title: short.title,
          caption: cardSocial.x.text,
          tags,
          fullText: `${cardSocial.x.text} ${tags}`.trim(),
        };
      }
    }
  };

  const handleCardQuickCopy = async (key: string, text: string) => {
    const ok = await copyTextWithFallback(text);
    if (ok) {
      setCardCopiedKey(key);
      setTimeout(() => setCardCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    }
  };

  const handleCardShareClick = async (platform: SocialPlatform) => {
    setCardSharePlatform(platform);
    const bundle = getCardPlatformBundle(platform);
    const copied = await copyTextWithFallback(bundle.fullText);
    const fileName =
      short.clipType === 'compilation'
        ? 'ultimate-viral-compilation-30s.mp4'
        : `short-${String(short.index).padStart(2, '0')}.mp4`;

    // On phones supporting Web Share with video files, launch native OS Share Sheet for non-YouTube/X or direct mobile sharing
    if (platform !== 'youtube' && platform !== 'x') {
      const shareResult = await triggerNativeVideoShare({
        downloadUrl: short.downloadUrl,
        fileName,
        title: bundle.title,
        text: bundle.fullText,
      });
      if (shareResult === 'shared') {
        setCardShareStatus('Shared video & caption via your phone share sheet!');
        return;
      }
      if (shareResult === 'cancelled') {
        setCardShareStatus('Share closed — caption & hashtags remain copied to your clipboard.');
        return;
      }
    }

    const encoded = encodeURIComponent(bundle.fullText);
    const origin = window.location.origin;
    const isPublicOrigin = !origin.includes('localhost') && !origin.includes('127.0.0.1');

    if (platform === 'youtube') {
      window.open('https://studio.youtube.com/channel/UC/videos/upload', '_blank', 'noopener,noreferrer');
      setCardShareStatus(
        `${copied ? 'YouTube Title, Description & Tags copied! ' : ''}Opened YouTube Studio upload — select your downloaded MP4 and paste below.`
      );
    } else if (platform === 'instagram') {
      window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
      setCardShareStatus(
        `${copied ? 'Reel Caption & Hashtags copied! ' : ''}Opened Instagram — upload your downloaded MP4 Reel and paste below.`
      );
    } else if (platform === 'whatsapp') {
      window.open(`https://wa.me/?text=${encoded}`, '_blank', 'noopener,noreferrer');
      setCardShareStatus('Opened WhatsApp — attach your downloaded MP4 video and send.');
    } else if (platform === 'facebook') {
      window.open(
        isPublicOrigin
          ? `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(origin)}&quote=${encoded}`
          : 'https://www.facebook.com/',
        '_blank',
        'noopener,noreferrer'
      );
      setCardShareStatus(
        `${copied ? 'Caption & Hashtags copied! ' : ''}Opened Facebook — attach your downloaded MP4 and paste.`
      );
    } else if (platform === 'telegram') {
      window.open(
        `https://t.me/share/url?url=${encodeURIComponent(isPublicOrigin ? origin : 'https://t.me')}&text=${encoded}`,
        '_blank',
        'noopener,noreferrer'
      );
      setCardShareStatus('Opened Telegram share — attach your downloaded MP4 video.');
    } else {
      window.open(`https://twitter.com/intent/tweet?text=${encoded}`, '_blank', 'noopener,noreferrer');
      setCardShareStatus('Opened X post composer — attach your downloaded MP4 video.');
    }
  };

  const handleNativePhoneShare = async () => {
    const bundle = getCardPlatformBundle('instagram');
    await copyTextWithFallback(bundle.fullText);
    const fileName =
      short.clipType === 'compilation'
        ? 'ultimate-viral-compilation-30s.mp4'
        : `short-${String(short.index).padStart(2, '0')}.mp4`;
    const result = await triggerNativeVideoShare({
      downloadUrl: short.downloadUrl,
      fileName,
      title: bundle.title,
      text: bundle.fullText,
    });
    if (result === 'shared') {
      setCardShareStatus('Shared MP4 video & caption via phone share menu!');
    } else if (result === 'unsupported') {
      setCardShareStatus('Direct file sharing is not supported in this desktop browser — use Download MP4 + the platform icons below.');
    }
  };

  const handleDownloadMp4 = async () => {
    setDownloadError(null);
    setDownloading(true);
    try {
      const checkRes = await fetch(short.downloadUrl, { method: 'HEAD' });
      if (!checkRes.ok) {
        if (checkRes.status === 410) throw new Error('Download link expired. Please regenerate.');
        throw new Error('Video file is unavailable.');
      }
      const link = document.createElement('a');
      link.href = short.downloadUrl;
      link.download =
        short.clipType === 'compilation'
          ? 'ultimate-viral-compilation-30s.mp4'
          : `short-${String(short.index).padStart(2, '0')}.mp4`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloading(false);
    }
  };

  const previewBadgeStyle = getCaptionPreviewStyle(
    draftStyle,
    draftColor,
    draftBgColor,
    draftWeight,
    draftFont
  );
  const currentRatio = short.outputAspect || '9:16';
  const containerAspectClass =
    currentRatio === '16:9'
      ? 'aspect-video'
      : currentRatio === '4:3'
        ? 'aspect-[4/3]'
        : currentRatio === '1:1'
          ? 'aspect-square'
          : currentRatio === '4:5'
            ? 'aspect-[4/5]'
            : 'aspect-[9/16]';

  const framingLabel =
    short.framingMode === 'face_focus'
      ? 'Face Focus'
      : short.framingMode === 'conversation'
        ? 'Conversation Mode'
        : short.framingMode === 'manual'
          ? 'Manual Framing'
          : 'AI Smart Center';

  return (
    <article
      className={`glow-card glow-card-hover flex flex-col overflow-hidden rounded-2xl transition-all ${
        isSelected ? 'ring-2 ring-violet-400/80' : ''
      }`}
    >
      {/* Video Preview */}
      <div
        ref={frameRef}
        onClick={handleFrameClick}
        className={`relative ${containerAspectClass} w-full overflow-hidden bg-black ${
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
          <span className="inline-flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-md ring-1 ring-white/15">
            {short.clipType === 'compilation' ? 'BONUS 30s' : `#${short.index}`}
            {short.category ? ` · ${short.category}` : ''}
          </span>

          <span
            title="AI-estimated viral potential (not a guarantee)"
            className="inline-flex items-center gap-1 rounded-full bg-violet-600/90 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-md"
          >
            <Flame className="h-3 w-3" />
            {short.viralScore}/100 Est.
          </span>
        </div>

        {/* Interactive Caption Placement Guide Overlay */}
        {editingCaptions && (
          <div className="pointer-events-none absolute inset-0 bg-black/40">
            <div className="absolute inset-x-3 top-12 rounded-lg border border-violet-400/40 bg-black/75 px-2.5 py-1.5 text-center text-[11px] font-medium text-violet-200">
              Click anywhere on frame to position captions ({draftY}% Y)
            </div>
            {draftStyle !== 'none' && (
              <div
                className="absolute inset-x-4 -translate-y-1/2 border-y border-dashed border-violet-300/70 py-1.5 text-center"
                style={{ top: `${draftY}%` }}
              >
                <span
                  className={`inline-block text-sm ${previewBadgeStyle.className}`}
                  style={previewBadgeStyle.inlineStyle}
                >
                  {short.transcriptSnippet ? short.transcriptSnippet.slice(0, 32) : 'Sample Caption 🔥'}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Interactive Manual Framing Crosshair */}
        {editingFraming && draftFramingMode === 'manual' && (
          <div className="pointer-events-none absolute inset-0 bg-black/30">
            <div className="absolute inset-x-3 top-12 rounded-lg border border-blue-400/40 bg-black/75 px-2.5 py-1.5 text-center text-[11px] font-medium text-blue-200">
              Click or drag sliders ({Math.round(draftFocalX * 100)}% X, {Math.round(draftFocalY * 100)}% Y)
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
        <div className="space-y-3">
          <div>
            <div className="flex items-start justify-between gap-2">
              <h3 className="line-clamp-2 font-display text-base font-semibold text-white">
                {short.title}
              </h3>
              <button
                type="button"
                onClick={onSelect}
                className={`shrink-0 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                  isSelected
                    ? 'border-violet-400 bg-violet-500/25 text-violet-100'
                    : 'border-white/15 bg-[#08080D] text-slate-300 hover:border-violet-400/50 hover:text-white'
                }`}
              >
                {isSelected ? 'Focused' : 'Open Studio'}
              </button>
            </div>
            <p className="mt-1 line-clamp-2 text-xs text-slate-300">{short.reason}</p>
          </div>

          {/* Compilation Moment List */}
          {short.compilationSegments && short.compilationSegments.length > 0 && (
            <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-2.5 text-[11px] text-indigo-100">
              <p className="mb-1 font-semibold text-indigo-200">
                Combined Moments ({short.compilationSegments.length} cuts · {short.duration}s total / 30s max):
              </p>
              <ul className="space-y-0.5 text-slate-200">
                {short.compilationSegments.map((seg, i) => (
                  <li key={i} className="truncate">
                    • [{formatTs(seg.start)}–{formatTs(seg.end)}] {seg.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {short.compilationNote && (
            <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
              {short.compilationNote}
            </p>
          )}

          {/* Metadata Pills */}
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#08080D] px-2 py-1 text-slate-300">
              <Clock className="h-3 w-3 text-violet-400" />
              {short.duration}s ({formatTs(short.startTime)}–{formatTs(short.endTime)})
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#08080D] px-2 py-1 text-slate-300">
              <Monitor className="h-3 w-3 text-blue-400" />
              {short.resolutionLabel}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-blue-500/25 bg-blue-500/10 px-2 py-1 text-blue-200">
              <Focus className="h-3 w-3" />
              {framingLabel}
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
                ? `${short.captionStyle} (${short.wordSyncAccurate ? 'Word-synced' : 'Segment-level'})`
                : 'No Captions'}
            </span>
          </div>

          {/* AI Viral Potential Breakdown */}
          {short.scoreBreakdown && (
            <div>
              <button
                type="button"
                onClick={() => setShowScoreDetails((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-violet-300 hover:text-violet-200"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                {showScoreDetails ? 'Hide AI Score Breakdown' : 'View AI Viral Score Breakdown (0–100 est.)'}
              </button>

              {showScoreDetails && (
                <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-[#08080D] p-2.5 text-[10px] text-slate-300">
                  <div>Hook: <strong className="text-white">{short.scoreBreakdown.hookStrength}</strong></div>
                  <div>Emotion: <strong className="text-white">{short.scoreBreakdown.emotionalIntensity}</strong></div>
                  <div>Fun: <strong className="text-white">{short.scoreBreakdown.entertainmentValue}</strong></div>
                  <div>Dialogue: <strong className="text-white">{short.scoreBreakdown.dialogueQuality}</strong></div>
                  <div>Visual: <strong className="text-white">{short.scoreBreakdown.visualInterest}</strong></div>
                  <div>Surprise: <strong className="text-white">{short.scoreBreakdown.unexpectedMoments}</strong></div>
                  <div>Share: <strong className="text-white">{short.scoreBreakdown.shareability}</strong></div>
                  <div>Context: <strong className="text-white">{short.scoreBreakdown.contextCompleteness}</strong></div>
                  <div>Retention: <strong className="text-white">{short.scoreBreakdown.retentionPotential}</strong></div>
                </div>
              )}
            </div>
          )}

          {/* Action Buttons */}
          {downloadError && (
            <div className="flex items-center gap-1.5 text-xs text-rose-300">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{downloadError}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={downloading || savingCaptions || savingFraming || savingRatio || savingBgColor}
              onClick={() => void handleDownloadMp4()}
              className="gradient-primary gradient-primary-hover inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/20 transition hover:brightness-110 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {downloading ? 'Preparing...' : `Download MP4 (${formatSize(short.fileSizeBytes)})`}
            </button>

            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#08080D] px-3 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-white/30 hover:text-white"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? 'Pause' : 'Play Preview'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            <button
              type="button"
              disabled={isStillProcessing || savingCaptions || savingFraming || savingRatio || savingBgColor}
              onClick={() => {
                setEditingCaptions((v) => !v);
                setEditingFraming(false);
                setEditingRatio(false);
                setEditingBgColor(false);
              }}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-medium transition ${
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
              disabled={isStillProcessing || savingCaptions || savingFraming || savingRatio || savingBgColor}
              onClick={() => {
                setEditingFraming((v) => !v);
                setEditingCaptions(false);
                setEditingRatio(false);
                setEditingBgColor(false);
              }}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-medium transition ${
                editingFraming
                  ? 'border-blue-400 bg-blue-500/20 text-white'
                  : 'border-white/10 bg-[#08080D] text-slate-300 hover:border-blue-400/50 hover:text-white'
              } disabled:opacity-50`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              Framing
            </button>

            <button
              type="button"
              disabled={isStillProcessing || savingCaptions || savingFraming || savingRatio || savingBgColor}
              onClick={() => {
                setEditingRatio((v) => !v);
                setEditingCaptions(false);
                setEditingFraming(false);
                setEditingBgColor(false);
              }}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-medium transition ${
                editingRatio
                  ? 'border-emerald-400 bg-emerald-500/20 text-white'
                  : 'border-white/10 bg-[#08080D] text-slate-300 hover:border-emerald-400/50 hover:text-white'
              } disabled:opacity-50`}
            >
              <Ratio className="h-3.5 w-3.5" />
              {currentRatio}
            </button>

            <button
              type="button"
              disabled={isStillProcessing || savingCaptions || savingFraming || savingRatio || savingBgColor}
              onClick={() => {
                setEditingBgColor((v) => !v);
                setEditingCaptions(false);
                setEditingFraming(false);
                setEditingRatio(false);
              }}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-medium transition ${
                editingBgColor
                  ? 'border-pink-400 bg-pink-500/20 text-white'
                  : 'border-white/10 bg-[#08080D] text-slate-300 hover:border-pink-400/50 hover:text-white'
              } disabled:opacity-50`}
            >
              <Palette className="h-3.5 w-3.5" />
              BG Color
            </button>
          </div>

          {/* Caption Customizer Drawer */}
          {editingCaptions && (
            <div className="space-y-3 rounded-xl border border-violet-500/30 bg-[#08080D] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-violet-200">
                  <MoveVertical className="h-3.5 w-3.5 text-violet-400" />
                  Position ({draftY}%)
                </span>
                <span className="text-[11px] text-slate-400">or click video above</span>
              </div>

              <div className="flex flex-wrap gap-1">
                {CAPTION_POSITION_PRESETS.map((pos) => (
                  <button
                    key={pos.label}
                    type="button"
                    onClick={() => setDraftY(pos.yPercent)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                      Math.abs(draftY - pos.yPercent) <= 5
                        ? 'border-violet-400 bg-violet-500/25 text-white'
                        : 'border-white/10 bg-[#11121D] text-slate-300'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={draftStyle}
                  onChange={(e) => setDraftStyle(e.target.value as CaptionStyle)}
                  className="rounded-lg border border-white/10 bg-[#11121D] px-2 py-1.5 text-xs text-white outline-none"
                >
                  {CAPTION_STYLES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
                <select
                  value={draftFont}
                  onChange={(e) => setDraftFont(e.target.value)}
                  className="rounded-lg border border-white/10 bg-[#11121D] px-2 py-1.5 text-xs text-white outline-none"
                >
                  {CAPTION_FONT_OPTIONS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <select
                  value={draftWeight}
                  onChange={(e) => setDraftWeight(e.target.value as CaptionFontWeight)}
                  className="rounded-lg border border-white/10 bg-[#11121D] px-2 py-1.5 text-xs text-white outline-none"
                >
                  {CAPTION_FONT_WEIGHTS.map((w) => (
                    <option key={w.value} value={w.value}>
                      {w.label}
                    </option>
                  ))}
                </select>
                <select
                  value={draftSpeed}
                  onChange={(e) => setDraftSpeed(e.target.value as CaptionAnimSpeed)}
                  className="rounded-lg border border-white/10 bg-[#11121D] px-2 py-1.5 text-xs text-white outline-none"
                >
                  {CAPTION_ANIM_SPEEDS.map((sp) => (
                    <option key={sp.value} value={sp.value}>
                      Speed: {sp.label}
                    </option>
                  ))}
                </select>
              </div>

              {draftStyle !== 'none' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                    <span>Font Size ({draftFontSize}px)</span>
                    <input
                      type="range"
                      min={36}
                      max={96}
                      value={draftFontSize}
                      onChange={(e) => setDraftFontSize(Number(e.target.value))}
                      className="w-28 accent-violet-500"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CAPTION_COLOR_PRESETS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setDraftColor(c.hex)}
                        className={`h-5 w-5 rounded-full border-2 ${
                          draftColor.toUpperCase() === c.hex ? 'border-white ring-1 ring-violet-400' : 'border-white/20'
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={`Highlight: ${c.name}`}
                      />
                    ))}
                    <input
                      type="color"
                      title="Custom Highlight Color"
                      value={draftColor}
                      onChange={(e) => setDraftColor(e.target.value.toUpperCase())}
                      className="h-5 w-7 cursor-pointer rounded border border-white/15 bg-transparent p-0"
                    />
                    <span className="mx-1 text-[10px] text-slate-500">BG:</span>
                    {CAPTION_BG_PRESETS.map((bg) => (
                      <button
                        key={bg.hex}
                        type="button"
                        onClick={() => setDraftBgColor(bg.hex)}
                        className={`h-5 w-5 rounded border ${
                          draftBgColor.toUpperCase() === bg.hex ? 'border-violet-400 ring-1 ring-violet-400' : 'border-white/20'
                        }`}
                        style={{ backgroundColor: bg.hex }}
                        title={`Background: ${bg.name}`}
                      />
                    ))}
                    <input
                      type="color"
                      title="Custom Background Color"
                      value={draftBgColor}
                      onChange={(e) => setDraftBgColor(e.target.value.toUpperCase())}
                      className="h-5 w-7 cursor-pointer rounded border border-white/15 bg-transparent p-0"
                    />
                  </div>
                </div>
              )}

              {captionErr && <p className="text-xs text-rose-300">{captionErr}</p>}

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={savingCaptions}
                  onClick={() => void handleApplyCaptions()}
                  className="gradient-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {savingCaptions ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  {savingCaptions ? 'Rendering...' : 'Apply Captions'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingCaptions(false)}
                  className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Framing Mode Drawer */}
          {editingFraming && (
            <div className="space-y-3 rounded-xl border border-blue-500/30 bg-[#08080D] p-3">
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { value: 'smart_center', label: 'AI Smart Center' },
                    { value: 'face_focus', label: 'Face Focus' },
                    { value: 'conversation', label: 'Conversation' },
                    { value: 'manual', label: 'Manual' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setDraftFramingMode(m.value)}
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${
                      draftFramingMode === m.value
                        ? 'border-blue-400 bg-blue-500/25 text-white'
                        : 'border-white/10 bg-[#11121D] text-slate-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {draftFramingMode === 'manual' && (
                <div className="space-y-2">
                  <div className="flex justify-between text-[11px] text-slate-300">
                    <span>X: {Math.round(draftFocalX * 100)}%</span>
                    <span>Y: {Math.round(draftFocalY * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    value={Math.round(draftFocalX * 100)}
                    onChange={(e) => setDraftFocalX(Number(e.target.value) / 100)}
                    className="w-full accent-blue-500"
                  />
                  <input
                    type="range"
                    min={5}
                    max={95}
                    value={Math.round(draftFocalY * 100)}
                    onChange={(e) => setDraftFocalY(Number(e.target.value) / 100)}
                    className="w-full accent-blue-500"
                  />
                </div>
              )}

              {framingErr && <p className="text-xs text-rose-300">{framingErr}</p>}

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={savingFraming}
                  onClick={() => void handleApplyFraming()}
                  className="gradient-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {savingFraming ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  {savingFraming ? 'Tracking...' : 'Apply Framing'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingFraming(false)}
                  className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Output Aspect Ratio Selector Panel */}
          {editingRatio && (
            <div className="space-y-2.5 rounded-xl border border-emerald-500/30 bg-[#08080D] p-3">
              <p className="text-xs font-semibold text-emerald-200">
                Render Clip in Platform Aspect Ratio
              </p>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {OUTPUT_ASPECT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={savingRatio}
                    onClick={() => void handleChangeRatio(opt.value)}
                    className={`rounded-lg border p-2 text-left text-[11px] transition ${
                      currentRatio === opt.value
                        ? 'border-emerald-400 bg-emerald-500/20 text-white'
                        : 'border-white/10 bg-[#11121D] text-slate-300 hover:border-emerald-400/50'
                    }`}
                  >
                    <span className="block font-bold">{opt.label}</span>
                    <span className="block text-[10px] text-slate-400">{opt.platformHint}</span>
                  </button>
                ))}
              </div>
              {savingRatio && (
                <p className="flex items-center gap-1.5 text-xs text-emerald-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Rendering new aspect ratio with subject tracking...
                </p>
              )}
              {ratioErr && <p className="text-xs text-rose-300">{ratioErr}</p>}
            </div>
          )}

          {/* Post-Generation Video Background Color Selector */}
          {editingBgColor && (
            <div className="space-y-2.5 rounded-xl border border-pink-500/30 bg-[#08080D] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-pink-200">
                  Choose Video Background Color ({draftVideoBgColor})
                </span>
                <span className="text-[10px] text-slate-400">Solid fill (no blur)</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {VIDEO_BG_COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.hex}
                    type="button"
                    disabled={savingBgColor}
                    title={preset.name}
                    onClick={() => void handleApplyVideoBgColor(preset.hex)}
                    className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                      draftVideoBgColor.toUpperCase() === preset.hex
                        ? 'scale-110 border-white ring-2 ring-pink-400'
                        : 'border-white/25'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  />
                ))}
                <input
                  type="color"
                  disabled={savingBgColor}
                  value={draftVideoBgColor}
                  onChange={(e) => setDraftVideoBgColor(e.target.value.toUpperCase())}
                  className="h-7 w-9 cursor-pointer rounded border border-white/20 bg-transparent p-0"
                />
              </div>
              {bgColorErr && <p className="text-xs text-rose-300">{bgColorErr}</p>}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={savingBgColor}
                  onClick={() => void handleApplyVideoBgColor()}
                  className="gradient-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {savingBgColor ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  {savingBgColor ? 'Rendering Color...' : 'Apply Custom Color'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingBgColor(false)}
                  className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Share Links Directly Under Every Video */}
          <div className="space-y-2 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Share Directly
              </span>
              <button
                type="button"
                onClick={() => void handleNativePhoneShare()}
                className="inline-flex items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/15 px-2.5 py-1 text-[11px] font-semibold text-violet-200 hover:bg-violet-500/25"
              >
                <Smartphone className="h-3 w-3" />
                Phone Share
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {SOCIAL_PLATFORMS.map((plat) => {
                const Logo = plat.Logo;
                const active = cardSharePlatform === plat.id;
                return (
                  <button
                    key={plat.id}
                    type="button"
                    onClick={() => void handleCardShareClick(plat.id)}
                    className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                      active
                        ? 'border-violet-400 bg-violet-500/20 text-white'
                        : `border-white/10 bg-[#08080D] text-slate-200 ${plat.accentClass}`
                    }`}
                  >
                    <Logo className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{plat.name}</span>
                  </button>
                );
              })}
            </div>

            {cardSharePlatform && (
              <div className="space-y-2 rounded-xl border border-violet-500/25 bg-[#08080D] p-2.5 text-[11px]">
                {cardShareStatus && (
                  <p className="font-medium text-blue-200">{cardShareStatus}</p>
                )}
                {(() => {
                  const bundle = getCardPlatformBundle(cardSharePlatform);
                  return (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap gap-1.5">
                        {cardSharePlatform === 'youtube' && (
                          <button
                            type="button"
                            onClick={() => void handleCardQuickCopy('yt-title', bundle.title)}
                            className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#11121D] px-2 py-1 text-[10px] font-semibold text-white"
                          >
                            {cardCopiedKey === 'yt-title' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                            Copy Title
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleCardQuickCopy('cap', bundle.caption)}
                          className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#11121D] px-2 py-1 text-[10px] font-semibold text-violet-200"
                        >
                          {cardCopiedKey === 'cap' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                          {cardSharePlatform === 'youtube' ? 'Copy Description' : 'Copy Caption'}
                        </button>
                        {bundle.tags && (
                          <button
                            type="button"
                            onClick={() => void handleCardQuickCopy('tags', bundle.tags)}
                            className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#11121D] px-2 py-1 text-[10px] font-semibold text-blue-200"
                          >
                            {cardCopiedKey === 'tags' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                            Copy Tags
                          </button>
                        )}
                      </div>
                      <p className="line-clamp-2 text-[10px] text-slate-300">
                        {cardSharePlatform === 'youtube' ? `Title: ${bundle.title} — ` : ''}
                        {bundle.caption}
                      </p>
                      {(cardSharePlatform === 'youtube' || cardSharePlatform === 'instagram') && (
                        <p className="text-[10px] text-slate-400">
                          Ready in your clipboard — select your downloaded MP4 and paste into {cardSharePlatform === 'youtube' ? 'YouTube Studio' : 'Instagram Reels'} (browsers block external sites from auto-typing into other apps&apos; forms).
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {cardNotice && (
            <p className="text-xs font-medium text-emerald-400">{cardNotice}</p>
          )}
        </div>
      </div>
    </article>
  );
};

export const ResultsDashboard: React.FC<ResultsDashboardProps> = ({
  jobId,
  shorts,
  compilationShort,
  downloadAllUrl,
  isStillProcessing,
  onShortUpdated,
}) => {
  const allVideos = [...shorts, ...(compilationShort ? [compilationShort] : [])];
  const [selectedShortId, setSelectedShortId] = useState<string>(() => allVideos[0]?.id ?? '');
  const [selectedPlatform, setSelectedPlatform] = useState<SocialPlatform>('instagram');
  const [socialLang, setSocialLang] = useState<'en' | 'te'>('en');

  const [favoriteThumbs, setFavoriteThumbs] = useState<Record<string, 1 | 2 | 3>>({});
  const [regenThumbLoading, setRegenThumbLoading] = useState(false);
  const [thumbError, setThumbError] = useState<string | null>(null);

  const [socialDrafts, setSocialDrafts] = useState<Record<string, SocialMediaPack>>({});
  const [regenSocialLoading, setRegenSocialLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (allVideos.length > 0 && !allVideos.some((v) => v.id === selectedShortId)) {
      setSelectedShortId(allVideos[0].id);
    }
  }, [allVideos, selectedShortId]);

  const activeVideo = allVideos.find((v) => v.id === selectedShortId) ?? allVideos[0];

  useEffect(() => {
    if (!activeVideo) return;
    setSocialDrafts((prev) => {
      if (prev[activeVideo.id]) return prev;
      return {
        ...prev,
        [activeVideo.id]: activeVideo.social ?? buildDefaultSocialPack(activeVideo),
      };
    });
  }, [activeVideo]);

  if (allVideos.length === 0) return null;

  const activeSocial: SocialMediaPack =
    (activeVideo && socialDrafts[activeVideo.id]) ||
    (activeVideo && activeVideo.social) ||
    buildDefaultSocialPack(activeVideo);

  const handleCopy = async (key: string, text: string) => {
    const ok = await copyTextWithFallback(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } else {
      setShareFeedback({
        tone: 'error',
        text: 'Clipboard permission denied. Select the text and copy manually.',
      });
    }
  };

  const handleRegenerateThumbs = async () => {
    if (!activeVideo) return;
    setThumbError(null);
    setRegenThumbLoading(true);
    try {
      const { short: updated } = await regenerateShortThumbnails({
        jobId,
        shortId: activeVideo.id,
      });
      onShortUpdated(updated);
    } catch (err) {
      setThumbError(err instanceof Error ? err.message : 'Failed to regenerate thumbnails.');
    } finally {
      setRegenThumbLoading(false);
    }
  };

  const handleRegenerateSocial = async (langOverride?: 'en' | 'te') => {
    if (!activeVideo) return;
    setShareFeedback(null);
    setRegenSocialLoading(true);
    try {
      const targetLanguage = langOverride ?? socialLang;
      const { short: updated } = await regenerateShortSocial({
        jobId,
        shortId: activeVideo.id,
        targetLanguage,
      });
      if (updated.social) {
        setSocialDrafts((prev) => ({ ...prev, [activeVideo.id]: updated.social! }));
      }
      onShortUpdated(updated);
      setShareFeedback({
        tone: 'success',
        text: `Generated fresh ${targetLanguage === 'te' ? 'Telugu' : 'English'} AI captions & hashtags.`,
      });
    } catch (err) {
      setShareFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to regenerate social captions.',
      });
    } finally {
      setRegenSocialLoading(false);
    }
  };

  const getPlatformCopy = (platform: SocialPlatform): {
    label: string;
    body: string;
    tags: string;
    fullText: string;
  } => {
    switch (platform) {
      case 'instagram': {
        const tags = formatTagsInput(activeSocial.instagram.hashtags);
        return {
          label: 'Instagram Reel Caption',
          body: activeSocial.instagram.caption,
          tags,
          fullText: `${activeSocial.instagram.caption}\n\n${tags}`.trim(),
        };
      }
      case 'youtube': {
        const tags = formatTagsInput(activeSocial.youtube.hashtags);
        return {
          label: 'YouTube Description',
          body: activeSocial.youtube.description,
          tags,
          fullText: `${activeSocial.youtube.title}\n\n${activeSocial.youtube.description}`.trim(),
        };
      }
      case 'whatsapp':
        return {
          label: 'WhatsApp Share Message',
          body: activeSocial.whatsapp.message,
          tags: '',
          fullText: activeSocial.whatsapp.message,
        };
      case 'facebook': {
        const tags = formatTagsInput(activeSocial.facebook.hashtags);
        return {
          label: 'Facebook Post Description',
          body: activeSocial.facebook.caption,
          tags,
          fullText: `${activeSocial.facebook.caption}\n\n${tags}`.trim(),
        };
      }
      case 'telegram':
        return {
          label: 'Telegram Video Description',
          body: activeSocial.telegram.description,
          tags: '',
          fullText: activeSocial.telegram.description,
        };
      case 'x': {
        const tags = formatTagsInput(activeSocial.x.hashtags);
        return {
          label: 'X Post Text',
          body: activeSocial.x.text,
          tags,
          fullText: `${activeSocial.x.text} ${tags}`.trim(),
        };
      }
    }
  };

  const handleSharePlatform = async (platform: SocialPlatform) => {
    if (!activeVideo) return;
    setSelectedPlatform(platform);
    setShareFeedback(null);

    const copy = getPlatformCopy(platform);
    const copied = await copyTextWithFallback(copy.fullText);
    const fileName =
      activeVideo.clipType === 'compilation'
        ? 'ultimate-viral-compilation-30s.mp4'
        : `short-${String(activeVideo.index).padStart(2, '0')}.mp4`;

    if (platform !== 'youtube' && platform !== 'x') {
      const shareResult = await triggerNativeVideoShare({
        downloadUrl: activeVideo.downloadUrl,
        fileName,
        title: activeVideo.title,
        text: copy.fullText,
      });
      if (shareResult === 'shared') {
        setShareFeedback({
          tone: 'success',
          text: `Shared ${activeVideo.title} via your device's native share sheet!`,
        });
        return;
      }
      if (shareResult === 'cancelled') {
        setShareFeedback({
          tone: 'info',
          text: 'Share dialog closed. Your caption is copied to clipboard.',
        });
        return;
      }
    }

    const origin = window.location.origin;
    const isPublicOrigin = !origin.includes('localhost') && !origin.includes('127.0.0.1');
    const encoded = encodeURIComponent(copy.fullText);

    switch (platform) {
      case 'instagram':
        window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
        setShareFeedback({
          tone: 'info',
          text: `${copied ? 'Caption & hashtags copied! ' : ''}Download your MP4 video, open Instagram → Create → Reel, upload the video manually, and paste the caption.`,
        });
        break;
      case 'youtube':
        window.open('https://studio.youtube.com/channel/UC/videos/upload', '_blank', 'noopener,noreferrer');
        setShareFeedback({
          tone: 'info',
          text: `${copied ? 'Title & description copied! ' : ''}Opened YouTube Studio upload. Select your downloaded MP4 Short manually and paste the AI title, description, and hashtags.`,
        });
        break;
      case 'whatsapp':
        window.open(`https://wa.me/?text=${encoded}`, '_blank', 'noopener,noreferrer');
        setShareFeedback({
          tone: 'info',
          text: 'Opened WhatsApp with your message. Attach your downloaded MP4 video file inside WhatsApp if sharing from desktop.',
        });
        break;
      case 'facebook':
        window.open(
          isPublicOrigin
            ? `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(origin)}&quote=${encoded}`
            : 'https://www.facebook.com/',
          '_blank',
          'noopener,noreferrer'
        );
        setShareFeedback({
          tone: 'info',
          text: `${copied ? 'Caption & hashtags copied! ' : ''}Opened Facebook. Upload your downloaded MP4 Reel/Video manually and paste the caption.`,
        });
        break;
      case 'telegram':
        window.open(
          `https://t.me/share/url?url=${encodeURIComponent(isPublicOrigin ? origin : 'https://t.me')}&text=${encoded}`,
          '_blank',
          'noopener,noreferrer'
        );
        setShareFeedback({
          tone: 'info',
          text: 'Opened Telegram share with your description. Attach the downloaded MP4 video directly in your chat or channel.',
        });
        break;
      case 'x':
        window.open(`https://twitter.com/intent/tweet?text=${encoded}`, '_blank', 'noopener,noreferrer');
        setShareFeedback({
          tone: 'info',
          text: 'Opened X composer with your text & hashtags. Attach your downloaded MP4 video manually before posting.',
        });
        break;
    }
  };

  const updateActiveSocial = (updater: (prev: SocialMediaPack) => SocialMediaPack) => {
    if (!activeVideo) return;
    setSocialDrafts((prev) => {
      const current = prev[activeVideo.id] ?? activeVideo.social ?? buildDefaultSocialPack(activeVideo);
      return { ...prev, [activeVideo.id]: updater(current) };
    });
  };

  const handleDownloadAllZip = () => {
    if (!downloadAllUrl) return;
    const link = document.createElement('a');
    link.href = downloadAllUrl;
    link.download = 'viral-shorts-studio.zip';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const platformCopy = getPlatformCopy(selectedPlatform);
  const selectedThumbIdx = (activeVideo && favoriteThumbs[activeVideo.id]) || 1;
  const alternatives = activeSocial.alternatives ?? [];

  return (
    <div className="space-y-8">
      {/* SECTION A: INDIVIDUAL AI SHORTS */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-violet-400">
              Section A
            </span>
            <h2 className="font-display text-2xl font-bold text-white">
              Individual AI Shorts ({shorts.length})
            </h2>
            <p className="text-sm text-slate-400">
              Ranked highest-to-lowest by AI-estimated viral potential across the full source video.
            </p>
          </div>

          {downloadAllUrl && !isStillProcessing && (
            <button
              type="button"
              onClick={handleDownloadAllZip}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-violet-400/40 bg-violet-500/15 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-600/15 transition hover:bg-violet-500/25"
            >
              <Archive className="h-4 w-4 text-violet-300" />
              Download All Videos (ZIP)
            </button>
          )}
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {shorts.map((short) => (
            <VideoShortCard
              key={short.id}
              jobId={jobId}
              short={short}
              isSelected={activeVideo?.id === short.id}
              isStillProcessing={isStillProcessing}
              onSelect={() => setSelectedShortId(short.id)}
              onShortUpdated={onShortUpdated}
            />
          ))}
        </div>
      </section>

      {/* SECTION B: AI ULTIMATE VIRAL COMPILATION */}
      {compilationShort && (
        <section className="space-y-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-indigo-400">
              <Trophy className="h-3.5 w-3.5" />
              Section B · Bonus Video (≤ 30 Seconds)
            </span>
            <h2 className="font-display text-2xl font-bold text-white">
              AI Ultimate Viral Compilation
            </h2>
            <p className="text-sm text-slate-400">
              Independently curated multi-moment highlight trailer combining the strongest peaks from the entire video under 30 seconds.
            </p>
          </div>

          <div className="max-w-md">
            <VideoShortCard
              jobId={jobId}
              short={compilationShort}
              isSelected={activeVideo?.id === compilationShort.id}
              isStillProcessing={isStillProcessing}
              onSelect={() => setSelectedShortId(compilationShort.id)}
              onShortUpdated={onShortUpdated}
            />
          </div>
        </section>
      )}

      {/* Active Video Switcher for Studios C, D, E */}
      {activeVideo && (
        <div className="glow-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Sparkles className="h-4 w-4 text-violet-400" />
            <span>
              Studio Focus:{' '}
              <strong className="text-white">
                {activeVideo.clipType === 'compilation'
                  ? 'Bonus 30s Compilation'
                  : `Short #${activeVideo.index} — ${activeVideo.title}`}
              </strong>
            </span>
          </div>

          <div className="flex w-full gap-1.5 overflow-x-auto pb-1 sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0">
            {allVideos.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setSelectedShortId(v.id)}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  activeVideo.id === v.id
                    ? 'border-violet-400 bg-violet-500/25 text-white'
                    : 'border-white/10 bg-[#08080D] text-slate-400 hover:text-white'
                }`}
              >
                {v.clipType === 'compilation' ? 'Bonus 30s' : `Short #${v.index}`}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* SECTION C: AI THUMBNAIL STUDIO */}
      {activeVideo && (
        <section className="glow-card rounded-2xl p-5 sm:p-6">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-blue-400">
                Section C
              </span>
              <h2 className="font-display flex items-center gap-2 text-xl font-bold text-white">
                <ImageIcon className="h-5 w-5 text-blue-400" />
                AI Thumbnail Studio (3 Vertical 9:16 Options)
              </h2>
              <p className="text-xs text-slate-400">
                Real high-contrast frames centered on your tracked subject — no fabricated text or fake scenes.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {activeVideo.thumbnailsAllUrl && (
                <a
                  href={activeVideo.thumbnailsAllUrl}
                  download={`thumbnails-${activeVideo.id}.zip`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#08080D] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-blue-400/50 hover:text-white"
                >
                  <Archive className="h-3.5 w-3.5 text-blue-300" />
                  Download All 3
                </a>
              )}
              <button
                type="button"
                disabled={regenThumbLoading || isStillProcessing}
                onClick={() => void handleRegenerateThumbs()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/15 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500/25 disabled:opacity-50"
              >
                {regenThumbLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Regenerate Thumbnails
              </button>
            </div>
          </div>

          {thumbError && (
            <p className="mb-3 text-xs text-rose-300">{thumbError}</p>
          )}

          {activeVideo.thumbnails && activeVideo.thumbnails.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-3">
              {activeVideo.thumbnails.map((thumb) => {
                const chosen = selectedThumbIdx === thumb.index;
                return (
                  <div
                    key={thumb.index}
                    className={`flex flex-col overflow-hidden rounded-xl border bg-[#08080D] transition ${
                      chosen ? 'border-violet-400 ring-2 ring-violet-500/40' : 'border-white/10'
                    }`}
                  >
                    <div
                      onClick={() =>
                        setFavoriteThumbs((prev) => ({
                          ...prev,
                          [activeVideo.id]: thumb.index,
                        }))
                      }
                      className="relative aspect-[9/16] w-full cursor-pointer overflow-hidden bg-black"
                    >
                      <img
                        src={thumb.url}
                        alt={thumb.label}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute left-2.5 top-2.5 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-white">
                        {thumb.label}
                      </span>
                      {chosen && (
                        <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-violet-600 px-2.5 py-1 text-[10px] font-semibold text-white">
                          <Check className="h-3 w-3" />
                          Selected
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 p-3">
                      <span className="text-[11px] text-slate-400">
                        Frame @ {formatTs(thumb.timestamp)}
                      </span>
                      <a
                        href={thumb.downloadUrl}
                        download={`thumbnail-${activeVideo.id}-${thumb.index}.jpg`}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#11121D] px-2.5 py-1.5 text-xs font-semibold text-white hover:border-violet-400/50"
                      >
                        <Download className="h-3 w-3" />
                        Download
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Thumbnails are being generated or unavailable for this clip.
            </p>
          )}
        </section>
      )}

      {/* SECTION D: CAPTIONS AND HASHTAGS */}
      {activeVideo && (
        <section className="glow-card rounded-2xl p-5 sm:p-6">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                Section D
              </span>
              <h2 className="font-display flex items-center gap-2 text-xl font-bold text-white">
                <Captions className="h-5 w-5 text-emerald-400" />
                AI Social Captions &amp; Hashtags (2+ Variations)
              </h2>
              <p className="text-xs text-slate-400">
                Generated from the actual dialogue of the selected clip — edit, switch Telugu/English, copy, or regenerate.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-white/10 bg-[#08080D] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSocialLang('en');
                    void handleRegenerateSocial('en');
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold ${
                    socialLang === 'en' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Languages className="h-3.5 w-3.5" />
                  English
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSocialLang('te');
                    void handleRegenerateSocial('te');
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold ${
                    socialLang === 'te' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Telugu
                </button>
              </div>

              <button
                type="button"
                disabled={regenSocialLoading || isStillProcessing}
                onClick={() => void handleRegenerateSocial()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/15 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500/25 disabled:opacity-50"
              >
                {regenSocialLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Regenerate All Copy
              </button>
            </div>
          </div>

          {/* Two+ Alternative Captions Side by Side */}
          {alternatives.length > 0 && (
            <div className="mb-5 grid gap-4 md:grid-cols-2">
              {alternatives.map((alt, idx) => (
                <div
                  key={alt.id}
                  className="space-y-2.5 rounded-xl border border-white/10 bg-[#08080D] p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-white">{alt.label}</h3>
                      <span className="text-[11px] text-slate-400">
                        Best for: {alt.platformSuitability}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(`alt-cap-${idx}`, alt.caption)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#11121D] px-2.5 py-1 text-xs font-medium text-violet-300 hover:border-violet-400/50"
                    >
                      {copiedKey === `alt-cap-${idx}` ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy Caption
                        </>
                      )}
                    </button>
                  </div>

                  <textarea
                    rows={3}
                    value={alt.caption}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateActiveSocial((prev) => ({
                        ...prev,
                        alternatives: (prev.alternatives ?? []).map((item, i) =>
                          i === idx ? { ...item, caption: val } : item
                        ),
                      }));
                    }}
                    className="w-full rounded-lg border border-white/10 bg-[#11121D] p-2.5 text-xs leading-relaxed text-slate-100 outline-none focus:border-violet-500"
                  />

                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={formatTagsInput(alt.hashtags)}
                      onChange={(e) => {
                        const tags = parseTagsInput(e.target.value);
                        updateActiveSocial((prev) => ({
                          ...prev,
                          alternatives: (prev.alternatives ?? []).map((item, i) =>
                            i === idx ? { ...item, hashtags: tags } : item
                          ),
                        }));
                      }}
                      className="flex-1 rounded-lg border border-white/10 bg-[#11121D] px-2.5 py-1.5 text-xs text-violet-200 outline-none focus:border-violet-500"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopy(`alt-tags-${idx}`, formatTagsInput(alt.hashtags))}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#11121D] px-2.5 py-1.5 text-xs font-medium text-blue-300 hover:border-blue-400/50"
                    >
                      {copiedKey === `alt-tags-${idx}` ? (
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
                </div>
              ))}
            </div>
          )}

          {/* Platform-Specific Editor */}
          <div className="space-y-3 rounded-xl border border-white/10 bg-[#08080D] p-4">
            <div className="flex flex-wrap gap-1.5">
              {SOCIAL_PLATFORMS.map((p) => {
                const Logo = p.Logo;
                const active = selectedPlatform === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPlatform(p.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-violet-400 bg-violet-500/20 text-white'
                        : 'border-white/10 bg-[#11121D] text-slate-300 hover:text-white'
                    }`}
                  >
                    <Logo className="h-3.5 w-3.5" />
                    {p.name}
                  </button>
                );
              })}
            </div>

            {selectedPlatform === 'youtube' && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-300">YouTube SEO Title</label>
                  <button
                    type="button"
                    onClick={() => void handleCopy('plat-yt-title', activeSocial.youtube.title)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-violet-300"
                  >
                    {copiedKey === 'plat-yt-title' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    Copy Title
                  </button>
                </div>
                <input
                  type="text"
                  value={activeSocial.youtube.title}
                  onChange={(e) =>
                    updateActiveSocial((prev) => ({
                      ...prev,
                      youtube: { ...prev.youtube, title: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#11121D] px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                />
              </div>
            )}

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">
                  {platformCopy.label}
                  {selectedPlatform === 'x' && (
                    <span
                      className={`ml-2 text-[11px] ${
                        platformCopy.fullText.length > 280 ? 'text-rose-400' : 'text-slate-400'
                      }`}
                    >
                      ({platformCopy.fullText.length}/280 chars)
                    </span>
                  )}
                </label>
                <button
                  type="button"
                  onClick={() => void handleCopy('plat-body', platformCopy.body)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-violet-300"
                >
                  {copiedKey === 'plat-body' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {selectedPlatform === 'youtube' || selectedPlatform === 'telegram'
                    ? 'Copy Description'
                    : 'Copy Caption'}
                </button>
              </div>
              <textarea
                rows={3}
                value={platformCopy.body}
                onChange={(e) => {
                  const val = e.target.value;
                  updateActiveSocial((prev) => {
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
                className="w-full rounded-lg border border-white/10 bg-[#11121D] p-2.5 text-xs leading-relaxed text-slate-100 outline-none focus:border-violet-500"
              />
            </div>

            {selectedPlatform !== 'whatsapp' && selectedPlatform !== 'telegram' && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={platformCopy.tags}
                  onChange={(e) => {
                    const tags = parseTagsInput(e.target.value);
                    updateActiveSocial((prev) => {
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
                  className="flex-1 rounded-lg border border-white/10 bg-[#11121D] px-3 py-2 text-xs text-violet-200 outline-none focus:border-violet-500"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy('plat-tags', platformCopy.tags)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#11121D] px-3 py-2 text-xs font-semibold text-blue-300 hover:border-blue-400/50"
                >
                  {copiedKey === 'plat-tags' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy Hashtags
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION E: SOCIAL MEDIA SHARING */}
      {activeVideo && (
        <section className="glow-card rounded-2xl p-5 sm:p-6">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-violet-400">
                <Share2 className="h-3.5 w-3.5" />
                Section E
              </span>
              <h2 className="font-display text-2xl font-bold text-white">
                Share Your Shorts Everywhere 🚀
              </h2>
              <p className="text-xs text-slate-400 sm:text-sm">
                Sharing{' '}
                <strong className="text-white">
                  {activeVideo.clipType === 'compilation'
                    ? 'Bonus 30s Compilation'
                    : `Short #${activeVideo.index}`}
                </strong>
                . Uses native Web Share API where supported, or copies your caption and opens the official platform upload/share page.
              </p>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {SOCIAL_PLATFORMS.map((platform) => {
              const Logo = platform.Logo;
              const active = selectedPlatform === platform.id;
              return (
                <button
                  key={platform.id}
                  type="button"
                  onClick={() => void handleSharePlatform(platform.id)}
                  className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all ${
                    active
                      ? 'border-violet-400 bg-gradient-to-r from-violet-600/20 to-blue-600/20 text-white shadow-md shadow-violet-600/15'
                      : `border-white/10 bg-[#08080D] text-slate-200 ${platform.accentClass}`
                  }`}
                >
                  <Logo className="h-6 w-6 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{platform.name}</span>
                    <span className="block text-xs text-slate-400">{platform.actionLabel}</span>
                  </div>
                  <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" />
                </button>
              );
            })}
          </div>

          {shareFeedback && (
            <div
              className={`mt-4 rounded-xl border px-4 py-3 text-xs leading-relaxed ${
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

          <div className="mt-4 flex items-center gap-2 border-t border-white/10 pt-3 text-xs text-slate-400">
            <Film className="h-4 w-4 text-violet-400" />
            <span>
              Tip: Always download the rendered MP4 first if your browser does not support native file sharing, then upload it directly on Instagram Reels / YouTube Studio / X.
            </span>
          </div>
        </section>
      )}
    </div>
  );
};
