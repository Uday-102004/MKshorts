import type { CSSProperties } from 'react';
import type {
  CaptionAnimSpeed,
  CaptionFontWeight,
  CaptionStyle,
  FrameAspectRatio,
} from './types';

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

export const OUTPUT_ASPECT_OPTIONS: Array<{
  value: FrameAspectRatio;
  label: string;
  platformHint: string;
}> = [
  { value: '9:16', label: '9:16', platformHint: 'Full-screen Reels / Shorts' },
  { value: '1:1', label: '1:1', platformHint: 'Square video inside 9:16 Reel' },
  { value: '4:5', label: '4:5', platformHint: 'Portrait video inside 9:16 Reel' },
  { value: '16:9', label: '16:9', platformHint: 'Widescreen inside 9:16 Reel' },
  { value: '4:3', label: '4:3', platformHint: 'Classic frame inside 9:16 Reel' },
];

export const CAPTION_STYLES: Array<{
  value: CaptionStyle;
  label: string;
  desc: string;
}> = [
  {
    value: 'karaoke',
    label: 'Karaoke Highlight',
    desc: 'Scrolling progressive word-by-word highlight',
  },
  {
    value: 'viral',
    label: 'Viral Shorts',
    desc: 'Word highlight + expressive emojis',
  },
  {
    value: 'word_pop',
    label: 'Word-by-Word Pop',
    desc: 'Rapid single-word pop animation',
  },
  {
    value: 'bold',
    label: 'Bold Impact',
    desc: 'High-impact uppercase captions',
  },
  {
    value: 'neon',
    label: 'Neon Glow',
    desc: 'Glowing neon border highlight',
  },
  {
    value: 'clean',
    label: 'Clean Subtitle',
    desc: 'Crisp dark pill subtitle bar',
  },
  {
    value: 'typewriter',
    label: 'Cinema Subtitle',
    desc: 'Crisp drop-shadow subtitle',
  },
  {
    value: 'minimal',
    label: 'Minimal',
    desc: 'Subtle clean lower-third text',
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

export const CAPTION_BG_PRESETS: Array<{ name: string; hex: string }> = [
  { name: 'Midnight', hex: '#11121D' },
  { name: 'Pure Black', hex: '#000000' },
  { name: 'Deep Violet', hex: '#2E1065' },
  { name: 'Slate Blue', hex: '#0F172A' },
];

export const CAPTION_FONT_OPTIONS: string[] = [
  'Segoe UI',
  'Arial',
  'DejaVu Sans',
  'Nirmala UI',
  'Georgia',
  'Impact',
];

export const CAPTION_FONT_WEIGHTS: Array<{ value: CaptionFontWeight; label: string }> = [
  { value: 'normal', label: 'Regular' },
  { value: 'bold', label: 'Bold' },
  { value: 'black', label: 'Extra Bold' },
];

export const CAPTION_ANIM_SPEEDS: Array<{ value: CaptionAnimSpeed; label: string }> = [
  { value: 'slow', label: 'Smooth' },
  { value: 'normal', label: 'Balanced' },
  { value: 'fast', label: 'Snappy' },
];

export const CAPTION_POSITION_PRESETS: Array<{ label: string; yPercent: number }> = [
  { label: 'Top', yPercent: 16 },
  { label: 'Upper', yPercent: 32 },
  { label: 'Center', yPercent: 50 },
  { label: 'Lower', yPercent: 72 },
  { label: 'Bottom', yPercent: 84 },
];

export const VIDEO_BG_COLOR_PRESETS: Array<{ name: string; hex: string }> = [
  { name: 'Pure Black', hex: '#000000' },
  { name: 'Midnight Dark', hex: '#08080D' },
  { name: 'Charcoal', hex: '#18181B' },
  { name: 'Royal Purple', hex: '#2E1065' },
  { name: 'Deep Navy', hex: '#0F172A' },
  { name: 'Crimson Dark', hex: '#450A0A' },
  { name: 'Forest Green', hex: '#064E3B' },
  { name: 'Crisp White', hex: '#FFFFFF' },
];

export function getCaptionPreviewStyle(
  style: CaptionStyle,
  color: string,
  bgColor = '#11121D',
  fontWeight: CaptionFontWeight = 'bold',
  fontFamily = 'Segoe UI'
): { className: string; inlineStyle: CSSProperties } {
  const safeColor = color || '#FFE600';
  const weightNum = fontWeight === 'normal' ? 500 : fontWeight === 'black' ? 900 : 700;

  switch (style) {
    case 'karaoke':
    case 'viral':
      return {
        className: 'drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]',
        inlineStyle: {
          color: safeColor === '#FFFFFF' ? '#FFE600' : safeColor,
          fontWeight: weightNum,
          fontFamily,
        },
      };
    case 'word_pop':
    case 'bold':
      return {
        className: 'uppercase tracking-wide drop-shadow-[0_2px_5px_rgba(0,0,0,0.95)]',
        inlineStyle: {
          color: safeColor,
          fontWeight: 900,
          fontFamily,
        },
      };
    case 'neon':
      return {
        className: 'uppercase tracking-wide text-white',
        inlineStyle: {
          fontWeight: weightNum,
          fontFamily,
          textShadow: `0 0 8px ${safeColor}, 0 0 16px ${safeColor}`,
        },
      };
    case 'clean':
      return {
        className: 'rounded px-2.5 py-0.5',
        inlineStyle: {
          color: safeColor,
          backgroundColor: `${bgColor}D9`,
          fontWeight: weightNum,
          fontFamily,
        },
      };
    case 'typewriter':
      return {
        className: 'tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]',
        inlineStyle: {
          color: safeColor,
          fontWeight: weightNum,
          fontFamily,
        },
      };
    case 'minimal':
    default:
      return {
        className: 'drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]',
        inlineStyle: {
          color: safeColor,
          fontWeight: weightNum,
          fontFamily,
        },
      };
  }
}
