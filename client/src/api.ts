import type {
  AuthUser,
  CaptionAnimSpeed,
  CaptionFontWeight,
  CaptionStyle,
  FrameAspectRatio,
  FramingMode,
  GeneratedShort,
  JobState,
  SystemCapabilities,
  VideoSettings,
} from './types';

export async function fetchCurrentUser(): Promise<{
  authenticated: boolean;
  user?: AuthUser;
  emailConfigured: boolean;
}> {
  const res = await fetch('/api/auth/me', { credentials: 'include' });
  if (!res.ok) {
    return { authenticated: false, emailConfigured: false };
  }
  return (await res.json()) as {
    authenticated: boolean;
    user?: AuthUser;
    emailConfigured: boolean;
  };
}

export async function loginWithPassword(email: string, password: string): Promise<AuthUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ email, password }),
  });
  const data = (await res.json()) as { user?: AuthUser; error?: string };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Sign in failed.');
  }
  return data.user;
}

export async function registerAccount(
  name: string,
  email: string,
  password: string
): Promise<AuthUser> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ name, email, password }),
  });
  const data = (await res.json()) as { user?: AuthUser; error?: string };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Could not create account.');
  }
  return data.user;
}

export async function logoutSession(): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
  });
}

export async function requestForgotPasscode(email: string): Promise<{
  deliveredBy: 'email' | 'console' | 'none';
  message: string;
}> {
  const res = await fetch('/api/auth/forgot-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    deliveredBy?: 'email' | 'console' | 'none';
    message?: string;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Could not send reset passcode.');
  }
  return {
    deliveredBy: data.deliveredBy ?? 'console',
    message: data.message || 'Passcode generated.',
  };
}

export async function resetPasswordWithCode(params: {
  email: string;
  passcode: string;
  newPassword: string;
}): Promise<AuthUser> {
  const res = await fetch('/api/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as { ok?: boolean; user?: AuthUser; error?: string };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Failed to reset password.');
  }
  return data.user;
}

export async function fetchHealth(): Promise<SystemCapabilities> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error('Backend API is not reachable.');
  }
  const data = (await res.json()) as { capabilities: SystemCapabilities };
  return data.capabilities;
}

export function uploadVideoWithProgress(
  file: File,
  onProgress: (pct: number, loadedBytes: number, totalBytes: number) => void
): Promise<{ uploadId: string; originalName: string; sizeBytes: number }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');
    xhr.withCredentials = true;

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.round((evt.loaded / evt.total) * 100);
        onProgress(pct, evt.loaded, evt.total);
      }
    };

    xhr.onload = () => {
      if (xhr.status === 413) {
        try {
          const body = JSON.parse(xhr.responseText || '{}') as { error?: string };
          reject(
            new Error(
              body.error ||
                'Video file is too large for this server upload limit. Try a smaller/compressed MP4 file.'
            )
          );
        } catch {
          reject(
            new Error(
              'Video file exceeds the hosting upload payload limit (HTTP 413). Try a smaller or compressed MP4 file.'
            )
          );
        }
        return;
      }

      try {
        const body = JSON.parse(xhr.responseText || '{}') as {
          uploadId?: string;
          originalName?: string;
          sizeBytes?: number;
          error?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300 && body.uploadId) {
          resolve({
            uploadId: body.uploadId,
            originalName: body.originalName || file.name,
            sizeBytes: body.sizeBytes || file.size,
          });
        } else {
          reject(new Error(body.error || `Upload failed with status ${xhr.status}.`));
        }
      } catch {
        reject(new Error('Unexpected response from upload server.'));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading video.'));
    };

    const form = new FormData();
    form.append('video', file);
    xhr.send(form);
  });
}

export async function createGenerationJob(params: {
  uploadId: string;
  settings: VideoSettings;
}): Promise<{ jobId: string; job: JobState }> {
  const res = await fetch('/api/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      inputMethod: 'upload',
      uploadId: params.uploadId,
      quality: params.settings.quality,
      frameAspect: params.settings.frameAspect,
      videoBgColor: params.settings.videoBgColor,
      framingMode: params.settings.framingMode,
      manualFocalX: params.settings.manualFocalX,
      manualFocalY: params.settings.manualFocalY,
      minClipDuration: params.settings.minClipDuration,
      maxClipDuration: params.settings.maxClipDuration,
      spokenLanguage: params.settings.spokenLanguage,
      captionLanguage: params.settings.captionLanguage,
      shortsCount: params.settings.shortsCount,
      captionStyle: params.settings.captionStyle,
      captionColor: params.settings.captionColor,
      captionBgColor: params.settings.captionBgColor,
      captionFontFamily: params.settings.captionFontFamily,
      captionFontSize: params.settings.captionFontSize,
      captionFontWeight: params.settings.captionFontWeight,
      captionAnimSpeed: params.settings.captionAnimSpeed,
      captionWordsPerLine: params.settings.captionWordsPerLine,
      captionYPercent: params.settings.captionYPercent,
    }),
  });

  const data = (await res.json()) as { jobId?: string; job?: JobState; error?: string };
  if (!res.ok || !data.jobId || !data.job) {
    throw new Error(data.error || 'Failed to start AI Shorts generation.');
  }

  return { jobId: data.jobId, job: data.job };
}

export async function restyleGeneratedShort(params: {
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
}): Promise<{ short: GeneratedShort; job?: JobState }> {
  const res = await fetch(
    `/api/jobs/${encodeURIComponent(params.jobId)}/shorts/${encodeURIComponent(params.shortId)}/restyle`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        captionStyle: params.captionStyle,
        captionColor: params.captionColor,
        captionBgColor: params.captionBgColor,
        captionFontFamily: params.captionFontFamily,
        captionFontSize: params.captionFontSize,
        captionFontWeight: params.captionFontWeight,
        captionAnimSpeed: params.captionAnimSpeed,
        captionWordsPerLine: params.captionWordsPerLine,
        captionYPercent: params.captionYPercent,
      }),
    }
  );
  const data = (await res.json()) as {
    short?: GeneratedShort;
    job?: JobState;
    error?: string;
  };
  if (!res.ok || !data.short) {
    throw new Error(data.error || 'Failed to update Short caption settings.');
  }
  return { short: data.short, job: data.job };
}

export async function changeShortOutputAspect(params: {
  jobId: string;
  shortId: string;
  outputAspect: FrameAspectRatio;
}): Promise<{ short: GeneratedShort; job?: JobState }> {
  const res = await fetch(
    `/api/jobs/${encodeURIComponent(params.jobId)}/shorts/${encodeURIComponent(params.shortId)}/aspect`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ outputAspect: params.outputAspect }),
    }
  );
  const data = (await res.json()) as {
    short?: GeneratedShort;
    job?: JobState;
    error?: string;
  };
  if (!res.ok || !data.short) {
    throw new Error(data.error || 'Failed to render selected aspect ratio.');
  }
  return { short: data.short, job: data.job };
}

export async function changeShortBgColor(params: {
  jobId: string;
  shortId: string;
  videoBgColor: string;
}): Promise<{ short: GeneratedShort; job?: JobState }> {
  const res = await fetch(
    `/api/jobs/${encodeURIComponent(params.jobId)}/shorts/${encodeURIComponent(params.shortId)}/bgcolor`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ videoBgColor: params.videoBgColor }),
    }
  );
  const data = (await res.json()) as {
    short?: GeneratedShort;
    job?: JobState;
    error?: string;
  };
  if (!res.ok || !data.short) {
    throw new Error(data.error || 'Failed to update video background color.');
  }
  return { short: data.short, job: data.job };
}

export async function regenerateShortThumbnails(params: {
  jobId: string;
  shortId: string;
}): Promise<{ short: GeneratedShort; job?: JobState }> {
  const res = await fetch(
    `/api/jobs/${encodeURIComponent(params.jobId)}/shorts/${encodeURIComponent(params.shortId)}/thumbnails/regenerate`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
    }
  );
  const data = (await res.json()) as {
    short?: GeneratedShort;
    job?: JobState;
    error?: string;
  };
  if (!res.ok || !data.short) {
    throw new Error(data.error || 'Failed to regenerate thumbnails.');
  }
  return { short: data.short, job: data.job };
}

export async function reframeGeneratedShort(params: {
  jobId: string;
  shortId: string;
  framingMode: FramingMode;
  manualFocalX?: number;
  manualFocalY?: number;
}): Promise<{ short: GeneratedShort; job?: JobState }> {
  const res = await fetch(
    `/api/jobs/${encodeURIComponent(params.jobId)}/shorts/${encodeURIComponent(params.shortId)}/reframe`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        framingMode: params.framingMode,
        manualFocalX: params.manualFocalX,
        manualFocalY: params.manualFocalY,
      }),
    }
  );
  const data = (await res.json()) as {
    short?: GeneratedShort;
    job?: JobState;
    error?: string;
  };
  if (!res.ok || !data.short) {
    throw new Error(data.error || 'Failed to update framing.');
  }
  return { short: data.short, job: data.job };
}

export async function regenerateShortSocial(params: {
  jobId: string;
  shortId: string;
  targetLanguage?: 'en' | 'te';
}): Promise<{ short: GeneratedShort; job?: JobState }> {
  const res = await fetch(
    `/api/jobs/${encodeURIComponent(params.jobId)}/shorts/${encodeURIComponent(params.shortId)}/social/regenerate`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ targetLanguage: params.targetLanguage }),
    }
  );
  const data = (await res.json()) as {
    short?: GeneratedShort;
    job?: JobState;
    error?: string;
  };
  if (!res.ok || !data.short) {
    throw new Error(data.error || 'Failed to regenerate social captions.');
  }
  return { short: data.short, job: data.job };
}

export function subscribeToJobEvents(
  jobId: string,
  onUpdate: (state: JobState) => void,
  onError: (errMsg: string) => void
): () => void {
  const source = new EventSource(`/api/jobs/${jobId}/events`);
  let closed = false;

  source.onmessage = (evt) => {
    try {
      const parsed = JSON.parse(evt.data) as JobState;
      onUpdate(parsed);
      if (parsed.status === 'completed' || parsed.status === 'failed' || parsed.status === 'expired') {
        closed = true;
        source.close();
      }
    } catch {
      // Ignore malformed chunk
    }
  };

  source.onerror = async () => {
    if (closed) return;
    source.close();
    // Fallback single status check
    try {
      const res = await fetch(`/api/jobs/${jobId}`);
      if (res.status === 410) {
        const data = (await res.json()) as { job?: JobState; error?: string };
        if (data.job) onUpdate(data.job);
        else onError(data.error || 'Job expired.');
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { job: JobState };
        onUpdate(data.job);
      } else {
        onError('Lost connection to processing stream.');
      }
    } catch {
      onError('Lost connection to backend server.');
    }
  };

  return () => {
    closed = true;
    source.close();
  };
}
