import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  FileVideo,
  Loader2,
  Smartphone,
  UploadCloud,
  X,
} from 'lucide-react';
import { uploadVideoWithProgress } from '../api';

interface VideoInputSectionProps {
  uploadState: {
    uploadId: string;
    originalName: string;
    sizeBytes: number;
  } | null;
  onUploadStateChange: (
    state: { uploadId: string; originalName: string; sizeBytes: number } | null
  ) => void;
  maxUploadMb: number;
  disabled: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const VideoInputSection: React.FC<VideoInputSectionProps> = ({
  uploadState,
  onUploadStateChange,
  maxUploadMb,
  disabled,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadBytes, setUploadBytes] = useState({ loaded: 0, total: 0 });
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFileSelected = async (file: File) => {
    setUploadError(null);
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const allowed = ['mp4', 'mov', 'webm', 'mkv', 'm4v'];
    if (!allowed.includes(ext) && !file.type.startsWith('video/')) {
      setUploadError('Unsupported format. Please upload an MP4, MOV, MKV, or WEBM video.');
      return;
    }
    if (file.size > maxUploadMb * 1024 * 1024) {
      setUploadError(`File exceeds the ${maxUploadMb}MB upload limit.`);
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setUploadBytes({ loaded: 0, total: file.size });
    onUploadStateChange(null);

    try {
      const res = await uploadVideoWithProgress(file, (pct, loaded, total) => {
        setUploadProgress(pct);
        setUploadBytes({ loaded, total });
      });
      onUploadStateChange(res);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <section className="glow-card glow-card-hover rounded-2xl p-5 sm:p-7">
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">1. Upload Your Video</h2>
          <p className="text-sm text-slate-400">
            Select an MP4, MOV, MKV, or WEBM video directly from your phone gallery or computer.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-xs font-medium text-violet-200">
          <Smartphone className="h-3.5 w-3.5 text-violet-400" />
          Mobile &amp; Desktop Ready · No Login
        </span>
      </div>

      <div className="space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          accept=".mp4,.mov,.webm,.mkv,.m4v,video/*"
          className="hidden"
          disabled={disabled || uploading}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFileSelected(file);
            e.target.value = '';
          }}
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled && !uploading) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            if (disabled || uploading) return;
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFileSelected(file);
          }}
          onClick={() => {
            if (!disabled && !uploading) fileInputRef.current?.click();
          }}
          className={`group flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-9 text-center transition-all active:scale-[0.99] ${
            dragActive
              ? 'border-violet-400 bg-violet-500/10'
              : 'border-white/15 bg-[#08080D]/80 hover:border-violet-500/50 hover:bg-[#0c0d16]'
          } ${disabled || uploading ? 'cursor-not-allowed opacity-70' : ''}`}
        >
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/20 to-blue-500/20 ring-1 ring-violet-500/30 transition group-hover:scale-105">
            <UploadCloud className="h-6 w-6 text-violet-300" />
          </div>
          <p className="text-sm font-medium text-white">
            Tap to pick a video from your phone, or{' '}
            <span className="text-violet-400 underline underline-offset-4">drag &amp; drop here</span>
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Supports MP4, MOV, MKV, and WEBM up to {maxUploadMb} MB
          </p>
        </div>

        {uploading && (
          <div className="rounded-xl border border-violet-500/30 bg-[#08080D] p-4">
            <div className="mb-2 flex items-center justify-between text-xs font-medium">
              <span className="flex items-center gap-2 text-violet-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Uploading video...
              </span>
              <span className="text-slate-300">
                {uploadProgress}% ({formatBytes(uploadBytes.loaded)} / {formatBytes(uploadBytes.total)})
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="gradient-primary h-full rounded-full transition-all duration-150"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {uploadState && !uploading && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <FileVideo className="h-5 w-5 shrink-0 text-emerald-400" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-white">{uploadState.originalName}</p>
                <p className="text-xs text-emerald-300">
                  Uploaded · {formatBytes(uploadState.sizeBytes)}
                </p>
              </div>
            </div>
            {!disabled && (
              <button
                type="button"
                onClick={() => onUploadStateChange(null)}
                className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Remove uploaded video"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {uploadError && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{uploadError}</span>
          </div>
        )}
      </div>
    </section>
  );
};
