import React from 'react';
import { CheckCircle2, Share2, Sparkles } from 'lucide-react';
import type { GeneratedShort, SocialPlatform } from '../types';
import { SOCIAL_PLATFORMS } from './SocialIcons';

interface ShareEverywhereSectionProps {
  shorts: GeneratedShort[];
  activePlatform: SocialPlatform;
  onSelectPlatform: (platform: SocialPlatform) => void;
}

export const ShareEverywhereSection: React.FC<ShareEverywhereSectionProps> = ({
  shorts,
  activePlatform,
  onSelectPlatform,
}) => {
  if (shorts.length === 0) return null;

  return (
    <section className="glow-card rounded-2xl p-5 sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-violet-200">
            <Share2 className="h-3 w-3 text-violet-400" />
            Social Media Sharing Studio
          </div>
          <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
            Share Your Shorts Everywhere 🚀
          </h2>
          <p className="mt-1 text-xs text-slate-300 sm:text-sm">
            Select a platform to preview AI captions &amp; hashtags underneath every video, share via your device&apos;s native Web Share sheet where supported, or copy &amp; upload your downloaded MP4 manually.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {SOCIAL_PLATFORMS.map((platform) => {
            const active = activePlatform === platform.id;
            const Logo = platform.Logo;
            return (
              <button
                key={platform.id}
                type="button"
                onClick={() => onSelectPlatform(platform.id)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                  active
                    ? 'border-violet-400 bg-gradient-to-r from-violet-600/25 to-blue-600/25 text-white shadow-md shadow-violet-600/20'
                    : `border-white/10 bg-[#08080D] text-slate-300 ${platform.accentClass} hover:text-white`
                }`}
              >
                <Logo className="h-4 w-4 shrink-0" />
                <span>{platform.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-3 text-xs text-slate-400">
        <span className="inline-flex items-center gap-1.5 text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {shorts.length} {shorts.length === 1 ? 'Short' : 'Shorts'} ready with platform-specific captions &amp; hashtags
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-violet-400" />
          Click any platform icon on a video card below to share, copy, edit, or regenerate copy.
        </span>
      </div>
    </section>
  );
};
