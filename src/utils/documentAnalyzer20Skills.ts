import {
  DOCUMENT_MAX_FILE_BYTES,
  resolveSupportedDocumentFormat,
  sanitizeDocumentFileName,
  type DocumentFamilyId
} from '../data/documentFormats';
import type { SkillAdminItem } from '../services/skillsService';
import { TWENTY_MASTER_SKILLS_META, type MasterSkillDescriptor } from './games20SkillsEngine';

export interface DocumentKeyPoint {
  title: string;
  detail: string;
  citation: string;
}

export interface DocumentStructuredTable {
  title: string;
  sourceLocation: string;
  headers: string[];
  rows: string[][];
}

export interface DocumentEntityMetric {
  label: string;
  value: string;
  category: string;
  context: string;
}

export interface DocumentVocabularyTerm {
  term: string;
  translationOrMeaningFr: string;
  contextExample: string;
}

export interface DocumentAnalysisResult {
  id: string;
  fileName: string;
  mimeType: string;
  family: DocumentFamilyId;
  fileSizeBytes: number;
  transportMode: 'inlineData' | 'filesApi';
  model: string;
  analyzedAt: string;
  documentTypeDetected: string;
  detectedLanguage: string;
  executiveSummary: string;
  keyPoints: DocumentKeyPoint[];
  structuredTables: DocumentStructuredTable[];
  entitiesAndMetrics: DocumentEntityMetric[];
  vocabularyHighlights: DocumentVocabularyTerm[];
  actionRecommendations: string[];
  suggestedQuestions: string[];
  activeSkillsApplied: string[];
  limitationsNote?: string;
}

export interface DocumentQaTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: string[];
  confidenceLabel?: string;
  timestamp: string;
  activeSkillsApplied?: string[];
}

export interface Document20SkillRole {
  descriptor: MasterSkillDescriptor;
  enabled: boolean;
  domain: 'ingestion' | 'extraction' | 'rag-qa' | 'security' | 'ux-export';
  roleInDocumentAnalyzerFr: string;
}

export interface Document20SkillsSummary {
  totalCount: number;
  enabledCount: number;
  readinessPct: number;
  entries: Document20SkillRole[];
}

const DOC_SKILL_ROLES: Record<
  string,
  { domain: Document20SkillRole['domain']; roleFr: string }
> = {
  'ai-agent-development': {
    domain: 'extraction',
    roleFr: 'Orchestration Gemini 4 Hydrogen avec schéma JSON strict & ancrage documentaire.'
  },
  'backend-architecture': {
    domain: 'ingestion',
    roleFr: 'Pipeline Express sécurisé avec routage dédié 28 Mo et gestion inlineData / Files API.'
  },
  'security-audit': {
    domain: 'security',
    roleFr: 'Validation stricte MIME/extension, assainissement des noms de fichiers et zéro fuite de clé API.'
  },
  'api-integration': {
    domain: 'ingestion',
    roleFr: 'Gestion résiliente du SDK Gemini serveur, nettoyage automatique des fichiers Files API et retry.'
  },
  'data-analytics': {
    domain: 'extraction',
    roleFr: 'Extraction structurée de tableaux, métriques chiffrées, dates et indicateurs comparatifs.'
  },
  'database-engineering': {
    domain: 'ux-export',
    roleFr: 'Historique local borné des rapports analysés sans surcharge binaires dans localStorage.'
  },
  'documentation-technical-writing': {
    domain: 'extraction',
    roleFr: 'Synthèse exécutive claire, points clés structurés et citations par page, feuille ou slide.'
  },
  'ui-ux-premium': {
    domain: 'ux-export',
    roleFr: 'Studio d’analyse haute lisibilité avec prévisualisation tabulaire et exports CSV/JSON/MD.'
  },
  'accessibility-i18n': {
    domain: 'rag-qa',
    roleFr: 'Navigation clavier complète, vocabulaires multilingues et réponses localisées en français.'
  },
  'frontend-development': {
    domain: 'ux-export',
    roleFr: 'Composant React modulaire avec lecture asynchrone Base64 et états de chargement transparents.'
  },
  'performance-optimization': {
    domain: 'ingestion',
    roleFr: 'Basculage automatique inlineData (<= 8 Mo) vers Gemini Files API (> 8 Mo) pour la latence.'
  },
  'animation-motion': {
    domain: 'ux-export',
    roleFr: 'Transitions fluides Framer Motion et respect de prefers-reduced-motion sur le dépôt de fichiers.'
  },
  'image-generation-vision': {
    domain: 'extraction',
    roleFr: 'Lecture multimodale des schémas, graphiques, slides visuelles et PDF scannés.'
  },
  'audio-music-intelligence': {
    domain: 'ux-export',
    roleFr: 'Réécoute vocale possible des synthèses et termes clés extraits du document.'
  },
  'video-storytelling': {
    domain: 'extraction',
    roleFr: 'Restitution narrative du fil conducteur des présentations PowerPoint et supports de cours.'
  },
  'flutter-mobile': {
    domain: 'ux-export',
    roleFr: 'Interface responsive mobile/tablette pour importer et interroger ses documents partout.'
  },
  'qa-testing': {
    domain: 'security',
    roleFr: 'Tests automatisés de validation MIME, tailles limites, schémas et non-fuite côté client.'
  },
  'debugging-code-review': {
    domain: 'security',
    roleFr: 'Propagation honnête des erreurs HTTP (400, 413, 415, 503) sans données factices.'
  },
  'product-management': {
    domain: 'rag-qa',
    roleFr: 'Glossaire linguistique et actions concrètes directement exploitables dans l’apprentissage.'
  },
  'devops-deployment': {
    domain: 'ingestion',
    roleFr: 'Isolation serveur de la clé API Gemini, télémétrie de transport et vérification TypeScript.'
  }
};

export function buildDocumentAnalyzer20SkillsSummary(
  registrySkills?: SkillAdminItem[]
): Document20SkillsSummary {
  const statusMap = new Map<string, boolean>();
  if (Array.isArray(registrySkills)) {
    for (const item of registrySkills) {
      statusMap.set(item.id, item.enabled);
    }
  }

  const entries: Document20SkillRole[] = TWENTY_MASTER_SKILLS_META.map((descriptor) => {
    const meta = DOC_SKILL_ROLES[descriptor.id] || {
      domain: 'extraction' as const,
      roleFr: 'Contribution active à l’analyse documentaire et à la qualité de restitution.'
    };
    const enabled = statusMap.has(descriptor.id)
      ? Boolean(statusMap.get(descriptor.id))
      : true;
    return {
      descriptor,
      enabled,
      domain: meta.domain,
      roleInDocumentAnalyzerFr: meta.roleFr
    };
  });

  const enabledCount = entries.filter((e) => e.enabled).length;
  return {
    totalCount: entries.length,
    enabledCount,
    readinessPct: Math.round((enabledCount / Math.max(1, entries.length)) * 100),
    entries
  };
}

export interface DocumentUploadPayload {
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  base64Data: string;
}

export async function prepareDocumentUploadPayload(file: File): Promise<DocumentUploadPayload> {
  const safeName = sanitizeDocumentFileName(file.name);
  const resolved = resolveSupportedDocumentFormat(safeName, file.type);

  if (!resolved) {
    throw new Error(
      `Format non supporté pour "${safeName}". Formats compatibles : PDF, Word (.docx/.doc/.odt/.rtf), Excel (.xlsx/.xls/.ods/.csv), Slides (.pptx/.ppt/.odp) et Texte/Données (.txt/.md/.json/.xml/.html).`
    );
  }
  if (file.size <= 0) {
    throw new Error('Le fichier sélectionné est vide (0 octet).');
  }
  if (file.size > DOCUMENT_MAX_FILE_BYTES) {
    throw new Error(
      `Le fichier dépasse la limite autorisée de 20 Mo (${(file.size / (1024 * 1024)).toFixed(1)} Mo).`
    );
  }

  const base64Data = await readFileAsBase64(file);
  return {
    fileName: safeName,
    mimeType: resolved.mimeType,
    fileSizeBytes: file.size,
    base64Data
  };
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      if (!base64) {
        reject(new Error('Impossible de lire le contenu binaire du fichier.'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => {
      reject(new Error('Erreur de lecture du fichier local.'));
    };
    reader.readAsDataURL(file);
  });
}

export async function analyzeUploadedDocument(params: {
  payload: DocumentUploadPayload;
  focusPrompt?: string;
  outputLanguage?: 'fr' | 'en' | 'zh';
  enabledSkillIds?: string[];
}): Promise<DocumentAnalysisResult> {
  const response = await fetch('/api/gemini/analyze-document', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      fileName: params.payload.fileName,
      mimeType: params.payload.mimeType,
      fileSizeBytes: params.payload.fileSizeBytes,
      base64Data: params.payload.base64Data,
      focusPrompt: params.focusPrompt?.trim() || '',
      outputLanguage: params.outputLanguage || 'fr',
      enabledSkillIds: params.enabledSkillIds
    })
  });

  const json = (await response.json().catch(() => ({}))) as Partial<DocumentAnalysisResult> & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      json.error || `Échec de l’analyse documentaire (HTTP ${response.status}).`
    );
  }
  return json as DocumentAnalysisResult;
}

export async function askDocumentGroundedQuestion(params: {
  payload: DocumentUploadPayload;
  question: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  outputLanguage?: 'fr' | 'en' | 'zh';
}): Promise<{
  answer: string;
  citations: string[];
  confidenceLabel: string;
  activeSkillsApplied: string[];
}> {
  const cleanQuestion = params.question.trim();
  if (!cleanQuestion) {
    throw new Error('Veuillez saisir une question sur le document.');
  }

  const response = await fetch('/api/gemini/document-qa', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      fileName: params.payload.fileName,
      mimeType: params.payload.mimeType,
      fileSizeBytes: params.payload.fileSizeBytes,
      base64Data: params.payload.base64Data,
      question: cleanQuestion,
      history: params.history.slice(-6),
      outputLanguage: params.outputLanguage || 'fr'
    })
  });

  const json = (await response.json().catch(() => ({}))) as {
    answer?: string;
    citations?: string[];
    confidenceLabel?: string;
    activeSkillsApplied?: string[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      json.error || `Impossible d’obtenir une réponse sur ce document (HTTP ${response.status}).`
    );
  }

  return {
    answer: json.answer || '',
    citations: Array.isArray(json.citations) ? json.citations : [],
    confidenceLabel: json.confidenceLabel || 'Ancré dans le document',
    activeSkillsApplied: Array.isArray(json.activeSkillsApplied) ? json.activeSkillsApplied : []
  };
}

export function exportDocumentAnalysisAsMarkdown(analysis: DocumentAnalysisResult): string {
  const lines: string[] = [
    `# Analyse Documentaire — ${analysis.fileName}`,
    `- **Type détecté** : ${analysis.documentTypeDetected}`,
    `- **MIME** : ${analysis.mimeType}`,
    `- **Langue du document** : ${analysis.detectedLanguage}`,
    `- **Modèle IA** : ${analysis.model} (${analysis.transportMode})`,
    `- **Date d'analyse** : ${analysis.analyzedAt}`,
    '',
    '## Synthèse Exécutive',
    analysis.executiveSummary,
    ''
  ];

  if (analysis.keyPoints.length > 0) {
    lines.push('## Points Clés');
    for (const kp of analysis.keyPoints) {
      lines.push(`- **${kp.title}** (${kp.citation || 'Document'}) : ${kp.detail}`);
    }
    lines.push('');
  }

  if (analysis.structuredTables.length > 0) {
    lines.push('## Données Structurées & Tableaux');
    for (const tbl of analysis.structuredTables) {
      lines.push(`### ${tbl.title} (${tbl.sourceLocation || 'Tableau'})`);
      if (tbl.headers.length > 0) {
        lines.push(`| ${tbl.headers.join(' | ')} |`);
        lines.push(`| ${tbl.headers.map(() => '---').join(' | ')} |`);
        for (const row of tbl.rows) {
          lines.push(`| ${tbl.headers.map((_, idx) => (row[idx] ?? '').replace(/\|/g, '/')).join(' | ')} |`);
        }
      }
      lines.push('');
    }
  }

  if (analysis.entitiesAndMetrics.length > 0) {
    lines.push('## Entités, Dates & Indicateurs');
    for (const item of analysis.entitiesAndMetrics) {
      lines.push(`- **${item.label}** (${item.category}) : ${item.value} — ${item.context}`);
    }
    lines.push('');
  }

  if (analysis.vocabularyHighlights.length > 0) {
    lines.push('## Vocabulaire & Notions Clés');
    for (const vocab of analysis.vocabularyHighlights) {
      lines.push(`- **${vocab.term}** → ${vocab.translationOrMeaningFr} *(Ex : ${vocab.contextExample})*`);
    }
    lines.push('');
  }

  if (analysis.actionRecommendations.length > 0) {
    lines.push('## Recommandations & Actions');
    for (const act of analysis.actionRecommendations) {
      lines.push(`- ${act}`);
    }
  }

  return lines.join('\n');
}

export function exportStructuredTableAsCsv(table: DocumentStructuredTable): string {
  const escapeCsvCell = (val: string): string => {
    const clean = String(val ?? '').replace(/\r?\n/g, ' ');
    if (/[",;]/.test(clean)) {
      return `"${clean.replace(/"/g, '""')}"`;
    }
    return clean;
  };
  const headerLine = table.headers.map(escapeCsvCell).join(',');
  const bodyLines = table.rows.map((row) =>
    table.headers.map((_, idx) => escapeCsvCell(row[idx] ?? '')).join(',')
  );
  return [headerLine, ...bodyLines].join('\n');
}

const DOC_HISTORY_STORAGE_KEY = 'eb_doc_analysis_history_v1';

export function loadSavedDocumentAnalyses(): DocumentAnalysisResult[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DOC_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 8) as DocumentAnalysisResult[];
  } catch {
    return [];
  }
}

export function saveDocumentAnalysisToHistory(
  analysis: DocumentAnalysisResult
): DocumentAnalysisResult[] {
  const current = loadSavedDocumentAnalyses().filter((item) => item.id !== analysis.id);
  const next = [analysis, ...current].slice(0, 8);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DOC_HISTORY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignorer si le quota localStorage est plein
    }
  }
  return next;
}
