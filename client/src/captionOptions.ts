import type { CSSProperties } from 'react';
import type { CaptionStyle, FrameAspectRatio } from './types';

export const FRAME_ASPECT_OPTIONS: Array<{
  value: FrameAspectRatio;
  label: string;
  desc: string;
  boxClass: string;
}> = [
  {
    value: '9:16',
    label: '9:16 Full',
    desc: 'Full-screen vertical',
    boxClass: 'h-8 w-[18px]',
  },
  {
    value: '4:5',
    label: '4:5 Portrait',
    desc: 'Balanced vertical centerpiece',
    boxClass: 'h-7 w-[22px]',
  },
  {
    value: '1:1',
    label: '1:1 Square',
    desc: 'Square frame in 9:16',
    boxClass: 'h-6 w-6',
  },
  {
    value: '4:3',
    label: '4:3 Classic',
    desc: 'Classic frame in 9:16',
    boxClass: 'h-[19px] w-[26px]',
  },
  {
    value: '16:9',
    label: '16:9 Wide',
    desc: 'Widescreen inside 9:16',
    boxClass: 'h-[15px] w-7',
  },
];

export const CAPTION_STYLES: Array<{
  value: CaptionStyle;
  label: string;
  desc: string;
}> = [
  {
    value: 'viral',
    label: 'Viral Shorts Style',
    desc: 'Word-by-word highlight + emojis',
  },
  {
    value: 'karaoke_box',
    label: 'Highlight Box',
    desc: 'Word highlight on dark pill bar',
  },
  {
    value: 'bold',
    label: 'Bold Impact',
    desc: 'High-impact uppercase captions',
  },
  {
    value: 'neon',
    label: 'Neon Glow',
    desc: 'Glowing colored border effect',
  },
  {
    value: 'outlined',
    label: 'Comic Outline',
    desc: 'Thick heavy stroke + pop',
  },
  {
    value: 'clean',
    label: 'Clean Pill',
    desc: 'Crisp dark subtitle bar',
  },
  {
    value: 'typewriter',
    label: 'Cinema Subtitle',
    desc: 'Crisp drop-shadow subtitle',
  },
  {
    value: 'minimal',
    label: 'Minimal',
    desc: 'Subtle clean caption text',
  },
  {
    value: 'none',
    label: 'No Captions',
    desc: 'Clean video without captions',
  },
];

export const CAPTION_COLOR_PRESETS: Array<{ name: string; hex: string }> = [
  { name: 'Viral Yellow', hex: '#FFE600' },
  { name: 'Pure White', hex: '#FFFFFF' },
  { name: 'Electric Cyan', hex: '#00F0FF' },
  { name: 'Neon Violet', hex: '#C084FC' },
  { name: 'Emerald Mint', hex: '#34D399' },
  { name: 'Hot Pink', hex: '#FF4DA6' },
  { name: 'Coral Orange', hex: '#FF6B35' },
];

export const CAPTION_POSITION_PRESETS: Array<{ label: string; yPercent: number }> = [
  { label: 'Top', yPercent: 16 },
  { label: 'Upper', yPercent: 32 },
  { label: 'Center', yPercent: 50 },
  { label: 'Lower', yPercent: 72 },
  { label: 'Bottom', yPercent: 84 },
];

export function getCaptionPreviewStyle(
  style: CaptionStyle,
  color: string
): { className: string; inlineStyle: CSSProperties } {
  const safeColor = color || '#FFE600';
  switch (style) {
    case 'viral':
      return {
        className: 'font-extrabold drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]',
        inlineStyle: { color: safeColor === '#FFFFFF' ? '#FFE600' : safeColor },
      };
    case 'karaoke_box':
      return {
        className: 'rounded-md bg-black/85 px-2.5 py-0.5 font-bold shadow',
        inlineStyle: { color: safeColor },
      };
    case 'bold':
      return {
        className: 'font-black uppercase tracking-wide drop-shadow-[0_2px_5px_rgba(0,0,0,0.95)]',
        inlineStyle: { color: safeColor },
      };
    case 'neon':
      return {
        className: 'font-extrabold uppercase tracking-wide text-white',
        inlineStyle: {
          textShadow: `0 0 8px ${safeColor}, 0 0 16px ${safeColor}`,
        },
      };
    case 'outlined':
      return {
        className: 'font-black uppercase tracking-wide',
        inlineStyle: {
          color: safeColor,
          WebkitTextStroke: '1px #000000',
          textShadow: '0 2px 4px rgba(0,0,0,0.95)',
        },
      };
    case 'clean':
      return {
        className: 'rounded bg-black/80 px-2 py-0.5 font-semibold',
        inlineStyle: { color: safeColor },
      };
    case 'typewriter':
      return {
        className: 'font-semibold tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]',
        inlineStyle: { color: safeColor },
      };
    case 'minimal':
    default:
      return {
        className: 'font-normal drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]',
        inlineStyle: { color: safeColor },
      };
  }
}
