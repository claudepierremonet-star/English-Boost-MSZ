import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import type { Request, Response } from 'express';
import {
  DOCUMENT_MAX_FILE_BYTES,
  resolveSupportedDocumentFormat,
  sanitizeDocumentFileName,
  selectGeminiTransportMode,
  type SupportedDocumentFormat
} from '../src/data/documentFormats.ts';
import { selectAndLoadSkillsForTask } from '../skills/skillsStore.ts';
import type {
  DocumentAnalysisResult,
  DocumentEntityMetric,
  DocumentKeyPoint,
  DocumentStructuredTable,
  DocumentVocabularyTerm
} from '../src/utils/documentAnalyzer20Skills.ts';

export const DOCUMENT_ANALYZER_MODEL = 'gemini-4-hydrogen';

export interface ValidatedDocumentInput {
  fileName: string;
  format: SupportedDocumentFormat;
  buffer: Buffer;
  base64Data: string;
  transportMode: 'inlineData' | 'filesApi';
}

export function validateIncomingDocumentPayload(body: unknown): ValidatedDocumentInput {
  const payload = (body || {}) as {
    fileName?: unknown;
    mimeType?: unknown;
    base64Data?: unknown;
  };

  if (typeof payload.fileName !== 'string' || !payload.fileName.trim()) {
    const err = new Error('Nom du fichier manquant.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const fileName = sanitizeDocumentFileName(payload.fileName);
  const reportedMime = typeof payload.mimeType === 'string' ? payload.mimeType : '';
  const format = resolveSupportedDocumentFormat(fileName, reportedMime);

  if (!format) {
    const err = new Error(
      `Format ou type MIME non autorisé pour "${fileName}". Formats acceptés : PDF, Word, Excel, PowerPoint Slides, CSV, TXT, MD, JSON, RTF, ODT, ODS, ODP, XML, HTML.`
    );
    (err as Error & { statusCode?: number }).statusCode = 415;
    throw err;
  }

  if (typeof payload.base64Data !== 'string' || !payload.base64Data.trim()) {
    const err = new Error('Contenu base64 du document manquant.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  // Strip optional data URI prefix if sent
  const rawB64 = payload.base64Data.trim();
  const commaIdx = rawB64.indexOf(',');
  const cleanBase64 = (commaIdx >= 0 ? rawB64.slice(commaIdx + 1) : rawB64).replace(/\s+/g, '');

  if (!cleanBase64 || !/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    const err = new Error('Encodage base64 invalide.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.byteLength <= 0) {
    const err = new Error('Le document décodé est vide (0 octet).');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  if (buffer.byteLength > DOCUMENT_MAX_FILE_BYTES) {
    const err = new Error(
      `Taille maximale dépassée (${(buffer.byteLength / (1024 * 1024)).toFixed(1)} Mo > 20 Mo).`
    );
    (err as Error & { statusCode?: number }).statusCode = 413;
    throw err;
  }

  return {
    fileName,
    format,
    buffer,
    base64Data: cleanBase64,
    transportMode: selectGeminiTransportMode(buffer.byteLength)
  };
}

async function prepareGeminiFilePart(
  ai: GoogleGenAI,
  validated: ValidatedDocumentInput
): Promise<{
  part:
    | { inlineData: { mimeType: string; data: string } }
    | { fileData: { fileUri: string; mimeType: string } };
  cleanup: () => Promise<void>;
}> {
  if (validated.transportMode === 'inlineData') {
    return {
      part: {
        inlineData: {
          mimeType: validated.format.mimeType,
          data: validated.base64Data
        }
      },
      cleanup: async () => {}
    };
  }

  const fileBlob = new Blob([new Uint8Array(validated.buffer)], {
    type: validated.format.mimeType
  });
  let uploaded = await ai.files.upload({
    file: fileBlob,
    config: {
      mimeType: validated.format.mimeType,
      displayName: validated.fileName
    }
  });

  // Poll up to 8 seconds if file state is still PROCESSING
  const maxPolls = 8;
  for (let i = 0; i < maxPolls; i++) {
    if (!uploaded.state || uploaded.state === 'ACTIVE') {
      break;
    }
    if (uploaded.state === 'FAILED') {
      throw new Error('Le traitement du fichier volumineux via Gemini Files API a échoué.');
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
    if (uploaded.name) {
      uploaded = await ai.files.get({ name: uploaded.name });
    }
  }

  if (!uploaded.uri) {
    throw new Error("Gemini Files API n'a pas renvoyé d'URI de fichier valide.");
  }

  const uploadedName = uploaded.name;
  return {
    part: {
      fileData: {
        fileUri: uploaded.uri,
        mimeType: uploaded.mimeType || validated.format.mimeType
      }
    },
    cleanup: async () => {
      if (uploadedName) {
        await ai.files.delete({ name: uploadedName }).catch(() => {});
      }
    }
  };
}

function getOutputLanguageLabel(code: unknown): { code: 'fr' | 'en' | 'zh'; label: string } {
  if (code === 'en') return { code: 'en', label: 'anglais' };
  if (code === 'zh') return { code: 'zh', label: 'chinois mandarin simplifié (avec pinyin utile)' };
  return { code: 'fr', label: 'français' };
}

function loadActiveDocumentSkills(workspaceRoot: string): string[] {
  try {
    const selection = selectAndLoadSkillsForTask(
      workspaceRoot,
      'analyse document pdf word excel slides extraction donnees structurees securite qualite',
      { maxResults: 8 }
    );
    const titles = selection.selection.selected.map((entry) => entry.skill.title);
    return titles.length > 0
      ? titles
      : ['Architecture Backend Sécurisée', 'Analyse de Données & Dataviz', 'Audit de Sécurité Applicative'];
  } catch {
    return ['Architecture Backend Sécurisée', 'Analyse de Données & Dataviz', 'Audit de Sécurité Applicative'];
  }
}

export function registerDocumentAnalyzerRoutes(params: {
  app: {
    post: (path: string, handler: (req: Request, res: Response) => Promise<void> | void) => void;
  };
  workspaceRoot: string;
  createGeminiClient: () => GoogleGenAI | null;
  getHttpStatusFromError: (err: unknown) => { status: number; message: string };
}): void {
  const { app, workspaceRoot, createGeminiClient, getHttpStatusFromError } = params;

  app.post('/api/gemini/analyze-document', async (req: Request, res: Response) => {
    let validated: ValidatedDocumentInput;
    try {
      validated = validateIncomingDocumentPayload(req.body);
    } catch (validationErr) {
      const code =
        typeof (validationErr as Error & { statusCode?: number }).statusCode === 'number'
          ? (validationErr as Error & { statusCode: number }).statusCode
          : 400;
      res.status(code).json({
        error:
          validationErr instanceof Error
            ? validationErr.message
            : 'Requête documentaire invalide.'
      });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'MISSING_GEMINI_API_KEY',
        error:
          'Clé API Google Gemini non configurée côté serveur. Ajoutez GEMINI_API_KEY dans Settings > Secrets.'
      });
      return;
    }

    const body = (req.body || {}) as { focusPrompt?: unknown; outputLanguage?: unknown };
    const focusPrompt =
      typeof body.focusPrompt === 'string' ? body.focusPrompt.trim().slice(0, 500) : '';
    const outLang = getOutputLanguageLabel(body.outputLanguage);
    const activeSkillsApplied = loadActiveDocumentSkills(workspaceRoot);

    let cleanup = async () => {};
    try {
      const prepared = await prepareGeminiFilePart(ai, validated);
      cleanup = prepared.cleanup;

      const instructionLines = [
        `Analyse intégralement le fichier fourni ("${validated.fileName}", type MIME ${validated.format.mimeType}, famille ${validated.format.familyLabelFr}).`,
        `Rédige toutes les explications et synthèses en ${outLang.label}, tout en conservant les valeurs chiffrées, termes exacts, citations et données du document original.`,
        focusPrompt
          ? `Consigne prioritaire de l'utilisateur : "${focusPrompt}".`
          : 'Extrais : 1) une synthèse exécutive claire, 2) les points clés avec référence de page/slide/feuille/section, 3) les tableaux structurés pertinents, 4) les entités/dates/métriques importantes, 5) un glossaire de termes clés pour l’apprenant, 6) des recommandations d’action et questions pertinentes.',
        "Règle impérative d'intégrité : n'invente jamais de chiffres, dates, feuilles ou sections absents du document. Si le document ne contient pas de tableau explicite, synthétise uniquement les couples structurés présents ou retourne une liste vide pour structuredTables."
      ];

      const response = await ai.models.generateContent({
        model: DOCUMENT_ANALYZER_MODEL,
        contents: [
          {
            role: 'user',
            parts: [prepared.part, { text: instructionLines.join('\n') }]
          }
        ],
        config: {
          systemInstruction:
            "Tu es un analyste documentaire senior et ingénieur d'extraction structurée pour English Boost MSZ. Tu analyses fidèlement les fichiers PDF, Word (.docx/.doc/.odt/.rtf), Excel/CSV (.xlsx/.xls/.ods/.csv), PowerPoint/Slides (.pptx/.ppt/.odp) et fichiers texte/données (.txt/.md/.json/.xml/.html). Chaque réponse respecte strictement le schéma JSON fourni et reste strictement ancrée dans le fichier envoyé.",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              documentTypeDetected: {
                type: Type.STRING,
                description: 'Nature du document (ex: Rapport financier Excel, Présentation Slides, Contrat PDF, Cours Word).'
              },
              detectedLanguage: {
                type: Type.STRING,
                description: 'Langue principale détectée dans le fichier.'
              },
              executiveSummary: {
                type: Type.STRING,
                description: 'Synthèse exécutive claire et dense (3 à 6 phrases).'
              },
              keyPoints: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    detail: { type: Type.STRING },
                    citation: {
                      type: Type.STRING,
                      description: 'Page, diapositive, feuille ou section exacte d’origine.'
                    }
                  },
                  required: ['title', 'detail', 'citation']
                }
              },
              structuredTables: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    sourceLocation: { type: Type.STRING },
                    headers: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING }
                    },
                    rows: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING }
                      }
                    }
                  },
                  required: ['title', 'sourceLocation', 'headers', 'rows']
                }
              },
              entitiesAndMetrics: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    value: { type: Type.STRING },
                    category: {
                      type: Type.STRING,
                      description: 'Date, Montant, KPI, Organisation, Personne ou Concept.'
                    },
                    context: { type: Type.STRING }
                  },
                  required: ['label', 'value', 'category', 'context']
                }
              },
              vocabularyHighlights: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    term: { type: Type.STRING },
                    translationOrMeaningFr: { type: Type.STRING },
                    contextExample: { type: Type.STRING }
                  },
                  required: ['term', 'translationOrMeaningFr', 'contextExample']
                }
              },
              actionRecommendations: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              suggestedQuestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              limitationsNote: {
                type: Type.STRING,
                description: 'Optionnel : mention si une section ou image scannée est peu lisible.'
              }
            },
            required: [
              'documentTypeDetected',
              'detectedLanguage',
              'executiveSummary',
              'keyPoints',
              'structuredTables',
              'entitiesAndMetrics',
              'vocabularyHighlights',
              'actionRecommendations',
              'suggestedQuestions'
            ]
          }
        }
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Réponse vide reçue de Gemini 4 Hydrogen.');
      }

      const parsed = JSON.parse(rawText) as {
        documentTypeDetected?: string;
        detectedLanguage?: string;
        executiveSummary?: string;
        keyPoints?: DocumentKeyPoint[];
        structuredTables?: DocumentStructuredTable[];
        entitiesAndMetrics?: DocumentEntityMetric[];
        vocabularyHighlights?: DocumentVocabularyTerm[];
        actionRecommendations?: string[];
        suggestedQuestions?: string[];
        limitationsNote?: string;
      };

      const result: DocumentAnalysisResult = {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        fileName: validated.fileName,
        mimeType: validated.format.mimeType,
        family: validated.format.family,
        fileSizeBytes: validated.buffer.byteLength,
        transportMode: validated.transportMode,
        model: DOCUMENT_ANALYZER_MODEL,
        analyzedAt: new Date().toISOString(),
        documentTypeDetected:
          typeof parsed.documentTypeDetected === 'string' && parsed.documentTypeDetected.trim()
            ? parsed.documentTypeDetected.trim()
            : validated.format.label,
        detectedLanguage:
          typeof parsed.detectedLanguage === 'string' && parsed.detectedLanguage.trim()
            ? parsed.detectedLanguage.trim()
            : 'Multilingue',
        executiveSummary:
          typeof parsed.executiveSummary === 'string' ? parsed.executiveSummary.trim() : '',
        keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, 12) : [],
        structuredTables: Array.isArray(parsed.structuredTables)
          ? parsed.structuredTables.slice(0, 6).map((tbl) => ({
              title: String(tbl.title || 'Tableau extrait'),
              sourceLocation: String(tbl.sourceLocation || 'Document'),
              headers: Array.isArray(tbl.headers) ? tbl.headers.map(String).slice(0, 12) : [],
              rows: Array.isArray(tbl.rows)
                ? tbl.rows.slice(0, 40).map((r) => (Array.isArray(r) ? r.map(String) : []))
                : []
            }))
          : [],
        entitiesAndMetrics: Array.isArray(parsed.entitiesAndMetrics)
          ? parsed.entitiesAndMetrics.slice(0, 14)
          : [],
        vocabularyHighlights: Array.isArray(parsed.vocabularyHighlights)
          ? parsed.vocabularyHighlights.slice(0, 10)
          : [],
        actionRecommendations: Array.isArray(parsed.actionRecommendations)
          ? parsed.actionRecommendations.map(String).slice(0, 8)
          : [],
        suggestedQuestions: Array.isArray(parsed.suggestedQuestions)
          ? parsed.suggestedQuestions.map(String).slice(0, 5)
          : [],
        activeSkillsApplied,
        limitationsNote:
          typeof parsed.limitationsNote === 'string' && parsed.limitationsNote.trim()
            ? parsed.limitationsNote.trim()
            : undefined
      };

      res.json(result);
    } catch (err) {
      const { status, message } = getHttpStatusFromError(err);
      res.status(status).json({ error: message });
    } finally {
      await cleanup();
    }
  });

  app.post('/api/gemini/document-qa', async (req: Request, res: Response) => {
    let validated: ValidatedDocumentInput;
    try {
      validated = validateIncomingDocumentPayload(req.body);
    } catch (validationErr) {
      const code =
        typeof (validationErr as Error & { statusCode?: number }).statusCode === 'number'
          ? (validationErr as Error & { statusCode: number }).statusCode
          : 400;
      res.status(code).json({
        error:
          validationErr instanceof Error
            ? validationErr.message
            : 'Document invalide pour le Q&A.'
      });
      return;
    }

    const body = (req.body || {}) as {
      question?: unknown;
      history?: unknown;
      outputLanguage?: unknown;
    };
    const question =
      typeof body.question === 'string' ? body.question.trim().slice(0, 1200) : '';
    if (!question) {
      res.status(400).json({ error: 'Veuillez poser une question valide sur le document.' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'MISSING_GEMINI_API_KEY',
        error:
          'Clé API Google Gemini non configurée côté serveur. Ajoutez GEMINI_API_KEY dans Settings > Secrets.'
      });
      return;
    }

    const outLang = getOutputLanguageLabel(body.outputLanguage);
    const activeSkillsApplied = loadActiveDocumentSkills(workspaceRoot);

    const historyLines = Array.isArray(body.history)
      ? body.history
          .slice(-6)
          .filter(
            (item): item is { role: string; content: string } =>
              Boolean(item) &&
              typeof item === 'object' &&
              typeof (item as { content?: unknown }).content === 'string'
          )
          .map(
            (item) =>
              `${item.role === 'assistant' ? 'Assistant' : 'Utilisateur'} : ${item.content.slice(0, 400)}`
          )
      : [];

    let cleanup = async () => {};
    try {
      const prepared = await prepareGeminiFilePart(ai, validated);
      cleanup = prepared.cleanup;

      const promptParts = [
        `Document analysé : "${validated.fileName}" (${validated.format.mimeType}).`,
        historyLines.length > 0 ? `Historique récent :\n${historyLines.join('\n')}` : '',
        `Question de l'utilisateur : "${question}"`,
        `Réponds en ${outLang.label} en t'appuyant UNIQUEMENT sur le contenu réel du fichier fourni. Cite les pages, diapositives, feuilles Excel ou sections concernées. Si l'information n'est pas présente dans le document, dis-le explicitement.`
      ]
        .filter(Boolean)
        .join('\n\n');

      const response = await ai.models.generateContent({
        model: DOCUMENT_ANALYZER_MODEL,
        contents: [
          {
            role: 'user',
            parts: [prepared.part, { text: promptParts }]
          }
        ],
        config: {
          systemInstruction:
            "Tu réponds aux questions d'un utilisateur exclusivement à partir du document joint. Tu cites précisément les emplacements du fichier et tu signales toute information absente sans jamais inventer.",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: {
                type: Type.STRING,
                description: 'Réponse claire, précise et strictement ancrée dans le fichier.'
              },
              citations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Liste courte des pages, slides, feuilles ou sections utilisées.'
              },
              confidenceLabel: {
                type: Type.STRING,
                description: 'Ex: "Directement sourcé", "Synthèse multi-sections", ou "Non présent dans le document".'
              }
            },
            required: ['answer', 'citations', 'confidenceLabel']
          }
        }
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Réponse Q&A vide de Gemini 4 Hydrogen.');
      }

      const parsed = JSON.parse(rawText) as {
        answer?: string;
        citations?: string[];
        confidenceLabel?: string;
      };

      res.json({
        answer: typeof parsed.answer === 'string' ? parsed.answer.trim() : '',
        citations: Array.isArray(parsed.citations) ? parsed.citations.map(String).slice(0, 6) : [],
        confidenceLabel:
          typeof parsed.confidenceLabel === 'string' && parsed.confidenceLabel.trim()
            ? parsed.confidenceLabel.trim()
            : 'Ancré dans le document',
        activeSkillsApplied
      });
    } catch (err) {
      const { status, message } = getHttpStatusFromError(err);
      res.status(status).json({ error: message });
    } finally {
      await cleanup();
    }
  });
}
