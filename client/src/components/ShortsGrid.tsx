import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Captions,
  Check,
  Clock,
  Download,
  Flame,
  Loader2,
  Monitor,
  MoveVertical,
  Pause,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import { restyleGeneratedShort } from '../api';
import {
  CAPTION_COLOR_PRESETS,
  CAPTION_POSITION_PRESETS,
  CAPTION_STYLES,
  getCaptionPreviewStyle,
} from '../captionOptions';
import type { CaptionStyle, GeneratedShort } from '../types';

interface ShortsGridProps {
  jobId: string;
  shorts: GeneratedShort[];
  downloadAllUrl?: string;
  isStillProcessing: boolean;
  onShortUpdated: (updated: GeneratedShort) => void;
}

function formatSize(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const ShortCard: React.FC<{
  jobId: string;
  short: GeneratedShort;
  isStillProcessing: boolean;
  onShortUpdated: (updated: GeneratedShort) => void;
}> = ({ jobId, short, isStillProcessing, onShortUpdated }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  // Interactive post-generation caption editor state
  const [editingCaptions, setEditingCaptions] = useState(false);
  const [draftStyle, setDraftStyle] = useState<CaptionStyle>(short.captionStyle);
  const [draftColor, setDraftColor] = useState<string>(short.captionColor || '#FFE600');
  const [draftY, setDraftY] = useState<number>(short.captionYPercent ?? 80);
  const [savingCaptions, setSavingCaptions] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraftStyle(short.captionStyle);
    setDraftColor(short.captionColor || '#FFE600');
    setDraftY(short.captionYPercent ?? 80);
  }, [short.captionStyle, short.captionColor, short.captionYPercent]);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play();
    } else {
      vid.pause();
    }
  };

  const handleFrameClickForPlacement = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!editingCaptions || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    if (rect.height <= 0) return;
    const relY = ((e.clientY - rect.top) / rect.height) * 100;
    const clamped = Math.min(88, Math.max(12, Math.round(relY)));
    setDraftY(clamped);
    setSavedNotice(false);
  };

  const handleApplyCaptionSettings = async () => {
    setSaveError(null);
    setSavedNotice(false);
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
      setSavedNotice(true);
      setEditingCaptions(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to update caption placement.');
    } finally {
      setSavingCaptions(false);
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

  const previewBadgeStyle = getCaptionPreviewStyle(draftStyle, draftColor);

  return (
    <article className="glow-card glow-card-hover flex flex-col overflow-hidden rounded-2xl">
      {/* Vertical 9:16 Video Preview (supports click-to-place captions when editing) */}
      <div
        ref={frameRef}
        onClick={handleFrameClickForPlacement}
        className={`relative aspect-[9/16] w-full overflow-hidden bg-black ${
          editingCaptions ? 'cursor-crosshair ring-2 ring-inset ring-violet-400/80' : ''
        }`}
      >
        <video
          key={short.previewUrl}
          ref={videoRef}
          src={short.previewUrl}
          playsInline
          controls={!editingCaptions}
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
            <div className="absolute inset-x-3 top-12 rounded-lg border border-violet-400/40 bg-black/70 px-2.5 py-1.5 text-center text-[11px] font-medium text-violet-200 backdrop-blur">
              Click anywhere on the video frame to move captions ({draftY}% from top)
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

        {/* Center Play/Pause Quick Button (when paused & not placing captions) */}
        {!isPlaying && !editingCaptions && (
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

      {/* Metadata & Actions */}
      <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
        <div>
          <h3 className="line-clamp-2 font-display text-base font-semibold text-white">
            {short.title}
          </h3>
          <p className="mt-1.5 line-clamp-2 text-xs text-slate-400">{short.hook}</p>

          <div className="mt-3.5 flex flex-wrap gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#08080D] px-2.5 py-1 text-slate-300">
              <Clock className="h-3 w-3 text-violet-400" />
              {short.duration}s
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#08080D] px-2.5 py-1 text-slate-300">
              <Monitor className="h-3 w-3 text-blue-400" />
              {short.resolutionLabel}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 ${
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

          {/* Interactive Caption Placement, Style & Color Panel */}
          {editingCaptions && (
            <div className="mt-4 space-y-3 rounded-xl border border-violet-500/30 bg-[#08080D] p-3.5">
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
                      setSavedNotice(false);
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
                    setSavedNotice(false);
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
                          setSavedNotice(false);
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
                        setSavedNotice(false);
                      }}
                      className="h-6 w-8 cursor-pointer rounded border border-white/15 bg-transparent p-0"
                    />
                  </div>
                </div>
              )}

              {saveError && (
                <p className="text-xs text-rose-300">{saveError}</p>
              )}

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

          {savedNotice && !editingCaptions && (
            <p className="mt-2.5 text-xs font-medium text-emerald-400">
              Caption placement &amp; style updated in rendered MP4.
            </p>
          )}
        </div>

        <div className="mt-4 space-y-2 border-t border-white/10 pt-4">
          {downloadError && (
            <div className="flex items-center gap-1.5 text-xs text-rose-300">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{downloadError}</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#08080D] px-3 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-white/30 hover:text-white"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>

            <button
              type="button"
              disabled={isStillProcessing || savingCaptions}
              onClick={() => {
                setEditingCaptions((v) => !v);
                setSaveError(null);
              }}
              title="Click video to reposition, restyle, or recolor captions"
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                editingCaptions
                  ? 'border-violet-400 bg-violet-500/20 text-white'
                  : 'border-white/15 bg-[#08080D] text-slate-200 hover:border-violet-400/50 hover:text-white'
              } disabled:opacity-50`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Captions
            </button>

            <button
              type="button"
              disabled={downloading || savingCaptions}
              onClick={() => void handleDownloadMp4()}
              className="gradient-primary gradient-primary-hover inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/20 transition hover:brightness-110 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {downloading ? 'Preparing...' : `MP4 (${formatSize(short.fileSizeBytes)})`}
            </button>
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
              ? 'More Shorts are rendering now — preview and download completed clips below.'
              : 'Click "Captions" on any Short to click-to-place captions, change style/color, and re-render.'}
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
            onShortUpdated={onShortUpdated}
          />
        ))}
      </div>
    </section>
  );
};
