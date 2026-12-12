import React, { useState } from "react";
import { 
  X, Star, ShoppingBag, Zap, Ruler, ShieldCheck, 
  RotateCcw, Truck, Check, AlertCircle, Eye, Flame,
  Sparkles, CheckCircle2, ChevronRight, Info, Trash2
} from "lucide-react";
import { Product } from "../../types";
import { useStore } from "../../context/StoreContext";
import { useApp, isEmailAdmin } from "../../context/AppContext";
import { SizeGuideModal } from "./SizeGuideModal";
import { ProductImageGallery } from "./ProductImageGallery";
import { ProductPermanentDeleteModal } from "./ProductPermanentDeleteModal";

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  onClose
}) => {
  const { addToCart, buyNow } = useStore();
  const { user } = useApp();
  const isAdmin = Boolean(user?.role === "admin" || (user?.email && isEmailAdmin(user.email)));

  const [activeView, setActiveView] = useState<"front" | "back">("front");
  const [selectedSize, setSelectedSize] = useState<string>(() => product?.sizes[0] || "M");
  const [selectedColor, setSelectedColor] = useState<string>(() => product?.colors[0]?.name || "");
  const [quantity, setQuantity] = useState<number>(1);
  const [isSizeGuideOpen, setIsSizeGuideOpen] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);

  // Sync state if product changes
  React.useEffect(() => {
    if (product) {
      setActiveView("front");
      setSelectedSize(product.sizes[0] || "M");
      setSelectedColor(product.colors[0]?.name || "");
      setQuantity(1);
      setJustAdded(false);
    }
  }, [product]);

  if (!product) return null;

  const currentImage = activeView === "front" 
    ? product.frontImage 
    : (product.backImage || product.frontImage);

  const selectedColorObj = product.colors.find(c => c.name === selectedColor) || product.colors[0];
  const sizeStockCount = product.sizeStock?.[selectedSize] ?? product.stock ?? 20;
  const isOutOfStock = sizeStockCount <= 0;

  const handleAddToCart = () => {
    if (isOutOfStock) return;
    addToCart(product, selectedSize, selectedColor, quantity);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 2000);
  };

  const handleBuyNow = () => {
    if (isOutOfStock) return;
    buyNow(product, selectedSize, selectedColor, quantity);
    onClose();
  };

  const discountPercent = product.originalPrice && product.originalPrice > product.price
    ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
    : null;

  return (
    <>
      {/* 1. SOLID CLEAN BACKDROP - ZERO BLUR */}
      <div 
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/70 dark:bg-black/80 animate-fade-in overflow-y-auto"
        onClick={onClose}
      >
        <div 
          className="relative w-full max-w-4xl bg-white dark:bg-[#121216] rounded-3xl shadow-2xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden my-auto flex flex-col md:flex-row max-h-[94vh] text-[#171717] dark:text-white"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Admin Permanent Delete Button */}
          {isAdmin && (
            <button
              onClick={() => setIsDeleteConfirmOpen(true)}
              className="absolute top-4 right-16 z-30 px-3 py-2 min-h-[38px] text-rose-700 dark:text-red-300 hover:text-white hover:bg-[#E53935] bg-rose-50 dark:bg-red-500/15 rounded-full shadow-md border border-rose-200 dark:border-red-500/30 transition-all cursor-pointer flex items-center gap-1.5 text-xs font-bold"
              title="Admin: Permanently delete product from store"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Delete Product</span>
            </button>
          )}

          {/* Close Button - Crisp Solid Button, No Blur */}
          <button
            onClick={onClose}
            className="absolute top-4 right-4 z-30 p-2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#555555] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#ECECEF] dark:hover:bg-[#22222A] rounded-full shadow-md border border-[#D4D4D4] dark:border-neutral-700 transition-all cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>

          {/* LEFT: Dynamic Product Images (Up to 7 slots & touch swipe) */}
          <div className="w-full md:w-1/2 bg-[#F7F7F7] dark:bg-[#0B0B0F] p-4 sm:p-6 flex flex-col justify-start relative select-none border-b md:border-b-0 md:border-r border-[#E5E5E5] dark:border-neutral-800">
            <ProductImageGallery 
              product={product} 
              selectedColor={selectedColor} 
            />
          </div>

          {/* RIGHT: PRODUCT SPECIFICATIONS & PURCHASE ACTIONS */}
          <div className="w-full md:w-1/2 p-6 sm:p-8 flex flex-col justify-between overflow-y-auto max-h-[94vh] bg-white dark:bg-[#121216]">
            <div className="space-y-5">
              
              {/* Flash Deal / Social Proof Strip */}
              <div className="flex items-center justify-between bg-gradient-to-r from-[#E53935] via-red-600 to-[#D4AF37] text-white px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider shadow-sm">
                <div className="flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 fill-white text-white" />
                  <span>Flash Deal</span>
                </div>
                <div className="flex items-center gap-1 font-mono text-[11px] font-bold">
                  <span>⚡ 94% Claimed</span>
                </div>
              </div>

              {/* Title & Category */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-wider text-[#8A6D12] dark:text-[#F4D06F] bg-[#D4AF37]/15 border border-[#D4AF37]/30 px-2 py-0.5 rounded-md">
                    {product.category}
                  </span>
                  <div className="flex items-center gap-1 text-xs font-bold text-[#333333] dark:text-neutral-300">
                    <div className="flex text-[#D4AF37] dark:text-[#F4D06F]">
                      {[...Array(5)].map((_, i) => (
                        <Star key={i} className="w-3.5 h-3.5 fill-current" />
                      ))}
                    </div>
                    <span>{product.rating || 4.9}</span>
                    <span className="text-[#737373] dark:text-neutral-500 font-normal">({product.reviewsCount || 128} reviews)</span>
                  </div>
                </div>

                <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white tracking-tight leading-tight">
                  {product.name}
                </h2>

                {/* Big Price Display */}
                <div className="flex items-baseline gap-3 pt-1">
                  <span className="text-2xl sm:text-3xl font-black text-[#8A6D12] dark:text-[#F4D06F] font-mono tracking-tight">
                    ₦{product.price.toLocaleString()}
                  </span>
                  {product.originalPrice && product.originalPrice > product.price && (
                    <span className="text-sm sm:text-base text-[#737373] dark:text-neutral-500 line-through font-mono">
                      ₦{product.originalPrice.toLocaleString()}
                    </span>
                  )}
                  {discountPercent && (
                    <span className="px-2 py-0.5 bg-red-500/10 dark:bg-red-500/15 border border-red-500/30 text-[#E53935] font-black text-xs uppercase rounded-md">
                      -{discountPercent}%
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-[#555555] dark:text-neutral-400 font-bold">
                  🔥 1,240+ sold in Activewear &bull; <span className="text-emerald-600 dark:text-emerald-400">Verified Authentic</span>
                </p>
              </div>

              {/* Trust & Delivery Highlights */}
              <div className="grid grid-cols-2 gap-2 p-3 bg-[#F7F7F7] dark:bg-[#18181D] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 text-[11px]">
                <div className="flex items-center gap-2 text-[#333333] dark:text-neutral-300">
                  <Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span><strong className="text-[#171717] dark:text-white">Free Shipping</strong> &gt; ₦25k</span>
                </div>
                <div className="flex items-center gap-2 text-[#333333] dark:text-neutral-300">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span><strong className="text-[#171717] dark:text-white">Purchase Guarantee</strong></span>
                </div>
                <div className="flex items-center gap-2 text-[#333333] dark:text-neutral-300">
                  <RotateCcw className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span><strong className="text-[#171717] dark:text-white">7-Day Free Swaps</strong></span>
                </div>
                <div className="flex items-center gap-2 text-[#333333] dark:text-neutral-300">
                  <Zap className="w-4 h-4 text-[#8A6D12] dark:text-[#F4D06F] shrink-0" />
                  <span><strong className="text-[#171717] dark:text-white">24h Fast Dispatch</strong></span>
                </div>
              </div>

              {/* Color Swatch Selection */}
              {product.colors && product.colors.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#171717] dark:text-white uppercase tracking-wider">Colour:</span>
                    <span className="font-semibold text-[#8A6D12] dark:text-[#F4D06F]">{selectedColor}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {product.colors.map((c) => {
                      const isSelected = selectedColor === c.name;
                      return (
                        <button
                          key={c.name}
                          type="button"
                          onClick={() => setSelectedColor(c.name)}
                          className={`group flex items-center gap-2 px-3 py-1.5 min-h-[38px] rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                            isSelected 
                              ? "border-[#D4AF37] dark:border-[#F4D06F] bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white ring-1 ring-[#D4AF37]/50" 
                              : "border-[#D4D4D4] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600 text-[#333333] dark:text-neutral-300 bg-[#F7F7F7] dark:bg-[#0B0B0F]"
                          }`}
                        >
                          <span 
                            className="w-3.5 h-3.5 rounded-full border border-[#D4D4D4] dark:border-white/25 shrink-0" 
                            style={{ backgroundColor: c.hex }} 
                          />
                          <span>{c.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Size Selector + Size Guide Link */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#171717] dark:text-white uppercase tracking-wider">Select Size:</span>
                  <button
                    type="button"
                    onClick={() => setIsSizeGuideOpen(true)}
                    className="text-[#8A6D12] dark:text-[#F4D06F] hover:text-[#171717] dark:hover:text-amber-300 font-bold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    <span>View Size Guide</span>
                  </button>
                </div>

                <div className="grid grid-cols-5 gap-2">
                  {product.sizes.map((sz) => {
                    const isSelected = selectedSize === sz;
                    const stockForThisSize = product.sizeStock?.[sz] ?? product.stock ?? 10;
                    const isSizeSoldOut = stockForThisSize <= 0;

                    return (
                      <button
                        key={sz}
                        type="button"
                        disabled={isSizeSoldOut}
                        onClick={() => setSelectedSize(sz)}
                        className={`py-2.5 min-h-[40px] rounded-xl text-xs font-black transition-all cursor-pointer flex flex-col items-center justify-center border ${
                          isSizeSoldOut
                            ? "bg-[#F7F7F7] dark:bg-[#0B0B0F] text-[#999999] dark:text-neutral-600 border-[#E5E5E5] dark:border-neutral-800 cursor-not-allowed line-through"
                            : isSelected
                              ? "bg-[#E53935] text-white border-[#E53935] shadow-md shadow-red-500/20"
                              : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 border-[#D4D4D4] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
                        }`}
                      >
                        <span>{sz}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Stock Indicator Status */}
                <div className="pt-0.5 flex items-center gap-2 text-xs">
                  {isOutOfStock ? (
                    <span className="text-rose-600 dark:text-red-400 font-bold flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Size {selectedSize} is currently out of stock
                    </span>
                  ) : sizeStockCount <= 5 ? (
                    <span className="text-[#8A6D12] dark:text-[#F4D06F] font-bold flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Hurry! Only {sizeStockCount} left in Size {selectedSize}
                    </span>
                  ) : (
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      In Stock — Ready to ship in 24 hours
                    </span>
                  )}
                </div>
              </div>

              {/* Quantity Stepper */}
              <div className="flex items-center gap-4 pt-1">
                <span className="text-xs font-bold text-[#171717] dark:text-white uppercase tracking-wider">Quantity:</span>
                <div className="flex items-center border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setQuantity(q => Math.max(1, q - 1))}
                    disabled={quantity <= 1}
                    className="px-3.5 py-2 text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white font-black disabled:opacity-40 cursor-pointer"
                  >
                    -
                  </button>
                  <span className="px-4 py-1 text-xs font-black text-[#171717] dark:text-white font-mono">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity(q => Math.min(sizeStockCount, q + 1))}
                    disabled={quantity >= sizeStockCount}
                    className="px-3.5 py-2 text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white font-black disabled:opacity-40 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* ITEM DETAILS & SPECIFICATIONS TABLE */}
              <div className="p-4 bg-[#F7F7F7] dark:bg-[#18181D] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                <div className="flex items-center justify-between border-b border-[#E5E5E5] dark:border-neutral-800 pb-2">
                  <span className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-[#E53935]" />
                    Item Details & Specifications
                  </span>
                  <span className="text-[10px] text-[#8A6D12] dark:text-[#F4D06F] font-bold uppercase">Pro-Grade Specs</span>
                </div>

                {/* Structured Specifications Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div className="flex flex-col">
                    <span className="text-[#555555] dark:text-neutral-400 text-[10px] uppercase font-bold">Material</span>
                    <span className="font-semibold text-[#171717] dark:text-neutral-200">
                      {product.fabric || "Breathable Poly-Mesh / 4-Way Spandex"}
                    </span>
                  </div>

                  <div className="flex flex-col">
                    <span className="text-[#555555] dark:text-neutral-400 text-[10px] uppercase font-bold">Fit Type</span>
                    <span className="font-semibold text-[#171717] dark:text-neutral-200">
                      {product.sizeGuide?.fitType || "Athletic Tapered / Kinetic Ergonomic"}
                    </span>
                  </div>

                  <div className="flex flex-col">
                    <span className="text-[#555555] dark:text-neutral-400 text-[10px] uppercase font-bold">Elasticity</span>
                    <span className="font-semibold text-[#171717] dark:text-neutral-200">
                      4-Way Kinetic High Stretch
                    </span>
                  </div>

                  <div className="flex flex-col">
                    <span className="text-[#555555] dark:text-neutral-400 text-[10px] uppercase font-bold">Care Instructions</span>
                    <span className="font-semibold text-[#171717] dark:text-neutral-200">
                      Machine Wash Cold &bull; Hang Dry
                    </span>
                  </div>

                  <div className="flex flex-col sm:col-span-2">
                    <span className="text-[#555555] dark:text-neutral-400 text-[10px] uppercase font-bold">Special Performance Features</span>
                    <span className="font-semibold text-[#171717] dark:text-neutral-200">
                      Squat-Proof &bull; Anti-Chafe Flatlock Seams &bull; Moisture Wicking
                    </span>
                  </div>
                </div>

                {/* Detailed Description */}
                <div className="pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
                  <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed font-normal">
                    {product.description}
                  </p>
                </div>

                {/* Bulleted Highlights */}
                {product.features && product.features.length > 0 && (
                  <ul className="grid grid-cols-1 gap-1.5 pt-1">
                    {product.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs text-[#333333] dark:text-neutral-300 font-medium">
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

            </div>

            {/* Bottom Actions: Add to Cart + Buy Now (Dual action bar) */}
            <div className="pt-6 border-t border-[#E5E5E5] dark:border-neutral-800 mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isOutOfStock}
                onClick={handleAddToCart}
                className={`py-3.5 px-5 min-h-[44px] rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer border ${
                  isOutOfStock 
                    ? "bg-[#F7F7F7] dark:bg-[#0B0B0F] text-[#999999] dark:text-neutral-600 border-[#E5E5E5] dark:border-neutral-800 cursor-not-allowed" 
                    : justAdded
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-md"
                      : "bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#ECECEF] dark:hover:bg-[#22222A] text-[#171717] dark:text-white border-[#D4D4D4] dark:border-neutral-700 hover:border-neutral-400 dark:hover:border-neutral-500 shadow-xs"
                }`}
              >
                {justAdded ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Added to Cart!</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-4 h-4 text-[#E53935]" />
                    <span>Add to Cart</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isOutOfStock}
                onClick={handleBuyNow}
                className={`py-3.5 px-5 min-h-[44px] rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md ${
                  isOutOfStock
                    ? "bg-[#E5E5E5] dark:bg-[#18181D] text-[#737373] dark:text-neutral-600 cursor-not-allowed shadow-none"
                    : "bg-[#E53935] hover:bg-[#C62828] text-white shadow-red-500/25 active:scale-[0.98]"
                }`}
              >
                <Zap className="w-4 h-4 fill-white" />
                <span>Buy Now</span>
              </button>
            </div>

          </div>
        </div>
      </div>

      {/* Size Guide Modal Sub-layer */}
      <SizeGuideModal
        isOpen={isSizeGuideOpen}
        onClose={() => setIsSizeGuideOpen(false)}
        category={product.category}
        productName={product.name}
        sizeGuide={product.sizeGuide}
      />

      {/* Admin Permanent Deletion Confirmation Modal */}
      <ProductPermanentDeleteModal
        product={product}
        isOpen={isDeleteConfirmOpen}
        onClose={() => setIsDeleteConfirmOpen(false)}
        onDeleted={() => {
          setIsDeleteConfirmOpen(false);
          onClose();
        }}
      />
    </>
  );
};
