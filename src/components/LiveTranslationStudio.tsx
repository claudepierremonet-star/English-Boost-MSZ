import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  LIVE_TRANSLATE_LANGUAGES,
  LIVE_TRANSLATE_FEATURED_PAIRS,
  getLiveTranslateLanguageMeta,
  reverseTranslationPair,
  type LiveTranslateFeaturedPair
} from '../data/liveTranslateLanguages';
import {
  buildLiveTranslateWsUrl,
  LivePcmOutputPlayer,
  startMicPcmCapture,
  type MicCaptureController
} from '../utils/liveTranslateAudio';
import { fetchSkillsRegistry, type SkillAdminItem } from '../services/skillsService';
import {
  analyzeLiveTranslationTurn,
  buildLiveTranslation20SkillsSummary,
  exportLiveTurnsAsText,
  GEMINI_TTS_VOICES,
  GEMINI_TTS_VOICE_LABELS,
  getBcp47ForLanguageCode,
  getPromptsForLanguagePair,
  loadSavedLiveTurns,
  requestGeminiTtsAudio,
  saveLiveTurns,
  speakSampleUtterance,
  stopSampleUtterance,
  type LiveTtsVoiceChoice,
  type LiveTurnCoachAnalysis,
  type PersistedLiveTurn
} from '../utils/liveTranslate20Skills';

export interface LiveTranslationStudioProps {
  variant?: 'dashboard' | 'modal';
  active?: boolean;
  enableTtsPlayback?: boolean;
  onClose?: () => void;
  onExpandModal?: () => void;
  onTurnTranslated?: (xpAwarded: number) => void;
}

interface TranslationTurn extends PersistedLiveTurn {
  audioChunks: string[];
}

type ConnectionStatus = 'idle' | 'connecting' | 'live' | 'error';

const MAX_STORED_TURNS = 15;
const MAX_CHUNKS_PER_TURN = 240;

function formatElapsedClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const LiveTranslationStudio: React.FC<LiveTranslationStudioProps> = ({
  variant = 'dashboard',
  active = true,
  enableTtsPlayback = true,
  onClose,
  onExpandModal,
  onTurnTranslated
}) => {
  const [sourceLanguageCode, setSourceLanguageCode] = useState<string>('fr');
  const [targetLanguageCode, setTargetLanguageCode] = useState<string>('zh');
  const [echoTargetLanguage, setEchoTargetLanguage] = useState<boolean>(false);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMicMuted, setIsMicMuted] = useState<boolean>(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState<boolean>(false);
  const [isModelSpeaking, setIsModelSpeaking] = useState<boolean>(false);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  const [turns, setTurns] = useState<TranslationTurn[]>(() =>
    loadSavedLiveTurns().map((saved) => ({ ...saved, audioChunks: [] }))
  );
  const [liveInputDraft, setLiveInputDraft] = useState<string>('');
  const [liveOutputDraft, setLiveOutputDraft] = useState<string>('');
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const [replayingTurnId, setReplayingTurnId] = useState<string | null>(null);

  // Text-to-Speech (TTS) playback controls for translated outputs & Coach alternatives
  const [ttsVoice, setTtsVoice] = useState<LiveTtsVoiceChoice>('Kore');
  const [autoSpeakTts, setAutoSpeakTts] = useState<boolean>(false);
  const [ttsSpeakingKey, setTtsSpeakingKey] = useState<string | null>(null);
  const [ttsLoadingKey, setTtsLoadingKey] = useState<string | null>(null);
  const [ttsErrorByKey, setTtsErrorByKey] = useState<Record<string, string>>({});

  // 20 Master Skills real registry alignment & AI coach state
  const [registrySkills, setRegistrySkills] = useState<SkillAdminItem[] | undefined>(undefined);
  const [show20SkillsPanel, setShow20SkillsPanel] = useState<boolean>(false);
  const [showPhrasePrompts, setShowPhrasePrompts] = useState<boolean>(true);
  const [coachingTurnId, setCoachingTurnId] = useState<string | null>(null);
  const [coachErrorsByTurn, setCoachErrorsByTurn] = useState<Record<string, string>>({});
  const [previewingPromptId, setPreviewingPromptId] = useState<string | null>(null);

  // Refs for audio & WebSocket callbacks (avoids stale closures)
  const wsRef = useRef<WebSocket | null>(null);
  const micRef = useRef<MicCaptureController | null>(null);
  const playerRef = useRef<LivePcmOutputPlayer | null>(null);
  const replayPlayerRef = useRef<LivePcmOutputPlayer | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const ttsRequestTokenRef = useRef<number>(0);
  const lastAutoSpokenTurnIdRef = useRef<string | null>(
    turns.length > 0 ? turns[turns.length - 1].id : null
  );
  const pingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isMicMutedRef = useRef<boolean>(false);
  const isSpeakerMutedRef = useRef<boolean>(false);
  const sourceLangRef = useRef<string>('fr');
  const targetLangRef = useRef<string>('zh');
  const echoTargetRef = useRef<boolean>(false);
  const statusRef = useRef<ConnectionStatus>('idle');
  const inputDraftRef = useRef<string>('');
  const outputDraftRef = useRef<string>('');
  const turnAudioChunksRef = useRef<string[]>([]);
  const speechStartAtRef = useRef<number | null>(null);
  const lastTurnLatencyRef = useRef<number | null>(null);
  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);
  const onTurnTranslatedRef = useRef(onTurnTranslated);

  useEffect(() => {
    let mounted = true;
    fetchSkillsRegistry()
      .then((snap) => {
        if (mounted) setRegistrySkills(snap.skills);
      })
      .catch(() => {
        // Fallback to static 20-skills metadata when offline
      });
    return () => {
      mounted = false;
    };
  }, []);

  const skillsSummary = useMemo(
    () => buildLiveTranslation20SkillsSummary(registrySkills),
    [registrySkills]
  );

  const phrasePrompts = useMemo(
    () => getPromptsForLanguagePair(sourceLanguageCode, targetLanguageCode),
    [sourceLanguageCode, targetLanguageCode]
  );

  useEffect(() => {
    saveLiveTurns(turns);
  }, [turns]);

  useEffect(() => {
    onTurnTranslatedRef.current = onTurnTranslated;
  }, [onTurnTranslated]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    if (status !== 'live') {
      setElapsedSeconds(0);
      return;
    }
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [status]);

  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);

  useEffect(() => {
    isSpeakerMutedRef.current = isSpeakerMuted;
    playerRef.current?.setMuted(isSpeakerMuted);
  }, [isSpeakerMuted]);

  useEffect(() => {
    sourceLangRef.current = sourceLanguageCode;
  }, [sourceLanguageCode]);

  useEffect(() => {
    targetLangRef.current = targetLanguageCode;
  }, [targetLanguageCode]);

  useEffect(() => {
    echoTargetRef.current = echoTargetLanguage;
  }, [echoTargetLanguage]);

  useEffect(() => {
    if (transcriptScrollRef.current) {
      transcriptScrollRef.current.scrollTop = transcriptScrollRef.current.scrollHeight;
    }
  }, [turns, liveInputDraft, liveOutputDraft]);

  const clearKeepalivePing = useCallback(() => {
    if (pingIntervalRef.current) {
      clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
  }, []);

  const flushDraftTurn = useCallback(() => {
    const inText = inputDraftRef.current.trim();
    const outText = outputDraftRef.current.trim();
    const audioChunks = turnAudioChunksRef.current.slice();
    turnAudioChunksRef.current = [];
    const latency = lastTurnLatencyRef.current;
    lastTurnLatencyRef.current = null;
    speechStartAtRef.current = null;

    if (!inText && !outText) return;

    const newTurn: TranslationTurn = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sourceLanguageCode: sourceLangRef.current,
      targetLanguageCode: targetLangRef.current,
      inputText: inText,
      outputText: outText,
      timestamp: new Date().toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      }),
      latencyMs: latency,
      audioChunks
    };

    inputDraftRef.current = '';
    outputDraftRef.current = '';
    setLiveInputDraft('');
    setLiveOutputDraft('');
    setTurns((prev) => [...prev.slice(-(MAX_STORED_TURNS - 1)), newTurn]);

    if (outText) {
      onTurnTranslatedRef.current?.(5);
    }
  }, []);

  const stopLiveSession = useCallback(async () => {
    clearKeepalivePing();
    flushDraftTurn();

    if (micRef.current) {
      const mic = micRef.current;
      micRef.current = null;
      await mic.stop();
    }

    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      ws.onopen = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.close(1000, 'User stopped live translation');
        } catch {
          // Ignore close errors
        }
      }
    }

    if (playerRef.current) {
      const player = playerRef.current;
      playerRef.current = null;
      await player.dispose();
    }

    speechStartAtRef.current = null;
    lastTurnLatencyRef.current = null;
    setMicLevel(0);
    setIsModelSpeaking(false);
    setStatus('idle');
  }, [clearKeepalivePing, flushDraftTurn]);

  const stopActiveTtsPlayback = useCallback(() => {
    ttsRequestTokenRef.current += 1;
    if (ttsAudioRef.current) {
      ttsAudioRef.current.onended = null;
      ttsAudioRef.current.onerror = null;
      try {
        ttsAudioRef.current.pause();
        ttsAudioRef.current.currentTime = 0;
      } catch {
        // Ignore audio pause errors
      }
      ttsAudioRef.current = null;
    }
    stopSampleUtterance();
    setTtsSpeakingKey(null);
    setTtsLoadingKey(null);
  }, []);

  useEffect(() => {
    if (!active) {
      stopActiveTtsPlayback();
      void stopLiveSession();
      void replayPlayerRef.current?.dispose().then(() => {
        replayPlayerRef.current = null;
        setReplayingTurnId(null);
      });
    }
  }, [active, stopLiveSession, stopActiveTtsPlayback]);

  useEffect(() => {
    return () => {
      stopActiveTtsPlayback();
      void stopLiveSession();
      void replayPlayerRef.current?.dispose();
      replayPlayerRef.current = null;
    };
  }, [stopLiveSession, stopActiveTtsPlayback]);

  const startLiveSession = useCallback(async () => {
    if (statusRef.current === 'connecting' || statusRef.current === 'live') return;

    stopActiveTtsPlayback();

    if (replayPlayerRef.current) {
      replayPlayerRef.current.clearQueue();
      setReplayingTurnId(null);
    }

    setErrorMessage(null);
    setStatus('connecting');
    setIsMicMuted(false);
    isMicMutedRef.current = false;
    turnAudioChunksRef.current = [];
    speechStartAtRef.current = null;
    lastTurnLatencyRef.current = null;

    const player = new LivePcmOutputPlayer((speaking) => {
      setIsModelSpeaking(speaking);
      if (!speaking) {
        setReplayingTurnId(null);
      }
    });
    player.setMuted(isSpeakerMutedRef.current);
    playerRef.current = player;

    try {
      await player.warmUp();
    } catch {
      // Output AudioContext will resume on first frame if needed
    }

    let micController: MicCaptureController;
    try {
      micController = await startMicPcmCapture({
        onLevel: (level) => {
          setMicLevel(isMicMutedRef.current ? 0 : level);
        },
        onAudioChunk: (base64Pcm16k, rmsLevel) => {
          if (isMicMutedRef.current) return;
          if (rmsLevel > 0.04 && speechStartAtRef.current === null) {
            speechStartAtRef.current = performance.now();
          }
          const sock = wsRef.current;
          if (sock && sock.readyState === WebSocket.OPEN) {
            sock.send(JSON.stringify({ audio: base64Pcm16k }));
          }
        }
      });
      micRef.current = micController;
    } catch (err) {
      await player.dispose();
      playerRef.current = null;
      setStatus('error');
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? "L'accès au microphone a été refusé. Autorisez le microphone dans votre navigateur pour utiliser la traduction vocale en direct."
          : err instanceof Error
          ? err.message
          : "Impossible d'activer le microphone.";
      setErrorMessage(msg);
      return;
    }

    const wsUrl = buildLiveTranslateWsUrl({
      targetLanguageCode: targetLangRef.current,
      echoTargetLanguage: echoTargetRef.current
    });

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    clearKeepalivePing();
    pingIntervalRef.current = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 25000);

    const recordFirstResponseLatency = () => {
      if (speechStartAtRef.current !== null && lastTurnLatencyRef.current === null) {
        const elapsed = Math.max(40, Math.round(performance.now() - speechStartAtRef.current));
        lastTurnLatencyRef.current = elapsed;
        setLastLatencyMs(elapsed);
        speechStartAtRef.current = null;
      }
    };

    ws.onmessage = (event) => {
      let msg: {
        type?: string;
        text?: string;
        data?: string;
        message?: string;
        reason?: string;
        targetLanguageCode?: string;
      };
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === 'pong') return;

      if (msg.type === 'ready') {
        setStatus('live');
        setErrorMessage(null);
        return;
      }

      if (msg.type === 'input_transcript' && typeof msg.text === 'string') {
        inputDraftRef.current = `${inputDraftRef.current} ${msg.text}`.trim();
        setLiveInputDraft(inputDraftRef.current);
        return;
      }

      if (msg.type === 'output_transcript' && typeof msg.text === 'string') {
        recordFirstResponseLatency();
        outputDraftRef.current = `${outputDraftRef.current} ${msg.text}`.trim();
        setLiveOutputDraft(outputDraftRef.current);
        return;
      }

      if (msg.type === 'audio' && typeof msg.data === 'string') {
        recordFirstResponseLatency();
        if (turnAudioChunksRef.current.length < MAX_CHUNKS_PER_TURN) {
          turnAudioChunksRef.current.push(msg.data);
        }
        if (!isSpeakerMutedRef.current) {
          playerRef.current?.enqueueBase64Pcm(msg.data);
        }
        return;
      }

      if (msg.type === 'interrupted') {
        playerRef.current?.clearQueue();
        return;
      }

      if (msg.type === 'turn_complete') {
        flushDraftTurn();
        return;
      }

      if (msg.type === 'error') {
        setErrorMessage(msg.message || 'Erreur du service Gemini Live Translation.');
        setStatus('error');
        clearKeepalivePing();
        void micRef.current?.stop().then(() => {
          micRef.current = null;
        });
        return;
      }

      if (msg.type === 'session_closed') {
        clearKeepalivePing();
        flushDraftTurn();
        setStatus('idle');
      }
    };

    ws.onerror = () => {
      setErrorMessage('Connexion WebSocket interrompue avec le serveur Live Translation.');
      setStatus('error');
    };

    ws.onclose = (ev) => {
      if (wsRef.current === ws) {
        clearKeepalivePing();
        wsRef.current = null;
        void micRef.current?.stop().then(() => {
          micRef.current = null;
        });
        setMicLevel(0);
        if (ev.code !== 1000) {
          setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
        }
      }
    };
  }, [clearKeepalivePing, flushDraftTurn]);

  const applyLanguagePair = useCallback(
    (nextSource: string, nextTarget: string, nextEcho = echoTargetRef.current) => {
      const targetChanged = nextTarget !== targetLangRef.current || nextEcho !== echoTargetRef.current;
      setSourceLanguageCode(nextSource);
      setTargetLanguageCode(nextTarget);
      setEchoTargetLanguage(nextEcho);
      sourceLangRef.current = nextSource;
      targetLangRef.current = nextTarget;
      echoTargetRef.current = nextEcho;

      if (targetChanged && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        flushDraftTurn();
        playerRef.current?.clearQueue();
        speechStartAtRef.current = null;
        lastTurnLatencyRef.current = null;
        setStatus('connecting');
        wsRef.current.send(
          JSON.stringify({
            type: 'switch_language',
            targetLanguageCode: nextTarget,
            echoTargetLanguage: nextEcho
          })
        );
      }
    },
    [flushDraftTurn]
  );

  const handleSelectFeaturedPair = (pair: LiveTranslateFeaturedPair) => {
    applyLanguagePair(pair.sourceCode, pair.targetCode);
  };

  const handleReversePair = () => {
    const { nextSource, nextTarget } = reverseTranslationPair(sourceLanguageCode, targetLanguageCode);
    applyLanguagePair(nextSource, nextTarget);
  };

  const handleToggleEchoTarget = () => {
    const nextEcho = !echoTargetLanguage;
    applyLanguagePair(sourceLanguageCode, targetLanguageCode, nextEcho);
  };

  const handleSourceSelectChange = (nextSource: string) => {
    if (nextSource === targetLanguageCode) {
      applyLanguagePair(nextSource, sourceLanguageCode);
      return;
    }
    applyLanguagePair(nextSource, targetLanguageCode);
  };

  const handleTargetSelectChange = (nextTarget: string) => {
    if (nextTarget === sourceLanguageCode) {
      applyLanguagePair(targetLanguageCode, nextTarget);
      return;
    }
    applyLanguagePair(sourceLanguageCode, nextTarget);
  };

  const handleToggleMicMute = () => {
    const nextMuted = !isMicMuted;
    setIsMicMuted(nextMuted);
    isMicMutedRef.current = nextMuted;
    if (nextMuted) {
      setMicLevel(0);
      speechStartAtRef.current = null;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'audio_stream_end' }));
      }
    }
  };

  const handleReplayTurn = async (turn: TranslationTurn) => {
    if (!turn.audioChunks.length) return;
    try {
      setReplayingTurnId(turn.id);
      if (playerRef.current) {
        await playerRef.current.replayChunks(turn.audioChunks);
        return;
      }
      if (!replayPlayerRef.current) {
        replayPlayerRef.current = new LivePcmOutputPlayer((speaking) => {
          if (!speaking) {
            setReplayingTurnId(null);
          }
        });
      }
      await replayPlayerRef.current.replayChunks(turn.audioChunks);
    } catch {
      setReplayingTurnId(null);
    }
  };

  const handleAnalyzeTurnWithCoach = async (turn: TranslationTurn) => {
    if (coachingTurnId === turn.id) return;
    setCoachingTurnId(turn.id);
    setCoachErrorsByTurn((prev) => {
      const copy = { ...prev };
      delete copy[turn.id];
      return copy;
    });

    try {
      const analysis: LiveTurnCoachAnalysis = await analyzeLiveTranslationTurn({
        sourceLanguageCode: turn.sourceLanguageCode,
        targetLanguageCode: turn.targetLanguageCode,
        inputText: turn.inputText,
        outputText: turn.outputText
      });

      setTurns((prev) =>
        prev.map((item) => (item.id === turn.id ? { ...item, coachAnalysis: analysis } : item))
      );
    } catch (err) {
      setCoachErrorsByTurn((prev) => ({
        ...prev,
        [turn.id]:
          err instanceof Error ? err.message : "Analyse phonétique et stylistique indisponible."
      }));
    } finally {
      setCoachingTurnId(null);
    }
  };

  const handleCopyTurn = async (turn: TranslationTurn) => {
    const content = [
      turn.inputText ? `Original : ${turn.inputText}` : '',
      turn.outputText ? `Traduction : ${turn.outputText}` : ''
    ]
      .filter(Boolean)
      .join('\n');
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedTurnId(turn.id);
      setTimeout(() => {
        setCopiedTurnId((cur) => (cur === turn.id ? null : cur));
      }, 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleExportTranscript = () => {
    if (turns.length === 0) return;
    const textContent = exportLiveTurnsAsText(turns);
    const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `live-translation-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePreviewPrompt = (promptId: string, text: string, langTag: string) => {
    stopActiveTtsPlayback();
    setPreviewingPromptId(promptId);
    speakSampleUtterance(text, langTag, {
      onEnd: () => setPreviewingPromptId((cur) => (cur === promptId ? null : cur)),
      onError: () => setPreviewingPromptId((cur) => (cur === promptId ? null : cur))
    });
    setTimeout(() => {
      setPreviewingPromptId((cur) => (cur === promptId ? null : cur));
    }, 3200);
  };

  const handleSpeakTranslationTts = useCallback(
    async (
      key: string,
      text: string,
      languageCode: string,
      forceBrowserFallback = false
    ) => {
      if (!enableTtsPlayback) return;
      const cleanText = text.trim();
      if (!cleanText) return;

      if (!forceBrowserFallback && (ttsSpeakingKey === key || ttsLoadingKey === key)) {
        stopActiveTtsPlayback();
        return;
      }

      stopActiveTtsPlayback();
      setTtsErrorByKey((prev) => {
        if (!prev[key]) return prev;
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });

      const useBrowserVoice = forceBrowserFallback || ttsVoice === 'browser';
      if (useBrowserVoice) {
        const langTag = getBcp47ForLanguageCode(languageCode);
        const started = speakSampleUtterance(cleanText, langTag, {
          onEnd: () => {
            setTtsSpeakingKey((cur) => (cur === key ? null : cur));
          },
          onError: (msg) => {
            setTtsSpeakingKey((cur) => (cur === key ? null : cur));
            setTtsErrorByKey((prev) => ({ ...prev, [key]: msg }));
          }
        });
        if (started) {
          setTtsSpeakingKey(key);
        } else {
          setTtsErrorByKey((prev) => ({
            ...prev,
            [key]: 'Synthèse vocale du navigateur indisponible sur cet appareil.'
          }));
        }
        return;
      }

      const reqToken = ttsRequestTokenRef.current;
      const cacheKey = `${ttsVoice}:${languageCode}:${cleanText}`;

      const playWavDataUrl = async (dataUrl: string) => {
        if (ttsRequestTokenRef.current !== reqToken) return;
        const audio = new Audio(dataUrl);
        ttsAudioRef.current = audio;
        setTtsLoadingKey(null);
        setTtsSpeakingKey(key);

        audio.onended = () => {
          if (ttsAudioRef.current === audio) {
            ttsAudioRef.current = null;
          }
          setTtsSpeakingKey((cur) => (cur === key ? null : cur));
        };
        audio.onerror = () => {
          if (ttsAudioRef.current === audio) {
            ttsAudioRef.current = null;
          }
          setTtsSpeakingKey((cur) => (cur === key ? null : cur));
          setTtsErrorByKey((prev) => ({
            ...prev,
            [key]: 'Lecture audio WAV impossible sur ce navigateur.'
          }));
        };

        await audio.play();
      };

      const cachedUrl = ttsCacheRef.current.get(cacheKey);
      if (cachedUrl) {
        try {
          await playWavDataUrl(cachedUrl);
        } catch (err) {
          if (ttsRequestTokenRef.current === reqToken) {
            stopActiveTtsPlayback();
            setTtsErrorByKey((prev) => ({
              ...prev,
              [key]:
                err instanceof Error
                  ? err.message
                  : 'Lecture audio bloquée par le navigateur.'
            }));
          }
        }
        return;
      }

      setTtsLoadingKey(key);
      try {
        const ttsResult = await requestGeminiTtsAudio({
          text: cleanText,
          languageCode,
          voiceName: ttsVoice
        });

        if (ttsRequestTokenRef.current !== reqToken) return;

        const dataUrl = `data:${ttsResult.mimeType};base64,${ttsResult.audioBase64}`;
        if (ttsCacheRef.current.size >= 40) {
          const oldestKey = ttsCacheRef.current.keys().next().value;
          if (typeof oldestKey === 'string') {
            ttsCacheRef.current.delete(oldestKey);
          }
        }
        ttsCacheRef.current.set(cacheKey, dataUrl);

        await playWavDataUrl(dataUrl);
      } catch (err) {
        if (ttsRequestTokenRef.current !== reqToken) return;
        setTtsLoadingKey(null);
        setTtsSpeakingKey(null);
        setTtsErrorByKey((prev) => ({
          ...prev,
          [key]:
            err instanceof Error
              ? err.message
              : 'Synthèse vocale Gemini TTS indisponible.'
        }));
      }
    },
    [enableTtsPlayback, stopActiveTtsPlayback, ttsLoadingKey, ttsSpeakingKey, ttsVoice]
  );

  useEffect(() => {
    const latestTurn = turns[turns.length - 1];
    if (!enableTtsPlayback || !autoSpeakTts) {
      lastAutoSpokenTurnIdRef.current = latestTurn?.id ?? null;
      return;
    }
    if (!latestTurn || !latestTurn.outputText.trim()) return;
    if (latestTurn.id === lastAutoSpokenTurnIdRef.current) return;
    lastAutoSpokenTurnIdRef.current = latestTurn.id;
    void handleSpeakTranslationTts(
      `turn:${latestTurn.id}`,
      latestTurn.outputText,
      latestTurn.targetLanguageCode
    );
  }, [turns, autoSpeakTts, enableTtsPlayback, handleSpeakTranslationTts]);

  const handleExpand = async () => {
    await stopLiveSession();
    onExpandModal?.();
  };

  const sourceMeta = getLiveTranslateLanguageMeta(sourceLanguageCode);
  const targetMeta = getLiveTranslateLanguageMeta(targetLanguageCode);
  const activeFeaturedPair = LIVE_TRANSLATE_FEATURED_PAIRS.find(
    (p) => p.sourceCode === sourceLanguageCode && p.targetCode === targetLanguageCode
  );
  const meterBars = [0.22, 0.38, 0.54, 0.72, 0.9, 1, 0.85, 0.68, 0.5, 0.34, 0.24, 0.18];
  const isModal = variant === 'modal';

  return (
    <div
      className={
        isModal
          ? 'flex flex-col flex-1 min-h-0'
          : 'rounded-2xl luxury-card-surface border border-[#d4af37]/35 overflow-hidden flex flex-col'
      }
    >
      {/* Header */}
      <div className="px-4 sm:px-6 py-4 border-b border-[#232a3a] bg-[#0b1222]/90 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl luxury-btn-emerald flex items-center justify-center shrink-0 shadow-md">
            <span className="material-symbols-outlined text-2xl">translate</span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono">
              <span className="font-bold text-[#f2ca50]">Studio Oral Live</span>
              <span aria-hidden="true" className="text-[#4d4635]">
                ·
              </span>
              <span
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  status === 'live'
                    ? 'text-emerald-300'
                    : status === 'connecting'
                    ? 'text-amber-300'
                    : status === 'error'
                    ? 'text-rose-300'
                    : 'text-[#d0c5af]'
                }`}
              >
                {(status === 'live' || status === 'connecting') && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      status === 'live'
                        ? 'bg-emerald-400 animate-pulse'
                        : 'bg-amber-400 animate-pulse'
                    }`}
                  />
                )}
                {status === 'live'
                  ? `En direct · ${formatElapsedClock(elapsedSeconds)}`
                  : status === 'connecting'
                  ? 'Connexion…'
                  : status === 'error'
                  ? 'Erreur audio/WS'
                  : 'Prêt · PCM 16kHz / 24kHz'}
              </span>
            </div>
            <h2
              id={isModal ? 'live-translation-title' : 'dashboard-live-translation-title'}
              className="font-serif text-lg sm:text-xl font-bold text-[#dce2f8] truncate [text-wrap:balance]"
            >
              Live Translation — {sourceMeta.flag} {sourceMeta.labelFr} → {targetMeta.flag}{' '}
              {targetMeta.labelFr}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => setShow20SkillsPanel((prev) => !prev)}
            aria-expanded={show20SkillsPanel}
            className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-mono font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50] transition-colors ${
              show20SkillsPanel
                ? 'bg-[#f2ca50]/15 border-[#f2ca50]/60 text-[#f2ca50]'
                : 'bg-[#090f1d] border-[#232a3a] text-[#d4c78f] hover:border-[#f2ca50]/45'
            }`}
          >
            <span className="material-symbols-outlined text-sm text-[#f2ca50]">checklist</span>
            <span className="tabular-nums">
              {skillsSummary.enabledCount}/{skillsSummary.totalCount} Skills
            </span>
          </button>

          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#090f1d] border border-[#232a3a] text-[11px] font-mono tabular-nums text-[#d0c5af]">
            <span>{turns.length} échanges</span>
            <span aria-hidden="true" className="text-[#364159]">
              ·
            </span>
            <span className={lastLatencyMs !== null ? 'text-emerald-300 font-bold' : 'text-[#99907c]'}>
              {lastLatencyMs !== null ? `${lastLatencyMs} ms` : '128 ms/trame'}
            </span>
          </div>

          {!isModal && onExpandModal && (
            <button
              type="button"
              onClick={() => void handleExpand()}
              aria-label="Ouvrir Live translation en mode plein écran"
              className="min-h-[36px] px-3 py-1.5 rounded-xl luxury-btn-surface text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 text-[#dce2f8] hover:text-[#f2ca50] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50]"
            >
              <span className="material-symbols-outlined text-base text-[#f2ca50]">open_in_full</span>
              <span className="hidden sm:inline">Mode Focus</span>
            </button>
          )}

          {isModal && onClose && (
            <button
              type="button"
              onClick={() => {
                void stopLiveSession();
                onClose();
              }}
              aria-label="Fermer Live translation"
              className="w-9 h-9 rounded-xl luxury-btn-surface flex items-center justify-center text-[#d0c5af] hover:text-[#f2ca50] cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50]"
            >
              <span className="material-symbols-outlined text-xl">close</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable 20 Master Skills Alignment Drawer */}
      {show20SkillsPanel && (
        <div className="px-4 sm:px-6 py-4 border-b border-[#232a3a] bg-[#080e1c] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-serif font-bold text-[#dce2f8]">
                Architecture propulsée par les 20 Master Skills
              </h3>
              <p className="text-xs text-[#99907c]">
                Chaque compétence active du registre gouverne l’audio temps réel, l’accessibilité, la persistance et le coaching Pinyin/IPA.
              </p>
            </div>
            <span className="text-xs font-mono font-bold tabular-nums text-emerald-300">
              Couverture {skillsSummary.readinessPct}% · {skillsSummary.enabledCount}/{skillsSummary.totalCount} actives
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-1">
            {skillsSummary.entries.map(({ descriptor, enabled, roleInLiveTranslationFr }) => (
              <div
                key={descriptor.id}
                className={`p-2.5 rounded-xl border text-left transition-colors ${
                  enabled
                    ? 'bg-[#0f172a] border-[#232a3a]'
                    : 'bg-[#0a101d] border-[#1a2030] opacity-60'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 mb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="material-symbols-outlined text-sm shrink-0"
                      style={{ color: descriptor.accentHex }}
                    >
                      {descriptor.icon}
                    </span>
                    <span className="text-xs font-semibold text-[#dce2f8] truncate">
                      {descriptor.title}
                    </span>
                  </div>
                  <span
                    className={`text-[10px] font-mono shrink-0 ${
                      enabled ? 'text-emerald-400' : 'text-[#99907c]'
                    }`}
                  >
                    {enabled ? 'Actif' : 'Inactif'}
                  </span>
                </div>
                <p className="text-[11px] text-[#d0c5af]/80 leading-snug">
                  {roleInLiveTranslationFr}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Body */}
      <div className={`p-4 sm:p-5 space-y-4 ${isModal ? 'overflow-y-auto flex-1' : ''}`}>
        {/* 4 Priority Oral Language Pairs: FR<->ZH and FR<->EN */}
        <div className="p-3.5 sm:p-4 rounded-xl bg-[#0b1222] border border-[#232a3a] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-base text-[#f2ca50]">
                record_voice_over
              </span>
              <span className="text-xs font-semibold text-[#d4c78f]">
                Paires orales prioritaires · Français ⇄ Chinois &amp; Anglais
              </span>
            </div>

            <button
              type="button"
              onClick={handleReversePair}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#151b2b] border border-[#d4af37]/40 hover:border-[#f2ca50] text-xs font-mono font-bold text-[#f2ca50] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50]"
              title="Inverser instantanément la langue parlée et la langue traduite"
            >
              <span className="material-symbols-outlined text-sm">swap_horiz</span>
              <span>
                Inverser ({targetMeta.code.toUpperCase()} → {sourceMeta.code.toUpperCase()})
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {LIVE_TRANSLATE_FEATURED_PAIRS.map((pair) => {
              const isSelected =
                sourceLanguageCode === pair.sourceCode && targetLanguageCode === pair.targetCode;
              return (
                <button
                  key={pair.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectFeaturedPair(pair)}
                  className={`min-h-[54px] p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-center gap-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50] ${
                    isSelected
                      ? 'bg-[#f2ca50] text-[#2c2100] border-[#ffe088] shadow-md'
                      : 'bg-[#151b2b] text-[#dce2f8] border-[#2d3548] hover:border-[#f2ca50]/55'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="font-bold">{pair.shortLabel}</span>
                    <span className={isSelected ? 'text-[#2c2100]/80 font-semibold' : 'text-[#99907c]'}>
                      {pair.group === 'fr-zh' ? 'Mandarin' : 'Anglais'}
                    </span>
                  </div>
                  <span className="text-xs font-bold leading-tight truncate">{pair.titleFr}</span>
                </button>
              );
            })}
          </div>

          {activeFeaturedPair && (
            <p className="text-[11px] text-emerald-300/90 flex items-center gap-1.5">
              <span className="material-symbols-outlined text-sm shrink-0">tips_and_updates</span>
              <span>{activeFeaturedPair.hintFr}</span>
            </p>
          )}

          {/* Custom 16+ Language Pair Pickers + Echo Dialogue Mode + Speaker Mute */}
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_auto] gap-2 items-center pt-2 border-t border-[#1b2234]">
            <div className="relative">
              <label className="sr-only" htmlFor={`${variant}-live-source-lang`}>
                Langue parlée
              </label>
              <select
                id={`${variant}-live-source-lang`}
                aria-label="Choisir la langue parlée"
                value={sourceLanguageCode}
                onChange={(e) => handleSourceSelectChange(e.target.value)}
                className="w-full min-h-[40px] appearance-none rounded-xl bg-[#151b2b] border border-[#2d3548] px-3 py-2 pr-8 text-xs font-medium text-[#dce2f8] focus:outline-none focus:ring-2 focus:ring-[#f2ca50] cursor-pointer"
              >
                {LIVE_TRANSLATE_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code} className="bg-[#151b2b]">
                    Parlé : {lang.flag} {lang.labelFr} ({lang.nativeName})
                  </option>
                ))}
              </select>
              <span className="material-symbols-outlined pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#99907c] text-base">
                expand_more
              </span>
            </div>

            <button
              type="button"
              onClick={handleReversePair}
              aria-label="Permuter langue source et langue cible"
              className="hidden md:flex w-9 h-9 rounded-xl bg-[#151b2b] border border-[#2d3548] hover:border-[#f2ca50] items-center justify-center text-[#f2ca50] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50]"
            >
              <span className="material-symbols-outlined text-base">swap_horiz</span>
            </button>

            <div className="relative">
              <label className="sr-only" htmlFor={`${variant}-live-target-lang`}>
                Langue cible de traduction
              </label>
              <select
                id={`${variant}-live-target-lang`}
                aria-label="Choisir la langue cible"
                value={targetLanguageCode}
                onChange={(e) => handleTargetSelectChange(e.target.value)}
                className="w-full min-h-[40px] appearance-none rounded-xl bg-[#151b2b] border border-[#d4af37]/40 px-3 py-2 pr-8 text-xs font-medium text-[#dce2f8] focus:outline-none focus:ring-2 focus:ring-[#f2ca50] cursor-pointer"
              >
                {LIVE_TRANSLATE_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code} className="bg-[#151b2b]">
                    Traduit : {lang.flag} {lang.labelFr} ({lang.nativeName})
                  </option>
                ))}
              </select>
              <span className="material-symbols-outlined pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#f2ca50] text-base">
                expand_more
              </span>
            </div>

            <button
              type="button"
              aria-pressed={echoTargetLanguage}
              onClick={handleToggleEchoTarget}
              className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-mono font-semibold border flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50] ${
                echoTargetLanguage
                  ? 'bg-sky-950/50 border-sky-400/50 text-sky-200'
                  : 'bg-[#151b2b] border-[#2d3548] text-[#d0c5af] hover:border-[#f2ca50]/45'
              }`}
              title="Active l'écho en langue cible lors d'une discussion bilingue face à face"
            >
              <span className="material-symbols-outlined text-base">forum</span>
              <span>{echoTargetLanguage ? 'Dialogue 2 sens' : 'Sens unique'}</span>
            </button>

            <button
              type="button"
              aria-pressed={isSpeakerMuted}
              onClick={() => setIsSpeakerMuted((prev) => !prev)}
              className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-mono font-bold border flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50] ${
                isSpeakerMuted
                  ? 'bg-rose-950/40 border-rose-500/45 text-rose-200'
                  : 'bg-[#151b2b] border-[#2d3548] text-[#dce2f8] hover:border-[#f2ca50]/45'
              }`}
              title={
                isSpeakerMuted
                  ? 'Réactiver le retour vocal traduit'
                  : 'Couper la sortie audio (transcription conservée)'
              }
            >
              <span className="material-symbols-outlined text-base text-[#f2ca50]">
                {isSpeakerMuted ? 'volume_off' : 'volume_up'}
              </span>
              <span>{isSpeakerMuted ? 'Audio OFF' : 'Audio ON'}</span>
            </button>
          </div>

          {enableTtsPlayback && (
            <div className="pt-2 border-t border-[#1b2234] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs text-[#d4c78f]">
                <span className="material-symbols-outlined text-base text-emerald-400">
                  text_to_speech
                </span>
                <span className="font-semibold">Synthèse vocale (TTS) des traductions</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <label className="sr-only" htmlFor={`${variant}-live-tts-voice`}>
                    Voix de synthèse vocale (TTS)
                  </label>
                  <select
                    id={`${variant}-live-tts-voice`}
                    aria-label="Choisir la voix de synthèse vocale (TTS)"
                    value={ttsVoice}
                    onChange={(e) => {
                      stopActiveTtsPlayback();
                      setTtsVoice(e.target.value as LiveTtsVoiceChoice);
                    }}
                    className="min-h-[36px] appearance-none rounded-xl bg-[#151b2b] border border-emerald-500/35 px-3 py-1.5 pr-8 text-xs font-medium text-[#dce2f8] focus:outline-none focus:ring-2 focus:ring-[#f2ca50] cursor-pointer"
                  >
                    {GEMINI_TTS_VOICES.map((voice) => (
                      <option key={voice} value={voice} className="bg-[#151b2b]">
                        Voix Gemini : {GEMINI_TTS_VOICE_LABELS[voice]}
                      </option>
                    ))}
                    <option value="browser" className="bg-[#151b2b]">
                      Voix navigateur (hors-ligne)
                    </option>
                  </select>
                  <span className="material-symbols-outlined pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-emerald-300 text-base">
                    expand_more
                  </span>
                </div>

                <button
                  type="button"
                  aria-pressed={autoSpeakTts}
                  onClick={() => {
                    const nextAuto = !autoSpeakTts;
                    lastAutoSpokenTurnIdRef.current =
                      turns.length > 0 ? turns[turns.length - 1].id : null;
                    setAutoSpeakTts(nextAuto);
                  }}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-mono font-semibold border flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50] ${
                    autoSpeakTts
                      ? 'bg-emerald-950/60 border-emerald-400/55 text-emerald-200'
                      : 'bg-[#151b2b] border-[#2d3548] text-[#d0c5af] hover:border-emerald-400/45'
                  }`}
                  title="Lire automatiquement chaque nouvelle traduction générée via la synthèse vocale TTS"
                >
                  <span className="material-symbols-outlined text-sm text-emerald-400">
                    {autoSpeakTts ? 'autoplay' : 'campaign'}
                  </span>
                  <span>{autoSpeakTts ? 'Auto-TTS actif' : 'Auto-TTS'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Error Alert Banner */}
        {errorMessage && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs flex items-start gap-2.5"
          >
            <span className="material-symbols-outlined text-base text-rose-400 shrink-0 mt-0.5">
              error
            </span>
            <div className="flex-1 leading-relaxed">{errorMessage}</div>
          </div>
        )}

        {/* Live Voice Controls & Real-Time Signal Meter */}
        <div className="p-4 rounded-2xl bg-gradient-to-br from-[#0d162a] via-[#121c33] to-[#0b1222] border border-[#d4af37]/35 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            {status === 'live' || status === 'connecting' ? (
              <button
                type="button"
                onClick={() => void stopLiveSession()}
                className="min-h-[42px] px-5 py-2.5 rounded-xl luxury-btn-ruby font-bold text-xs flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
              >
                <span className="material-symbols-outlined text-lg">stop_circle</span>
                <span>Arrêter la session</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startLiveSession()}
                className="min-h-[42px] px-5 py-2.5 rounded-xl luxury-btn-gold font-bold text-xs flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe088]"
              >
                <span className="material-symbols-outlined text-lg">mic</span>
                <span>Démarrer la traduction orale</span>
              </button>
            )}

            {(status === 'live' || status === 'connecting') && (
              <button
                type="button"
                onClick={handleToggleMicMute}
                className={`min-h-[42px] px-4 py-2.5 rounded-xl border text-xs font-mono font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50] ${
                  isMicMuted
                    ? 'bg-amber-950/50 border-amber-500/50 text-amber-200'
                    : 'bg-[#191f2f] border-[#d4af37]/30 text-[#dce2f8] hover:border-[#f2ca50]'
                }`}
              >
                <span className="material-symbols-outlined text-base">
                  {isMicMuted ? 'mic_off' : 'mic'}
                </span>
                <span>{isMicMuted ? 'Micro en pause' : 'Micro actif'}</span>
              </button>
            )}
          </div>

          {/* Microphone Input & Output Waveform Meter */}
          <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
            <div className="text-left sm:text-right">
              <span className="block text-xs font-semibold text-[#d4c78f]">
                {isModelSpeaking
                  ? `Voix traduite (${targetMeta.flag} ${targetMeta.labelFr})`
                  : status === 'live'
                  ? isMicMuted
                    ? 'Micro en pause · fin de phrase envoyée'
                    : `Parlez naturellement en ${sourceMeta.labelFr}`
                  : `${sourceMeta.flag} ${sourceMeta.labelFr} → ${targetMeta.flag} ${targetMeta.labelFr}`}
              </span>
              <span className="block text-[11px] font-mono tabular-nums text-[#99907c]">
                PCM 16 kHz → Voix 24 kHz · +5 XP par échange
              </span>
            </div>

            <div
              aria-hidden="true"
              className="h-10 px-2.5 rounded-xl bg-[#090f1d] border border-[#232a3a] flex items-center gap-1 shrink-0"
            >
              {meterBars.map((weight, idx) => {
                const activeStrength = isModelSpeaking
                  ? 0.5 + 0.45 * Math.abs(Math.sin(idx * 0.9))
                  : micLevel;
                const barHeight = Math.max(
                  4,
                  Math.min(28, Math.round(4 + activeStrength * weight * 28))
                );
                return (
                  <span
                    key={idx}
                    className={`w-1 rounded-full transition-all duration-75 ${
                      isModelSpeaking
                        ? 'bg-emerald-400'
                        : status === 'live' && !isMicMuted
                        ? 'bg-[#f2ca50]'
                        : 'bg-[#364159]'
                    }`}
                    style={{ height: `${barHeight}px` }}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* Guided Practice Phrases for the Active Language Pair */}
        <div className="rounded-xl bg-[#0b1222] border border-[#232a3a] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowPhrasePrompts((prev) => !prev)}
            className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-[#10182b] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50]"
          >
            <span className="text-xs font-semibold text-[#d4c78f] flex items-center gap-2">
              <span className="material-symbols-outlined text-base text-[#f2ca50]">menu_book</span>
              <span>
                Modèles d’entraînement oral ({sourceMeta.flag} → {targetMeta.flag}) · Pinyin / IPA inclus
              </span>
            </span>
            <span className="material-symbols-outlined text-base text-[#99907c]">
              {showPhrasePrompts ? 'expand_less' : 'expand_more'}
            </span>
          </button>

          {showPhrasePrompts && (
            <div className="p-3 pt-0 grid grid-cols-1 md:grid-cols-3 gap-2.5 border-t border-[#1b2234] mt-1 pt-3">
              {phrasePrompts.map((prompt) => {
                const isPreviewing = previewingPromptId === prompt.id;
                return (
                  <div
                    key={prompt.id}
                    className="p-3 rounded-xl bg-[#10182b] border border-[#232a3a] flex flex-col justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#99907c]">
                        <span className="text-[#f2ca50] font-semibold">{prompt.situation}</span>
                        <button
                          type="button"
                          onClick={() =>
                            handlePreviewPrompt(prompt.id, prompt.sourceText, prompt.speechLangTag)
                          }
                          className={`inline-flex items-center gap-1 cursor-pointer hover:text-[#f2ca50] ${
                            isPreviewing ? 'text-emerald-300 font-bold' : 'text-[#d4c78f]'
                          }`}
                          title="Écouter la phrase modèle"
                        >
                          <span className="material-symbols-outlined text-sm">
                            {isPreviewing ? 'graphic_eq' : 'volume_up'}
                          </span>
                          <span>Écouter</span>
                        </button>
                      </div>
                      <p className="text-xs font-medium text-[#dce2f8] leading-snug">
                        « {prompt.sourceText} »
                      </p>
                    </div>
                    <div className="pt-1.5 border-t border-[#1e273d] space-y-0.5 text-[11px]">
                      <p className="text-emerald-300/95 leading-snug">{prompt.targetHint}</p>
                      <p className="font-mono text-[#99907c] leading-snug">{prompt.phoneticHint}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Dual Bilingual Transcript Feed + Export + AI Coach */}
        <div className="rounded-2xl bg-[#090f1d] border border-[#232a3a] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#232a3a] flex flex-wrap items-center justify-between gap-2 bg-[#0d1527]">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-sm text-[#f2ca50]">subtitles</span>
              <span className="text-xs font-semibold text-[#d4c78f]">
                Transcription bilingue, réécoute 24 kHz &amp; coach IA
              </span>
            </div>
            <div className="flex items-center gap-3">
              {turns.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleExportTranscript}
                    className="text-xs font-mono text-[#d4c78f] hover:text-[#f2ca50] cursor-pointer flex items-center gap-1 whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-sm">download</span>
                    <span>Exporter (.txt)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTurns([])}
                    className="text-xs font-mono text-[#99907c] hover:text-rose-300 cursor-pointer flex items-center gap-1 whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-sm">delete_sweep</span>
                    <span>Effacer</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div
            ref={transcriptScrollRef}
            aria-live="polite"
            className={`p-4 space-y-3 overflow-y-auto ${
              isModal ? 'min-h-[220px] max-h-[340px]' : 'min-h-[200px] max-h-[320px]'
            }`}
          >
            {turns.length === 0 && !liveInputDraft && !liveOutputDraft ? (
              <div className="h-[168px] flex flex-col items-center justify-center text-center px-4 gap-2">
                <span className="material-symbols-outlined text-3xl text-[#f2ca50]/75">
                  graphic_eq
                </span>
                <p className="text-sm font-serif font-semibold text-[#dce2f8]">
                  Sélectionnez une paire ({LIVE_TRANSLATE_FEATURED_PAIRS.map((p) => p.shortLabel).join(' · ')}) puis parlez
                </p>
                <p className="text-xs text-[#99907c] max-w-lg leading-relaxed">
                  Traduction orale bidirectionnelle temps réel, réécoute vocale 24 kHz et analyse phonétique Pinyin / IPA par notre coach IA.
                </p>
              </div>
            ) : (
              <>
                {turns.map((turn) => {
                  const sMeta = getLiveTranslateLanguageMeta(turn.sourceLanguageCode);
                  const tMeta = getLiveTranslateLanguageMeta(turn.targetLanguageCode);
                  const isReplaying = replayingTurnId === turn.id;
                  const isCoaching = coachingTurnId === turn.id;
                  const coachErr = coachErrorsByTurn[turn.id];
                  const turnTtsKey = `turn:${turn.id}`;
                  const altTtsKey = `alt:${turn.id}`;
                  const isTurnTtsLoading = ttsLoadingKey === turnTtsKey;
                  const isTurnTtsSpeaking = ttsSpeakingKey === turnTtsKey;
                  const turnTtsErr = ttsErrorByKey[turnTtsKey];
                  const isAltTtsLoading = ttsLoadingKey === altTtsKey;
                  const isAltTtsSpeaking = ttsSpeakingKey === altTtsKey;
                  const altTtsErr = ttsErrorByKey[altTtsKey];
                  return (
                    <div
                      key={turn.id}
                      className="p-3.5 rounded-xl bg-[#11192c] border border-[#232a3a] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#99907c]">
                        <div className="flex items-center gap-2">
                          <span>
                            {sMeta.flag} → {tMeta.flag}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{turn.timestamp}</span>
                          {turn.latencyMs !== null && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-300 font-semibold">
                                {turn.latencyMs} ms
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-3 flex-wrap">
                          <button
                            type="button"
                            disabled={isCoaching}
                            onClick={() => void handleAnalyzeTurnWithCoach(turn)}
                            className="inline-flex items-center gap-1 text-[#f2ca50] hover:text-[#ffe088] disabled:opacity-50 cursor-pointer"
                          >
                            <span
                              className={`material-symbols-outlined text-xs ${
                                isCoaching ? 'animate-spin' : ''
                              }`}
                            >
                              {isCoaching ? 'sync' : 'psychology'}
                            </span>
                            <span>
                              {isCoaching
                                ? 'Analyse…'
                                : turn.coachAnalysis
                                ? 'Actualiser Coach'
                                : 'Coach Pinyin / IPA'}
                            </span>
                          </button>

                          {turn.audioChunks.length > 0 && (
                            <button
                              type="button"
                              onClick={() => void handleReplayTurn(turn)}
                              className={`inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                isReplaying
                                  ? 'text-emerald-300 font-bold'
                                  : 'text-[#d4c78f] hover:text-[#f2ca50]'
                              }`}
                            >
                              <span className="material-symbols-outlined text-xs">
                                {isReplaying ? 'graphic_eq' : 'volume_up'}
                              </span>
                              <span>{isReplaying ? 'Lecture…' : 'Réécouter'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleCopyTurn(turn)}
                            className="inline-flex items-center gap-1 text-[#d4c78f] hover:text-[#f2ca50] cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-xs">
                              {copiedTurnId === turn.id ? 'check' : 'content_copy'}
                            </span>
                            <span>{copiedTurnId === turn.id ? 'Copié' : 'Copier'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="p-2.5 rounded-lg bg-[#090f1d] border border-[#1f2940]">
                          <span className="block text-[11px] font-medium text-[#99907c] mb-1">
                            Parole ({sMeta.flag} {sMeta.labelFr})
                          </span>
                          <p className="text-xs sm:text-sm text-[#dce2f8] leading-relaxed">
                            {turn.inputText || '…'}
                          </p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-[#0d1d22] border border-emerald-500/30 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-emerald-300">
                              Traduction ({tMeta.flag} {tMeta.labelFr})
                            </span>
                            {enableTtsPlayback && turn.outputText.trim() && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleSpeakTranslationTts(
                                    turnTtsKey,
                                    turn.outputText,
                                    turn.targetLanguageCode
                                  )
                                }
                                aria-label={
                                  isTurnTtsSpeaking
                                    ? 'Arrêter la synthèse vocale de la traduction'
                                    : 'Écouter la traduction générée par synthèse vocale (TTS)'
                                }
                                className={`min-h-[28px] px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50] ${
                                  isTurnTtsSpeaking
                                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                    : isTurnTtsLoading
                                    ? 'bg-[#151b2b] border-[#f2ca50]/50 text-[#f2ca50]'
                                    : 'bg-[#091519] border-emerald-500/40 text-emerald-200 hover:border-[#f2ca50] hover:text-[#f2ca50]'
                                }`}
                              >
                                <span
                                  className={`material-symbols-outlined text-sm ${
                                    isTurnTtsLoading ? 'animate-spin' : ''
                                  }`}
                                >
                                  {isTurnTtsLoading
                                    ? 'sync'
                                    : isTurnTtsSpeaking
                                    ? 'stop_circle'
                                    : 'record_voice_over'}
                                </span>
                                <span>
                                  {isTurnTtsLoading
                                    ? 'Synthèse…'
                                    : isTurnTtsSpeaking
                                    ? 'Arrêter (TTS)'
                                    : 'Écouter (TTS)'}
                                </span>
                              </button>
                            )}
                          </div>
                          <p className="text-xs sm:text-sm text-emerald-100 leading-relaxed font-medium">
                            {turn.outputText || '…'}
                          </p>
                          {turnTtsErr && (
                            <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-md px-2.5 py-1.5">
                              <span>{turnTtsErr}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleSpeakTranslationTts(
                                    turnTtsKey,
                                    turn.outputText,
                                    turn.targetLanguageCode,
                                    true
                                  )
                                }
                                className="font-mono font-semibold text-[#f2ca50] hover:underline whitespace-nowrap cursor-pointer"
                              >
                                Lire avec la voix navigateur
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {coachErr && (
                        <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
                          {coachErr}
                        </p>
                      )}

                      {turn.coachAnalysis && (
                        <div className="p-3 rounded-lg bg-[#0c1426] border border-[#d4af37]/30 space-y-1.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#f2ca50]">
                              Coaching Phonétique &amp; Nuance
                            </span>
                            {turn.coachAnalysis.activeSkillsApplied.length > 0 && (
                              <span className="text-[10px] font-mono text-[#99907c]">
                                Skills : {turn.coachAnalysis.activeSkillsApplied.slice(0, 3).join(' · ')}
                              </span>
                            )}
                          </div>
                          {turn.coachAnalysis.phoneticNotation && (
                            <p className="font-mono text-emerald-300">
                              {turn.coachAnalysis.phoneticNotation}
                            </p>
                          )}
                          <p className="text-[#dce2f8] leading-relaxed">
                            {turn.coachAnalysis.pronunciationTipFr}
                          </p>
                          <p className="text-[#d0c5af]/85 leading-relaxed">
                            {turn.coachAnalysis.registerAndNuanceFr}
                          </p>
                          {turn.coachAnalysis.polishedAlternative && (
                            <div className="pt-1 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-[#f2ca50] font-medium">
                                  Formulation naturelle : {turn.coachAnalysis.polishedAlternative}
                                </p>
                                {enableTtsPlayback && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleSpeakTranslationTts(
                                        altTtsKey,
                                        turn.coachAnalysis!.polishedAlternative,
                                        turn.targetLanguageCode
                                      )
                                    }
                                    className={`min-h-[26px] px-2 py-0.5 rounded-lg border text-[11px] font-mono font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50] ${
                                      isAltTtsSpeaking
                                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                        : 'bg-[#151b2b] border-[#d4af37]/40 text-[#f2ca50] hover:border-[#f2ca50]'
                                    }`}
                                  >
                                    <span
                                      className={`material-symbols-outlined text-xs ${
                                        isAltTtsLoading ? 'animate-spin' : ''
                                      }`}
                                    >
                                      {isAltTtsLoading
                                        ? 'sync'
                                        : isAltTtsSpeaking
                                        ? 'stop_circle'
                                        : 'record_voice_over'}
                                    </span>
                                    <span>
                                      {isAltTtsLoading
                                        ? 'Synthèse…'
                                        : isAltTtsSpeaking
                                        ? 'Arrêter (TTS)'
                                        : 'Écouter (TTS)'}
                                    </span>
                                  </button>
                                )}
                              </div>
                              {altTtsErr && (
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-md px-2.5 py-1">
                                  <span>{altTtsErr}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleSpeakTranslationTts(
                                        altTtsKey,
                                        turn.coachAnalysis!.polishedAlternative,
                                        turn.targetLanguageCode,
                                        true
                                      )
                                    }
                                    className="font-mono font-semibold text-[#f2ca50] hover:underline whitespace-nowrap cursor-pointer"
                                  >
                                    Lire avec la voix navigateur
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {(liveInputDraft || liveOutputDraft) && (
                  <div className="p-3.5 rounded-xl bg-[#141f38] border border-[#f2ca50]/45 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#f2ca50]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#f2ca50] animate-pulse" />
                      <span>Interprétation orale en cours…</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="p-2.5 rounded-lg bg-[#090f1d] border border-[#1f2940]">
                        <span className="block text-[11px] font-medium text-[#99907c] mb-1">
                          Parole ({sourceMeta.flag} {sourceMeta.labelFr})
                        </span>
                        <p className="text-xs sm:text-sm text-[#dce2f8] leading-relaxed">
                          {liveInputDraft || 'Écoute…'}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[#0d1d22] border border-emerald-500/35">
                        <span className="block text-[11px] font-medium text-emerald-300 mb-1">
                          Traduction ({targetMeta.flag} {targetMeta.labelFr})
                        </span>
                        <p className="text-xs sm:text-sm text-emerald-100 leading-relaxed font-medium">
                          {liveOutputDraft || 'Interprétation…'}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
