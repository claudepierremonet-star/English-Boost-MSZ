import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { WebSocket } from 'ws';
import { Modality } from '@google/genai';
import {
  attachLiveTranslateWebSocket,
  buildLiveTranslateConnectOptions,
  classifyLiveTranslateError,
  LIVE_TRANSLATE_MODEL,
  LIVE_TRANSLATE_WS_PATH
} from '../server/liveTranslateServer.ts';
import {
  DEFAULT_TARGET_LANGUAGE_CODE,
  getLiveTranslateLanguageMeta,
  LIVE_TRANSLATE_FEATURED_PAIRS,
  LIVE_TRANSLATE_LANGUAGES,
  normalizeTargetLanguageCode,
  reverseTranslationPair
} from '../src/data/liveTranslateLanguages.ts';
import {
  buildLiveTranslateWsUrl,
  computeRmsLevel,
  float32ToInt16PcmBase64,
  int16PcmBase64ToFloat32,
  LIVE_CAPTURE_BUFFER_SIZE,
  LivePcmOutputPlayer,
  resampleFloat32Pcm
} from '../src/utils/liveTranslateAudio.ts';
import {
  buildLiveTranslation20SkillsSummary,
  exportLiveTurnsAsText,
  GEMINI_TTS_VOICE_LABELS,
  GEMINI_TTS_VOICES,
  getBcp47ForLanguageCode,
  getPromptsForLanguagePair,
  LIVE_TRANSLATE_PHRASE_PROMPTS,
  requestGeminiTtsAudio
} from '../src/utils/liveTranslate20Skills.ts';

const WORKSPACE_ROOT = process.cwd();

describe('Gemini Live Translation configuration & codecs', () => {
  it('builds a dedicated interpreter connect config without systemInstruction or tools', () => {
    const opts = buildLiveTranslateConnectOptions({
      targetLanguageCode: 'fr',
      echoTargetLanguage: false
    });

    assert.equal(opts.model, 'gemini-3.5-live-translate-preview');
    assert.equal(LIVE_TRANSLATE_MODEL, 'gemini-3.5-live-translate-preview');
    assert.deepEqual(opts.config.responseModalities, [Modality.AUDIO]);
    assert.deepEqual(opts.config.inputAudioTranscription, {});
    assert.deepEqual(opts.config.outputAudioTranscription, {});
    assert.deepEqual(opts.config.translationConfig, {
      targetLanguageCode: 'fr',
      echoTargetLanguage: false
    });

    const configKeys = Object.keys(opts.config);
    assert.ok(!configKeys.includes('systemInstruction'));
    assert.ok(!configKeys.includes('tools'));
    assert.ok(!configKeys.includes('thinkingConfig'));
  });

  it('normalizes target language codes safely and resolves metadata', () => {
    assert.equal(normalizeTargetLanguageCode('en'), 'en');
    assert.equal(normalizeTargetLanguageCode('FR'), 'fr');
    assert.equal(normalizeTargetLanguageCode('es-ES'), 'es');
    assert.equal(normalizeTargetLanguageCode('invalid code!!'), DEFAULT_TARGET_LANGUAGE_CODE);
    assert.ok(LIVE_TRANSLATE_LANGUAGES.length >= 10);

    const enMeta = getLiveTranslateLanguageMeta('en');
    assert.equal(enMeta.code, 'en');
    assert.equal(enMeta.labelFr, 'Anglais');
  });

  it('encodes Float32 PCM to 16-bit LE base64 and decodes back accurately', () => {
    const input = new Float32Array([-1.0, -0.5, 0, 0.25, 0.75, 1.0, 1.8, -1.8]);
    const encoded = float32ToInt16PcmBase64(input);
    const decoded = int16PcmBase64ToFloat32(encoded);

    assert.equal(decoded.length, input.length);
    assert.ok(Math.abs(decoded[0] - -1.0) < 0.001);
    assert.ok(Math.abs(decoded[1] - -0.5) < 0.001);
    assert.ok(Math.abs(decoded[2] - 0) < 0.0001);
    assert.ok(Math.abs(decoded[3] - 0.25) < 0.001);
    assert.ok(Math.abs(decoded[4] - 0.75) < 0.001);
    assert.ok(Math.abs(decoded[5] - 1.0) < 0.001);
    // Clamped extremes
    assert.ok(Math.abs(decoded[6] - 1.0) < 0.001);
    assert.ok(Math.abs(decoded[7] - -1.0) < 0.001);
  });

  it('resamples 48kHz PCM down to 16kHz and computes RMS amplitude', () => {
    const src48k = new Float32Array(480);
    for (let i = 0; i < src48k.length; i++) {
      src48k[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5;
    }

    const dst16k = resampleFloat32Pcm(src48k, 48000, 16000);
    assert.equal(dst16k.length, 160);

    const rms = computeRmsLevel(dst16k);
    assert.ok(rms > 0.2 && rms <= 1);
    assert.equal(computeRmsLevel(new Float32Array(0)), 0);
  });

  it('constructs ws/wss Live Translation URLs properly', () => {
    const httpUrl = buildLiveTranslateWsUrl({
      targetLanguageCode: 'en',
      echoTargetLanguage: false,
      locationLike: { protocol: 'http:', host: 'localhost:3000' }
    });
    assert.equal(
      httpUrl,
      'ws://localhost:3000/ws/live-translate?targetLanguageCode=en&echoTargetLanguage=false'
    );

    const httpsUrl = buildLiveTranslateWsUrl({
      targetLanguageCode: 'es',
      echoTargetLanguage: false,
      locationLike: { protocol: 'https:', host: 'app.example.com' }
    });
    assert.equal(
      httpsUrl,
      'wss://app.example.com/ws/live-translate?targetLanguageCode=es&echoTargetLanguage=false'
    );
  });

  it('classifies Gemini API errors cleanly without masking failures', () => {
    assert.equal(
      classifyLiveTranslateError(new Error('API_KEY_INVALID')).code,
      'API_KEY_INVALID'
    );
    assert.equal(
      classifyLiveTranslateError(new Error('403 PERMISSION_DENIED')).status,
      403
    );
    assert.equal(
      classifyLiveTranslateError(new Error('429 RESOURCE_EXHAUSTED')).status,
      429
    );
    assert.equal(
      classifyLiveTranslateError(new Error('503 Service Unavailable')).status,
      503
    );
  });

  it('handles WebSocket upgrade on /ws/live-translate and reports missing API key honestly', async () => {
    const server = http.createServer();
    attachLiveTranslateWebSocket(server, () => null);

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    try {
      const address = server.address();
      assert.ok(address && typeof address === 'object');
      const ws = new WebSocket(
        `ws://127.0.0.1:${address.port}${LIVE_TRANSLATE_WS_PATH}?targetLanguageCode=en`
      );

      const firstMessage = await new Promise<{ type: string; code: string; status: number }>(
        (resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Timed out waiting for WS error')), 3000);
          ws.on('message', (data) => {
            clearTimeout(timer);
            resolve(JSON.parse(data.toString()));
          });
          ws.on('error', (err) => {
            clearTimeout(timer);
            reject(err);
          });
        }
      );

      assert.equal(firstMessage.type, 'error');
      assert.equal(firstMessage.code, 'MISSING_GEMINI_API_KEY');
      assert.equal(firstMessage.status, 503);
      ws.close();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('exposes the 4 priority oral pairs (FR<->ZH and FR<->EN) and supports clean pair reversal', () => {
    const ids = LIVE_TRANSLATE_FEATURED_PAIRS.map((p) => p.id);
    assert.deepEqual(ids, ['fr-zh', 'zh-fr', 'fr-en', 'en-fr']);

    assert.deepEqual(reverseTranslationPair('fr', 'zh'), { nextSource: 'zh', nextTarget: 'fr' });
    assert.deepEqual(reverseTranslationPair('zh', 'fr'), { nextSource: 'fr', nextTarget: 'zh' });
    assert.deepEqual(reverseTranslationPair('fr', 'en'), { nextSource: 'en', nextTarget: 'fr' });
    assert.deepEqual(reverseTranslationPair('en', 'fr'), { nextSource: 'fr', nextTarget: 'en' });
    assert.deepEqual(reverseTranslationPair('fr', 'fr'), { nextSource: 'fr', nextTarget: 'en' });

    assert.equal(LIVE_CAPTURE_BUFFER_SIZE, 2048);
    assert.equal(typeof LivePcmOutputPlayer.prototype.replayChunks, 'function');
    assert.equal(typeof LivePcmOutputPlayer.prototype.setMuted, 'function');
  });

  it('enforces client security hygiene, microphone permissions, Dashboard embedding, and server wiring', () => {
    const metadata = JSON.parse(
      fs.readFileSync(path.join(WORKSPACE_ROOT, 'metadata.json'), 'utf8')
    );
    assert.ok(metadata.requestFramePermissions.includes('microphone'));
    assert.ok(metadata.majorCapabilities.includes('MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API'));

    const studioSource = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/components/LiveTranslationStudio.tsx'),
      'utf8'
    );
    const modalSource = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/components/LiveTranslationModal.tsx'),
      'utf8'
    );
    const dashboardSource = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/components/DashboardView.tsx'),
      'utf8'
    );
    const audioSource = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/utils/liveTranslateAudio.ts'),
      'utf8'
    );
    assert.ok(!studioSource.includes('@google/genai'));
    assert.ok(!modalSource.includes('@google/genai'));
    assert.ok(!audioSource.includes('@google/genai'));
    assert.ok(!studioSource.includes('GEMINI_API_KEY'));
    assert.ok(!modalSource.includes('GEMINI_API_KEY'));
    assert.ok(modalSource.includes('translate'));
    assert.ok(studioSource.includes('LIVE_TRANSLATE_FEATURED_PAIRS'));
    assert.ok(studioSource.includes('analyzeLiveTranslationTurn'));
    assert.ok(dashboardSource.includes('LiveTranslationStudio'));
    assert.ok(dashboardSource.includes("'live-translation'"));
    assert.ok(dashboardSource.includes('handleJumpToLiveTranslation'));
    assert.ok(dashboardSource.includes('Ouvrir Live Translation dans le tableau de bord'));

    const serverSource = fs.readFileSync(path.join(WORKSPACE_ROOT, 'server.ts'), 'utf8');
    assert.ok(serverSource.includes('attachLiveTranslateWebSocket'));
    assert.ok(serverSource.includes('/api/gemini/live-translate-coach'));
    assert.ok(serverSource.includes("'User-Agent': 'aistudio-build'"));
  });

  it('integrates all 20 Master Skills, guided FR<->ZH/EN practice prompts, and session export', () => {
    const summaryDefault = buildLiveTranslation20SkillsSummary();
    assert.equal(summaryDefault.totalCount, 20);
    assert.equal(summaryDefault.enabledCount, 20);
    assert.equal(summaryDefault.readinessPct, 100);
    assert.ok(summaryDefault.entries.every((e) => e.roleInLiveTranslationFr.length > 10));

    // Verify dynamic status sync when a registry skill is toggled off
    const summaryPartial = buildLiveTranslation20SkillsSummary([
      {
        id: 'audio-music-intelligence',
        name: 'audio-music-intelligence',
        title: 'Intelligence Audio & Voix',
        tier: 'master',
        category: 'ai-media',
        source: 'workspace',
        skillFilePath: 'public/assets/aistudio/SKILL_71298540.md',
        runtimeReadable: true,
        priority: 88,
        enabled: false,
        description: '',
        triggers: [],
        antiTriggers: [],
        loadedInRuntime: false,
        instructionBytes: 100,
        runtimeStatusReason: 'Disabled'
      }
    ]);
    assert.equal(summaryPartial.enabledCount, 19);
    assert.equal(summaryPartial.readinessPct, 95);

    // Check 4 priority oral prompt sets (3 phrases each = 12 total)
    assert.equal(LIVE_TRANSLATE_PHRASE_PROMPTS.length, 12);
    assert.equal(getPromptsForLanguagePair('fr', 'zh').length, 3);
    assert.equal(getPromptsForLanguagePair('zh', 'fr').length, 3);
    assert.equal(getPromptsForLanguagePair('fr', 'en').length, 3);
    assert.equal(getPromptsForLanguagePair('en', 'fr').length, 3);

    const exported = exportLiveTurnsAsText([
      {
        id: 't-1',
        sourceLanguageCode: 'fr',
        targetLanguageCode: 'zh',
        inputText: 'Bonjour, ravi de faire votre connaissance.',
        outputText: '你好，很高兴认识你。',
        timestamp: '10:15:00',
        latencyMs: 320,
        coachAnalysis: {
          phoneticNotation: 'Nǐ hǎo, hěn gāoxìng rènshi nǐ.',
          pronunciationTipFr: 'Marquez bien les 3e tons sur nǐ et hǎo.',
          registerAndNuanceFr: 'Registre poli et naturel.',
          polishedAlternative: '您好，很高兴认识您 (Nínhǎo, hěn gāoxìng rènshi nín)',
          activeSkillsApplied: ['Intelligence Audio & Voix']
        }
      }
    ]);
    assert.ok(exported.includes('Nǐ hǎo, hěn gāoxìng rènshi nǐ.'));
    assert.ok(exported.includes('320 ms'));
  });

  it('provides Text-to-Speech (TTS) playback for AI translations in LiveTranslationModal & LiveTranslationStudio', async () => {
    assert.deepEqual([...GEMINI_TTS_VOICES], ['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);
    for (const voice of GEMINI_TTS_VOICES) {
      assert.ok(GEMINI_TTS_VOICE_LABELS[voice].length > 3);
    }

    assert.equal(getBcp47ForLanguageCode('fr'), 'fr-FR');
    assert.equal(getBcp47ForLanguageCode('zh'), 'zh-CN');
    assert.equal(getBcp47ForLanguageCode('en'), 'en-GB');
    assert.equal(getBcp47ForLanguageCode('ja'), 'ja-JP');
    assert.equal(getBcp47ForLanguageCode('unknown!!'), 'en-GB');

    await assert.rejects(
      () => requestGeminiTtsAudio({ text: '   ', languageCode: 'fr' }),
      /Aucun texte à lire/
    );

    const studioSource = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/components/LiveTranslationStudio.tsx'),
      'utf8'
    );
    const modalSource = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/components/LiveTranslationModal.tsx'),
      'utf8'
    );
    const skillsSource = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/utils/liveTranslate20Skills.ts'),
      'utf8'
    );
    const serverSource = fs.readFileSync(path.join(WORKSPACE_ROOT, 'server.ts'), 'utf8');

    assert.ok(modalSource.includes('enableTtsPlayback'));
    assert.ok(modalSource.includes('data-tts-enabled="true"'));
    assert.ok(studioSource.includes('requestGeminiTtsAudio'));
    assert.ok(studioSource.includes('Écouter (TTS)'));
    assert.ok(studioSource.includes('Auto-TTS'));
    assert.ok(studioSource.includes('Lire avec la voix navigateur'));

    assert.ok(!skillsSource.includes("from '@google/genai'"));
    assert.ok(!skillsSource.includes('GEMINI_API_KEY'));

    assert.ok(serverSource.includes("'/api/gemini/tts'"));
    assert.ok(serverSource.includes("'gemini-3.8-flash-lite-tts'"));
    assert.ok(serverSource.includes("apiVersion: 'v1beta'"));
  });
});
