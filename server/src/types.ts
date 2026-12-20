export type VideoQuality = 'max' | '4k' | '1080p' | '720p';

export type FrameAspectRatio = '9:16' | '4:5' | '1:1' | '4:3' | '16:9';

export type FramingMode = 'smart_center' | 'face_focus' | 'conversation' | 'manual';

export type SocialPlatform = 'instagram' | 'youtube' | 'whatsapp' | 'facebook' | 'telegram' | 'x';

export type CaptionFontWeight = 'normal' | 'bold' | 'black';

export type CaptionAnimSpeed = 'slow' | 'normal' | 'fast';

export interface ViralScoreBreakdown {
  hookStrength: number;
  emotionalIntensity: number;
  entertainmentValue: number;
  dialogueQuality: number;
  visualInterest: number;
  unexpectedMoments: number;
  shareability: number;
  contextCompleteness: number;
  retentionPotential: number;
}

export interface ThumbnailOption {
  index: 1 | 2 | 3;
  styleName: string;
  label: string;
  timestamp: number;
  url: string;
  downloadUrl: string;
}

export interface SocialCaptionOption {
  id: string;
  label: string;
  caption: string;
  hashtags: string[];
  cta?: string;
  platformSuitability: string;
}

export interface SocialMediaPack {
  languageCode: string;
  alternatives: SocialCaptionOption[];
  instagram: {
    caption: string;
    hashtags: string[];
    hook: string;
    cta: string;
  };
  youtube: {
    title: string;
    description: string;
    hashtags: string[];
    keywords: string[];
  };
  whatsapp: {
    message: string;
  };
  facebook: {
    caption: string;
    hashtags: string[];
  };
  telegram: {
    description: string;
  };
  x: {
    text: string;
    hashtags: string[];
  };
}

export interface FocalKeyframe {
  time: number;
  focalX: number;
  focalY: number;
  peopleCount?: number;
}

export type CaptionStyle =
  | 'karaoke'
  | 'viral'
  | 'word_pop'
  | 'bold'
  | 'neon'
  | 'clean'
  | 'typewriter'
  | 'minimal'
  | 'karaoke_box'
  | 'outlined'
  | 'none';

export type InputMethod = 'upload';

export interface LanguageOption {
  code: string;
  name: string;
}

export const SPOKEN_LANGUAGES: LanguageOption[] = [
  { code: 'auto', name: 'Auto Detect' },
  { code: 'en', name: 'English' },
  { code: 'te', name: 'Telugu' },
  { code: 'hi', name: 'Hindi' },
  { code: 'ta', name: 'Tamil' },
  { code: 'kn', name: 'Kannada' },
  { code: 'ml', name: 'Malayalam' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'ar', name: 'Arabic' },
  { code: 'zh', name: 'Chinese' },
];

export const CAPTION_LANGUAGES: LanguageOption[] = [
  { code: 'original', name: 'Original Spoken Language' },
  ...SPOKEN_LANGUAGES.filter((l) => l.code !== 'auto'),
];

export const SHORTS_COUNTS = [1, 3, 5, 10, 15, 20] as const;

export type JobStage =
  | 'queued'
  | 'acquiring'
  | 'probing'
  | 'extracting_audio'
  | 'transcribing'
  | 'scene_detecting'
  | 'analyzing'
  | 'tracking'
  | 'translating'
  | 'reframing'
  | 'rendering'
  | 'compiling'
  | 'thumbnails'
  | 'completed'
  | 'failed'
  | 'expired';

export interface TranscriptWord {
  word: string;
  start: number;
  end: number;
}

export interface TranscriptSegment {
  id: number;
  start: number;
  end: number;
  text: string;
  words?: TranscriptWord[];
}

export interface TranscriptionResult {
  detectedLanguageCode: string;
  detectedLanguageName: string;
  text: string;
  segments: TranscriptSegment[];
  provider: 'groq-whisper' | 'local-whisper' | 'gemini-audio';
  hasWordTimestamps: boolean;
}

export interface HighlightCandidate {
  index: number;
  title: string;
  hook: string;
  reason: string;
  category?: string;
  viralScore: number;
  scoreBreakdown?: ViralScoreBreakdown;
  start: number;
  end: number;
  focalX?: number;
}

export interface CompilationMoment {
  start: number;
  end: number;
  reason: string;
}

export interface CaptionCue {
  start: number;
  end: number;
  text: string;
  emoji?: string;
  words?: TranscriptWord[];
}

export interface VideoProbeInfo {
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  audioCodec?: string;
  sampleRate?: number;
  videoCodec?: string;
  bitrate?: number;
}

export interface GeneratedShort {
  id: string;
  index: number;
  clipType: 'short' | 'compilation';
  isBonusCompilation?: boolean;
  compilationSegments?: CompilationMoment[];
  compilationNote?: string;
  title: string;
  hook: string;
  reason: string;
  category?: string;
  viralScore: number;
  scoreBreakdown?: ViralScoreBreakdown;
  startTime: number;
  endTime: number;
  duration: number;
  width: number;
  height: number;
  resolutionLabel: string;
  sourceResolution: string;
  frameAspect: FrameAspectRatio;
  outputAspect: FrameAspectRatio;
  framingMode: FramingMode;
  focalX: number;
  focalY: number;
  peopleDetected?: number;
  framingSummary?: string;
  hasCaptions: boolean;
  wordSyncAccurate: boolean;
  spokenLanguage: string;
  captionLanguage: string;
  captionStyle: CaptionStyle;
  captionColor: string;
  captionBgColor: string;
  videoBgColor: string;
  captionFontFamily: string;
  captionFontSize: number;
  captionFontWeight: CaptionFontWeight;
  captionAnimSpeed: CaptionAnimSpeed;
  captionWordsPerLine: number;
  captionYPercent: number;
  fileSizeBytes: number;
  previewUrl: string;
  downloadUrl: string;
  transcriptSnippet: string;
  thumbnails: ThumbnailOption[];
  selectedThumbnailIndex: 1 | 2 | 3;
  thumbnailsAllUrl?: string;
  social: SocialMediaPack;
}

export interface GenerateJobRequest {
  inputMethod?: InputMethod;
  uploadId: string;
  quality: VideoQuality;
  frameAspect: FrameAspectRatio;
  videoBgColor: string;
  framingMode: FramingMode;
  manualFocalX?: number;
  manualFocalY?: number;
  minClipDuration: number;
  maxClipDuration: number;
  spokenLanguage: string;
  captionLanguage: string;
  shortsCount: number;
  captionStyle: CaptionStyle;
  captionColor: string;
  captionBgColor: string;
  captionFontFamily: string;
  captionFontSize: number;
  captionFontWeight: CaptionFontWeight;
  captionAnimSpeed: CaptionAnimSpeed;
  captionWordsPerLine: number;
  captionYPercent: number;
}

export interface JobState {
  id: string;
  status: 'processing' | 'completed' | 'failed' | 'expired';
  stage: JobStage;
  stageLabel: string;
  progress: number;
  message: string;
  detail?: string;
  detectedLanguage?: string;
  sceneCount?: number;
  availabilityNotice?: string;
  compilationNotice?: string;
  sourceInfo?: {
    title?: string;
    duration: number;
    width: number;
    height: number;
  };
  shorts: GeneratedShort[];
  compilationShort?: GeneratedShort;
  completedShortsCount: number;
  totalShortsCount: number;
  downloadAllUrl?: string;
  error?: string;
  createdAt: number;
  expiresAt: number;
}
