import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DOCUMENT_ACCEPT_ATTRIBUTE,
  DOCUMENT_INLINE_LIMIT_BYTES,
  DOCUMENT_MAX_FILE_BYTES,
  formatDocumentSizeLabel,
  resolveSupportedDocumentFormat,
  sanitizeDocumentFileName,
  selectGeminiTransportMode,
  SUPPORTED_DOCUMENT_FORMATS
} from '../src/data/documentFormats.ts';
import {
  buildDocumentAnalyzer20SkillsSummary,
  exportDocumentAnalysisAsMarkdown,
  exportStructuredTableAsCsv,
  type DocumentAnalysisResult
} from '../src/utils/documentAnalyzer20Skills.ts';
import {
  DOCUMENT_ANALYZER_MODEL,
  validateIncomingDocumentPayload
} from '../server/documentAnalyzerServer.ts';

const WORKSPACE_ROOT = process.cwd();

describe('Gemini 4 Hydrogen Document & File Analyzer', () => {
  it('supports PDF, Word, Excel, Slides, and compatible document MIME types while rejecting unsafe extensions', () => {
    assert.ok(SUPPORTED_DOCUMENT_FORMATS.length >= 17);
    assert.ok(DOCUMENT_ACCEPT_ATTRIBUTE.includes('.pdf'));
    assert.ok(DOCUMENT_ACCEPT_ATTRIBUTE.includes('.docx'));
    assert.ok(DOCUMENT_ACCEPT_ATTRIBUTE.includes('.xlsx'));
    assert.ok(DOCUMENT_ACCEPT_ATTRIBUTE.includes('.pptx'));
    assert.ok(DOCUMENT_ACCEPT_ATTRIBUTE.includes('.csv'));
    assert.ok(DOCUMENT_ACCEPT_ATTRIBUTE.includes('.md'));

    assert.equal(resolveSupportedDocumentFormat('rapport.pdf')?.mimeType, 'application/pdf');
    assert.equal(
      resolveSupportedDocumentFormat('contrat.docx')?.mimeType,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    assert.equal(
      resolveSupportedDocumentFormat('budget.xlsx')?.mimeType,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    assert.equal(
      resolveSupportedDocumentFormat('presentation.pptx')?.mimeType,
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    );
    assert.equal(resolveSupportedDocumentFormat('data.csv', 'application/octet-stream')?.mimeType, 'text/csv');
    assert.equal(resolveSupportedDocumentFormat('notes.odt')?.family, 'word');
    assert.equal(resolveSupportedDocumentFormat('sheet.ods')?.family, 'excel');
    assert.equal(resolveSupportedDocumentFormat('deck.odp')?.family, 'slides');

    // Disallowed / dangerous formats must return null
    assert.equal(resolveSupportedDocumentFormat('payload.exe'), null);
    assert.equal(resolveSupportedDocumentFormat('script.sh'), null);
    assert.equal(resolveSupportedDocumentFormat('macro.bat'), null);
  });

  it('sanitizes filenames against path traversal and selects inlineData vs Files API by size', () => {
    assert.equal(sanitizeDocumentFileName('../../etc/secret-report.pdf'), 'secret-report.pdf');
    assert.equal(sanitizeDocumentFileName('C:\\Users\\admin\\budget 2026.xlsx'), 'budget 2026.xlsx');

    assert.equal(selectGeminiTransportMode(1024), 'inlineData');
    assert.equal(selectGeminiTransportMode(DOCUMENT_INLINE_LIMIT_BYTES), 'inlineData');
    assert.equal(selectGeminiTransportMode(DOCUMENT_INLINE_LIMIT_BYTES + 1), 'filesApi');

    assert.equal(formatDocumentSizeLabel(512), '512 o');
    assert.equal(formatDocumentSizeLabel(2048), '2.0 Ko');
    assert.equal(formatDocumentSizeLabel(2 * 1024 * 1024), '2.00 Mo');
  });

  it('validates incoming server document payloads cleanly (400, 413, 415) without bypassing allowlists', () => {
    const sampleB64 = Buffer.from('Hello PDF Document').toString('base64');
    const valid = validateIncomingDocumentPayload({
      fileName: 'cours-anglais.pdf',
      mimeType: 'application/pdf',
      base64Data: sampleB64
    });
    assert.equal(valid.fileName, 'cours-anglais.pdf');
    assert.equal(valid.format.mimeType, 'application/pdf');
    assert.equal(valid.transportMode, 'inlineData');

    assert.throws(
      () =>
        validateIncomingDocumentPayload({
          fileName: 'virus.exe',
          mimeType: 'application/octet-stream',
          base64Data: sampleB64
        }),
      (err: Error & { statusCode?: number }) => err.statusCode === 415
    );

    assert.throws(
      () =>
        validateIncomingDocumentPayload({
          fileName: 'empty.pdf',
          mimeType: 'application/pdf',
          base64Data: ''
        }),
      (err: Error & { statusCode?: number }) => err.statusCode === 400
    );

    const oversizedB64 = Buffer.alloc(DOCUMENT_MAX_FILE_BYTES + 1024, 65).toString('base64');
    assert.throws(
      () =>
        validateIncomingDocumentPayload({
          fileName: 'huge.pdf',
          mimeType: 'application/pdf',
          base64Data: oversizedB64
        }),
      (err: Error & { statusCode?: number }) => err.statusCode === 413
    );
  });

  it('integrates all 20 Master Skills and produces valid Markdown and CSV exports', () => {
    const fullSummary = buildDocumentAnalyzer20SkillsSummary();
    assert.equal(fullSummary.totalCount, 20);
    assert.equal(fullSummary.enabledCount, 20);
    assert.equal(fullSummary.readinessPct, 100);
    assert.ok(fullSummary.entries.every((entry) => entry.roleInDocumentAnalyzerFr.length > 15));

    const partialSummary = buildDocumentAnalyzer20SkillsSummary([
      {
        id: 'security-audit',
        name: 'security-audit',
        title: 'Audit de Sécurité Applicative',
        tier: 'master',
        category: 'quality-security',
        source: 'workspace',
        skillFilePath: 'public/assets/aistudio/SKILL.md',
        runtimeReadable: true,
        priority: 95,
        enabled: false,
        description: '',
        triggers: [],
        antiTriggers: [],
        loadedInRuntime: false,
        instructionBytes: 100,
        runtimeStatusReason: 'Disabled'
      }
    ]);
    assert.equal(partialSummary.enabledCount, 19);
    assert.equal(partialSummary.readinessPct, 95);

    const csv = exportStructuredTableAsCsv({
      title: 'Budget Q1',
      sourceLocation: 'Feuille 1',
      headers: ['Poste', 'Montant', 'Note'],
      rows: [['Traduction', '1 250 €', 'Inclut "FR, ZH"']]
    });
    assert.ok(csv.includes('Poste,Montant,Note'));
    assert.ok(csv.includes('"Inclut ""FR, ZH"""'));

    const sampleAnalysis: DocumentAnalysisResult = {
      id: 'doc-test-1',
      fileName: 'synthese.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      family: 'slides',
      fileSizeBytes: 42000,
      transportMode: 'inlineData',
      model: DOCUMENT_ANALYZER_MODEL,
      analyzedAt: '2026-12-03T10:00:00.000Z',
      documentTypeDetected: 'Présentation Slides',
      detectedLanguage: 'Français / Anglais',
      executiveSummary: 'Présentation stratégique sur les objectifs annuels.',
      keyPoints: [{ title: 'Objectif 1', detail: 'Doubler la pratique orale.', citation: 'Slide 3' }],
      structuredTables: [],
      entitiesAndMetrics: [],
      vocabularyHighlights: [],
      actionRecommendations: ['Planifier 20 min par jour'],
      suggestedQuestions: ['Quel est le budget ?'],
      activeSkillsApplied: ['Analyse de Données & Dataviz']
    };
    const md = exportDocumentAnalysisAsMarkdown(sampleAnalysis);
    assert.ok(md.includes('# Analyse Documentaire — synthese.pptx'));
    assert.ok(md.includes('gemini-4-hydrogen'));
    assert.ok(md.includes('Slide 3'));
  });

  it('enforces Gemini 4 Hydrogen server-only isolation, model rules, and Dashboard wiring', () => {
    assert.equal(DOCUMENT_ANALYZER_MODEL, 'gemini-4-hydrogen');

    const studioSrc = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/components/DocumentAnalyzerStudio.tsx'),
      'utf8'
    );
    const utilsSrc = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/utils/documentAnalyzer20Skills.ts'),
      'utf8'
    );
    const serverDocSrc = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'server/documentAnalyzerServer.ts'),
      'utf8'
    );
    const serverSrc = fs.readFileSync(path.join(WORKSPACE_ROOT, 'server.ts'), 'utf8');
    const dashboardSrc = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/components/DashboardView.tsx'),
      'utf8'
    );
    const appSrc = fs.readFileSync(path.join(WORKSPACE_ROOT, 'src/App.tsx'), 'utf8');

    // Client never imports @google/genai or touches GEMINI_API_KEY
    assert.ok(!studioSrc.includes("from '@google/genai'"));
    assert.ok(!utilsSrc.includes("from '@google/genai'"));
    assert.ok(!studioSrc.includes('GEMINI_API_KEY'));
    assert.ok(!utilsSrc.includes('GEMINI_API_KEY'));

    // Server uses gemini-4-hydrogen, Files API + inlineData, and avoids deprecated config options
    assert.ok(serverDocSrc.includes("DOCUMENT_ANALYZER_MODEL = 'gemini-4-hydrogen'"));
    assert.ok(serverDocSrc.includes('ai.files.upload'));
    assert.ok(serverDocSrc.includes('ai.files.delete'));
    assert.ok(serverDocSrc.includes('inlineData'));
    assert.ok(!serverDocSrc.includes('temperature'));
    assert.ok(!serverDocSrc.includes('topP'));
    assert.ok(!serverDocSrc.includes('topK'));
    assert.ok(!serverDocSrc.includes('thinkingBudget'));

    // Route-scoped 30mb JSON limit preserves 32kb limit for other endpoints
    assert.ok(serverSrc.includes("express.json({ limit: '30mb' })"));
    assert.ok(serverSrc.includes("express.json({ limit: '32kb' })"));
    assert.ok(serverSrc.includes('registerDocumentAnalyzerRoutes'));

    // Dashboard & App wiring
    assert.ok(dashboardSrc.includes('DocumentAnalyzerStudio'));
    assert.ok(dashboardSrc.includes("'docs-analyzer'"));
    assert.ok(dashboardSrc.includes('handleJumpToDocAnalyzer'));
    assert.ok(appSrc.includes('DocumentAnalyzerModal'));
  });
});
