import React from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { ImageExportOrientation } from '../utils/imageExport';

interface SaveImageModalProps {
  isOpen: boolean;
  onSelectOrientation: (orientation: ImageExportOrientation) => void;
  onClose: () => void;
}

export const SaveImageModal: React.FC<SaveImageModalProps> = ({
  isOpen,
  onSelectOrientation,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-image-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-sm w-full p-6 space-y-4"
      >
        <h2
          id="save-image-modal-title"
          className="text-lg font-semibold text-slate-900"
        >
          Save as Image
        </h2>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onSelectOrientation('portrait')}
            className="min-h-[84px] p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 flex flex-col items-center justify-center gap-1.5 text-slate-900 transition-colors cursor-pointer"
          >
            <Smartphone className="w-5 h-5 text-slate-700" />
            <span className="text-sm font-semibold">Portrait</span>
            <span className="text-xs font-mono text-slate-500">720px</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectOrientation('landscape')}
            className="min-h-[84px] p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 flex flex-col items-center justify-center gap-1.5 text-slate-900 transition-colors cursor-pointer"
          >
            <Monitor className="w-5 h-5 text-slate-700" />
            <span className="text-sm font-semibold">Landscape</span>
            <span className="text-xs font-mono text-slate-500">1080px</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="min-h-[42px] w-full px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
};
