import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Film,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type { JobStage, JobState } from '../types';

interface ProcessingStatusProps {
  job: JobState;
  onReset?: () => void;
  onSwitchToUpload?: () => void;
}

const PIPELINE_STEPS: Array<{ key: JobStage[]; label: string }> = [
  { key: ['queued', 'acquiring', 'probing'], label: 'Retrieving & probing video' },
  { key: ['extracting_audio', 'transcribing'], label: 'Extracting audio & transcribing' },
  { key: ['scene_detecting', 'analyzing'], label: 'Detecting scenes & ranking moments' },
  { key: ['translating', 'tracking', 'reframing'], label: 'Tracking characters & captions' },
  { key: ['rendering'], label: 'Rendering individual Shorts' },
  { key: ['compiling', 'thumbnails'], label: '30s Bonus & thumbnails' },
];

const STAGE_ORDER: JobStage[] = [
  'queued',
  'acquiring',
  'probing',
  'extracting_audio',
  'transcribing',
  'scene_detecting',
  'analyzing',
  'translating',
  'tracking',
  'reframing',
  'rendering',
  'compiling',
  'thumbnails',
  'completed',
];

function getStepStatus(
  stepStages: JobStage[],
  currentStage: JobStage,
  jobStatus: JobState['status']
): 'done' | 'active' | 'pending' {
  if (jobStatus === 'completed') return 'done';
  if (stepStages.includes(currentStage)) return 'active';

  const currentIdx = STAGE_ORDER.indexOf(currentStage);
  const maxStepIdx = Math.max(...stepStages.map((s) => STAGE_ORDER.indexOf(s)));

  if (currentIdx > maxStepIdx) return 'done';
  return 'pending';
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${s}s`;
}

export const ProcessingStatus: React.FC<ProcessingStatusProps> = ({
  job,
  onReset,
  onSwitchToUpload,
}) => {
  const isError = job.status === 'failed' || job.status === 'expired';
  const errorText = job.error || job.message || '';
  const suggestUploadFallback = /youtube|upload|sign-in|verification|unavailable/i.test(errorText);

  return (
    <section className="glow-card rounded-2xl p-5 sm:p-7">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          {isError ? (
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
          ) : job.status === 'completed' ? (
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          )}

          <div>
            <h3 className="font-display text-lg font-semibold text-white">{job.stageLabel}</h3>
            <p className="text-sm text-slate-300">
              {isError ? 'Review the error details below and try again.' : job.message}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {job.detectedLanguage && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-200">
              <Sparkles className="h-3 w-3" />
              Spoken: {job.detectedLanguage}
            </span>
          )}
          {typeof job.sceneCount === 'number' && job.sceneCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-xs font-medium text-violet-200">
              <Film className="h-3 w-3" />
              {job.sceneCount} scenes detected
            </span>
          )}
          {job.sourceInfo && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-slate-300">
              <Cpu className="h-3 w-3" />
              {job.sourceInfo.width}×{job.sourceInfo.height} · {formatDuration(job.sourceInfo.duration)}
            </span>
          )}
        </div>
      </div>

      {!isError && (
        <div className="mb-6">
          <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-400">
            <span>
              {job.status === 'completed'
                ? `Completed ${job.completedShortsCount} Short${job.completedShortsCount === 1 ? '' : 's'}${job.compilationShort ? ' + 1 Bonus 30s Compilation' : ''}`
                : job.completedShortsCount > 0
                  ? `Rendered ${job.completedShortsCount} of ${job.totalShortsCount} Shorts`
                  : 'Intelligence pipeline active'}
            </span>
            <span className="text-white">{job.progress}%</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="gradient-primary h-full rounded-full transition-all duration-300"
              style={{ width: `${Math.max(2, job.progress)}%` }}
            />
          </div>
          {job.detail && <p className="mt-2 truncate text-xs text-slate-400">{job.detail}</p>}
        </div>
      )}

      {!isError && (
        <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {PIPELINE_STEPS.map((step, idx) => {
            const state = getStepStatus(step.key, job.stage, job.status);
            return (
              <div
                key={idx}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition-all ${
                  state === 'done'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : state === 'active'
                      ? 'border-violet-400/50 bg-violet-500/15 text-white shadow-sm shadow-violet-500/20'
                      : 'border-white/5 bg-[#08080D]/60 text-slate-500'
                }`}
              >
                {state === 'done' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                ) : state === 'active' ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-violet-300" />
                ) : (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-white/15 text-[10px]">
                    {idx + 1}
                  </span>
                )}
                <span className="leading-tight">{step.label}</span>
              </div>
            );
          })}
        </div>
      )}

      {(job.availabilityNotice || job.compilationNotice) && !isError && (
        <div className="mt-4 space-y-1.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100">
          {job.availabilityNotice && <p>{job.availabilityNotice}</p>}
          {job.compilationNotice && <p>{job.compilationNotice}</p>}
        </div>
      )}

      {isError && (
        <div className="mt-2 flex flex-col items-start justify-between gap-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 sm:flex-row sm:items-center">
          <p className="text-sm text-rose-200">{errorText}</p>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {suggestUploadFallback && onSwitchToUpload && (
              <button
                type="button"
                onClick={onSwitchToUpload}
                className="gradient-primary gradient-primary-hover rounded-lg px-4 py-2 text-xs font-semibold text-white shadow-md shadow-violet-600/20 transition hover:brightness-110"
              >
                Upload Video Instead
              </button>
            )}
            {onReset && (
              <button
                type="button"
                onClick={onReset}
                className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-500/30"
              >
                Try Again
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
