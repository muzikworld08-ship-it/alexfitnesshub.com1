import React, { useState } from "react";
import { X, ChevronLeft, ChevronRight, FileText, Download, ShieldCheck, Eye } from "lucide-react";
import { PrintablePdfProduct } from "../../types/printablePdf";

interface PdfPreviewModalProps {
  product: PrintablePdfProduct | null;
  isOpen: boolean;
  onClose: () => void;
  onBuyNow?: () => void;
}

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
  product,
  isOpen,
  onClose,
  onBuyNow,
}) => {
  const [currentPageIndex, setCurrentPageIndex] = useState(0);

  if (!isOpen || !product) return null;

  const rawPages =
    product.images && product.images.length > 0
      ? product.images
      : product.previewPages && product.previewPages.length > 0
        ? product.previewPages
        : product.coverImage
          ? [product.coverImage]
          : [];
  const pages = rawPages.filter(Boolean).slice(0, 6);

  const currentPreview = pages[currentPageIndex] || product.coverImage || "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 dark:bg-black/85 backdrop-blur-xs animate-in fade-in duration-200" onClick={onClose}>
      <div 
        className="relative w-full max-w-4xl bg-white dark:bg-[#121216] rounded-3xl shadow-2xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden flex flex-col max-h-[92vh] text-[#171717] dark:text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="p-4 sm:p-5 border-b border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between bg-[#F7F7F7] dark:bg-[#0B0B0F]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-red-500/15 text-[#E53935] border border-red-500/30 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-[#171717] dark:text-white truncate">
                {product.title}
              </h3>
              <p className="text-xs text-[#555555] dark:text-neutral-400 font-mono">
                Sample Preview • Page {Math.min(currentPageIndex + 1, Math.max(1, pages.length))} of {Math.max(1, pages.length)} ({product.pageCount} Total Pages)
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center p-2 text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#E5E5E5]/60 dark:hover:bg-[#18181D] rounded-xl transition-colors cursor-pointer shrink-0"
            aria-label="Close preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Center Preview Display */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 flex flex-col items-center justify-center bg-[#F0F0F2] dark:bg-[#0B0B0F] min-h-[340px] sm:min-h-[460px]">
          <div className="relative max-w-md w-full rounded-2xl shadow-xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden bg-[var(--surface)] dark:bg-[#141418] group">
            {currentPreview ? (
              <img
                src={currentPreview}
                alt={`Preview page ${currentPageIndex + 1}`}
                loading="lazy"
                decoding="async"
                className="w-full h-auto object-cover select-none"
              />
            ) : (
              <div className="aspect-[3/4] w-full flex flex-col items-center justify-center bg-[var(--surface)] dark:bg-[#141418] text-neutral-500 p-6 text-center">
                <FileText className="w-10 h-10 mb-2 opacity-60" />
                <span className="text-xs font-bold text-[var(--text-muted)] dark:text-neutral-400">{product.title}</span>
              </div>
            )}

            {/* Professional Watermark Overlay for Digital Rights Protection */}
            <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center bg-black/10">
              <div className="transform -rotate-25 bg-[#E53935]/90 text-white font-black tracking-widest text-xs sm:text-sm uppercase px-6 py-1.5 rounded-full shadow-lg border border-[var(--border)] dark:border-white/20 select-none">
                ALEXFITNESSHUB PREVIEW SAMPLE
              </div>
            </div>

            {/* Page number badge */}
            <div className="absolute bottom-3 right-3 bg-black/80 text-white text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg border border-[var(--border)] dark:border-white/15 backdrop-blur-xs">
              Page {currentPageIndex + 1}
            </div>
          </div>
        </div>

        {/* Bottom Controller Footer */}
        <div className="p-4 sm:p-5 border-t border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#0B0B0F] flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Pagination buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPageIndex((prev) => Math.max(0, prev - 1))}
              disabled={currentPageIndex === 0}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center p-2 border border-[#D4D4D4] dark:border-neutral-800 bg-white dark:bg-[#18181D] rounded-xl text-[#333333] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white hover:bg-[#EFEFEF] dark:hover:bg-[#22222A] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
              title="Previous sample page"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <span className="text-xs font-mono font-bold text-[#333333] dark:text-neutral-300 px-2">
              {currentPageIndex + 1} / {pages.length}
            </span>
            <button
              onClick={() => setCurrentPageIndex((prev) => Math.min(pages.length - 1, prev + 1))}
              disabled={currentPageIndex === pages.length - 1}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center p-2 border border-[#D4D4D4] dark:border-neutral-800 bg-white dark:bg-[#18181D] rounded-xl text-[#333333] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white hover:bg-[#EFEFEF] dark:hover:bg-[#22222A] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
              title="Next sample page"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Pricing & CTA */}
          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
            <div className="text-right">
              <span className="text-[10px] text-[#555555] dark:text-neutral-400 uppercase font-mono block">One-time payment</span>
              <span className="text-lg font-black text-[#8A6D12] dark:text-[#F4D06F] font-sans">
                ₦{product.priceNGN.toLocaleString()}
              </span>
            </div>

            {onBuyNow && (
              <button
                onClick={() => {
                  onClose();
                  onBuyNow();
                }}
                className="flex-1 sm:flex-initial min-h-[42px] py-2.5 px-5 bg-[#E53935] hover:bg-[#C62828] text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-sm hover:shadow-md cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>Buy & Download</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
