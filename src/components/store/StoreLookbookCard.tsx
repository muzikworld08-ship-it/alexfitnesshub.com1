import React, { useState } from "react";
import { 
  RotateCcw, Eye, ShoppingBag, Zap, Star, ShieldCheck, 
  Trash2, Check, Flame, Sparkles, ArrowRight, Layers
} from "lucide-react";
import { Product } from "../../types";

interface StoreLookbookCardProps {
  product: Product;
  isAdmin: boolean;
  onOpenDetail: (product: Product) => void;
  onAddToCart: (product: Product, size: string, color: string) => void;
  onBuyNow: (product: Product, size: string, color: string) => void;
  onDeletePrompt: (product: Product) => void;
}

export const StoreLookbookCard: React.FC<StoreLookbookCardProps> = ({
  product,
  isAdmin,
  onOpenDetail,
  onAddToCart,
  onBuyNow,
  onDeletePrompt
}) => {
  const [isFlipped, setIsFlipped] = useState(false);
  const [selectedSize, setSelectedSize] = useState<string>(product.sizes[0] || "M");
  const [selectedColor, setSelectedColor] = useState<string>(
    product.colors && product.colors.length > 0 ? product.colors[0].name : "Standard"
  );
  const [isAddedRecently, setIsAddedRecently] = useState(false);

  const hasBackView = Boolean(product.backImage);
  const currentDisplayImage = isFlipped && product.backImage ? product.backImage : product.frontImage;

  const handleAddToCart = () => {
    onAddToCart(product, selectedSize, selectedColor);
    setIsAddedRecently(true);
    setTimeout(() => setIsAddedRecently(false), 1800);
  };

  const discountPercent = product.originalPrice && product.originalPrice > product.price
    ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
    : null;

  return (
    <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-sm overflow-hidden hover:shadow-xl hover:border-[#D4D4D4] dark:hover:border-neutral-700 transition-all duration-300">
      <div className="flex flex-col lg:flex-row">
        
        {/* Left: Large Editorial Lookbook Visual */}
        <div className="relative w-full lg:w-1/2 aspect-4/3 lg:aspect-auto min-h-[340px] sm:min-h-[380px] bg-[#F5F5F7] dark:bg-[#0B0B0F] overflow-hidden select-none">
          <img
            src={currentDisplayImage}
            alt={product.name}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center hover:scale-105 transition-transform duration-700"
          />

          {/* Editorial Badges */}
          <div className="absolute top-4 left-4 flex flex-col gap-2 z-10">
            <span className="px-3 py-1 rounded-full bg-black/80 text-white text-[11px] font-black uppercase tracking-wider backdrop-blur-md border border-[var(--border)] dark:border-white/20">
              Lookbook 2026 // {product.category}
            </span>
            {product.badge && (
              <span className="px-3 py-1 rounded-full bg-[#E53935] text-white text-[11px] font-black uppercase tracking-wider shadow-sm">
                {product.badge}
              </span>
            )}
          </div>

          {/* Quick Flip Button */}
          {hasBackView && (
            <button
              type="button"
              onClick={() => setIsFlipped(!isFlipped)}
              className="absolute bottom-4 right-4 px-3 py-1.5 rounded-xl bg-black/75 hover:bg-black text-white text-xs font-bold backdrop-blur-md border border-[var(--border)] dark:border-white/20 transition-all cursor-pointer flex items-center gap-1.5"
            >
              <RotateCcw className={`w-3.5 h-3.5 transition-transform ${isFlipped ? "rotate-180" : ""}`} />
              <span>{isFlipped ? "Show Front View" : "Show Reverse Angle"}</span>
            </button>
          )}

          {/* Admin Delete */}
          {isAdmin && (
            <button
              type="button"
              onClick={() => onDeletePrompt(product)}
              className="absolute top-4 right-4 p-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white border border-red-700 shadow-md cursor-pointer group"
              title="Admin: Permanently delete product"
            >
              <Trash2 className="w-4 h-4 group-hover:scale-110 transition-transform" />
            </button>
          )}
        </div>

        {/* Right: Technical Atelier Specifications & Direct Buy Form */}
        <div className="w-full lg:w-1/2 p-6 sm:p-8 flex flex-col justify-between space-y-6">
          
          <div className="space-y-4">
            {/* Header: Rating & Product Code */}
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1 text-[#8A6D12] dark:text-[#F4D06F] font-bold">
                <Star className="w-4 h-4 fill-current" />
                <span>{product.rating || "4.9"}</span>
                <span className="text-[#555555] dark:text-neutral-400 font-normal">({product.reviewsCount || 24} reviews)</span>
              </div>
              <span className="font-mono text-[#737373] dark:text-neutral-500 text-[11px]">ID: {product.id}</span>
            </div>

            {/* Title */}
            <div>
              <h3 
                onClick={() => onOpenDetail(product)}
                className="text-xl sm:text-2xl font-black uppercase tracking-tight text-[#171717] dark:text-white hover:text-[#E53935] dark:hover:text-[#F4D06F] transition-colors cursor-pointer"
              >
                {product.name}
              </h3>
              <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 font-medium mt-1 leading-relaxed line-clamp-2">
                {product.description}
              </p>
            </div>

            {/* Price Tag */}
            <div className="flex items-baseline gap-3">
              <span className="text-2xl font-black text-[#171717] dark:text-white font-mono">
                ₦{product.price.toLocaleString()}
              </span>
              {product.originalPrice && product.originalPrice > product.price && (
                <>
                  <span className="text-sm text-[#737373] dark:text-neutral-500 line-through font-mono">
                    ₦{product.originalPrice.toLocaleString()}
                  </span>
                  <span className="text-xs font-black text-[#E53935] uppercase">
                    Save {discountPercent}%
                  </span>
                </>
              )}
            </div>

            {/* Fabric & Engineering Highlights */}
            <div className="grid grid-cols-2 gap-2 text-xs text-[#333333] dark:text-neutral-300 pt-1">
              <div className="p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                <span className="text-[10px] font-bold text-[#555555] dark:text-neutral-400 uppercase tracking-wider block">
                  Material Composition
                </span>
                <span className="font-semibold text-[#171717] dark:text-white text-[11px] block mt-0.5">
                  {product.fabric || "88% Aeromesh Polyester, 12% Spandex"}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                <span className="text-[10px] font-bold text-[#555555] dark:text-neutral-400 uppercase tracking-wider block">
                  Cut & Silhouette
                </span>
                <span className="font-semibold text-[#171717] dark:text-white text-[11px] block mt-0.5">
                  {product.fitType || "Athletic Tapered // V-Taper"}
                </span>
              </div>
            </div>

            {/* Color Swatches */}
            {product.colors && product.colors.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#555555] dark:text-neutral-400 uppercase tracking-wider text-[11px]">
                    Selected Color:
                  </span>
                  <span className="font-bold text-[#171717] dark:text-white">{selectedColor}</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {product.colors.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => setSelectedColor(c.name)}
                      className={`px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-2 ${
                        selectedColor === c.name
                          ? "border-[#E53935] bg-[#E53935]/10 dark:bg-[#E53935]/15 text-[#171717] dark:text-white shadow-xs"
                          : "border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-700"
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full border border-[#D4D4D4] dark:border-neutral-500" style={{ backgroundColor: c.hex }} />
                      <span>{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Sizes */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#555555] dark:text-neutral-400 uppercase tracking-wider text-[11px]">
                  Select Athlete Size:
                </span>
                <span className="text-[11px] text-[#737373] dark:text-neutral-500">Fits true to size</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {product.sizes.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSelectedSize(s)}
                    className={`w-11 h-10 rounded-xl text-xs font-black uppercase transition-all cursor-pointer flex items-center justify-center ${
                      selectedSize === s
                        ? "bg-[#E53935] text-white shadow-xs"
                        : "bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#ECECEF] dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-800 text-[#333333] dark:text-neutral-300"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

          </div>

          {/* Action Row */}
          <div className="pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={handleAddToCart}
              className={`flex-1 py-3 px-4 min-h-[44px] rounded-xl font-black text-xs uppercase tracking-wider border transition-all cursor-pointer flex items-center justify-center gap-2 ${
                isAddedRecently
                  ? "bg-emerald-600 text-white border-emerald-600"
                  : "bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#ECECEF] dark:hover:bg-neutral-800 text-[#171717] dark:text-white border-[#D4D4D4] dark:border-neutral-700"
              }`}
            >
              {isAddedRecently ? (
                <>
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Added to Bag</span>
                </>
              ) : (
                <>
                  <ShoppingBag className="w-4 h-4 text-[#8A6D12] dark:text-[#D4AF37]" />
                  <span>Add to Bag</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onBuyNow(product, selectedSize, selectedColor)}
              className="flex-1 py-3 px-4 min-h-[44px] rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white font-black text-xs uppercase tracking-wider shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Zap className="w-4 h-4 fill-current" />
              <span>Instant Buy Now</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenDetail(product)}
              className="p-3 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#ECECEF] dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-800 text-[#555555] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white transition-colors cursor-pointer"
              title="Full Product Page"
            >
              <Eye className="w-4 h-4" />
            </button>
          </div>

        </div>

      </div>
    </div>
  );
};
