import React, { useEffect } from 'react';
import { DocumentAnalyzerStudio } from './DocumentAnalyzerStudio';

interface DocumentAnalyzerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAnalysisCompleted?: (xpAwarded: number) => void;
}

export const DocumentAnalyzerModal: React.FC<DocumentAnalyzerModalProps> = ({
  isOpen,
  onClose,
  onAnalysisCompleted
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Analyseur de Documents Gemini 4"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl relative shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-20 flex items-center justify-end px-4 pt-3 pb-1 bg-gradient-to-b from-[#070e1d] via-[#070e1d]/90 to-transparent">
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l'analyseur de documents"
            className="min-h-[36px] px-3 py-1.5 rounded-lg luxury-btn-surface text-xs font-semibold flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2ca50] cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">close</span>
            <span>Fermer</span>
          </button>
        </div>
        <DocumentAnalyzerStudio
          variant="modal"
          onAnalysisCompleted={onAnalysisCompleted}
        />
      </div>
    </div>
  );
};
