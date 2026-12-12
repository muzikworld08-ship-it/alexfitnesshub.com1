import React from "react";
import { X, Ruler, ShieldCheck } from "lucide-react";
import { ProductSizeGuide, ProductCategory } from "../../types";

interface SizeGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  category: ProductCategory;
  productName: string;
  sizeGuide?: ProductSizeGuide;
}

export const SizeGuideModal: React.FC<SizeGuideModalProps> = ({
  isOpen,
  onClose,
  category,
  productName,
  sizeGuide
}) => {
  if (!isOpen) return null;

  const isWomen = category === "Women";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 dark:bg-black/80 animate-fade-in" onClick={onClose}>
      <div 
        className="relative w-full max-w-2xl bg-white dark:bg-[#121216] rounded-3xl shadow-2xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden max-h-[90vh] flex flex-col text-[#171717] dark:text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 sm:py-5 border-b border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#0B0B0F]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-red-500/15 border border-red-500/30 text-[#E53935] shrink-0">
              <Ruler className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight">Official Size Guide</h3>
              <p className="text-xs text-[#555555] dark:text-neutral-400 font-medium truncate max-w-sm">{productName}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center p-2 text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#E5E5E5]/60 dark:hover:bg-[#18181D] rounded-full transition-colors cursor-pointer shrink-0"
            aria-label="Close Size Guide"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
          {/* Fit Advice Notice */}
          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#171717] dark:text-white">
                Fit Recommendation: <span className="text-[#8A6D12] dark:text-[#F4D06F]">{sizeGuide?.fitType || "Athletic Tapered"}</span>
              </h4>
              <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed">
                {sizeGuide?.notes || (isWomen 
                  ? "Our fabrics offer dynamic 4-way compression. If you are between sizes, we recommend ordering your true size for a supportive fit, or sizing up for a relaxed drape." 
                  : "Athletic cut through the chest and shoulders with an ergonomic drape. If you prefer an oversized pump cover fit, select one size up.")}
              </p>
            </div>
          </div>

          {/* Sizing Matrix Table */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white">
                {isWomen ? "Women's Performance Apparel Matrix" : "Men's & Unisex Sizing Matrix"}
              </span>
              <span className="text-[11px] font-bold text-[#555555] dark:text-neutral-400 shrink-0">Inches (")</span>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#0B0B0F]">
              <table className="w-full text-left text-xs min-w-[460px]">
                <thead className="bg-[#EFEFEF] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 font-bold uppercase tracking-wider border-b border-[#E5E5E5] dark:border-neutral-800">
                  <tr>
                    <th className="py-3 px-4">Size</th>
                    <th className="py-3 px-4">Chest / Bust</th>
                    <th className="py-3 px-4">Waist</th>
                    <th className="py-3 px-4">Hips</th>
                    <th className="py-3 px-4">Standard Fit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800 font-medium text-[#333333] dark:text-neutral-300">
                  {isWomen ? (
                    <>
                      <tr className="hover:bg-white/70 dark:hover:bg-[#18181D]/60">
                        <td className="py-3 px-4 font-black text-[#171717] dark:text-white">XS</td>
                        <td className="py-3 px-4">30 - 32"</td>
                        <td className="py-3 px-4">23 - 25"</td>
                        <td className="py-3 px-4">33 - 35"</td>
                        <td className="py-3 px-4 text-emerald-700 dark:text-emerald-400 font-bold">UK 4-6 / US 0-2</td>
                      </tr>
                      <tr className="hover:bg-white/70 dark:hover:bg-[#18181D]/60">
                        <td className="py-3 px-4 font-black text-[#171717] dark:text-white">S</td>
                        <td className="py-3 px-4">33 - 35"</td>
                        <td className="py-3 px-4">26 - 28"</td>
                        <td className="py-3 px-4">36 - 38"</td>
                        <td className="py-3 px-4 text-emerald-700 dark:text-emerald-400 font-bold">UK 8-10 / US 4-6</td>
                      </tr>
                      <tr className="hover:bg-white/70 dark:hover:bg-[#18181D]/60">
                        <td className="py-3 px-4 font-black text-[#171717] dark:text-white">M</td>
                        <td className="py-3 px-4">36 - 38"</td>
                        <td className="py-3 px-4">29 - 31"</td>
                        <td className="py-3 px-4">39 - 41"</td>
                        <td className="py-3 px-4 text-emerald-700 dark:text-emerald-400 font-bold">UK 12-14 / US 8-10</td>
                      </tr>
                      <tr className="hover:bg-white/70 dark:hover:bg-[#18181D]/60">
                        <td className="py-3 px-4 font-black text-[#171717] dark:text-white">L</td>
                        <td className="py-3 px-4">39 - 41"</td>
                        <td className="py-3 px-4">32 - 34"</td>
                        <td className="py-3 px-4">42 - 44"</td>
                        <td className="py-3 px-4 text-emerald-700 dark:text-emerald-400 font-bold">UK 16 / US 12</td>
                      </tr>
                      <tr className="hover:bg-white/70 dark:hover:bg-[#18181D]/60">
                        <td className="py-3 px-4 font-black text-[#171717] dark:text-white">XL</td>
                        <td className="py-3 px-4">42 - 44"</td>
                        <td className="py-3 px-4">35 - 37"</td>
                        <td className="py-3 px-4">45 - 47"</td>
                        <td className="py-3 px-4 text-emerald-700 dark:text-emerald-400 font-bold">UK 18 / US 14</td>
                      </tr>
                    </>
                  ) : (
                    <>
                      <tr className="hover:bg-white/70 dark:hover:bg-[#18181D]/60">
                        <td className="py-3 px-4 font-black text-[#171717] dark:text-white">S</td>
                        <td className="py-3 px-4">36 - 38"</td>
                        <td className="py-3 px-4">29 - 31"</td>
                        <td className="py-3 px-4">35 - 37"</td>
                        <td className="py-3 px-4 text-emerald-700 dark:text-emerald-400 font-bold">Athletic S</td>
                      </tr>
                      <tr className="hover:bg-white/70 dark:hover:bg-[#18181D]/60">
                        <td className="py-3 px-4 font-black text-[#171717] dark:text-white">M</td>
                        <td className="py-3 px-4">39 - 41"</td>
                        <td className="py-3 px-4">32 - 34"</td>
                        <td className="py-3 px-4">38 - 40"</td>
                        <td className="py-3 px-4 text-emerald-700 dark:text-emerald-400 font-bold">Athletic M</td>
                      </tr>
                      <tr className="hover:bg-white/70 dark:hover:bg-[#18181D]/60">
                        <td className="py-3 px-4 font-black text-[#171717] dark:text-white">L</td>
                        <td className="py-3 px-4">42 - 44"</td>
                        <td className="py-3 px-4">35 - 37"</td>
                        <td className="py-3 px-4">41 - 43"</td>
                        <td className="py-3 px-4 text-emerald-700 dark:text-emerald-400 font-bold">Athletic L</td>
                      </tr>
                      <tr className="hover:bg-white/70 dark:hover:bg-[#18181D]/60">
                        <td className="py-3 px-4 font-black text-[#171717] dark:text-white">XL</td>
                        <td className="py-3 px-4">45 - 47"</td>
                        <td className="py-3 px-4">38 - 40"</td>
                        <td className="py-3 px-4">44 - 46"</td>
                        <td className="py-3 px-4 text-emerald-700 dark:text-emerald-400 font-bold">Athletic XL</td>
                      </tr>
                      <tr className="hover:bg-white/70 dark:hover:bg-[#18181D]/60">
                        <td className="py-3 px-4 font-black text-[#171717] dark:text-white">XXL</td>
                        <td className="py-3 px-4">48 - 50"</td>
                        <td className="py-3 px-4">41 - 43"</td>
                        <td className="py-3 px-4">47 - 49"</td>
                        <td className="py-3 px-4 text-emerald-700 dark:text-emerald-400 font-bold">Athletic XXL</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* How to Measure Quick Instructions */}
          <div className="space-y-3 pt-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white">How to Measure Accurately</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                <span className="font-bold text-[#8A6D12] dark:text-[#F4D06F] block mb-1">1. Chest / Bust</span>
                <span className="text-[#555555] dark:text-neutral-400 text-[11px] leading-normal">
                  Measure around the fullest part of your chest, keeping the tape level across your shoulder blades.
                </span>
              </div>
              <div className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                <span className="font-bold text-[#8A6D12] dark:text-[#F4D06F] block mb-1">2. Natural Waist</span>
                <span className="text-[#555555] dark:text-neutral-400 text-[11px] leading-normal">
                  Measure around your natural waistline, just above your hip bones, keeping tape comfortably loose.
                </span>
              </div>
              <div className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                <span className="font-bold text-[#8A6D12] dark:text-[#F4D06F] block mb-1">3. Hips / Glutes</span>
                <span className="text-[#555555] dark:text-neutral-400 text-[11px] leading-normal">
                  Stand with feet together and measure around the fullest point of your hips and gluteus maximus.
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 bg-[#F7F7F7] dark:bg-[#0B0B0F] border-t border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-3">
          <span className="text-xs text-[#555555] dark:text-neutral-400 font-medium">Free exchanges within 7 days of delivery</span>
          <button
            onClick={onClose}
            className="min-h-[40px] px-5 py-2 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer shrink-0"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
