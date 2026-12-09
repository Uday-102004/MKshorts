import React from 'react';
import {
  Ban,
  Captions,
  Clock,
  Film,
  Globe,
  Languages,
  Maximize2,
  MoveVertical,
  Palette,
  Sparkles,
  Tv,
} from 'lucide-react';
import {
  CAPTION_COLOR_PRESETS,
  CAPTION_POSITION_PRESETS,
  CAPTION_STYLES,
  FRAME_ASPECT_OPTIONS,
  getCaptionPreviewStyle,
} from '../captionOptions';
import {
  CAPTION_LANGUAGES,
  SHORTS_COUNTS,
  SPOKEN_LANGUAGES,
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

const QUALITY_OPTIONS: Array<{ value: VideoQuality; label: string; hint: string }> = [
  { value: 'max', label: 'Maximum Available Quality', hint: 'Highest native resolution without upscaling' },
  { value: '4k', label: '4K (If Supported)', hint: 'Up to 2160×3840 when source supports it' },
  { value: '1080p', label: '1080p', hint: 'Full HD 9:16 vertical' },
  { value: '720p', label: '720p', hint: 'Fast HD export' },
];

export const SettingsSection: React.FC<SettingsSectionProps> = ({
  settings,
  onChange,
  onGenerate,
  canGenerate,
  isGenerating,
}) => {
  const update = <K extends keyof VideoSettings>(key: K, value: VideoSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  const captionsEnabled = settings.captionStyle !== 'none';

  return (
    <section className="glow-card glow-card-hover rounded-2xl p-5 sm:p-7">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">2. AI Video Settings</h2>
          <p className="text-sm text-slate-400">
            Configure frame ratio inside 9:16 output, quality, languages, clip count, and caption styling.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-1.5 text-xs font-medium text-indigo-200">
          <Clock className="h-3.5 w-3.5 text-indigo-400" />
          Output Always 9:16 · 30–45s per Short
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
            Choose the primary spoken language or Auto Detect.
          </p>
        </div>

        {/* C. Caption Language (hidden when No Captions is selected) */}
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

      {/* D. Video Frame Size (inside 9:16 vertical Shorts canvas) */}
      <div className="mt-5 rounded-xl border border-white/10 bg-[#08080D]/80 p-4">
        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Maximize2 className="h-3.5 w-3.5 text-violet-400" />
            Inner Video Size (Inside 9:16 Frame)
          </span>
          <span className="text-xs text-slate-400">
            Final video output is always 9:16 vertical with blurred background fill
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
                {/* 9:16 outer preview container showing inner frame aspect */}
                <div className="mb-2 flex h-10 w-6 items-center justify-center rounded border border-white/20 bg-black/60">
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
      </div>

      {/* E. Number of Shorts */}
      <div className="mt-5 rounded-xl border border-white/10 bg-[#08080D]/80 p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Film className="h-3.5 w-3.5 text-violet-400" />
            Number of Shorts
          </span>
          <span className="text-xs text-slate-400">AI selects top non-overlapping highlights</span>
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

      {/* F. Caption Style */}
      <div className="mt-5 rounded-xl border border-white/10 bg-[#08080D]/80 p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Captions className="h-3.5 w-3.5 text-blue-400" />
            Caption Style
          </span>
          <span className="text-xs text-slate-400">
            {captionsEnabled
              ? '9 styles · editable & repositionable after generation too'
              : 'Clean video export without burned-in captions'}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {CAPTION_STYLES.map((style) => {
            const active = settings.captionStyle === style.value;
            const preview = getCaptionPreviewStyle(style.value, settings.captionColor);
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

        {/* G. Caption Color & Default Placement */}
        {captionsEnabled && (
          <div className="mt-4 grid gap-4 border-t border-white/10 pt-4 sm:grid-cols-2">
            {/* Caption Color */}
            <div>
              <span className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Palette className="h-3.5 w-3.5 text-violet-400" />
                Caption Color
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {CAPTION_COLOR_PRESETS.map((preset) => {
                  const active = settings.captionColor.toUpperCase() === preset.hex;
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      disabled={isGenerating}
                      title={preset.name}
                      onClick={() => update('captionColor', preset.hex)}
                      className={`h-8 w-8 rounded-full border-2 transition-transform hover:scale-110 ${
                        active ? 'scale-110 border-white ring-2 ring-violet-400' : 'border-white/20'
                      } disabled:opacity-60`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  );
                })}
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-[#11121D] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-white/30">
                  <input
                    type="color"
                    disabled={isGenerating}
                    value={settings.captionColor}
                    onChange={(e) => update('captionColor', e.target.value.toUpperCase())}
                    className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                  <span>{settings.captionColor.toUpperCase()}</span>
                </label>
              </div>
            </div>

            {/* Default Caption Placement */}
            <div>
              <span className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <MoveVertical className="h-3.5 w-3.5 text-blue-400" />
                Caption Position (Click Any Clip Later to Adjust)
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
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        active
                          ? 'border-violet-400 bg-violet-500/25 text-white'
                          : 'border-white/10 bg-[#11121D] text-slate-300 hover:border-white/25 hover:text-white'
                      } disabled:opacity-60`}
                    >
                      {pos.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Primary Generate CTA */}
      <div className="mt-6 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row">
        <p className="text-xs text-slate-400">
          AI handles transcription, highlight extraction, {settings.frameAspect}-in-9:16 framing, captions, and MP4 export automatically.
        </p>

        <button
          type="button"
          disabled={!canGenerate || isGenerating}
          onClick={onGenerate}
          className="gradient-primary gradient-primary-hover inline-flex w-full items-center justify-center gap-2.5 rounded-xl px-7 py-3.5 text-base font-semibold text-white shadow-xl shadow-violet-600/30 transition-all hover:scale-[1.01] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100 sm:w-auto"
        >
          <Sparkles className="h-5 w-5" />
          {isGenerating ? 'Processing Video...' : 'Generate AI Shorts'}
        </button>
      </div>
    </section>
  );
};
