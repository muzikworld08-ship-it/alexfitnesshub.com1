import React, { useState, useEffect } from "react";
import { 
  ArrowLeft, Star, ShoppingBag, Zap, Ruler, ShieldCheck, 
  RotateCcw, Truck, Check, AlertCircle, Eye, Flame,
  CheckCircle2, ChevronRight, Info, Heart, Share2, HelpCircle,
  Clock, Package, Award, Trash2
} from "lucide-react";
import { Product } from "../types";
import { useStore } from "../context/StoreContext";
import { useApp, isEmailAdmin } from "../context/AppContext";
import { SizeGuideModal } from "./store/SizeGuideModal";
import { ProductImageGallery } from "./store/ProductImageGallery";
import { ProductPermanentDeleteModal } from "./store/ProductPermanentDeleteModal";

interface ProductDetailViewProps {
  setView: (view: string) => void;
}

export const ProductDetailView: React.FC<ProductDetailViewProps> = ({ setView }) => {
  const { 
    products, 
    selectedProductForDetail, 
    setSelectedProductForDetail,
    addToCart, 
    buyNow,
    cartCount, 
    setIsCartOpen 
  } = useStore();

  const { user } = useApp();
  const isAdmin = Boolean(user?.role === "admin" || (user?.email && isEmailAdmin(user.email)));

  // If no product is specifically selected, fallback to first product or redirect
  const product: Product | undefined = selectedProductForDetail || products[0];

  const [activeView, setActiveView] = useState<"front" | "back">("front");
  const [selectedSize, setSelectedSize] = useState<string>("M");
  const [selectedColor, setSelectedColor] = useState<string>("");
  const [quantity, setQuantity] = useState<number>(1);
  const [isSizeGuideOpen, setIsSizeGuideOpen] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [activeTab, setActiveTab] = useState<"specs" | "sizing" | "shipping" | "reviews">("specs");
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);

  // Scroll to top on mount
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [product?.id]);

  // Sync state when product changes
  useEffect(() => {
    if (product) {
      setActiveView("front");
      setSelectedSize(product.sizes[0] || "M");
      setSelectedColor(product.colors[0]?.name || "Default");
      setQuantity(1);
      setJustAdded(false);
    }
  }, [product]);

  if (!product) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 text-center bg-transparent min-h-screen text-[#171717] dark:text-white">
        <h2 className="text-2xl font-black text-[#171717] dark:text-white uppercase">Product Not Found</h2>
        <p className="text-[#555555] dark:text-neutral-400 mt-2 text-sm">Please select a product from our official fitness store.</p>
        <button
          onClick={() => setView("store")}
          className="mt-6 px-6 py-3 min-h-[44px] bg-[#E53935] hover:bg-[#D32F2F] text-white font-bold rounded-xl text-sm transition-all cursor-pointer"
        >
          Return to Store
        </button>
      </div>
    );
  }

  const fallbackImg = product.images?.[0] || product.frontImage || "";
  const currentImage = activeView === "front"
    ? fallbackImg
    : (product.images?.[1] || product.backImage || fallbackImg);

  const selectedColorObj = product.colors.find(c => c.name === selectedColor) || product.colors[0];
  const sizeStockCount = product.sizeStock?.[selectedSize] ?? product.stock ?? 20;
  const isOutOfStock = sizeStockCount <= 0;

  const handleAddToCart = () => {
    if (isOutOfStock) return;
    addToCart(product, selectedSize, selectedColor, quantity);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 2200);
  };

  const handleBuyNow = () => {
    if (isOutOfStock) return;
    buyNow(product, selectedSize, selectedColor, quantity);
  };

  const handleShare = () => {
    try {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(window.location.href);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      }
    } catch (e) {}
  };

  const discountPercent = product.originalPrice && product.originalPrice > product.price
    ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
    : null;

  // Other apparel items for cross-selling
  const relatedProducts = products
    .filter(p => p.id !== product.id)
    .slice(0, 4);

  return (
    <div className="w-full min-h-screen bg-[var(--background)] dark:bg-[#050505] text-[var(--text)] dark:text-white pb-36">
      {/* Compact Dark App Bar */}
      <div className="bg-[#0B0B0F]/95 backdrop-blur-md border-b border-[var(--border)] dark:border-white/10 sticky top-[var(--afh-header-h,3.5rem)] lg:top-[var(--afh-header-h,5rem)] z-20">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setView("store")}
              className="flex items-center gap-1.5 font-bold text-white hover:text-[#E53935] transition-colors cursor-pointer min-h-[36px] shrink-0 text-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Store</span>
            </button>
            <span className="text-white font-bold truncate text-sm">{product.name}</span>
          </div>

          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setIsDeleteConfirmOpen(true)}
                className="p-2 min-h-[38px] rounded-xl bg-[#E53935]/10 dark:bg-[#E53935]/15 hover:bg-[#E53935]/20 dark:hover:bg-[#E53935]/25 text-[#E53935] border border-[#E53935]/30 transition-all text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                title="Admin: Permanently delete this product"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Delete Product</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleShare}
              className="p-2 min-h-[38px] rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#121216] hover:bg-[#ECECEF] dark:hover:bg-[#18181D] text-[#333333] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white transition-all text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              title="Share product link"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{copiedLink ? "Link Copied!" : "Share"}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="p-2 min-h-[38px] rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#ECECEF] dark:hover:bg-neutral-800 text-[#171717] dark:text-white hover:text-[#E53935] dark:hover:text-[#F4D06F] border border-[#D4D4D4] dark:border-neutral-800 transition-all text-xs font-black flex items-center gap-1.5 cursor-pointer relative"
              title="View Cart"
            >
              <ShoppingBag className="w-4 h-4 text-[#E53935]" />
              <span className="hidden sm:inline">Cart</span>
              {cartCount > 0 && (
                <span className="w-5 h-5 rounded-full bg-[#E53935] text-white text-[10px] font-black flex items-center justify-center">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        
        {/* Top Product Hero: 2-Column Showcase */}
        <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-sm overflow-hidden p-4 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* LEFT 6-COLS: Interactive Image Showcase with up to 7 slots & touch-swipe */}
          <div className="lg:col-span-6 flex flex-col space-y-4">
            <ProductImageGallery 
              product={product} 
              selectedColor={selectedColor} 
            />

            {/* Quality Guarantees Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-[11px]">
              <div className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800 flex flex-col items-center text-center">
                <Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mb-1" />
                <span className="font-bold text-[#171717] dark:text-white">Free Delivery</span>
                <span className="text-[#555555] dark:text-neutral-400 text-[10px]">&gt; ₦25,000 Order</span>
              </div>
              <div className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800 flex flex-col items-center text-center">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mb-1" />
                <span className="font-bold text-[#171717] dark:text-white">100% Squat Proof</span>
                <span className="text-[#555555] dark:text-neutral-400 text-[10px]">Zero Sheerness</span>
              </div>
              <div className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800 flex flex-col items-center text-center">
                <RotateCcw className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mb-1" />
                <span className="font-bold text-[#171717] dark:text-white">7-Day Swap</span>
                <span className="text-[#555555] dark:text-neutral-400 text-[10px]">Easy Sizing Exchange</span>
              </div>
              <div className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800 flex flex-col items-center text-center">
                <Zap className="w-4 h-4 text-[#B8860B] dark:text-[#F4D06F] mb-1 fill-current" />
                <span className="font-bold text-[#171717] dark:text-white">Fast Dispatch</span>
                <span className="text-[#555555] dark:text-neutral-400 text-[10px]">Ships in 24 Hours</span>
              </div>
            </div>
          </div>

          {/* RIGHT 6-COLS: Pricing, Variants, Sizing & Instant Buy */}
          <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              
              {/* Flash Deal Notice */}
              <div className="flex items-center justify-between bg-gradient-to-r from-[#E53935] via-[#D32F2F] to-orange-600 text-white px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider shadow-sm">
                <div className="flex items-center gap-1.5">
                  <Flame className="w-4 h-4 fill-white text-white" />
                  <span>Limited Edition Athletic Drop</span>
                </div>
                <div className="flex items-center gap-1 font-mono text-xs font-bold">
                  <span>⚡ 94% Claimed</span>
                </div>
              </div>

              {/* Title, Category & Ratings */}
              <div className="space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-[#E53935] bg-[#E53935]/10 dark:bg-[#E53935]/15 px-2.5 py-1 rounded-md border border-[#E53935]/30">
                    {product.category} Collection
                  </span>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#333333] dark:text-neutral-300">
                    <div className="flex text-[#D4AF37] dark:text-[#F4D06F]">
                      {[...Array(5)].map((_, i) => (
                        <Star key={i} className="w-4 h-4 fill-current" />
                      ))}
                    </div>
                    <span className="font-black text-[#171717] dark:text-white">{product.rating || 4.9}</span>
                    <span className="text-[#555555] dark:text-neutral-400 font-normal">({product.reviewsCount || 128} verified reviews)</span>
                  </div>
                </div>

                <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-[#171717] dark:text-white tracking-tight leading-tight">
                  {product.name}
                </h1>

                {/* Bold Pricing Strip */}
                <div className="flex items-baseline gap-3 pt-2">
                  <span className="text-3xl sm:text-4xl font-black text-[#8A6D12] dark:text-[#F4D06F] font-mono tracking-tight">
                    ₦{product.price.toLocaleString()}
                  </span>
                  {product.originalPrice && product.originalPrice > product.price && (
                    <span className="text-lg sm:text-xl text-[#737373] dark:text-neutral-500 line-through font-mono">
                      ₦{product.originalPrice.toLocaleString()}
                    </span>
                  )}
                  {discountPercent && (
                    <span className="px-2.5 py-1 bg-[#E53935]/10 dark:bg-[#E53935]/15 border border-[#E53935]/30 text-[#E53935] font-black text-xs uppercase rounded-md">
                      SAVE {discountPercent}%
                    </span>
                  )}
                </div>

                <p className="text-xs text-[#555555] dark:text-neutral-400 font-bold flex items-center gap-2">
                  <span>🔥 Over 1,240 sold</span>
                  <span>&bull;</span>
                  <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Official Verified Stock
                  </span>
                </p>
              </div>

              {/* Color Swatch Selection */}
              {product.colors && product.colors.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-black text-[#171717] dark:text-white uppercase tracking-wider">
                      Select Color: <span className="text-[#8A6D12] dark:text-[#F4D06F] font-bold normal-case ml-1">{selectedColor}</span>
                    </span>
                    <span className="text-[#555555] dark:text-neutral-400 text-[11px] font-medium">{product.colors.length} Colorways</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {product.colors.map((c) => {
                      const isSelected = selectedColor === c.name;
                      return (
                        <button
                          key={c.name}
                          type="button"
                          onClick={() => setSelectedColor(c.name)}
                          className={`group flex items-center gap-2.5 px-3.5 py-2 min-h-[40px] rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                            isSelected 
                              ? "border-[#E53935] bg-[#E53935] text-white shadow-sm ring-2 ring-[#E53935]/20" 
                              : "border-[#D4D4D4] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-700 text-[#333333] dark:text-neutral-300 bg-[#F7F7F7] dark:bg-[#18181D]"
                          }`}
                        >
                          <span 
                            className="w-4 h-4 rounded-full border border-[#D4D4D4] dark:border-neutral-500 shrink-0" 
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
              <div className="space-y-2.5 pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-black text-[#171717] dark:text-white uppercase tracking-wider">
                    Select Size: <span className="text-[#8A6D12] dark:text-[#F4D06F] font-mono font-black ml-1">{selectedSize}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsSizeGuideOpen(true)}
                    className="text-[#8A6D12] dark:text-[#F4D06F] hover:text-[#171717] dark:hover:text-white font-bold flex items-center gap-1 transition-colors cursor-pointer text-xs min-h-[32px]"
                  >
                    <Ruler className="w-3.5 h-3.5 text-[#E53935]" />
                    <span>View Size & Fit Guide</span>
                  </button>
                </div>

                <div className="grid grid-cols-5 gap-2.5">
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
                        className={`py-3 min-h-[44px] rounded-xl text-xs font-black transition-all cursor-pointer flex flex-col items-center justify-center border ${
                          isSizeSoldOut
                            ? "bg-[#F7F7F7]/60 dark:bg-[#18181D]/40 text-[#999999] dark:text-neutral-600 border-[#E5E5E5] dark:border-neutral-800 cursor-not-allowed line-through"
                            : isSelected
                              ? "bg-[#E53935] text-white border-[#E53935] shadow-sm ring-2 ring-[#E53935]/20"
                              : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 border-[#D4D4D4] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
                        }`}
                      >
                        <span className="uppercase text-sm">{sz}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Stock Indicator Status */}
                <div className="pt-1 flex items-center gap-2 text-xs">
                  {isOutOfStock ? (
                    <span className="text-[#E53935] font-bold flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4" />
                      Size {selectedSize} is currently out of stock
                    </span>
                  ) : sizeStockCount <= 5 ? (
                    <span className="text-[#8A6D12] dark:text-[#F4D06F] font-bold flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4" />
                      Hurry! Only {sizeStockCount} left in Size {selectedSize}
                    </span>
                  ) : (
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1.5">
                      <Check className="w-4 h-4" />
                      In Stock — Ready to ship immediately
                    </span>
                  )}
                </div>
              </div>

              {/* Quantity Stepper */}
              <div className="flex items-center gap-4 pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
                <span className="text-xs font-black text-[#171717] dark:text-white uppercase tracking-wider">Quantity:</span>
                <div className="flex items-center border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] overflow-hidden shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setQuantity(q => Math.max(1, q - 1))}
                    disabled={quantity <= 1}
                    className="px-4 py-2.5 min-h-[40px] text-[#333333] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white font-black disabled:opacity-30 cursor-pointer transition-colors"
                  >
                    -
                  </button>
                  <span className="px-5 py-2 text-xs font-black text-[#171717] dark:text-white font-mono">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity(q => Math.min(sizeStockCount, q + 1))}
                    disabled={quantity >= sizeStockCount}
                    className="px-4 py-2.5 min-h-[40px] text-[#333333] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white font-black disabled:opacity-30 cursor-pointer transition-colors"
                  >
                    +
                  </button>
                </div>
              </div>

            </div>

            {/* In-Page Action Buttons for Users at the Top */}
            <div className="pt-6 border-t border-[#E5E5E5] dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isOutOfStock}
                onClick={handleAddToCart}
                className={`py-4 px-6 min-h-[48px] rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer border ${
                  isOutOfStock 
                    ? "bg-[#F7F7F7] dark:bg-[#18181D] text-[#737373] dark:text-neutral-500 border-[#E5E5E5] dark:border-neutral-800 cursor-not-allowed" 
                    : justAdded
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-md"
                      : "bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#ECECEF] dark:hover:bg-neutral-800 text-[#171717] dark:text-white border-[#D4D4D4] dark:border-neutral-700 shadow-xs"
                }`}
              >
                {justAdded ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Added to Cart!</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-4 h-4 text-[#8A6D12] dark:text-[#D4AF37]" />
                    <span>Add to Cart</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isOutOfStock}
                onClick={handleBuyNow}
                className={`py-4 px-6 min-h-[48px] rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md ${
                  isOutOfStock
                    ? "bg-[#E5E5E5] dark:bg-neutral-800 text-[#737373] dark:text-neutral-500 cursor-not-allowed shadow-none"
                    : "bg-[#E53935] hover:bg-[#C62828] text-white shadow-red-500/25 active:scale-[0.98]"
                }`}
              >
                <Zap className="w-4 h-4 fill-white" />
                <span>Buy Now (Instant Checkout)</span>
              </button>
            </div>

          </div>

        </div>

        {/* COMPREHENSIVE DESCRIPTIONS & SPECIFICATIONS SECTION */}
        <div className="mt-10 space-y-8">
          
          {/* Detailed Narrative & Performance Highlights */}
          <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 p-6 sm:p-8 shadow-sm">
            <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2.5 mb-4">
              <Info className="w-6 h-6 text-[#E53935]" />
              Full Product Description & Engineering
            </h2>
            
            <p className="text-[#333333] dark:text-neutral-300 text-sm sm:text-base leading-relaxed font-normal">
              {product.description}
            </p>

            {/* Bulleted Highlights */}
            {product.features && product.features.length > 0 && (
              <div className="mt-6 pt-6 border-t border-[#E5E5E5] dark:border-neutral-800">
                <h3 className="text-sm font-black uppercase text-[#171717] dark:text-white tracking-wider mb-3">
                  Key Athletic Engineering Features
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {product.features.map((feature, idx) => (
                    <div key={idx} className="flex items-start gap-3 p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span className="text-xs sm:text-sm font-medium text-[#171717] dark:text-neutral-200">{feature}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Technical Specifications Table */}
          <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 p-6 sm:p-8 shadow-sm">
            <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2.5 mb-6">
              <Award className="w-6 h-6 text-[#8A6D12] dark:text-[#D4AF37]" />
              Technical Specifications & Garment Anatomy
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm border-collapse">
                <tbody>
                  <tr className="border-b border-[#E5E5E5] dark:border-neutral-800">
                    <th className="py-3 px-4 font-bold text-[#555555] dark:text-neutral-400 uppercase text-[11px] bg-[#F7F7F7] dark:bg-[#18181D] w-1/3">
                      Fabric Material
                    </th>
                    <td className="py-3 px-4 font-semibold text-[#171717] dark:text-white">
                      {product.fabric || "88% Premium Poly-Mesh, 12% High-Elastic Spandex"}
                    </td>
                  </tr>
                  <tr className="border-b border-[#E5E5E5] dark:border-neutral-800">
                    <th className="py-3 px-4 font-bold text-[#555555] dark:text-neutral-400 uppercase text-[11px] bg-[#F7F7F7] dark:bg-[#18181D]">
                      GSM Density
                    </th>
                    <td className="py-3 px-4 font-semibold text-[#171717] dark:text-white">
                      280 GSM Heavyweight Squat-Proof Knit
                    </td>
                  </tr>
                  <tr className="border-b border-[#E5E5E5] dark:border-neutral-800">
                    <th className="py-3 px-4 font-bold text-[#555555] dark:text-neutral-400 uppercase text-[11px] bg-[#F7F7F7] dark:bg-[#18181D]">
                      Fit Profile
                    </th>
                    <td className="py-3 px-4 font-semibold text-[#171717] dark:text-white">
                      {product.sizeGuide?.fitType || "Athletic Tapered / Kinetic Body-Contour"}
                    </td>
                  </tr>
                  <tr className="border-b border-[#E5E5E5] dark:border-neutral-800">
                    <th className="py-3 px-4 font-bold text-[#555555] dark:text-neutral-400 uppercase text-[11px] bg-[#F7F7F7] dark:bg-[#18181D]">
                      Stretch & Elasticity
                    </th>
                    <td className="py-3 px-4 font-semibold text-[#171717] dark:text-white">
                      4-Way Kinetic Multi-Directional Stretch
                    </td>
                  </tr>
                  <tr className="border-b border-[#E5E5E5] dark:border-neutral-800">
                    <th className="py-3 px-4 font-bold text-[#555555] dark:text-neutral-400 uppercase text-[11px] bg-[#F7F7F7] dark:bg-[#18181D]">
                      Stitching & Seams
                    </th>
                    <td className="py-3 px-4 font-semibold text-[#171717] dark:text-white">
                      Reinforced Flatlock Anti-Chafing Structural Seams
                    </td>
                  </tr>
                  <tr className="border-b border-[#E5E5E5] dark:border-neutral-800">
                    <th className="py-3 px-4 font-bold text-[#555555] dark:text-neutral-400 uppercase text-[11px] bg-[#F7F7F7] dark:bg-[#18181D]">
                      Moisture Management
                    </th>
                    <td className="py-3 px-4 font-semibold text-[#171717] dark:text-white">
                      Hydro-Vent Capillary Wicking (Rapid Evaporation)
                    </td>
                  </tr>
                  <tr className="border-b border-[#E5E5E5] dark:border-neutral-800">
                    <th className="py-3 px-4 font-bold text-[#555555] dark:text-neutral-400 uppercase text-[11px] bg-[#F7F7F7] dark:bg-[#18181D]">
                      Garment Care
                    </th>
                    <td className="py-3 px-4 font-semibold text-[#171717] dark:text-white">
                      Machine wash cold (30°C) &bull; Hang dry &bull; Do not bleach &bull; Warm iron inside-out
                    </td>
                  </tr>
                  <tr>
                    <th className="py-3 px-4 font-bold text-[#555555] dark:text-neutral-400 uppercase text-[11px] bg-[#F7F7F7] dark:bg-[#18181D]">
                      Recommended Disciplines
                    </th>
                    <td className="py-3 px-4 font-semibold text-[#171717] dark:text-white">
                      Heavy Squats, Deadlifts, Hypertrophy, Cardio Shredding, Daily Athleisure
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Sizing & Measurement Table */}
          <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 p-6 sm:p-8 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div>
                <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2.5">
                  <Ruler className="w-6 h-6 text-[#E53935]" />
                  Official Size Chart & Measurements
                </h2>
                <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 mt-1">
                  Accurate dimensions in inches and centimeters. Model wears Size L (6'1", 88kg).
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsSizeGuideOpen(true)}
                className="px-4 py-2 min-h-[40px] bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#ECECEF] dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-white rounded-xl text-xs font-bold transition-all self-start sm:self-auto cursor-pointer flex items-center gap-1.5"
              >
                <Ruler className="w-3.5 h-3.5 text-[#E53935]" />
                <span>Full Measurement Guide</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-center text-xs sm:text-sm border-collapse border border-[#E5E5E5] dark:border-neutral-800">
                <thead>
                  <tr className="bg-[#F7F7F7] dark:bg-[#0B0B0F] text-[#8A6D12] dark:text-[#F4D06F]">
                    <th className="py-3 px-4 font-black uppercase text-xs">Size</th>
                    <th className="py-3 px-4 font-black uppercase text-xs">Chest / Bust</th>
                    <th className="py-3 px-4 font-black uppercase text-xs">Waist</th>
                    <th className="py-3 px-4 font-black uppercase text-xs">Hips</th>
                    <th className="py-3 px-4 font-black uppercase text-xs">Length</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800">
                  <tr className={selectedSize === "S" ? "bg-[#E53935]/10 dark:bg-[#E53935]/15 font-bold" : "hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"}>
                    <td className="py-3 px-4 font-black text-[#E53935]">S (Small)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">36 - 38" (91-96 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">29 - 31" (73-78 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">36 - 38" (91-96 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">27.5" (70 cm)</td>
                  </tr>
                  <tr className={selectedSize === "M" ? "bg-[#E53935]/10 dark:bg-[#E53935]/15 font-bold" : "hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"}>
                    <td className="py-3 px-4 font-black text-[#E53935]">M (Medium)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">39 - 41" (99-104 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">32 - 34" (81-86 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">39 - 41" (99-104 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">28.5" (72 cm)</td>
                  </tr>
                  <tr className={selectedSize === "L" ? "bg-[#E53935]/10 dark:bg-[#E53935]/15 font-bold" : "hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"}>
                    <td className="py-3 px-4 font-black text-[#E53935]">L (Large)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">42 - 44" (106-111 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">35 - 37" (89-94 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">42 - 44" (106-111 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">29.5" (75 cm)</td>
                  </tr>
                  <tr className={selectedSize === "XL" ? "bg-[#E53935]/10 dark:bg-[#E53935]/15 font-bold" : "hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"}>
                    <td className="py-3 px-4 font-black text-[#E53935]">XL (Extra Large)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">45 - 47" (114-119 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">38 - 40" (96-101 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">45 - 47" (114-119 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">30.5" (77 cm)</td>
                  </tr>
                  <tr className={selectedSize === "XXL" ? "bg-[#E53935]/10 dark:bg-[#E53935]/15 font-bold" : "hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"}>
                    <td className="py-3 px-4 font-black text-[#E53935]">XXL (2X Large)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">48 - 51" (122-129 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">41 - 44" (104-111 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">48 - 51" (122-129 cm)</td>
                    <td className="py-3 px-4 text-[#333333] dark:text-neutral-300">31.5" (80 cm)</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Shipping, Delivery & Easy 7-Day Sizing Returns */}
          <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 p-6 sm:p-8 shadow-sm">
            <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2.5 mb-6">
              <Truck className="w-6 h-6 text-[#E53935]" />
              Fast Delivery & 7-Day Sizing Exchange Guarantee
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <div className="flex items-center gap-2 text-[#171717] dark:text-white font-black text-sm uppercase">
                  <Clock className="w-4 h-4 text-[#E53935]" />
                  <span>Lagos Metropolis Delivery</span>
                </div>
                <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                  Same-day or next-day delivery within 24 hours via express bike dispatch. Fixed flat rate or FREE for orders over ₦25,000.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <div className="flex items-center gap-2 text-[#171717] dark:text-white font-black text-sm uppercase">
                  <Package className="w-4 h-4 text-[#E53935]" />
                  <span>Nationwide Interstate</span>
                </div>
                <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                  Delivered safely to Abuja, Port Harcourt, Ibadan, Enugu, and all 36 states in 2 to 4 business days with real-time SMS tracking.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <div className="flex items-center gap-2 text-[#171717] dark:text-white font-black text-sm uppercase">
                  <RotateCcw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>7-Day Sizing Exchange</span>
                </div>
                <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                  If the fit isn't 100% flattering, exchange for another size within 7 days hassle-free. Must be unwashed with tags intact.
                </p>
              </div>
            </div>
          </div>

          {/* Customer Reviews & Testimonials */}
          <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 p-6 sm:p-8 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div>
                <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2.5">
                  <Star className="w-6 h-6 text-[#D4AF37] dark:text-[#F4D06F] fill-current" />
                  Verified Athlete Reviews
                </h2>
                <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 mt-1">
                  Rated {product.rating || 4.9} out of 5 stars based on {product.reviewsCount || 128} verified purchases.
                </p>
              </div>

              <div className="flex items-center gap-1 text-sm font-black text-[#171717] dark:text-white bg-[#D4AF37]/15 border border-[#D4AF37]/30 px-3.5 py-1.5 rounded-xl self-start sm:self-auto">
                <span className="text-[#8A6D12] dark:text-[#F4D06F] font-mono text-base">{product.rating || 4.9}</span>
                <span className="text-[#D4AF37] dark:text-[#F4D06F]">★ ★ ★ ★ ★</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-[var(--surface)] dark:bg-neutral-900 border border-[var(--border)] dark:border-neutral-700 text-[#8A6508] dark:text-[#F4D06F] font-black text-xs flex items-center justify-center">
                      TC
                    </div>
                    <div>
                      <div className="text-xs font-black text-[#171717] dark:text-white">Tunde C.</div>
                      <div className="text-[10px] text-[#555555] dark:text-neutral-400">Verified Buyer &bull; Size L</div>
                    </div>
                  </div>
                  <div className="flex text-[#D4AF37] dark:text-[#F4D06F]">
                    {[...Array(5)].map((_, i) => (
                      <Star key={i} className="w-3 h-3 fill-current" />
                    ))}
                  </div>
                </div>
                <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed font-normal">
                  "The quality blew me away. 100% squat proof and feels like Gymshark/Alphalete tier fabric. The tapered cut makes the shoulders pop while giving plenty of breathing room around the waist."
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-[#E53935] text-white font-black text-xs flex items-center justify-center">
                      AO
                    </div>
                    <div>
                      <div className="text-xs font-black text-[#171717] dark:text-white">Amara O.</div>
                      <div className="text-[10px] text-[#555555] dark:text-neutral-400">Verified Buyer &bull; Size M</div>
                    </div>
                  </div>
                  <div className="flex text-[#D4AF37] dark:text-[#F4D06F]">
                    {[...Array(5)].map((_, i) => (
                      <Star key={i} className="w-3 h-3 fill-current" />
                    ))}
                  </div>
                </div>
                <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed font-normal">
                  "Fastest delivery ever in Lekki Phase 1—ordered in the morning and had it by 4 PM. Fabric holds its shape after multiple wash cycles. Going to order two more colorways!"
                </p>
              </div>
            </div>
          </div>

          {/* Related / Matching Apparel Section */}
          {relatedProducts.length > 0 && (
            <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 p-6 sm:p-8 shadow-sm">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white uppercase tracking-tight">
                    Complete Your Training Fit
                  </h2>
                  <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 mt-1">
                    Matching activewear from the {product.category} collection.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setView("store")}
                  className="text-xs font-bold text-[#8A6D12] dark:text-[#F4D06F] hover:text-[#171717] dark:hover:text-white flex items-center gap-1 cursor-pointer min-h-[36px]"
                >
                  <span>Explore Store</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {relatedProducts.map((relProduct) => (
                  <div
                    key={relProduct.id}
                    onClick={() => {
                      setSelectedProductForDetail(relProduct);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="group bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#ECECEF] dark:hover:bg-[#1E1E24] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 p-3 transition-all cursor-pointer flex flex-col justify-between"
                  >
                    <div className="aspect-square w-full rounded-xl overflow-hidden bg-[var(--surface)] dark:bg-[#121216] mb-2.5 flex items-center justify-center">
                      {(relProduct.images?.[0] || relProduct.frontImage) ? (
                        <img
                          src={relProduct.images?.[0] || relProduct.frontImage}
                          alt={relProduct.name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <Package className="w-6 h-6 text-neutral-600" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-xs font-black text-[#171717] dark:text-white line-clamp-1 group-hover:text-[#E53935] dark:group-hover:text-[#F4D06F] transition-colors">
                        {relProduct.name}
                      </h4>
                      <div className="text-xs font-black text-[#E53935] font-mono">
                        ₦{relProduct.price.toLocaleString()}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>

      </div>

      {/* 
        =======================================================================
        CRITICAL REQUIREMENT:
        PINNED BUY NOW BOTTOM HEADER / ACTION BAR (WITHOUT SCROLLING WITH THE PAGE)
        Permanently affixed to the bottom of the viewport at all times!
        =======================================================================
      */}
      <div className="fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#0B0B0F]/95 backdrop-blur-md border-t border-[#E5E5E5] dark:border-neutral-800 shadow-[0_-8px_30px_rgba(0,0,0,0.12)] dark:shadow-[0_-8px_30px_rgba(0,0,0,0.45)] pb-safe">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-3.5 flex items-center justify-between gap-3">
          
          {/* Left: Product Thumbnail & Live Selected Specs */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative w-11 h-13 sm:w-13 sm:h-15 rounded-xl overflow-hidden bg-[var(--surface)] dark:bg-[#18181D] border border-[var(--border)] dark:border-neutral-800 shrink-0 flex items-center justify-center">
              {currentImage ? (
                <img
                  src={currentImage}
                  alt={product.name}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Package className="w-5 h-5 text-neutral-600" />
              )}
            </div>
            
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-black text-[#171717] dark:text-white truncate leading-tight">
                {product.name}
              </h3>
              
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-sm sm:text-base font-black text-[#8A6D12] dark:text-[#F4D06F] font-mono leading-none">
                  ₦{(product.price * quantity).toLocaleString()}
                </span>
                
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#333333] dark:text-neutral-200 text-[10px] font-black uppercase">
                  Size: {selectedSize}
                </span>

                {selectedColor && (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#333333] dark:text-neutral-200 text-[10px] font-bold">
                    <span 
                      className="w-2 h-2 rounded-full border border-[#D4D4D4] dark:border-neutral-500" 
                      style={{ backgroundColor: selectedColorObj?.hex || "#111" }} 
                    />
                    {selectedColor}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Dual Pinned Actions (Add to Cart & Prominent Buy Now) */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={handleAddToCart}
              className={`py-2.5 sm:py-3 px-3 sm:px-5 min-h-[42px] rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 border ${
                isOutOfStock 
                  ? "bg-[#F7F7F7] dark:bg-[#18181D] text-[#737373] dark:text-neutral-500 border-[#E5E5E5] dark:border-neutral-800 cursor-not-allowed" 
                  : justAdded
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                    : "bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#ECECEF] dark:hover:bg-neutral-800 text-[#171717] dark:text-white border-[#D4D4D4] dark:border-neutral-700 shadow-2xs"
              }`}
              title="Add to Shopping Cart"
            >
              {justAdded ? (
                <>
                  <Check className="w-4 h-4" />
                  <span className="hidden xs:inline">Added</span>
                </>
              ) : (
                <>
                  <ShoppingBag className="w-4 h-4 text-[#8A6D12] dark:text-[#D4AF37]" />
                  <span className="hidden xs:inline">Add to Cart</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isOutOfStock}
              onClick={handleBuyNow}
              className={`py-2.5 sm:py-3 px-4 sm:px-7 min-h-[42px] rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-md ${
                isOutOfStock
                  ? "bg-[#E5E5E5] dark:bg-neutral-800 text-[#737373] dark:text-neutral-500 cursor-not-allowed shadow-none"
                  : "bg-[#E53935] hover:bg-[#C62828] text-white shadow-red-500/30 hover:shadow-red-500/50 active:scale-95"
              }`}
              title="Instant Checkout"
            >
              <Zap className="w-4 h-4 fill-white" />
              <span>Buy Now</span>
            </button>
          </div>

        </div>
      </div>

      {/* Official Sizing Guide Modal */}
      <SizeGuideModal
        isOpen={isSizeGuideOpen}
        onClose={() => setIsSizeGuideOpen(false)}
        category={product.category}
        productName={product.name}
        sizeGuide={product.sizeGuide}
      />

      {/* Admin Permanent Delete Confirmation Modal */}
      <ProductPermanentDeleteModal
        product={product}
        isOpen={isDeleteConfirmOpen}
        onClose={() => setIsDeleteConfirmOpen(false)}
        onDeleted={() => {
          setIsDeleteConfirmOpen(false);
          setView("store");
        }}
      />
    </div>
  );
};
