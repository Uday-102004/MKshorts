import React, { useEffect, useState } from 'react';
import {
  Ban,
  Captions,
  Clock,
  Crosshair,
  Film,
  Focus,
  Globe,
  Languages,
  Maximize2,
  MessageSquare,
  MoveVertical,
  Palette,
  Sliders,
  Sparkles,
  Tv,
  Type as TypeIcon,
} from 'lucide-react';
import {
  CAPTION_ANIM_SPEEDS,
  CAPTION_BG_PRESETS,
  CAPTION_COLOR_PRESETS,
  CAPTION_FONT_OPTIONS,
  CAPTION_FONT_WEIGHTS,
  CAPTION_POSITION_PRESETS,
  CAPTION_STYLES,
  FRAME_ASPECT_OPTIONS,
  VIDEO_BG_COLOR_PRESETS,
  getCaptionPreviewStyle,
} from '../captionOptions';
import {
  CAPTION_LANGUAGES,
  SHORTS_COUNTS,
  SPOKEN_LANGUAGES,
  type CaptionAnimSpeed,
  type CaptionFontWeight,
  type FramingMode,
  type VideoQuality,
  type VideoSettings,
} from '../types';

interface SettingsSectionProps {
  settings: VideoSettings;
  onChange: (next: VideoSettings) => void;
  onGenerate: () => void;
  canGenerate: boolean;
  isGenerating: boolean;
}

const FRAMING_MODES: Array<{
  value: FramingMode;
  label: string;
  desc: string;
  Icon: typeof Focus;
}> = [
  {
    value: 'smart_center',
    label: 'AI Smart Center',
    desc: 'Tracks main character, face & action smoothly',
    Icon: Focus,
  },
  {
    value: 'face_focus',
    label: 'Face Focus',
    desc: 'Prioritizes face & head visibility across frames',
    Icon: Crosshair,
  },
  {
    value: 'conversation',
    label: 'Conversation Mode',
    desc: 'Keeps multiple speakers visible & follows active talker',
    Icon: MessageSquare,
  },
  {
    value: 'manual',
    label: 'Manual Framing',
    desc: 'Adjust horizontal & vertical crop framing yourself',
    Icon: Sliders,
  },
];

const QUALITY_OPTIONS: Array<{ value: VideoQuality; label: string; hint: string }> = [
  { value: 'max', label: 'Maximum Available Quality', hint: 'Highest native resolution without upscaling' },
  { value: '4k', label: '4K (If Supported)', hint: 'Up to 2160×3840 when source supports it' },
  { value: '1080p', label: '1080p', hint: 'Full HD 9:16 vertical' },
  { value: '720p', label: '720p', hint: 'Fast HD export' },
];

const DURATION_PRESETS: Array<{ label: string; min: number; max: number }> = [
  { label: '15–30s', min: 15, max: 30 },
  { label: '30–45s', min: 30, max: 45 },
  { label: '45–60s', min: 45, max: 60 },
];

const DEMO_KARAOKE_WORDS = ['This', 'moment', 'changes', 'everything!'];

export const SettingsSection: React.FC<SettingsSectionProps> = ({
  settings,
  onChange,
  onGenerate,
  canGenerate,
  isGenerating,
}) => {
  const [activeWordIdx, setActiveWordIdx] = useState(0);

  useEffect(() => {
    const intervalMs =
      settings.captionAnimSpeed === 'fast'
        ? 360
        : settings.captionAnimSpeed === 'slow'
          ? 850
          : 550;
    const timer = setInterval(() => {
      setActiveWordIdx((i) => (i + 1) % DEMO_KARAOKE_WORDS.length);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [settings.captionAnimSpeed]);

  const update = <K extends keyof VideoSettings>(key: K, value: VideoSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  const captionsEnabled = settings.captionStyle !== 'none';
  const livePreview = getCaptionPreviewStyle(
    settings.captionStyle,
    settings.captionColor,
    settings.captionBgColor,
    settings.captionFontWeight,
    settings.captionFontFamily
  );

  return (
    <section className="glow-card glow-card-hover rounded-2xl p-5 sm:p-7">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">2. AI Video Intelligence Settings</h2>
          <p className="text-sm text-slate-400">
            Analyze the full video, track characters, customize karaoke captions, and export 9:16 Shorts + 30s Bonus Compilation.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-1.5 text-xs font-medium text-indigo-200">
          <Clock className="h-3.5 w-3.5 text-indigo-400" />
          {settings.minClipDuration}–{settings.maxClipDuration}s Shorts
          {settings.shortsCount > 1 ? ' + 30s Bonus Compilation' : ''}
        </div>
      </div>

      {/* Primary Settings Grid */}
      <div
        className={`grid gap-4 sm:grid-cols-2 ${
          captionsEnabled ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
        }`}
      >
        {/* A. Video Quality */}
        <div className="rounded-xl border border-white/10 bg-[#08080D]/80 p-4">
          <label className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Tv className="h-3.5 w-3.5 text-violet-400" />
            Video Quality
          </label>
          <select
            value={settings.quality}
            disabled={isGenerating}
            onChange={(e) => update('quality', e.target.value as VideoQuality)}
            className="w-full rounded-lg border border-white/10 bg-[#11121D] px-3 py-2.5 text-sm text-white outline-none transition focus:border-violet-500 disabled:opacity-60"
          >
            {QUALITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <p className="mt-2 text-xs text-slate-400">
            {QUALITY_OPTIONS.find((o) => o.value === settings.quality)?.hint}
          </p>
        </div>

        {/* B. Spoken Language */}
        <div className="rounded-xl border border-white/10 bg-[#08080D]/80 p-4">
          <label className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Globe className="h-3.5 w-3.5 text-blue-400" />
            Spoken Language
          </label>
          <select
            value={settings.spokenLanguage}
            disabled={isGenerating}
            onChange={(e) => update('spokenLanguage', e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-[#11121D] px-3 py-2.5 text-sm text-white outline-none transition focus:border-violet-500 disabled:opacity-60"
          >
            {SPOKEN_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.name}
              </option>
            ))}
          </select>
          <p className="mt-2 text-xs text-slate-400">
            Supports English, Telugu, Hindi, mixed speech &amp; Auto Detect.
          </p>
        </div>

        {/* C. Caption Language */}
        {captionsEnabled && (
          <div className="rounded-xl border border-white/10 bg-[#08080D]/80 p-4 sm:col-span-2 lg:col-span-1">
            <label className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Languages className="h-3.5 w-3.5 text-indigo-400" />
              Caption Language
            </label>
            <select
              value={settings.captionLanguage}
              disabled={isGenerating}
              onChange={(e) => update('captionLanguage', e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#11121D] px-3 py-2.5 text-sm text-white outline-none transition focus:border-violet-500 disabled:opacity-60"
            >
              {CAPTION_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name}
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs text-slate-400">
              Keep original speech or translate captions automatically.
            </p>
          </div>
        )}
      </div>

      {/* D. Inner Video Size (inside 9:16 vertical Shorts canvas) */}
      <div className="mt-5 rounded-xl border border-white/10 bg-[#08080D]/80 p-4">
        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Maximize2 className="h-3.5 w-3.5 text-violet-400" />
            Inner Video Size (Inside 9:16 Frame)
          </span>
          <span className="text-xs text-slate-400">
            Default output is 9:16 vertical with solid background color (no blurry backdrop)
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          {FRAME_ASPECT_OPTIONS.map((opt) => {
            const active = settings.frameAspect === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={isGenerating}
                onClick={() => update('frameAspect', opt.value)}
                className={`flex flex-col items-center rounded-xl border p-3 text-center transition-all ${
                  active
                    ? 'border-violet-400 bg-gradient-to-br from-violet-600/25 to-blue-600/25 text-white shadow-md shadow-violet-600/20'
                    : 'border-white/10 bg-[#11121D] text-slate-300 hover:border-white/25 hover:text-white'
                } disabled:opacity-60`}
              >
                <div
                  className="mb-2 flex h-10 w-6 items-center justify-center rounded border border-white/20"
                  style={{ backgroundColor: settings.videoBgColor || '#000000' }}
                >
                  <div
                    className={`rounded-sm border ${
                      active
                        ? 'border-violet-300 bg-violet-400/35'
                        : 'border-slate-400/60 bg-slate-500/25'
                    } ${opt.boxClass}`}
                  />
                </div>
                <span className="text-sm font-semibold">{opt.label}</span>
                <span className="mt-0.5 text-[11px] text-slate-400">{opt.desc}</span>
              </button>
            );
          })}
        </div>

        {/* Video Background Color Picker (replaces blurry fill) */}
        <div className="mt-4 flex flex-col gap-2.5 border-t border-white/10 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Palette className="h-3.5 w-3.5 text-violet-400" />
              Video Background Color ({settings.videoBgColor})
            </span>
            <p className="text-[11px] text-slate-400">
              Solid clean backdrop behind framed videos — can also be changed after generating each Short.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {VIDEO_BG_COLOR_PRESETS.map((preset) => {
              const active = settings.videoBgColor.toUpperCase() === preset.hex;
              return (
                <button
                  key={preset.hex}
                  type="button"
                  disabled={isGenerating}
                  title={preset.name}
                  onClick={() => update('videoBgColor', preset.hex)}
                  className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                    active ? 'scale-110 border-white ring-2 ring-violet-400' : 'border-white/25'
                  }`}
                  style={{ backgroundColor: preset.hex }}
                />
              );
            })}
            <input
              type="color"
              disabled={isGenerating}
              title="Custom Video Background Color"
              value={settings.videoBgColor}
              onChange={(e) => update('videoBgColor', e.target.value.toUpperCase())}
              className="h-7 w-9 cursor-pointer rounded border border-white/20 bg-transparent p-0"
            />
          </div>
        </div>
      </div>

      {/* D2. AI Character-Centered Smart Framing Mode */}
      <div className="mt-5 rounded-xl border border-white/10 bg-[#08080D]/80 p-4">
        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Focus className="h-3.5 w-3.5 text-blue-400" />
            AI Character-Centered Framing Mode
          </span>
          <span className="text-xs text-slate-400">
            Smooth camera-follow tracking keeps faces &amp; speakers centered
          </span>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {FRAMING_MODES.map((mode) => {
            const active = settings.framingMode === mode.value;
            const Icon = mode.Icon;
            return (
              <button
                key={mode.value}
                type="button"
                disabled={isGenerating}
                onClick={() => update('framingMode', mode.value)}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                  active
                    ? 'border-violet-400 bg-gradient-to-br from-violet-600/20 to-blue-600/20 text-white shadow-md shadow-violet-600/15'
                    : 'border-white/10 bg-[#11121D] text-slate-300 hover:border-white/25 hover:text-white'
                } disabled:opacity-60`}
              >
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    active ? 'bg-violet-500/25 text-violet-300' : 'bg-white/5 text-slate-400'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <span className="block text-sm font-semibold">{mode.label}</span>
                  <span className="mt-0.5 block text-xs text-slate-400">{mode.desc}</span>
                </div>
              </button>
            );
          })}
        </div>

        {settings.framingMode === 'manual' && (
          <div className="mt-4 grid gap-4 rounded-xl border border-violet-500/25 bg-[#11121D] p-3.5 sm:grid-cols-[1fr_auto]">
            <div className="space-y-3">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs text-slate-300">
                  <span>Horizontal Focus (X)</span>
                  <span className="font-semibold text-violet-300">
                    {Math.round(settings.manualFocalX * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={90}
                  disabled={isGenerating}
                  value={Math.round(settings.manualFocalX * 100)}
                  onChange={(e) => update('manualFocalX', Number(e.target.value) / 100)}
                  className="w-full accent-violet-500"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs text-slate-300">
                  <span>Vertical Focus (Y)</span>
                  <span className="font-semibold text-blue-300">
                    {Math.round(settings.manualFocalY * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={90}
                  disabled={isGenerating}
                  value={Math.round(settings.manualFocalY * 100)}
                  onChange={(e) => update('manualFocalY', Number(e.target.value) / 100)}
                  className="w-full accent-blue-500"
                />
              </div>
            </div>

            <div className="flex flex-col items-center justify-center">
              <div className="relative h-20 w-28 overflow-hidden rounded-lg border border-white/15 bg-black/70">
                <div
                  className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-violet-300 bg-violet-500/40 shadow"
                  style={{
                    left: `${Math.round(settings.manualFocalX * 100)}%`,
                    top: `${Math.round(settings.manualFocalY * 100)}%`,
                  }}
                />
              </div>
              <span className="mt-1 text-[10px] text-slate-400">Target Focus Preview</span>
            </div>
          </div>
        )}
      </div>

      {/* E. Number of Shorts & Clip Duration */}
      <div className="mt-5 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="rounded-xl border border-white/10 bg-[#08080D]/80 p-4">
          <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Film className="h-3.5 w-3.5 text-violet-400" />
              Number of Shorts
            </span>
            <span className="text-xs text-slate-400">
              {settings.shortsCount > 1
                ? 'Includes 1 Bonus 30s Ultimate Viral Compilation'
                : 'Ranked #1 highest viral moment'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {SHORTS_COUNTS.map((count) => {
              const active = settings.shortsCount === count;
              return (
                <button
                  key={count}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => update('shortsCount', count)}
                  className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition-all ${
                    active
                      ? 'border-violet-400 bg-gradient-to-r from-violet-600/30 to-blue-600/30 text-white shadow-md shadow-violet-600/20'
                      : 'border-white/10 bg-[#11121D] text-slate-300 hover:border-white/25 hover:text-white'
                  } disabled:opacity-60`}
                >
                  {count} {count === 1 ? 'Short' : 'Shorts'}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Clip Duration */}
        <div className="rounded-xl border border-white/10 bg-[#08080D]/80 p-4">
          <span className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Clock className="h-3.5 w-3.5 text-blue-400" />
            Clip Duration
          </span>
          <div className="mb-2.5 flex gap-1.5">
            {DURATION_PRESETS.map((p) => {
              const active = settings.minClipDuration === p.min && settings.maxClipDuration === p.max;
              return (
                <button
                  key={p.label}
                  type="button"
                  disabled={isGenerating}
                  onClick={() =>
                    onChange({
                      ...settings,
                      minClipDuration: p.min,
                      maxClipDuration: p.max,
                    })
                  }
                  className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-violet-400 bg-violet-500/25 text-white'
                      : 'border-white/10 bg-[#11121D] text-slate-300 hover:border-white/25'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#11121D] px-2.5 py-1.5 text-slate-300">
              <span>Min (s)</span>
              <input
                type="number"
                min={10}
                max={60}
                disabled={isGenerating}
                value={settings.minClipDuration}
                onChange={(e) => {
                  const nextMin = Math.min(60, Math.max(10, Number(e.target.value) || 30));
                  onChange({
                    ...settings,
                    minClipDuration: nextMin,
                    maxClipDuration: Math.max(nextMin + 5, settings.maxClipDuration),
                  });
                }}
                className="w-12 bg-transparent text-right font-semibold text-white outline-none"
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#11121D] px-2.5 py-1.5 text-slate-300">
              <span>Max (s)</span>
              <input
                type="number"
                min={15}
                max={90}
                disabled={isGenerating}
                value={settings.maxClipDuration}
                onChange={(e) => {
                  const nextMax = Math.min(
                    90,
                    Math.max(settings.minClipDuration + 5, Number(e.target.value) || 45)
                  );
                  update('maxClipDuration', nextMax);
                }}
                className="w-12 bg-transparent text-right font-semibold text-white outline-none"
              />
            </label>
          </div>
        </div>
      </div>

      {/* F. Karaoke & Caption Studio */}
      <div className="mt-5 rounded-xl border border-white/10 bg-[#08080D]/80 p-4">
        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Captions className="h-3.5 w-3.5 text-blue-400" />
            Karaoke &amp; Caption Style
          </span>
          <span className="text-xs text-slate-400">
            {captionsEnabled
              ? 'Synchronized progressive word-by-word highlighting'
              : 'Clean video export without burned-in captions'}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {CAPTION_STYLES.map((style) => {
            const active = settings.captionStyle === style.value;
            const preview = getCaptionPreviewStyle(
              style.value,
              settings.captionColor,
              settings.captionBgColor,
              settings.captionFontWeight,
              settings.captionFontFamily
            );
            return (
              <button
                key={style.value}
                type="button"
                disabled={isGenerating}
                onClick={() => update('captionStyle', style.value)}
                className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-all ${
                  active
                    ? 'border-violet-400 bg-gradient-to-br from-violet-600/20 to-blue-600/20 shadow-md shadow-violet-600/15'
                    : 'border-white/10 bg-[#11121D] hover:border-white/25'
                } disabled:opacity-60`}
              >
                <div className="mb-2 flex w-full items-center justify-center rounded-lg bg-[#08080D] py-2.5 text-xs">
                  {style.value === 'none' ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-400">
                      <Ban className="h-3.5 w-3.5" />
                      No captions
                    </span>
                  ) : style.value === 'karaoke' ? (
                    <span style={{ fontFamily: settings.captionFontFamily, fontWeight: 800 }}>
                      <span className="text-white">Wait </span>
                      <span style={{ color: settings.captionColor === '#FFFFFF' ? '#FFE600' : settings.captionColor }}>
                        for{' '}
                      </span>
                      <span className="text-slate-400">this 🔥</span>
                    </span>
                  ) : (
                    <span className={preview.className} style={preview.inlineStyle}>
                      Wait for this 🔥
                    </span>
                  )}
                </div>
                <span className="text-sm font-semibold text-white">{style.label}</span>
                <span className="mt-0.5 text-xs text-slate-400">{style.desc}</span>
              </button>
            );
          })}
        </div>

        {/* Live Caption Preview + Customization Controls */}
        {captionsEnabled && (
          <div className="mt-4 space-y-4 border-t border-white/10 pt-4">
            {/* Live Interactive Preview Strip */}
            <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-violet-500/25 bg-[#050509] p-4 sm:flex-row">
              <div className="text-xs text-slate-400">
                <span className="block font-semibold text-white">Live Caption Preview</span>
                <span>
                  {settings.captionFontFamily} · {settings.captionFontSize}px · {settings.captionWordsPerLine} words/line · {settings.captionYPercent}% Y
                </span>
              </div>

              <div className="flex min-h-[44px] items-center justify-center rounded-xl border border-white/10 bg-gradient-to-r from-slate-900 via-zinc-900 to-slate-900 px-5 py-2.5">
                {settings.captionStyle === 'karaoke' || settings.captionStyle === 'viral' ? (
                  <span
                    className="flex flex-wrap justify-center gap-1.5 text-base sm:text-lg"
                    style={{
                      fontFamily: settings.captionFontFamily,
                      fontWeight:
                        settings.captionFontWeight === 'normal'
                          ? 500
                          : settings.captionFontWeight === 'black'
                            ? 900
                            : 700,
                    }}
                  >
                    {DEMO_KARAOKE_WORDS.slice(0, settings.captionWordsPerLine).map((w, i) => {
                      const active = i === activeWordIdx % Math.min(DEMO_KARAOKE_WORDS.length, settings.captionWordsPerLine);
                      const spoken = i < activeWordIdx % Math.min(DEMO_KARAOKE_WORDS.length, settings.captionWordsPerLine);
                      return (
                        <span
                          key={i}
                          className="transition-all duration-150"
                          style={{
                            color: active
                              ? settings.captionColor === '#FFFFFF'
                                ? '#FFE600'
                                : settings.captionColor
                              : spoken || settings.captionStyle === 'viral'
                                ? '#FFFFFF'
                                : '#94A3B8',
                            transform: active ? 'scale(1.1)' : 'scale(1)',
                          }}
                        >
                          {w}
                        </span>
                      );
                    })}
                  </span>
                ) : settings.captionStyle === 'word_pop' ? (
                  <span
                    className="text-lg font-black uppercase tracking-wide transition-transform"
                    style={{
                      color: settings.captionColor,
                      fontFamily: settings.captionFontFamily,
                    }}
                  >
                    {DEMO_KARAOKE_WORDS[activeWordIdx % DEMO_KARAOKE_WORDS.length]}
                  </span>
                ) : (
                  <span
                    className={`text-base ${livePreview.className}`}
                    style={livePreview.inlineStyle}
                  >
                    {DEMO_KARAOKE_WORDS.slice(0, settings.captionWordsPerLine).join(' ')}
                  </span>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {/* Font Family */}
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <TypeIcon className="h-3.5 w-3.5 text-violet-400" />
                  Font Family
                </label>
                <select
                  value={settings.captionFontFamily}
                  disabled={isGenerating}
                  onChange={(e) => update('captionFontFamily', e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#11121D] px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                >
                  {CAPTION_FONT_OPTIONS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              {/* Font Size & Weight */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Size ({settings.captionFontSize}px) &amp; Weight
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={36}
                    max={84}
                    disabled={isGenerating}
                    value={settings.captionFontSize}
                    onChange={(e) => update('captionFontSize', Number(e.target.value))}
                    className="w-full accent-violet-500"
                  />
                  <select
                    value={settings.captionFontWeight}
                    disabled={isGenerating}
                    onChange={(e) => update('captionFontWeight', e.target.value as CaptionFontWeight)}
                    className="rounded-lg border border-white/10 bg-[#11121D] px-2 py-1.5 text-xs text-white outline-none"
                  >
                    {CAPTION_FONT_WEIGHTS.map((w) => (
                      <option key={w.value} value={w.value}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Words Per Line */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Words Displayed ({settings.captionWordsPerLine})
                </label>
                <div className="flex gap-1.5">
                  {[2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => update('captionWordsPerLine', n)}
                      className={`flex-1 rounded-lg border py-1.5 text-xs font-semibold ${
                        settings.captionWordsPerLine === n
                          ? 'border-violet-400 bg-violet-500/25 text-white'
                          : 'border-white/10 bg-[#11121D] text-slate-300'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              {/* Animation Speed */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Animation Speed
                </label>
                <div className="flex gap-1.5">
                  {CAPTION_ANIM_SPEEDS.map((sp) => (
                    <button
                      key={sp.value}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => update('captionAnimSpeed', sp.value as CaptionAnimSpeed)}
                      className={`flex-1 rounded-lg border py-1.5 text-xs font-medium ${
                        settings.captionAnimSpeed === sp.value
                          ? 'border-blue-400 bg-blue-500/25 text-white'
                          : 'border-white/10 bg-[#11121D] text-slate-300'
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              {/* Highlight Color */}
              <div>
                <span className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <Palette className="h-3.5 w-3.5 text-violet-400" />
                  Highlight Color
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {CAPTION_COLOR_PRESETS.map((preset) => {
                    const active = settings.captionColor.toUpperCase() === preset.hex;
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        disabled={isGenerating}
                        title={preset.name}
                        onClick={() => update('captionColor', preset.hex)}
                        className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                          active ? 'scale-110 border-white ring-2 ring-violet-400' : 'border-white/20'
                        }`}
                        style={{ backgroundColor: preset.hex }}
                      />
                    );
                  })}
                  <input
                    type="color"
                    disabled={isGenerating}
                    value={settings.captionColor}
                    onChange={(e) => update('captionColor', e.target.value.toUpperCase())}
                    className="h-7 w-9 cursor-pointer rounded border border-white/15 bg-transparent p-0"
                  />
                </div>
              </div>

              {/* Background Color */}
              <div>
                <span className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <Palette className="h-3.5 w-3.5 text-blue-400" />
                  Background Color
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {CAPTION_BG_PRESETS.map((preset) => {
                    const active = settings.captionBgColor.toUpperCase() === preset.hex;
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        disabled={isGenerating}
                        title={preset.name}
                        onClick={() => update('captionBgColor', preset.hex)}
                        className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                          active ? 'scale-110 border-white ring-2 ring-blue-400' : 'border-white/20'
                        }`}
                        style={{ backgroundColor: preset.hex }}
                      />
                    );
                  })}
                  <input
                    type="color"
                    disabled={isGenerating}
                    value={settings.captionBgColor}
                    onChange={(e) => update('captionBgColor', e.target.value.toUpperCase())}
                    className="h-7 w-9 cursor-pointer rounded border border-white/15 bg-transparent p-0"
                  />
                </div>
              </div>

              {/* Caption Placement */}
              <div>
                <span className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <MoveVertical className="h-3.5 w-3.5 text-indigo-400" />
                  Caption Placement
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {CAPTION_POSITION_PRESETS.map((pos) => {
                    const active = Math.abs(settings.captionYPercent - pos.yPercent) <= 5;
                    return (
                      <button
                        key={pos.label}
                        type="button"
                        disabled={isGenerating}
                        onClick={() => update('captionYPercent', pos.yPercent)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                          active
                            ? 'border-violet-400 bg-violet-500/25 text-white'
                            : 'border-white/10 bg-[#11121D] text-slate-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        {pos.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Primary Generate CTA */}
      <div className="mt-6 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row">
        <p className="text-xs text-slate-400">
          Analyzes full video timeline, scenes, faces, karaoke captions, 3 vertical thumbnails, and {settings.shortsCount > 1 ? 'a 30s Bonus Compilation' : 'viral metadata'}.
        </p>

        <button
          type="button"
          disabled={!canGenerate || isGenerating}
          onClick={onGenerate}
          className="gradient-primary gradient-primary-hover inline-flex w-full items-center justify-center gap-2.5 rounded-xl px-7 py-3.5 text-base font-semibold text-white shadow-xl shadow-violet-600/30 transition-all hover:scale-[1.01] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100 sm:w-auto"
        >
          <Sparkles className="h-5 w-5" />
          {isGenerating ? 'Analyzing & Rendering...' : 'Generate AI Viral Shorts'}
        </button>
      </div>
    </section>
  );
};
