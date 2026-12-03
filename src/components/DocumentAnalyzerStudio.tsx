import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  DOCUMENT_ACCEPT_ATTRIBUTE,
  DOCUMENT_FAMILIES,
  formatDocumentSizeLabel,
  resolveSupportedDocumentFormat,
  selectGeminiTransportMode
} from '../data/documentFormats';
import {
  analyzeUploadedDocument,
  askDocumentGroundedQuestion,
  buildDocumentAnalyzer20SkillsSummary,
  exportDocumentAnalysisAsMarkdown,
  exportStructuredTableAsCsv,
  loadSavedDocumentAnalyses,
  prepareDocumentUploadPayload,
  saveDocumentAnalysisToHistory,
  type DocumentAnalysisResult,
  type DocumentQaTurn,
  type DocumentStructuredTable,
  type DocumentUploadPayload
} from '../utils/documentAnalyzer20Skills';
import { fetchSkillsRegistry, type SkillAdminItem } from '../services/skillsService';
import { speakText, stopSpeech } from '../services/speechService';

export interface DocumentAnalyzerStudioProps {
  variant?: 'dashboard' | 'modal';
  onExpandModal?: () => void;
  onAnalysisCompleted?: (xpAwarded: number) => void;
}

type AnalyzerResultTab = 'overview' | 'tables' | 'vocab' | 'qa';

export const DocumentAnalyzerStudio: React.FC<DocumentAnalyzerStudioProps> = ({
  variant = 'dashboard',
  onExpandModal,
  onAnalysisCompleted
}) => {
  const shouldReduceMotion = useReducedMotion();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const qaEndRef = useRef<HTMLDivElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadPayload, setUploadPayload] = useState<DocumentUploadPayload | null>(null);
  const [focusPrompt, setFocusPrompt] = useState('');
  const [outputLanguage, setOutputLanguage] = useState<'fr' | 'en' | 'zh'>('fr');

  const [isPreparingFile, setIsPreparingFile] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<DocumentAnalysisResult | null>(null);
  const [historyList, setHistoryList] = useState<DocumentAnalysisResult[]>(() =>
    loadSavedDocumentAnalyses()
  );
  const [activeTab, setActiveTab] = useState<AnalyzerResultTab>('overview');

  // Grounded Q&A state
  const [qaTurns, setQaTurns] = useState<DocumentQaTurn[]>([]);
  const [qaQuestion, setQaQuestion] = useState('');
  const [isAskingQa, setIsAskingQa] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);

  // 20 Master Skills Drawer synced with live /api/skills
  const [registrySkills, setRegistrySkills] = useState<SkillAdminItem[] | undefined>(undefined);
  const [show20SkillsDrawer, setShow20SkillsDrawer] = useState(false);
  const [showFormatsDrawer, setShowFormatsDrawer] = useState(false);
  const [isSpeakingSummary, setIsSpeakingSummary] = useState(false);

  useEffect(() => {
    let active = true;
    fetchSkillsRegistry()
      .then((snap) => {
        if (active && Array.isArray(snap.skills)) {
          setRegistrySkills(snap.skills);
        }
      })
      .catch(() => {
        // Fallback silencieux sur le profil statique si indisponible
      });
    return () => {
      active = false;
      stopSpeech();
    };
  }, []);

  const skillsSummary = useMemo(
    () => buildDocumentAnalyzer20SkillsSummary(registrySkills),
    [registrySkills]
  );

  const selectedFileFormat = useMemo(() => {
    if (!selectedFile) return null;
    return resolveSupportedDocumentFormat(selectedFile.name, selectedFile.type);
  }, [selectedFile]);

  const handleFileChosen = useCallback(async (file: File | null) => {
    if (!file) return;
    setErrorMessage(null);
    setQaError(null);
    setIsPreparingFile(true);
    try {
      const payload = await prepareDocumentUploadPayload(file);
      setSelectedFile(file);
      setUploadPayload(payload);
    } catch (err) {
      setSelectedFile(null);
      setUploadPayload(null);
      setErrorMessage(err instanceof Error ? err.message : 'Fichier incompatible.');
    } finally {
      setIsPreparingFile(false);
    }
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      const dropped = e.dataTransfer.files?.[0] || null;
      void handleFileChosen(dropped);
    },
    [handleFileChosen]
  );

  const handleAnalyze = async () => {
    if (!uploadPayload || isAnalyzing) return;
    setErrorMessage(null);
    setQaError(null);
    setIsAnalyzing(true);
    try {
      const enabledSkillIds = skillsSummary.entries
        .filter((e) => e.enabled)
        .map((e) => e.descriptor.id);

      const result = await analyzeUploadedDocument({
        payload: uploadPayload,
        focusPrompt,
        outputLanguage,
        enabledSkillIds
      });

      setAnalysis(result);
      setQaTurns([]);
      setActiveTab('overview');
      setHistoryList(saveDocumentAnalysisToHistory(result));
      onAnalysisCompleted?.(15);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Impossible d’analyser ce document.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAskQuestion = async (overrideQuestion?: string) => {
    const q = (overrideQuestion ?? qaQuestion).trim();
    if (!q || isAskingQa) return;

    if (!uploadPayload) {
      setQaError(
        'Le fichier source doit être sélectionné dans la session active pour interroger son contenu brut.'
      );
      return;
    }

    setQaError(null);
    const userTurn: DocumentQaTurn = {
      id: `qa-u-${Date.now()}`,
      role: 'user',
      content: q,
      timestamp: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    };
    const nextHistory = [...qaTurns, userTurn];
    setQaTurns(nextHistory);
    if (!overrideQuestion) {
      setQaQuestion('');
    }
    setIsAskingQa(true);

    try {
      const answerRes = await askDocumentGroundedQuestion({
        payload: uploadPayload,
        question: q,
        history: qaTurns.map((t) => ({ role: t.role, content: t.content })),
        outputLanguage
      });

      const assistantTurn: DocumentQaTurn = {
        id: `qa-a-${Date.now()}`,
        role: 'assistant',
        content: answerRes.answer,
        citations: answerRes.citations,
        confidenceLabel: answerRes.confidenceLabel,
        activeSkillsApplied: answerRes.activeSkillsApplied,
        timestamp: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
      };
      setQaTurns((prev) => [...prev, assistantTurn]);
      requestAnimationFrame(() => {
        qaEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    } catch (err) {
      setQaError(
        err instanceof Error ? err.message : 'Erreur lors de la réponse Q&A sur le document.'
      );
    } finally {
      setIsAskingQa(false);
    }
  };

  const triggerDownload = (content: string, fileName: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportMarkdown = () => {
    if (!analysis) return;
    const md = exportDocumentAnalysisAsMarkdown(analysis);
    const baseName = analysis.fileName.replace(/\.[^/.]+$/, '');
    triggerDownload(md, `${baseName}-analyse.md`, 'text/markdown;charset=utf-8');
  };

  const handleExportJson = () => {
    if (!analysis) return;
    const baseName = analysis.fileName.replace(/\.[^/.]+$/, '');
    triggerDownload(
      JSON.stringify(analysis, null, 2),
      `${baseName}-analyse.json`,
      'application/json;charset=utf-8'
    );
  };

  const handleExportTableCsv = (table: DocumentStructuredTable, index: number) => {
    const csv = exportStructuredTableAsCsv(table);
    triggerDownload(csv, `tableau-${index + 1}.csv`, 'text/csv;charset=utf-8');
  };

  const handleSpeakSummary = () => {
    if (!analysis?.executiveSummary) return;
    if (isSpeakingSummary) {
      stopSpeech();
      setIsSpeakingSummary(false);
      return;
    }
    setIsSpeakingSummary(true);
    const langTag = outputLanguage === 'en' ? 'en-GB' : outputLanguage === 'zh' ? 'zh-CN' : 'fr-FR';
    speakText(analysis.executiveSummary, langTag as 'en-GB' | 'en-US', analysis.id, {
      onEnd: () => setIsSpeakingSummary(false),
      onError: () => setIsSpeakingSummary(false)
    });
  };

  const hasBinaryForCurrentAnalysis = Boolean(
    uploadPayload && analysis && uploadPayload.fileName === analysis.fileName
  );

  return (
    <div
      className={`w-full rounded-2xl luxury-card-surface p-5 sm:p-6 flex flex-col gap-5 select-text ${
        variant === 'modal' ? 'border border-[#f2ca50]/35' : ''
      }`}
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl luxury-btn-sapphire flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-2xl text-[#38bdf8]">description</span>
          </div>
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#d4c78f]">
              <span className="text-[#38bdf8] font-semibold">Gemini 4 Hydrogen</span>
              <span aria-hidden="true">·</span>
              <span>PDF · Word · Excel · Slides · Données</span>
            </div>
            <h3 className="font-serif text-lg sm:text-xl font-bold text-[#dce2f8] tracking-tight">
              Analyseur de Documents & Extraction Structurée
            </h3>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowFormatsDrawer((prev) => !prev)}
            className="min-h-[36px] px-3 py-1.5 rounded-lg luxury-btn-surface text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8] cursor-pointer"
          >
            <span className="material-symbols-outlined text-base text-[#38bdf8]">folder_open</span>
            <span>Formats compatibles (17)</span>
          </button>

          <button
            type="button"
            onClick={() => setShow20SkillsDrawer((prev) => !prev)}
            className="min-h-[36px] px-3 py-1.5 rounded-lg luxury-btn-amber-soft text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50] cursor-pointer"
          >
            <span className="material-symbols-outlined text-base text-[#f2ca50]">checklist</span>
            <span className="font-mono tabular-nums">
              {skillsSummary.enabledCount}/{skillsSummary.totalCount} Skills
            </span>
          </button>

          {variant === 'dashboard' && onExpandModal && (
            <button
              type="button"
              onClick={onExpandModal}
              aria-label="Ouvrir l'analyseur de documents en plein écran"
              className="min-h-[36px] px-3 py-1.5 rounded-lg luxury-btn-surface text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50] cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">open_in_full</span>
              <span>Plein écran</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Compatible Formats Matrix */}
      <AnimatePresence initial={false}>
        {showFormatsDrawer && (
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="rounded-xl luxury-hairline-panel p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {DOCUMENT_FAMILIES.map((fam) => (
                <div key={fam.id} className="flex flex-col gap-1 border-l-2 pl-3" style={{ borderColor: fam.accentHex }}>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#dce2f8]">
                    <span className="material-symbols-outlined text-base" style={{ color: fam.accentHex }}>
                      {fam.icon}
                    </span>
                    <span>{fam.labelFr}</span>
                  </div>
                  <span className="text-[11px] font-mono text-[#d0c5af]/85">{fam.extensionsLabel}</span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Collapsible 20 Master Skills Integration Matrix */}
      <AnimatePresence initial={false}>
        {show20SkillsDrawer && (
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="rounded-xl luxury-hairline-panel p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 border-b border-[#232a3a] pb-2">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-base text-[#f2ca50]">auto_awesome</span>
                  <span className="text-xs font-bold text-[#dce2f8]">
                    Architecture Documentaire propulsée par les {skillsSummary.totalCount} Master Skills
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#f2ca50] font-bold">
                  {skillsSummary.readinessPct}% actifs
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                {skillsSummary.entries.map((entry) => (
                  <div
                    key={entry.descriptor.id}
                    className={`rounded-lg px-3 py-2 border flex items-start gap-2.5 ${
                      entry.enabled
                        ? 'bg-[#0b1220]/70 border-[#232a3a]'
                        : 'bg-[#0b1220]/30 border-[#232a3a]/40 opacity-60'
                    }`}
                  >
                    <span
                      className="material-symbols-outlined text-base mt-0.5 shrink-0"
                      style={{ color: entry.descriptor.accentHex }}
                    >
                      {entry.descriptor.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#dce2f8] truncate">
                          {entry.descriptor.title}
                        </span>
                        <span
                          className={`text-[10px] font-mono shrink-0 ${
                            entry.enabled ? 'text-emerald-400' : 'text-[#99907c]'
                          }`}
                        >
                          {entry.enabled ? 'ACTIF' : 'INACTIF'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#d0c5af]/80 leading-snug mt-0.5">
                        {entry.roleInDocumentAnalyzerFr}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Upload Dropzone & Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          aria-label="Sélectionner ou déposer un document PDF, Word, Excel, Slides ou fichier compatible"
          className={`lg:col-span-7 rounded-xl border-2 border-dashed p-5 flex flex-col sm:flex-row items-center gap-4 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50] ${
            isDragging
              ? 'border-[#f2ca50] bg-[#f2ca50]/10'
              : uploadPayload
              ? 'border-emerald-400/50 bg-[#0b1323]/80'
              : 'border-[#333c4d] bg-[#0b1323]/60 hover:border-[#f2ca50]/60'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={DOCUMENT_ACCEPT_ATTRIBUTE}
            className="hidden"
            onChange={(e) => {
              const chosen = e.target.files?.[0] || null;
              void handleFileChosen(chosen);
              e.target.value = '';
            }}
          />

          <div
            className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 bg-[#151e32] border border-[#2a3346]"
          >
            <span
              className="material-symbols-outlined text-2xl"
              style={{ color: selectedFileFormat?.accentHex || '#f2ca50' }}
            >
              {isPreparingFile ? 'progress_activity' : selectedFileFormat?.icon || 'upload_file'}
            </span>
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left">
            {uploadPayload ? (
              <>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <span className="text-sm font-bold text-[#dce2f8] truncate max-w-[260px]">
                    {uploadPayload.fileName}
                  </span>
                  <span className="text-[11px] font-mono text-emerald-400">
                    {formatDocumentSizeLabel(uploadPayload.fileSizeBytes)}
                  </span>
                </div>
                <p className="text-xs text-[#d0c5af]/85 mt-1 font-mono truncate">
                  {uploadPayload.mimeType} · Mode{' '}
                  {selectGeminiTransportMode(uploadPayload.fileSizeBytes) === 'filesApi'
                    ? 'Gemini Files API'
                    : 'InlineData direct'}
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold text-[#dce2f8]">
                  Glissez-déposez un document ou cliquez pour parcourir
                </p>
                <p className="text-xs text-[#99907c] mt-1">
                  PDF, Word (.docx/.doc/.odt/.rtf), Excel (.xlsx/.xls/.ods/.csv), Slides (.pptx/.ppt/.odp), TXT, MD, JSON — max 20 Mo
                </p>
              </>
            )}
          </div>
        </div>

        {/* Prompt & Output Language Controls */}
        <div className="lg:col-span-5 rounded-xl luxury-hairline-panel p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="doc-output-lang" className="text-xs font-semibold text-[#d0c5af]">
              Langue de restitution
            </label>
            <select
              id="doc-output-lang"
              value={outputLanguage}
              onChange={(e) => setOutputLanguage(e.target.value as 'fr' | 'en' | 'zh')}
              className="rounded-lg bg-[#0b1220] border border-[#2b3446] px-2.5 py-1.5 text-xs font-semibold text-[#dce2f8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50]"
            >
              <option value="fr">Français</option>
              <option value="en">English</option>
              <option value="zh">中文 (Mandarin)</option>
            </select>
          </div>

          <input
            type="text"
            value={focusPrompt}
            onChange={(e) => setFocusPrompt(e.target.value)}
            maxLength={350}
            placeholder="Consigne optionnelle (ex : Extraire chiffres clés & vocabulaire)..."
            aria-label="Consigne d'analyse optionnelle"
            className="w-full rounded-lg bg-[#0b1220] border border-[#2b3446] px-3 py-2 text-xs text-[#dce2f8] placeholder:text-[#7f8799] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50]"
          />

          <button
            type="button"
            onClick={handleAnalyze}
            disabled={!uploadPayload || isAnalyzing || isPreparingFile}
            className="w-full min-h-[40px] px-4 py-2 rounded-lg luxury-btn-gold text-xs font-bold whitespace-nowrap shrink-0 flex items-center justify-center gap-2 disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe088] cursor-pointer"
          >
            <span className={`material-symbols-outlined text-base ${isAnalyzing ? 'animate-spin' : ''}`}>
              {isAnalyzing ? 'sync' : 'auto_awesome'}
            </span>
            <span>{isAnalyzing ? 'Analyse Gemini 4 en cours…' : 'Analyser le document'}</span>
          </button>
        </div>
      </div>

      {/* Honest Error Surface */}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-200"
        >
          <span className="material-symbols-outlined text-base text-rose-400 shrink-0 mt-0.5">
            error
          </span>
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Recent Saved Analyses Selector */}
      {historyList.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <span className="text-[11px] font-mono text-[#99907c] shrink-0">Historique :</span>
          {historyList.map((item) => {
            const isCurrent = analysis?.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setAnalysis(item);
                  setActiveTab('overview');
                  setQaTurns([]);
                  setQaError(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 border transition-colors cursor-pointer ${
                  isCurrent
                    ? 'border-[#f2ca50]/60 bg-[#f2ca50]/15 text-[#f2ca50] font-semibold'
                    : 'border-[#232a3a] bg-[#0b1220]/60 text-[#d0c5af] hover:text-[#dce2f8]'
                }`}
              >
                <span className="material-symbols-outlined text-sm">description</span>
                <span className="max-w-[160px] truncate">{item.fileName}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Structured Analysis Output */}
      {analysis && (
        <div className="flex flex-col gap-4 border-t border-[#232a3a] pt-4">
          {/* Document Report Sub-Header & Exports */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex flex-col gap-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#d4c78f]">
                <span>{analysis.documentTypeDetected}</span>
                <span aria-hidden="true">·</span>
                <span>Langue : {analysis.detectedLanguage}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDocumentSizeLabel(analysis.fileSizeBytes)}</span>
              </div>
              <h4 className="font-serif text-base sm:text-lg font-bold text-[#dce2f8] truncate">
                {analysis.fileName}
              </h4>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSpeakSummary}
                className="min-h-[34px] px-3 py-1 rounded-lg luxury-btn-surface text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm text-[#f2ca50]">
                  {isSpeakingSummary ? 'stop_circle' : 'volume_up'}
                </span>
                <span>{isSpeakingSummary ? 'Stop' : 'Écouter synthèse'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="min-h-[34px] px-3 py-1 rounded-lg luxury-btn-surface text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm text-[#38bdf8]">download</span>
                <span>Markdown</span>
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="min-h-[34px] px-3 py-1 rounded-lg luxury-btn-surface text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm text-emerald-400">data_object</span>
                <span>JSON</span>
              </button>
            </div>
          </div>

          {/* Result View Navigation Tabs */}
          <div className="flex items-center gap-1.5 border-b border-[#232a3a] overflow-x-auto no-scrollbar">
            {[
              { id: 'overview' as const, label: 'Synthèse & Points Clés', icon: 'summarize' },
              {
                id: 'tables' as const,
                label: `Tableaux & Données (${analysis.structuredTables.length})`,
                icon: 'table_chart'
              },
              {
                id: 'vocab' as const,
                label: `Vocabulaire & Actions (${analysis.vocabularyHighlights.length})`,
                icon: 'school'
              },
              { id: 'qa' as const, label: 'Questions Q&A Document', icon: 'forum' }
            ].map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#f2ca50] text-[#f2ca50]'
                      : 'border-transparent text-[#d0c5af]/80 hover:text-[#dce2f8]'
                  }`}
                >
                  <span className="material-symbols-outlined text-base">{tab.icon}</span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: Executive Summary, Key Points, Entities */}
          {activeTab === 'overview' && (
            <div className="flex flex-col gap-4">
              <div className="rounded-xl luxury-hairline-panel p-4 flex flex-col gap-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#f2ca50]">
                  Synthèse exécutive
                </span>
                <p className="text-sm text-[#dce2f8] leading-relaxed">
                  {analysis.executiveSummary || 'Aucune synthèse générée.'}
                </p>
                {analysis.limitationsNote && (
                  <p className="text-xs text-amber-300/90 mt-1 border-t border-[#232a3a] pt-2">
                    Note : {analysis.limitationsNote}
                  </p>
                )}
              </div>

              {analysis.keyPoints.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-bold text-[#dce2f8]">
                    Points Clés Sourcés ({analysis.keyPoints.length})
                  </span>
                  <div className="divide-y divide-[#232a3a] rounded-xl luxury-hairline-panel">
                    {analysis.keyPoints.map((kp, idx) => (
                      <div key={`kp-${idx}`} className="p-3.5 flex flex-col gap-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#dce2f8]">{kp.title}</span>
                          <span className="text-[11px] font-mono text-[#38bdf8]">
                            {kp.citation}
                          </span>
                        </div>
                        <p className="text-xs text-[#d0c5af] leading-relaxed">{kp.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {analysis.entitiesAndMetrics.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-bold text-[#dce2f8]">
                    Indicateurs, Dates & Entités Clés
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {analysis.entitiesAndMetrics.map((metric, idx) => (
                      <div
                        key={`metric-${idx}`}
                        className="rounded-xl luxury-hairline-panel p-3 flex flex-col gap-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#d0c5af] truncate">
                            {metric.label}
                          </span>
                          <span className="text-[10px] font-mono text-[#f2ca50] shrink-0">
                            {metric.category}
                          </span>
                        </div>
                        <span className="text-sm font-bold font-mono tabular-nums text-[#dce2f8]">
                          {metric.value}
                        </span>
                        <span className="text-[11px] text-[#99907c] line-clamp-2">
                          {metric.context}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Structured Tables with CSV export */}
          {activeTab === 'tables' && (
            <div className="flex flex-col gap-4">
              {analysis.structuredTables.length === 0 ? (
                <div className="rounded-xl luxury-hairline-panel p-6 text-center text-xs text-[#d0c5af]">
                  Aucun tableau structuré explicite n’a été détecté dans ce document. Consultez l’onglet Synthèse pour les métriques extraites.
                </div>
              ) : (
                analysis.structuredTables.map((table, tblIdx) => (
                  <div
                    key={`tbl-${tblIdx}`}
                    className="rounded-xl luxury-hairline-panel overflow-hidden flex flex-col"
                  >
                    <div className="px-4 py-3 border-b border-[#232a3a] flex flex-wrap items-center justify-between gap-2 bg-[#0b1220]/70">
                      <div>
                        <h5 className="text-xs font-bold text-[#dce2f8]">{table.title}</h5>
                        <span className="text-[11px] font-mono text-[#99907c]">
                          {table.sourceLocation} · {table.rows.length} ligne(s)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleExportTableCsv(table, tblIdx)}
                        className="min-h-[30px] px-2.5 py-1 rounded-lg luxury-btn-emerald text-[11px] font-semibold whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-sm">table_view</span>
                        <span>Exporter CSV</span>
                      </button>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#232a3a] bg-[#0f172a]">
                            {table.headers.map((header, hIdx) => (
                              <th
                                key={`th-${hIdx}`}
                                className="px-3 py-2 font-semibold text-[#f2ca50] whitespace-nowrap"
                              >
                                {header}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#232a3a]/70">
                          {table.rows.map((row, rIdx) => (
                            <tr key={`tr-${rIdx}`} className="hover:bg-[#162038]/50">
                              {table.headers.map((_, cIdx) => (
                                <td
                                  key={`td-${rIdx}-${cIdx}`}
                                  className="px-3 py-2 text-[#dce2f8] font-mono tabular-nums whitespace-nowrap"
                                >
                                  {row[cIdx] ?? '—'}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: Vocabulary & Actionable Recommendations */}
          {activeTab === 'vocab' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 flex flex-col gap-2">
                <span className="text-xs font-bold text-[#dce2f8]">
                  Vocabulaire & Notions Extraits
                </span>
                {analysis.vocabularyHighlights.length === 0 ? (
                  <div className="rounded-xl luxury-hairline-panel p-4 text-xs text-[#99907c]">
                    Aucun terme spécifique extrait pour ce document.
                  </div>
                ) : (
                  <div className="divide-y divide-[#232a3a] rounded-xl luxury-hairline-panel">
                    {analysis.vocabularyHighlights.map((item, vIdx) => (
                      <div key={`vocab-${vIdx}`} className="p-3.5 flex items-start justify-between gap-3">
                        <div className="flex flex-col gap-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-[#f2ca50]">{item.term}</span>
                            <span className="text-xs text-[#dce2f8]">
                              → {item.translationOrMeaningFr}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#99907c] italic">
                            « {item.contextExample} »
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Écouter le terme ${item.term}`}
                          onClick={() => speakText(item.term, 'en-GB', `doc-v-${vIdx}`)}
                          className="w-8 h-8 rounded-lg luxury-btn-surface flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-sm text-[#f2ca50]">
                            volume_up
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 flex flex-col gap-2">
                <span className="text-xs font-bold text-[#dce2f8]">
                  Recommandations & Actions
                </span>
                <div className="rounded-xl luxury-hairline-panel p-4 flex flex-col gap-2.5">
                  {analysis.actionRecommendations.length === 0 ? (
                    <span className="text-xs text-[#99907c]">Aucune action suggérée.</span>
                  ) : (
                    analysis.actionRecommendations.map((act, aIdx) => (
                      <div key={`act-${aIdx}`} className="flex items-start gap-2 text-xs text-[#dce2f8]">
                        <span className="material-symbols-outlined text-sm text-emerald-400 shrink-0 mt-0.5">
                          check_circle
                        </span>
                        <span className="leading-relaxed">{act}</span>
                      </div>
                    ))
                  )}

                  {analysis.activeSkillsApplied.length > 0 && (
                    <div className="pt-3 mt-1 border-t border-[#232a3a] flex flex-col gap-1">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-[#99907c]">
                        Skills appliqués à cette analyse
                      </span>
                      <p className="text-[11px] text-[#d4c78f] leading-relaxed">
                        {analysis.activeSkillsApplied.join(' · ')}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Grounded Q&A */}
          {activeTab === 'qa' && (
            <div className="flex flex-col gap-3">
              {!hasBinaryForCurrentAnalysis && (
                <div className="rounded-xl border border-amber-400/40 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200 flex items-center gap-2">
                  <span className="material-symbols-outlined text-base text-amber-400">info</span>
                  <span>
                    Cet élément provient de l’historique : sélectionnez à nouveau le fichier pour poser des questions en direct sur son contenu complet.
                  </span>
                </div>
              )}

              {analysis.suggestedQuestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-mono text-[#99907c]">Suggestions :</span>
                  {analysis.suggestedQuestions.map((sq, sIdx) => (
                    <button
                      key={`sq-${sIdx}`}
                      type="button"
                      disabled={!hasBinaryForCurrentAnalysis || isAskingQa}
                      onClick={() => void handleAskQuestion(sq)}
                      className="px-3 py-1.5 rounded-lg luxury-btn-surface text-xs text-[#dce2f8] text-left disabled:opacity-45 cursor-pointer"
                    >
                      {sq}
                    </button>
                  ))}
                </div>
              )}

              <div className="rounded-xl luxury-hairline-panel p-4 flex flex-col gap-3 max-h-80 overflow-y-auto">
                {qaTurns.length === 0 ? (
                  <p className="text-xs text-[#99907c] text-center py-4">
                    Posez une question précise sur une page, un chiffre, une feuille Excel ou une diapositive du document.
                  </p>
                ) : (
                  qaTurns.map((turn) => (
                    <div
                      key={turn.id}
                      className={`rounded-xl p-3 flex flex-col gap-1.5 ${
                        turn.role === 'user'
                          ? 'bg-[#17223a] border border-[#2c3b5a] ml-6'
                          : 'bg-[#0b1220] border border-[#232a3a] mr-6'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#99907c]">
                        <span className="font-bold text-[#f2ca50]">
                          {turn.role === 'user' ? 'Vous' : 'Gemini 4 Hydrogen · Sourcé'}
                        </span>
                        <span>{turn.timestamp}</span>
                      </div>
                      <p className="text-xs text-[#dce2f8] leading-relaxed whitespace-pre-line">
                        {turn.content}
                      </p>
                      {turn.citations && turn.citations.length > 0 && (
                        <div className="text-[11px] font-mono text-[#38bdf8] pt-1 border-t border-[#232a3a]/60">
                          Sources : {turn.citations.join(' · ')}
                        </div>
                      )}
                    </div>
                  ))
                )}
                <div ref={qaEndRef} />
              </div>

              {qaError && (
                <div className="text-xs text-rose-300 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm">error</span>
                  <span>{qaError}</span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAskQuestion();
                }}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <input
                  type="text"
                  value={qaQuestion}
                  onChange={(e) => setQaQuestion(e.target.value)}
                  disabled={!hasBinaryForCurrentAnalysis || isAskingQa}
                  placeholder="Posez votre question ancrée dans ce document…"
                  aria-label="Question sur le document analysé"
                  className="flex-1 rounded-lg bg-[#0b1220] border border-[#2b3446] px-3.5 py-2.5 text-xs text-[#dce2f8] placeholder:text-[#7f8799] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50]"
                />
                <button
                  type="submit"
                  disabled={!hasBinaryForCurrentAnalysis || !qaQuestion.trim() || isAskingQa}
                  className="min-h-[40px] px-4 py-2 rounded-lg luxury-btn-gold text-xs font-bold whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
                >
                  <span className={`material-symbols-outlined text-base ${isAskingQa ? 'animate-spin' : ''}`}>
                    {isAskingQa ? 'sync' : 'send'}
                  </span>
                  <span>{isAskingQa ? 'Recherche…' : 'Interroger'}</span>
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
