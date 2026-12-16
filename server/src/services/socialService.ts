import { Type } from '@google/genai';
import { config } from '../config.js';
import type { SocialCaptionOption, SocialMediaPack } from '../types.js';
import {
  callGroqJsonFallback,
  classifyGeminiError,
  generateWithGeminiFallback,
} from './geminiService.js';

export interface SocialClipInput {
  clipIndex: number;
  title: string;
  hook: string;
  reason: string;
  transcriptText: string;
}

function normalizeHashtag(tag: string): string {
  const cleaned = tag.replace(/[^\p{L}\p{N}_]/gu, '');
  return cleaned ? `#${cleaned}` : '';
}

function normalizeTagList(tags: string[] | undefined, defaults: string[]): string[] {
  const list = (tags ?? [])
    .map((t) => normalizeHashtag(t))
    .filter(Boolean);
  const unique = Array.from(new Set(list));
  return unique.length > 0 ? unique.slice(0, 10) : defaults;
}

function clampTweetText(text: string, hashtags: string[]): string {
  const tagsStr = hashtags.slice(0, 3).join(' ');
  const maxBody = Math.max(80, 275 - tagsStr.length);
  const trimmed = text.trim();
  if (trimmed.length <= maxBody) return trimmed;
  return `${trimmed.slice(0, maxBody - 1).trim()}…`;
}

export function buildFallbackSocialPack(params: {
  title: string;
  hook: string;
  reason: string;
  transcriptText: string;
  languageCode: string;
}): SocialMediaPack {
  const { title, hook, reason, transcriptText, languageCode } = params;
  const isTelugu = languageCode === 'te';
  const baseHook = hook.trim() || title.trim() || 'Watch this unforgettable moment!';
  const snippet = transcriptText.trim().slice(0, 160);

  const defaultHashtags = isTelugu
    ? ['#Telugu', '#TeluguShorts', '#TeluguReels', '#ViralVideo', '#Shorts']
    : ['#Shorts', '#Reels', '#VideoHighlight', '#CreatorContent', '#WatchTillEnd'];

  const igCaption = isTelugu
    ? `${baseHook} 🔥\n\n${snippet || reason}\n\nమీ అభిప్రాయాన్ని కామెంట్‌లో చెప్పండి! 👇`
    : `${baseHook} 🔥\n\n${snippet || reason}\n\nWhat do you think? Drop a comment below! 👇`;

  const emotionalCaption = isTelugu
    ? `కొన్ని క్షణాలు మాటలకంటే ఎక్కువగా మాట్లాడుతాయి. ❤️\n\n${snippet || reason}\n\nఈ వీడియో మీకు నచ్చితే షేర్ చేయండి.`
    : `Some moments hit differently and speak louder than words. ❤️\n\n${snippet || reason}\n\nSave this & share with someone who relates.`;

  const alternatives: SocialCaptionOption[] = [
    {
      id: 'viral_hook',
      label: 'Caption 1 – Viral Hook',
      caption: igCaption,
      hashtags: defaultHashtags,
      cta: isTelugu ? 'మీ స్నేహితులతో షేర్ చేయండి!' : 'Drop your thoughts below!',
      platformSuitability: 'Instagram Reels, YouTube Shorts, X',
    },
    {
      id: 'emotional',
      label: 'Caption 2 – Emotional / Story',
      caption: emotionalCaption,
      hashtags: isTelugu
        ? ['#Telugu', '#Emotional', '#HeartTouching', '#TeluguShorts']
        : ['#StoryTime', '#Emotional', '#Reels', '#Shorts'],
      cta: isTelugu ? 'సేవ్ చేసి షేర్ చేయండి ❤️' : 'Save & share this moment ❤️',
      platformSuitability: 'Instagram, Facebook, WhatsApp',
    },
  ];

  const ytTitle = `${title || baseHook}`.slice(0, 95);
  const ytDescription = `${baseHook}\n\n${reason || snippet}\n\n${defaultHashtags.join(' ')}`;
  const waMsg = `${baseHook} 🎬\n${snippet ? `"${snippet}"\n` : ''}Watch this clip!`;
  const fbCaption = `${baseHook}\n\n${reason || snippet}\n\nShare this with someone who needs to see it!`;
  const tgDesc = `${ytTitle} — ${reason || baseHook}`;
  const xTags = defaultHashtags.slice(0, 3);
  const xText = clampTweetText(`${baseHook} ${reason ? `— ${reason}` : ''}`, xTags);

  return {
    languageCode,
    alternatives,
    instagram: {
      caption: igCaption,
      hashtags: defaultHashtags,
      hook: baseHook,
      cta: isTelugu ? 'మీ స్నేహితులతో షేర్ చేయండి!' : 'Save & share this Reel!',
    },
    youtube: {
      title: ytTitle,
      description: ytDescription,
      hashtags: ['#Shorts', ...(isTelugu ? ['#TeluguShorts', '#Telugu'] : ['#YouTubeShorts']), '#VideoClip'],
      keywords: isTelugu
        ? ['telugu shorts', 'telugu reels', 'video highlights', title.toLowerCase()]
        : ['youtube shorts', 'video clip', 'highlights', title.toLowerCase()],
    },
    whatsapp: {
      message: waMsg,
    },
    facebook: {
      caption: fbCaption,
      hashtags: defaultHashtags.slice(0, 5),
    },
    telegram: {
      description: tgDesc,
    },
    x: {
      text: xText,
      hashtags: xTags,
    },
  };
}

function normalizeSocialPack(
  raw: Partial<SocialMediaPack> | undefined,
  fallback: SocialMediaPack,
  languageCode: string
): SocialMediaPack {
  if (!raw) return fallback;

  const igTags = normalizeTagList(raw.instagram?.hashtags, fallback.instagram.hashtags);
  const ytTags = normalizeTagList(raw.youtube?.hashtags, fallback.youtube.hashtags);
  const fbTags = normalizeTagList(raw.facebook?.hashtags, fallback.facebook.hashtags);
  const xTags = normalizeTagList(raw.x?.hashtags, fallback.x.hashtags).slice(0, 4);

  const rawAlts = (raw.alternatives ?? [])
    .filter((a) => a && a.caption?.trim())
    .map((a, idx) => ({
      id: a.id || `opt_${idx + 1}`,
      label: a.label?.trim() || (idx === 0 ? 'Caption 1 – Viral Hook' : 'Caption 2 – Emotional'),
      caption: a.caption.trim(),
      hashtags: normalizeTagList(a.hashtags, igTags),
      cta: a.cta?.trim() || undefined,
      platformSuitability: a.platformSuitability?.trim() || 'Instagram, YouTube Shorts, Facebook',
    }));

  const alternatives: SocialCaptionOption[] =
    rawAlts.length >= 2 ? rawAlts : fallback.alternatives;

  return {
    languageCode,
    alternatives,
    instagram: {
      caption: raw.instagram?.caption?.trim() || alternatives[0]?.caption || fallback.instagram.caption,
      hashtags: igTags,
      hook: raw.instagram?.hook?.trim() || fallback.instagram.hook,
      cta: raw.instagram?.cta?.trim() || fallback.instagram.cta,
    },
    youtube: {
      title: (raw.youtube?.title?.trim() || fallback.youtube.title).slice(0, 100),
      description: raw.youtube?.description?.trim() || fallback.youtube.description,
      hashtags: ytTags,
      keywords:
        raw.youtube?.keywords?.map((k) => k.trim()).filter(Boolean).slice(0, 8) ||
        fallback.youtube.keywords,
    },
    whatsapp: {
      message: raw.whatsapp?.message?.trim() || fallback.whatsapp.message,
    },
    facebook: {
      caption: raw.facebook?.caption?.trim() || alternatives[1]?.caption || fallback.facebook.caption,
      hashtags: fbTags,
    },
    telegram: {
      description: raw.telegram?.description?.trim() || fallback.telegram.description,
    },
    x: {
      text: clampTweetText(raw.x?.text?.trim() || fallback.x.text, xTags),
      hashtags: xTags,
    },
  };
}

/**
 * Generates >=2 alternative AI captions plus platform-specific copy & relevant hashtags
 * grounded in each Short's actual transcript and content.
 */
export async function generateSocialPacksBatch(params: {
  clips: SocialClipInput[];
  languageCode: string;
  languageName: string;
  variationHint?: string;
}): Promise<Map<number, SocialMediaPack>> {
  const { clips, languageCode, languageName, variationHint } = params;
  const output = new Map<number, SocialMediaPack>();

  for (const clip of clips) {
    output.set(
      clip.clipIndex,
      buildFallbackSocialPack({
        title: clip.title,
        hook: clip.hook,
        reason: clip.reason,
        transcriptText: clip.transcriptText,
        languageCode,
      })
    );
  }

  const hasGemini = Boolean(config.geminiApiKey && !config.geminiApiKey.startsWith('your_'));
  const hasGroq = Boolean(config.groqApiKey && !config.groqApiKey.startsWith('your_'));
  if (clips.length === 0 || (!hasGemini && !hasGroq)) {
    return output;
  }

  const chunkSize = 5;
  for (let i = 0; i < clips.length; i += chunkSize) {
    const batch = clips.slice(i, i + chunkSize);
    const promptPayload = batch.map((c) => ({
      clipIndex: c.clipIndex,
      title: c.title,
      hook: c.hook,
      reason: c.reason,
      transcript: c.transcriptText.slice(0, 750),
    }));

    const languageInstruction =
      languageCode === 'te'
        ? 'Write captions primarily in natural Telugu script (with relatable Telugu-English phrasing only where appropriate) and include relevant Telugu & English hashtags.'
        : `Write all social media copy in ${languageName} (${languageCode}).`;

    const prompt = `You are a short-form content strategist.
Generate platform-specific social media captions, titles, descriptions, and relevant topic hashtags based ONLY on the actual video clip content below. Never claim hashtags are live "trending" data.
${languageInstruction}
${variationHint ? `Style/Variation note: ${variationHint}` : ''}

Requirements per clip:
- alternatives: AT LEAST 2 distinct caption options:
  1) "Caption 1 – Viral Hook" (punchy curiosity/hook style + CTA + platformSuitability)
  2) "Caption 2 – Emotional" (relatable, emotional/storytelling tone + CTA + platformSuitability)
- instagram: engaging Reel caption with short hook, CTA, tasteful emojis, and 5-7 relevant hashtags.
- youtube: SEO-friendly title (<=90 chars), informative description, 4-6 hashtags (include #Shorts), and 5 search keywords.
- whatsapp: short, conversational sharing message.
- facebook: engaging post description + 4-5 hashtags.
- telegram: concise video description.
- x: crisp post text (<=220 chars so text + hashtags stay under 280 chars) + 2-3 hashtags.

Clips:
${JSON.stringify(promptPayload)}`;

    try {
      let rawJson: string;
      if (hasGemini) {
        try {
          rawJson = await generateWithGeminiFallback({
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  clips: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        clipIndex: { type: Type.INTEGER },
                        alternatives: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              id: { type: Type.STRING },
                              label: { type: Type.STRING },
                              caption: { type: Type.STRING },
                              hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
                              cta: { type: Type.STRING },
                              platformSuitability: { type: Type.STRING },
                            },
                            required: ['id', 'label', 'caption', 'hashtags', 'platformSuitability'],
                          },
                        },
                        instagram: {
                          type: Type.OBJECT,
                          properties: {
                            caption: { type: Type.STRING },
                            hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
                            hook: { type: Type.STRING },
                            cta: { type: Type.STRING },
                          },
                          required: ['caption', 'hashtags', 'hook', 'cta'],
                        },
                        youtube: {
                          type: Type.OBJECT,
                          properties: {
                            title: { type: Type.STRING },
                            description: { type: Type.STRING },
                            hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
                            keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                          },
                          required: ['title', 'description', 'hashtags', 'keywords'],
                        },
                        whatsapp: {
                          type: Type.OBJECT,
                          properties: {
                            message: { type: Type.STRING },
                          },
                          required: ['message'],
                        },
                        facebook: {
                          type: Type.OBJECT,
                          properties: {
                            caption: { type: Type.STRING },
                            hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
                          },
                          required: ['caption', 'hashtags'],
                        },
                        telegram: {
                          type: Type.OBJECT,
                          properties: {
                            description: { type: Type.STRING },
                          },
                          required: ['description'],
                        },
                        x: {
                          type: Type.OBJECT,
                          properties: {
                            text: { type: Type.STRING },
                            hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
                          },
                          required: ['text', 'hashtags'],
                        },
                      },
                      required: [
                        'clipIndex',
                        'alternatives',
                        'instagram',
                        'youtube',
                        'whatsapp',
                        'facebook',
                        'telegram',
                        'x',
                      ],
                    },
                  },
                },
                required: ['clips'],
              },
            },
          });
        } catch (geminiErr) {
          const info = classifyGeminiError(geminiErr);
          if (info.transient && hasGroq) {
            rawJson = await callGroqJsonFallback(
              `${prompt}\nReturn JSON matching schema with clips[].alternatives (2 items), instagram, youtube, whatsapp, facebook, telegram, x.`
            );
          } else {
            throw geminiErr;
          }
        }
      } else {
        rawJson = await callGroqJsonFallback(
          `${prompt}\nReturn JSON matching schema with clips[].alternatives (2 items), instagram, youtube, whatsapp, facebook, telegram, x.`
        );
      }

      const parsed = JSON.parse(rawJson || '{}') as {
        clips?: Array<Partial<SocialMediaPack> & { clipIndex: number }>;
      };

      for (const item of parsed.clips ?? []) {
        const fb = output.get(item.clipIndex);
        if (fb) {
          output.set(item.clipIndex, normalizeSocialPack(item, fb, languageCode));
        }
      }
    } catch {
      // Keep deterministic content-based fallback for this chunk
    }
  }

  return output;
}

export async function regenerateSocialPackForShort(params: {
  clip: SocialClipInput;
  languageCode: string;
  languageName: string;
}): Promise<SocialMediaPack> {
  const map = await generateSocialPacksBatch({
    clips: [params.clip],
    languageCode: params.languageCode,
    languageName: params.languageName,
    variationHint: `Create a fresh, engaging alternative angle (seed ${Date.now() % 1000}).`,
  });
  return (
    map.get(params.clip.clipIndex) ??
    buildFallbackSocialPack({
      title: params.clip.title,
      hook: params.clip.hook,
      reason: params.clip.reason,
      transcriptText: params.clip.transcriptText,
      languageCode: params.languageCode,
    })
  );
}
