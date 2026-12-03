import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LiveTranslationStudio } from './LiveTranslationStudio';

interface LiveTranslationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTurnTranslated?: (xpAwarded: number) => void;
}

export const LiveTranslationModal: React.FC<LiveTranslationModalProps> = ({
  isOpen,
  onClose,
  onTurnTranslated
}) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="live-translation-title"
          data-feature="live-translate"
          data-tts-enabled="true"
        >
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.98 }}
            transition={{ duration: 0.22 }}
            className="w-full max-w-4xl rounded-2xl luxury-card-surface border border-[#d4af37]/40 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
          >
            <LiveTranslationStudio
              variant="modal"
              active={isOpen}
              enableTtsPlayback
              onClose={onClose}
              onTurnTranslated={onTurnTranslated}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
