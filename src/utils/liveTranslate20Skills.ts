import {
  getLiveTranslateLanguageMeta,
  normalizeTargetLanguageCode
} from '../data/liveTranslateLanguages';
import type { SkillAdminItem } from '../services/skillsService';
import { TWENTY_MASTER_SKILLS_META, type MasterSkillDescriptor } from './games20SkillsEngine';

export interface LiveTranslatePhrasePrompt {
  id: string;
  pairId: 'fr-zh' | 'zh-fr' | 'fr-en' | 'en-fr';
  situation: string;
  sourceText: string;
  speechLangTag: string;
  phoneticHint: string;
  targetHint: string;
}

export const LIVE_TRANSLATE_PHRASE_PROMPTS: LiveTranslatePhrasePrompt[] = [
  // FR -> ZH
  {
    id: 'fr-zh-welcome',
    pairId: 'fr-zh',
    situation: 'Accueil & Politesse',
    sourceText: 'Bonjour, ravi de faire votre connaissance. Pouvons-nous parler lentement ?',
    speechLangTag: 'fr-FR',
    phoneticHint: 'Nǐ hǎo, hěn gāoxìng rènshi nǐ. Wǒmen kěyǐ shuō màn yīdiǎn ma?',
    targetHint: '你好，很高兴认识你。我们可以说慢一点吗？'
  },
  {
    id: 'fr-zh-meeting',
    pairId: 'fr-zh',
    situation: 'Réunion Pro',
    sourceText: 'Quel est le point principal de notre projet aujourd’hui ?',
    speechLangTag: 'fr-FR',
    phoneticHint: 'Wǒmen jīntiān xiàngmù de zhòngdiǎn shì shénme?',
    targetHint: '我们今天项目的重点是什么？'
  },
  {
    id: 'fr-zh-travel',
    pairId: 'fr-zh',
    situation: 'Déplacement',
    sourceText: 'Excusez-moi, pourriez-vous m’indiquer la station de métro la plus proche ?',
    speechLangTag: 'fr-FR',
    phoneticHint: 'Qǐngwèn, zuìjìn de dìtiězhàn zài nǎlǐ?',
    targetHint: '请问，最近的地铁站在哪里？'
  },
  // ZH -> FR
  {
    id: 'zh-fr-welcome',
    pairId: 'zh-fr',
    situation: 'Accueil Mandarin',
    sourceText: '你好，请问你今天有空一起讨论合作吗？',
    speechLangTag: 'zh-CN',
    phoneticHint: 'Nǐ hǎo, qǐngwèn nǐ jīntiān yǒu kòng yīqǐ tǎolùn hézuò ma?',
    targetHint: 'Bonjour, avez-vous un moment aujourd’hui pour discuter de notre collaboration ?'
  },
  {
    id: 'zh-fr-clarify',
    pairId: 'zh-fr',
    situation: 'Clarification Orale',
    sourceText: '不好意思，请再说一遍，我想确认一下细节。',
    speechLangTag: 'zh-CN',
    phoneticHint: 'Bù hǎoyìsi, qǐng zài shuō yībiàn, wǒ xiǎng quèrèn yīxià xìjié.',
    targetHint: 'Excusez-moi, pourriez-vous répéter afin que je vérifie les détails ?'
  },
  {
    id: 'zh-fr-schedule',
    pairId: 'zh-fr',
    situation: 'Agenda & Accord',
    sourceText: '没问题，我们明天上午九点准时开始。',
    speechLangTag: 'zh-CN',
    phoneticHint: 'Méi wèntí, wǒmen míngtiān shàngwǔ jiǔ diǎn zhǔnshí kāishǐ.',
    targetHint: 'Pas de problème, nous commençons demain matin à neuf heures précises.'
  },
  // FR -> EN
  {
    id: 'fr-en-brief',
    pairId: 'fr-en',
    situation: 'Synthèse Exécutive',
    sourceText: 'Nous souhaitons clarifier les priorités stratégiques de cette semaine.',
    speechLangTag: 'fr-FR',
    phoneticHint: '/wiː wʊd laɪk tuː ˈklær.ɪ.faɪ ðɪs wiːks strəˈtiː.dʒɪk praɪˈɒr.ɪ.tiz/',
    targetHint: 'We would like to clarify this week’s strategic priorities.'
  },
  {
    id: 'fr-en-diplomacy',
    pairId: 'fr-en',
    situation: 'Échange Courtois',
    sourceText: 'Merci pour votre accueil chaleureux, votre proposition est très pertinente.',
    speechLangTag: 'fr-FR',
    phoneticHint: '/θæŋk juː fɔː jɔː wɔːm ˈwel.kəm/',
    targetHint: 'Thank you for your warm welcome; your proposal is very insightful.'
  },
  {
    id: 'fr-en-precision',
    pairId: 'fr-en',
    situation: 'Question Précise',
    sourceText: 'Pouvez-vous préciser l’échéance et les ressources nécessaires ?',
    speechLangTag: 'fr-FR',
    phoneticHint: '/kʊd juː ˈklær.ɪ.faɪ ðə ˈded.laɪn ænd rɪˈsɔː.sɪz/',
    targetHint: 'Could you clarify the deadline and the required resources?'
  },
  // EN -> FR
  {
    id: 'en-fr-proposal',
    pairId: 'en-fr',
    situation: 'Business & Pitch',
    sourceText: 'Let’s align on the key deliverables before Friday afternoon.',
    speechLangTag: 'en-GB',
    phoneticHint: '/lets əˈlaɪn ɒn ðə kiː dɪˈlɪv.ər.ə.bəlz/',
    targetHint: 'Accordons-nous sur les livrables clés avant vendredi après-midi.'
  },
  {
    id: 'en-fr-nuance',
    pairId: 'en-fr',
    situation: 'Dialogue Fluide',
    sourceText: 'I appreciate your perspective, though I’d suggest a slightly different approach.',
    speechLangTag: 'en-GB',
    phoneticHint: '/aɪ əˈpriː.ʃi.eɪt jɔː pəˈspek.tɪv/',
    targetHint: 'J’apprécie votre point de vue, même si je suggérerais une approche légèrement différente.'
  },
  {
    id: 'en-fr-closing',
    pairId: 'en-fr',
    situation: 'Conclusion',
    sourceText: 'That sounds great, please send me the summary whenever you are ready.',
    speechLangTag: 'en-US',
    phoneticHint: '/ðæt saʊndz ɡreɪt/',
    targetHint: 'C’est parfait, envoyez-moi le récapitulatif dès que vous êtes prêt.'
  }
];

export interface LiveTurnCoachAnalysis {
  phoneticNotation: string;
  pronunciationTipFr: string;
  registerAndNuanceFr: string;
  polishedAlternative: string;
  activeSkillsApplied: string[];
}

export interface PersistedLiveTurn {
  id: string;
  sourceLanguageCode: string;
  targetLanguageCode: string;
  inputText: string;
  outputText: string;
  timestamp: string;
  latencyMs: number | null;
  coachAnalysis?: LiveTurnCoachAnalysis;
}

export interface LiveTranslationSkillEntry {
  descriptor: MasterSkillDescriptor;
  enabled: boolean;
  roleInLiveTranslationFr: string;
}

export interface LiveTranslation20SkillsSummary {
  totalCount: number;
  enabledCount: number;
  readinessPct: number;
  entries: LiveTranslationSkillEntry[];
}

const LIVE_SKILL_ROLES_FR: Record<string, string> = {
  'audio-music-intelligence': 'Capture 16 kHz / lecture 24 kHz & synthèse vocale TTS',
  'ai-agent-development': 'Coach IA bilingue post-échange (Pinyin, IPA & registre)',
  'accessibility-i18n': 'Navigation clavier, ARIA live & 16+ langues bidirectionnelles',
  'performance-optimization': 'Trames PCM 128 ms (2048 éch.) à faible latence orale',
  'api-integration': 'Pont WebSocket résilient /ws/live-translate avec keepalive',
  'backend-architecture': 'Proxy serveur sécurisé @google/genai (clé isolée)',
  'database-engineering': 'Persistance locale bornée de la session & export texte',
  'ui-ux-premium': 'Ergonomie studio double transcription sans surcharge visuelle',
  'animation-motion': 'Vumètre RMS temps réel & transitions douces GPU',
  'frontend-development': 'Hooks React sans closures obsolètes (useRef audio/WS)',
  'security-audit': 'Zéro fuite de secret client & validation stricte des entrées',
  'qa-testing': 'Suite de tests unitaires codecs PCM, paires & sécurité',
  'debugging-code-review': 'Télémétrie latence réelle (ms) & classification erreurs API',
  'data-analytics': 'Mesure par tour (nombre d’échanges, latence ms, paires)',
  'product-management': 'Raccourcis directs sur les 4 paires prioritaires FR⇄ZH/EN',
  'devops-deployment': 'Reconnexion propre & nettoyage Web Audio à la fermeture',
  'documentation-technical-writing': 'Guides phonétiques et conseils situationnels clairs',
  'flutter-mobile': 'Cibles tactiles ≥ 40px & mise en page responsive mobile',
  'image-generation-vision': 'Hiérarchie visuelle contrastée WCAG AA en thème sombre',
  'video-storytelling': 'Mise en scène rythmée par tours de parole & mode dialogue'
};

export function buildLiveTranslation20SkillsSummary(
  registrySkills?: SkillAdminItem[]
): LiveTranslation20SkillsSummary {
  const statusById = new Map<string, boolean>();
  if (Array.isArray(registrySkills)) {
    for (const item of registrySkills) {
      statusById.set(item.id, Boolean(item.enabled));
    }
  }

  const entries: LiveTranslationSkillEntry[] = TWENTY_MASTER_SKILLS_META.map((descriptor) => ({
    descriptor,
    enabled: statusById.has(descriptor.id) ? Boolean(statusById.get(descriptor.id)) : true,
    roleInLiveTranslationFr:
      LIVE_SKILL_ROLES_FR[descriptor.id] || 'Soutien transversal de qualité et de fiabilité'
  }));

  const enabledCount = entries.filter((e) => e.enabled).length;
  const totalCount = entries.length;
  const readinessPct = totalCount > 0 ? Math.round((enabledCount / totalCount) * 100) : 100;

  return {
    totalCount,
    enabledCount,
    readinessPct,
    entries
  };
}

export function getPromptsForLanguagePair(
  sourceCode: string,
  targetCode: string
): LiveTranslatePhrasePrompt[] {
  const src = normalizeTargetLanguageCode(sourceCode);
  const tgt = normalizeTargetLanguageCode(targetCode);
  const pairKey = `${src}-${tgt}`;
  const exact = LIVE_TRANSLATE_PHRASE_PROMPTS.filter((p) => p.pairId === pairKey);
  if (exact.length > 0) return exact;

  // Provide helpful fallback prompts matching source language or FR->EN
  const sameSource = LIVE_TRANSLATE_PHRASE_PROMPTS.filter((p) => p.pairId.startsWith(`${src}-`));
  if (sameSource.length > 0) return sameSource.slice(0, 3);
  return LIVE_TRANSLATE_PHRASE_PROMPTS.filter((p) => p.pairId === 'fr-en');
}

const STORAGE_KEY = 'eb_live_translate_history_v1';
const MAX_PERSISTED_TURNS = 15;

export function loadSavedLiveTurns(): PersistedLiveTurn[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is PersistedLiveTurn =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.sourceLanguageCode === 'string' &&
          typeof item.targetLanguageCode === 'string' &&
          typeof item.inputText === 'string' &&
          typeof item.outputText === 'string' &&
          typeof item.timestamp === 'string'
      )
      .slice(-MAX_PERSISTED_TURNS);
  } catch {
    return [];
  }
}

export function saveLiveTurns(turns: PersistedLiveTurn[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const sanitized: PersistedLiveTurn[] = turns.slice(-MAX_PERSISTED_TURNS).map((t) => ({
      id: t.id,
      sourceLanguageCode: t.sourceLanguageCode,
      targetLanguageCode: t.targetLanguageCode,
      inputText: t.inputText,
      outputText: t.outputText,
      timestamp: t.timestamp,
      latencyMs: typeof t.latencyMs === 'number' ? t.latencyMs : null,
      ...(t.coachAnalysis ? { coachAnalysis: t.coachAnalysis } : {})
    }));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function exportLiveTurnsAsText(turns: PersistedLiveTurn[]): string {
  const header = [
    'English Boost MSZ — Transcription Live Translation',
    `Date d'export : ${new Date().toLocaleString('fr-FR')}`,
    `Nombre d'échanges : ${turns.length}`,
    '='.repeat(56),
    ''
  ];

  const blocks = turns.map((turn, idx) => {
    const sMeta = getLiveTranslateLanguageMeta(turn.sourceLanguageCode);
    const tMeta = getLiveTranslateLanguageMeta(turn.targetLanguageCode);
    const latencyStr = turn.latencyMs !== null ? ` · Latence ${turn.latencyMs} ms` : '';
    const lines = [
      `#${idx + 1} [${turn.timestamp}] ${sMeta.labelFr} (${sMeta.code}) -> ${tMeta.labelFr} (${tMeta.code})${latencyStr}`,
      `Original : ${turn.inputText || '—'}`,
      `Traduction : ${turn.outputText || '—'}`
    ];
    if (turn.coachAnalysis) {
      lines.push(`Phonétique / Pinyin : ${turn.coachAnalysis.phoneticNotation}`);
      lines.push(`Conseil oral : ${turn.coachAnalysis.pronunciationTipFr}`);
      lines.push(`Alternative naturelle : ${turn.coachAnalysis.polishedAlternative}`);
    }
    lines.push('');
    return lines.join('\n');
  });

  return [...header, ...blocks].join('\n');
}

export async function analyzeLiveTranslationTurn(params: {
  sourceLanguageCode: string;
  targetLanguageCode: string;
  inputText: string;
  outputText: string;
}): Promise<LiveTurnCoachAnalysis> {
  const res = await fetch('/api/gemini/live-translate-coach', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      sourceLanguageCode: normalizeTargetLanguageCode(params.sourceLanguageCode),
      targetLanguageCode: normalizeTargetLanguageCode(params.targetLanguageCode),
      inputText: params.inputText,
      outputText: params.outputText
    })
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<LiveTurnCoachAnalysis> & {
    error?: string;
  };

  if (!res.ok) {
    throw new Error(
      payload?.error || `Impossible d'analyser cet échange oral (HTTP ${res.status}).`
    );
  }

  return {
    phoneticNotation: payload.phoneticNotation || '',
    pronunciationTipFr: payload.pronunciationTipFr || '',
    registerAndNuanceFr: payload.registerAndNuanceFr || '',
    polishedAlternative: payload.polishedAlternative || '',
    activeSkillsApplied: Array.isArray(payload.activeSkillsApplied)
      ? payload.activeSkillsApplied
      : []
  };
}

export const GEMINI_TTS_VOICES = ['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir'] as const;
export type GeminiTtsVoiceName = (typeof GEMINI_TTS_VOICES)[number];
export type LiveTtsVoiceChoice = GeminiTtsVoiceName | 'browser';

export const GEMINI_TTS_VOICE_LABELS: Record<GeminiTtsVoiceName, string> = {
  Kore: 'Kore (Claire & posée)',
  Zephyr: 'Zephyr (Fluide & naturelle)',
  Puck: 'Puck (Vive & expressive)',
  Charon: 'Charon (Grave & posée)',
  Fenrir: 'Fenrir (Assurée & studio)'
};

const LANGUAGE_TO_BCP47: Record<string, string> = {
  fr: 'fr-FR',
  zh: 'zh-CN',
  en: 'en-GB',
  es: 'es-ES',
  de: 'de-DE',
  it: 'it-IT',
  pt: 'pt-PT',
  ja: 'ja-JP',
  ko: 'ko-KR',
  ar: 'ar-SA',
  nl: 'nl-NL',
  pl: 'pl-PL',
  tr: 'tr-TR',
  hi: 'hi-IN',
  sv: 'sv-SE',
  ru: 'ru-RU'
};

export function getBcp47ForLanguageCode(code: string): string {
  const normalized = normalizeTargetLanguageCode(code);
  return LANGUAGE_TO_BCP47[normalized] || 'fr-FR';
}

export interface GeminiTtsResponsePayload {
  source: string;
  mimeType: string;
  voiceName: string;
  languageCode: string;
  audioBase64: string;
}

export async function requestGeminiTtsAudio(params: {
  text: string;
  languageCode: string;
  voiceName?: GeminiTtsVoiceName;
  styleHint?: string;
}): Promise<GeminiTtsResponsePayload> {
  const cleanText = params.text.trim();
  if (!cleanText) {
    throw new Error('Aucun texte à lire pour la synthèse vocale.');
  }

  const res = await fetch('/api/gemini/tts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      text: cleanText,
      languageCode: normalizeTargetLanguageCode(params.languageCode),
      voiceName: params.voiceName || 'Kore',
      ...(params.styleHint ? { styleHint: params.styleHint } : {})
    })
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<GeminiTtsResponsePayload> & {
    error?: string;
  };

  if (!res.ok || !payload.audioBase64) {
    throw new Error(
      payload?.error || `Synthèse vocale TTS indisponible (HTTP ${res.status}).`
    );
  }

  return {
    source: payload.source || 'gemini-3.8-flash-lite-tts',
    mimeType: payload.mimeType || 'audio/wav',
    voiceName: payload.voiceName || params.voiceName || 'Kore',
    languageCode: payload.languageCode || normalizeTargetLanguageCode(params.languageCode),
    audioBase64: payload.audioBase64
  };
}

export function stopSampleUtterance(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore speechSynthesis cancel errors
  }
}

export function speakSampleUtterance(
  text: string,
  langTag: string,
  callbacks?: {
    onEnd?: () => void;
    onError?: (errorMessage: string) => void;
  }
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = langTag;
    utterance.rate = langTag.startsWith('zh') ? 0.92 : 0.96;
    const voices = window.speechSynthesis.getVoices();
    const exactVoice =
      voices.find((v) => v.lang.toLowerCase() === langTag.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(langTag.slice(0, 2).toLowerCase()));
    if (exactVoice) {
      utterance.voice = exactVoice;
    }
    if (callbacks?.onEnd) {
      utterance.onend = () => callbacks.onEnd?.();
    }
    if (callbacks?.onError) {
      utterance.onerror = () =>
        callbacks.onError?.('Lecture vocale du navigateur interrompue ou non supportée.');
    }
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
