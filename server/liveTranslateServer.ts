import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import {
  DEFAULT_TARGET_LANGUAGE_CODE,
  normalizeTargetLanguageCode
} from '../src/data/liveTranslateLanguages.ts';

export const LIVE_TRANSLATE_WS_PATH = '/ws/live-translate';
export const LIVE_TRANSLATE_MODEL = 'gemini-3.5-live-translate-preview';

export interface LiveTranslateConfigInput {
  targetLanguageCode: string;
  echoTargetLanguage?: boolean;
}

export type LiveTranslateServerEvent =
  | {
      type: 'ready';
      model: string;
      targetLanguageCode: string;
      echoTargetLanguage: boolean;
    }
  | { type: 'input_transcript'; text: string }
  | { type: 'output_transcript'; text: string }
  | { type: 'audio'; data: string; mimeType: string }
  | { type: 'interrupted' }
  | { type: 'turn_complete' }
  | { type: 'session_closed'; reason?: string }
  | { type: 'pong' }
  | { type: 'error'; status: number; code: string; message: string };

export function buildLiveTranslateConnectOptions(input: LiveTranslateConfigInput) {
  return {
    model: LIVE_TRANSLATE_MODEL,
    config: {
      responseModalities: [Modality.AUDIO],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      translationConfig: {
        targetLanguageCode: normalizeTargetLanguageCode(input.targetLanguageCode),
        echoTargetLanguage: Boolean(input.echoTargetLanguage)
      }
    }
  };
}

export function classifyLiveTranslateError(err: unknown): {
  status: number;
  code: string;
  message: string;
} {
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Erreur inconnue');
  const lower = rawMessage.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
    return {
      status: 400,
      code: 'API_KEY_INVALID',
      message: 'Clé API Google Gemini invalide. Vérifiez Settings > Secrets.'
    };
  }
  if (lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'Accès refusé au service Gemini Live Translation. Vérifiez Settings > Secrets.'
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: 'Quota API Google Gemini temporairement atteint. Réessayez dans quelques instants.'
    };
  }
  if (
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('503')
  ) {
    return {
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Le service Gemini Live Translation est momentanément saturé. Réessayez.'
    };
  }

  return {
    status: 502,
    code: 'LIVE_TRANSLATE_UPSTREAM_ERROR',
    message: rawMessage || 'Erreur de connexion au service Gemini Live Translation.'
  };
}

function sendJson(ws: WebSocket, payload: LiveTranslateServerEvent): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachLiveTranslateWebSocket(
  httpServer: {
    on: (
      event: 'upgrade',
      listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void
    ) => void;
  },
  getGeminiClient: () => GoogleGenAI | null
): void {
  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (clientWs: WebSocket, req: IncomingMessage) => {
    const reqUrl = new URL(req.url || LIVE_TRANSLATE_WS_PATH, 'http://localhost');
    let targetLanguageCode = normalizeTargetLanguageCode(
      reqUrl.searchParams.get('targetLanguageCode') || DEFAULT_TARGET_LANGUAGE_CODE
    );
    let echoTargetLanguage = reqUrl.searchParams.get('echoTargetLanguage') === 'true';

    const ai = getGeminiClient();
    if (!ai) {
      sendJson(clientWs, {
        type: 'error',
        status: 503,
        code: 'MISSING_GEMINI_API_KEY',
        message: 'Clé API Google Gemini manquante côté serveur (GEMINI_API_KEY).'
      });
      clientWs.close(1011, 'Missing GEMINI_API_KEY');
      return;
    }

    let clientClosed = false;
    let activeSession: Session | null = null;
    let sessionPromise: Promise<Session> | null = null;
    let sessionEpoch = 0;

    const closeUpstreamSession = (session: Session | null) => {
      if (!session) return;
      try {
        session.close();
      } catch {
        // Ignore close errors on already closed upstream sockets
      }
    };

    const connectUpstreamSession = (nextTargetCode: string, nextEcho: boolean) => {
      sessionEpoch += 1;
      const myEpoch = sessionEpoch;

      if (activeSession) {
        closeUpstreamSession(activeSession);
        activeSession = null;
      }

      targetLanguageCode = normalizeTargetLanguageCode(nextTargetCode);
      echoTargetLanguage = nextEcho;

      const options = buildLiveTranslateConnectOptions({
        targetLanguageCode,
        echoTargetLanguage
      });

      const connectingPromise = ai.live
        .connect({
          model: options.model,
          config: options.config,
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              if (clientClosed || myEpoch !== sessionEpoch) return;
              const content = message.serverContent;
              if (!content) return;

              if (content.inputTranscription?.text) {
                sendJson(clientWs, {
                  type: 'input_transcript',
                  text: content.inputTranscription.text
                });
              }

              if (content.outputTranscription?.text) {
                sendJson(clientWs, {
                  type: 'output_transcript',
                  text: content.outputTranscription.text
                });
              }

              if (content.interrupted) {
                sendJson(clientWs, { type: 'interrupted' });
              }

              for (const part of content.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendJson(clientWs, {
                    type: 'audio',
                    data: part.inlineData.data,
                    mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000'
                  });
                }
              }

              if (content.turnComplete) {
                sendJson(clientWs, { type: 'turn_complete' });
              }
            },
            onerror: (errEvent) => {
              if (clientClosed || myEpoch !== sessionEpoch) return;
              const errMsg =
                (errEvent as { message?: string; error?: unknown })?.message ||
                (errEvent as { error?: unknown })?.error ||
                'Erreur de flux Gemini Live Translation.';
              const details = classifyLiveTranslateError(errMsg);
              sendJson(clientWs, {
                type: 'error',
                status: details.status,
                code: details.code,
                message: details.message
              });
            },
            onclose: (closeEvent) => {
              if (clientClosed || myEpoch !== sessionEpoch) return;
              activeSession = null;
              sendJson(clientWs, {
                type: 'session_closed',
                reason: closeEvent?.reason || 'Session terminée par le serveur.'
              });
            }
          }
        })
        .then((session) => {
          if (clientClosed || myEpoch !== sessionEpoch) {
            closeUpstreamSession(session);
            throw new Error('Client WebSocket closed before session became ready');
          }
          activeSession = session;
          sendJson(clientWs, {
            type: 'ready',
            model: LIVE_TRANSLATE_MODEL,
            targetLanguageCode,
            echoTargetLanguage
          });
          return session;
        })
        .catch((err) => {
          if (!clientClosed && myEpoch === sessionEpoch) {
            const details = classifyLiveTranslateError(err);
            sendJson(clientWs, {
              type: 'error',
              status: details.status,
              code: details.code,
              message: details.message
            });
          }
          throw err;
        });

      sessionPromise = connectingPromise;
    };

    connectUpstreamSession(targetLanguageCode, echoTargetLanguage);

    clientWs.on('message', (rawData) => {
      if (clientClosed) return;
      let parsed: {
        type?: string;
        audio?: unknown;
        data?: unknown;
        targetLanguageCode?: unknown;
        echoTargetLanguage?: unknown;
      };
      try {
        parsed = JSON.parse(rawData.toString());
      } catch {
        sendJson(clientWs, {
          type: 'error',
          status: 400,
          code: 'INVALID_JSON',
          message: 'Charge utile WebSocket JSON invalide.'
        });
        return;
      }

      if (!parsed || typeof parsed !== 'object') return;

      if (parsed.type === 'ping') {
        sendJson(clientWs, { type: 'pong' });
        return;
      }

      if (parsed.type === 'switch_language') {
        const nextLang = normalizeTargetLanguageCode(parsed.targetLanguageCode);
        const nextEcho =
          typeof parsed.echoTargetLanguage === 'boolean'
            ? parsed.echoTargetLanguage
            : echoTargetLanguage;
        connectUpstreamSession(nextLang, nextEcho);
        return;
      }

      if (parsed.type === 'audio_stream_end') {
        sessionPromise
          ?.then((session) => {
            if (!clientClosed && session === activeSession) {
              session.sendRealtimeInput({ audioStreamEnd: true });
            }
          })
          .catch(() => {
            // Upstream error already forwarded
          });
        return;
      }

      const audioBase64 =
        typeof parsed.audio === 'string'
          ? parsed.audio
          : parsed.type === 'audio' && typeof parsed.data === 'string'
          ? parsed.data
          : null;

      if (audioBase64 && audioBase64.length > 0) {
        sessionPromise
          ?.then((session) => {
            if (!clientClosed && session === activeSession) {
              session.sendRealtimeInput({
                audio: {
                  data: audioBase64,
                  mimeType: 'audio/pcm;rate=16000'
                }
              });
            }
          })
          .catch(() => {
            // Upstream error already forwarded
          });
      }
    });

    const cleanupClient = () => {
      if (clientClosed) return;
      clientClosed = true;
      sessionEpoch += 1;
      closeUpstreamSession(activeSession);
      activeSession = null;
      sessionPromise = null;
    };

    clientWs.on('close', cleanupClient);
    clientWs.on('error', cleanupClient);
  });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const pathname = new URL(req.url || '/', 'http://localhost').pathname;
      if (pathname !== LIVE_TRANSLATE_WS_PATH) {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      // Ignore unrelated upgrade requests cleanly
    }
  });
}
