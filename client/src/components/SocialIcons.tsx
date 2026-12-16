import React from 'react';
import type { SocialPlatform } from '../types';

export const InstagramLogo: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="ig-grad" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#F58529" />
        <stop offset="35%" stopColor="#DD2A7B" />
        <stop offset="70%" stopColor="#8134AF" />
        <stop offset="100%" stopColor="#515BD4" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="20" height="20" rx="5.5" fill="url(#ig-grad)" />
    <circle cx="12" cy="12" r="4.2" stroke="#FFFFFF" strokeWidth="1.9" />
    <circle cx="17.3" cy="6.7" r="1.2" fill="#FFFFFF" />
  </svg>
);

export const YouTubeLogo: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#FF0000"
      d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z"
    />
    <path fill="#FFFFFF" d="M9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);

export const WhatsAppLogo: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="11" fill="#25D366" />
    <path
      fill="#FFFFFF"
      d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35z"
    />
  </svg>
);

export const FacebookLogo: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="11" fill="#1877F2" />
    <path
      fill="#FFFFFF"
      d="M15.12 12.75l.47-3.07h-2.94V7.69c0-.84.41-1.66 1.73-1.66h1.34V3.42s-1.22-.21-2.38-.21c-2.43 0-4.01 1.47-4.01 4.13v2.34H6.64v3.07h2.69V20.5a10.9 10.9 0 0 0 3.32 0v-7.75h2.47z"
    />
  </svg>
);

export const TelegramLogo: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="11" fill="#26A5E4" />
    <path
      fill="#FFFFFF"
      d="M16.95 7.45L6.25 11.58c-.73.29-.72.7-.13.88l2.75.86 6.36-4.01c.3-.19.58-.09.35.11l-5.15 4.65-.19 2.86c.28 0 .4-.13.56-.28l1.35-1.31 2.81 2.08c.52.29.89.14 1.02-.48l1.84-8.68c.19-.76-.29-1.1-.82-.77z"
    />
  </svg>
);

export const XLogo: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#0F1419" stroke="#334155" strokeWidth="1" />
    <path
      fill="#FFFFFF"
      d="M16.99 5.5h2.36l-5.15 5.89 6.06 7.11h-4.74l-3.71-4.85-4.25 4.85H5.2l5.51-6.3L4.9 5.5h4.86l3.35 4.43 3.88-4.43zm-.83 11.67h1.31L8.92 6.76H7.52l8.64 10.41z"
    />
  </svg>
);

export interface SocialPlatformMeta {
  id: SocialPlatform;
  name: string;
  actionLabel: string;
  accentClass: string;
  Logo: React.FC<{ className?: string }>;
}

export const SOCIAL_PLATFORMS: SocialPlatformMeta[] = [
  {
    id: 'instagram',
    name: 'Instagram',
    actionLabel: 'Share Reel',
    accentClass: 'hover:border-pink-500/60 hover:bg-pink-500/10',
    Logo: InstagramLogo,
  },
  {
    id: 'youtube',
    name: 'YouTube',
    actionLabel: 'Share Short',
    accentClass: 'hover:border-red-500/60 hover:bg-red-500/10',
    Logo: YouTubeLogo,
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    actionLabel: 'Share Video',
    accentClass: 'hover:border-emerald-500/60 hover:bg-emerald-500/10',
    Logo: WhatsAppLogo,
  },
  {
    id: 'facebook',
    name: 'Facebook',
    actionLabel: 'Share Video',
    accentClass: 'hover:border-blue-500/60 hover:bg-blue-500/10',
    Logo: FacebookLogo,
  },
  {
    id: 'telegram',
    name: 'Telegram',
    actionLabel: 'Share Video',
    accentClass: 'hover:border-sky-500/60 hover:bg-sky-500/10',
    Logo: TelegramLogo,
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    actionLabel: 'Share Video',
    accentClass: 'hover:border-slate-400/60 hover:bg-white/10',
    Logo: XLogo,
  },
];

export async function copyTextWithFallback(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  } catch {
    return false;
  }
}

export async function triggerNativeVideoShare(params: {
  downloadUrl: string;
  fileName: string;
  title: string;
  text: string;
}): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported';
  }

  try {
    const res = await fetch(params.downloadUrl);
    if (!res.ok) return 'unsupported';
    const blob = await res.blob();
    const file = new File([blob], params.fileName, { type: 'video/mp4' });

    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      await navigator.share({
        title: params.title,
        text: params.text,
        files: [file],
      });
      return 'shared';
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }

  return 'unsupported';
}
