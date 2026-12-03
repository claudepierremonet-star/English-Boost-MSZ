export interface LiveTranslateLanguageOption {
  code: string;
  labelFr: string;
  nativeName: string;
  flag: string;
  regionHint: string;
}

export interface LiveTranslateFeaturedPair {
  id: 'fr-zh' | 'zh-fr' | 'fr-en' | 'en-fr';
  sourceCode: string;
  targetCode: string;
  shortLabel: string;
  titleFr: string;
  hintFr: string;
  group: 'fr-zh' | 'fr-en';
}

export const LIVE_TRANSLATE_LANGUAGES: LiveTranslateLanguageOption[] = [
  {
    code: 'zh',
    labelFr: 'Chinois (Mandarin)',
    nativeName: '中文',
    flag: '🇨🇳',
    regionHint: 'Mandarin oral standard'
  },
  {
    code: 'en',
    labelFr: 'Anglais',
    nativeName: 'English',
    flag: '🇬🇧',
    regionHint: 'International / Oxford'
  },
  {
    code: 'fr',
    labelFr: 'Français',
    nativeName: 'Français',
    flag: '🇫🇷',
    regionHint: 'France / Francophonie'
  },
  {
    code: 'es',
    labelFr: 'Espagnol',
    nativeName: 'Español',
    flag: '🇪🇸',
    regionHint: 'Espagne & Amérique latine'
  },
  {
    code: 'de',
    labelFr: 'Allemand',
    nativeName: 'Deutsch',
    flag: '🇩🇪',
    regionHint: 'Allemagne / Autriche / Suisse'
  },
  {
    code: 'it',
    labelFr: 'Italien',
    nativeName: 'Italiano',
    flag: '🇮🇹',
    regionHint: 'Italie'
  },
  {
    code: 'pt',
    labelFr: 'Portugais',
    nativeName: 'Português',
    flag: '🇵🇹',
    regionHint: 'Portugal & Brésil'
  },
  {
    code: 'ja',
    labelFr: 'Japonais',
    nativeName: '日本語',
    flag: '🇯🇵',
    regionHint: 'Japon'
  },
  {
    code: 'ko',
    labelFr: 'Coréen',
    nativeName: '한국어',
    flag: '🇰🇷',
    regionHint: 'Corée du Sud'
  },
  {
    code: 'ar',
    labelFr: 'Arabe',
    nativeName: 'العربية',
    flag: '🇸🇦',
    regionHint: 'Monde arabe'
  },
  {
    code: 'nl',
    labelFr: 'Néerlandais',
    nativeName: 'Nederlands',
    flag: '🇳🇱',
    regionHint: 'Pays-Bas & Belgique'
  },
  {
    code: 'pl',
    labelFr: 'Polonais',
    nativeName: 'Polski',
    flag: '🇵🇱',
    regionHint: 'Pologne'
  },
  {
    code: 'tr',
    labelFr: 'Turc',
    nativeName: 'Türkçe',
    flag: '🇹🇷',
    regionHint: 'Turquie'
  },
  {
    code: 'hi',
    labelFr: 'Hindi',
    nativeName: 'हिन्दी',
    flag: '🇮🇳',
    regionHint: 'Inde'
  },
  {
    code: 'sv',
    labelFr: 'Suédois',
    nativeName: 'Svenska',
    flag: '🇸🇪',
    regionHint: 'Suède'
  },
  {
    code: 'ru',
    labelFr: 'Russe',
    nativeName: 'Русский',
    flag: '🇷🇺',
    regionHint: 'Russe standard'
  }
];

export const LIVE_TRANSLATE_FEATURED_PAIRS: LiveTranslateFeaturedPair[] = [
  {
    id: 'fr-zh',
    sourceCode: 'fr',
    targetCode: 'zh',
    shortLabel: '🇫🇷 → 🇨🇳',
    titleFr: 'Français → Chinois',
    hintFr: 'Parlez en français · Réponse orale fluide en mandarin (中文)',
    group: 'fr-zh'
  },
  {
    id: 'zh-fr',
    sourceCode: 'zh',
    targetCode: 'fr',
    shortLabel: '🇨🇳 → 🇫🇷',
    titleFr: 'Chinois → Français',
    hintFr: 'Parlez en mandarin (中文) · Interprétation orale naturelle en français',
    group: 'fr-zh'
  },
  {
    id: 'fr-en',
    sourceCode: 'fr',
    targetCode: 'en',
    shortLabel: '🇫🇷 → 🇬🇧',
    titleFr: 'Français → Anglais',
    hintFr: 'Parlez en français · Interprétation orale claire en anglais',
    group: 'fr-en'
  },
  {
    id: 'en-fr',
    sourceCode: 'en',
    targetCode: 'fr',
    shortLabel: '🇬🇧 → 🇫🇷',
    titleFr: 'Anglais → Français',
    hintFr: 'Parlez en anglais · Traduction vocale instantanée en français',
    group: 'fr-en'
  }
];

export const DEFAULT_TARGET_LANGUAGE_CODE = 'en';

export function normalizeTargetLanguageCode(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_TARGET_LANGUAGE_CODE;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(trimmed)) {
    return DEFAULT_TARGET_LANGUAGE_CODE;
  }
  const primary = trimmed.split('-')[0].toLowerCase();
  const matched = LIVE_TRANSLATE_LANGUAGES.find(
    (item) => item.code.toLowerCase() === trimmed.toLowerCase() || item.code.toLowerCase() === primary
  );
  return matched ? matched.code : trimmed;
}

export function getLiveTranslateLanguageMeta(code: string): LiveTranslateLanguageOption {
  const normalized = normalizeTargetLanguageCode(code);
  return (
    LIVE_TRANSLATE_LANGUAGES.find((item) => item.code === normalized) ?? {
      code: normalized,
      labelFr: normalized.toUpperCase(),
      nativeName: normalized.toUpperCase(),
      flag: '🌐',
      regionHint: 'Langue cible'
    }
  );
}

export function reverseTranslationPair(
  currentSource: string,
  currentTarget: string
): { nextSource: string; nextTarget: string } {
  const src = normalizeTargetLanguageCode(currentSource);
  const tgt = normalizeTargetLanguageCode(currentTarget);
  if (src === tgt) {
    return { nextSource: tgt, nextTarget: tgt === 'fr' ? 'en' : 'fr' };
  }
  return { nextSource: tgt, nextTarget: src };
}
