import React, { useState, useMemo, useEffect } from "react";
import { 
  ShoppingBag, Search, Filter, Sparkles, Star, Zap, 
  RotateCcw, Eye, ShieldCheck, Truck, ArrowRight, 
  Check, Flame, ChevronRight, SlidersHorizontal, RefreshCw,
  PackageSearch, X, CheckCircle2, AlertCircle, Loader2
} from "lucide-react";
import { useStore } from "../context/StoreContext";
import { useApp, isEmailAdmin } from "../context/AppContext";
import { Product, ProductCategory, StoreOrder } from "../types";
import { StoreHeroBanner } from "./store/StoreHeroBanner";
import { StoreFilterBar, ViewMode, PriceRange, SortOption } from "./store/StoreFilterBar";
import { StoreProductCard } from "./store/StoreProductCard";
import { StoreLookbookCard } from "./store/StoreLookbookCard";
import { StoreCompactRow } from "./store/StoreCompactRow";
import { ProductPermanentDeleteModal } from "./store/ProductPermanentDeleteModal";

interface StoreViewProps {
  setView?: (view: string) => void;
  onOpenAuth?: () => void;
}

export const StoreView: React.FC<StoreViewProps> = ({ setView }) => {
  const { 
    products, 
    isLoadingProducts, 
    cartCount, 
    setIsCartOpen,
    addToCart,
    buyNow,
    setSelectedProductForDetail,
    resetToDefaultProducts,
    clearCart,
    setLastCompletedOrder
  } = useStore();

  const { user } = useApp();
  const isAdmin = Boolean(user?.role === "admin" || (user?.email && isEmailAdmin(user.email)));

  // View Mode: Grid (default), Lookbook (editorial high-fashion), or Compact (quick dense order)
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  // Filters State
  const [selectedCategory, setSelectedCategory] = useState<"All" | ProductCategory>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("featured");
  const [selectedPriceRange, setSelectedPriceRange] = useState<PriceRange>("all");
  const [selectedSize, setSelectedSize] = useState<string>("All");
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);

  // Admin Permanent Deletion Modal State
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);

  // Paystack Store Order Callback Verification State
  const [verifyingOrder, setVerifyingOrder] = useState(false);
  const [verifiedOrder, setVerifiedOrder] = useState<StoreOrder | null>(null);
  const [paymentVerifyError, setPaymentVerifyError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const ref = (params.get("ref") || params.get("reference") || params.get("trxref") || "").trim();
    if (!ref) return;

    let cancelled = false;
    setVerifyingOrder(true);
    setPaymentVerifyError(null);

    fetch("/api/payments/store/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reference: ref })
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.success || !data?.order) {
          throw new Error(data?.error || "Could not confirm store order payment.");
        }
        return data.order as StoreOrder;
      })
      .then((order) => {
        if (cancelled) return;
        setVerifiedOrder(order);
        setLastCompletedOrder(order);
        clearCart();
      })
      .catch((err: any) => {
        if (cancelled) return;
        setPaymentVerifyError(err?.message || "Store payment verification failed.");
      })
      .finally(() => {
        if (!cancelled) {
          setVerifyingOrder(false);
          try {
            window.history.replaceState(window.history.state, "", window.location.pathname);
          } catch {}
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clearCart, setLastCompletedOrder]);

  const categories: ("All" | ProductCategory)[] = [
    "All",
    "Men",
    "Women",
    "ALEXFITNESSHUB Collections"
  ];

  // Calculate active filter count
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (selectedCategory !== "All") count++;
    if (searchQuery.trim() !== "") count++;
    if (selectedPriceRange !== "all") count++;
    if (selectedSize !== "All") count++;
    if (inStockOnly) count++;
    if (sortBy !== "featured") count++;
    return count;
  }, [selectedCategory, searchQuery, selectedPriceRange, selectedSize, inStockOnly, sortBy]);

  const handleResetFilters = () => {
    setSelectedCategory("All");
    setSearchQuery("");
    setSelectedPriceRange("all");
    setSelectedSize("All");
    setInStockOnly(false);
    setSortBy("featured");
  };

  // Filter & Sort Products (Optimized & Memoized)
  const filteredProducts = useMemo(() => {
    return products
      .filter((p) => {
        // Category
        if (selectedCategory !== "All" && p.category !== selectedCategory) {
          return false;
        }

        // Search
        if (searchQuery.trim() !== "") {
          const q = searchQuery.toLowerCase();
          const match = 
            p.name.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            (p.badge && p.badge.toLowerCase().includes(q)) ||
            (p.fabric && p.fabric.toLowerCase().includes(q));
          if (!match) return false;
        }

        // Price Range
        if (selectedPriceRange === "under18k" && p.price >= 18000) return false;
        if (selectedPriceRange === "18kTo25k" && (p.price < 18000 || p.price > 25000)) return false;
        if (selectedPriceRange === "over25k" && p.price <= 25000) return false;

        // Size
        if (selectedSize !== "All" && !p.sizes.includes(selectedSize)) {
          return false;
        }

        // Availability
        if (inStockOnly && p.stock <= 0) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === "price-low") return a.price - b.price;
        if (sortBy === "price-high") return b.price - a.price;
        if (sortBy === "rating") return (b.rating || 4.8) - (a.rating || 4.8);
        if (sortBy === "newest") return (b.isNewArrival ? 1 : 0) - (a.isNewArrival ? 1 : 0);
        return (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
      });
  }, [products, selectedCategory, searchQuery, selectedPriceRange, selectedSize, inStockOnly, sortBy]);

  // Direct Handlers
  const handleOpenDetail = (product: Product) => {
    setSelectedProductForDetail(product);
  };

  const handleAddToCart = (product: Product, size: string, color: string) => {
    addToCart(product, size, color, 1);
  };

  const handleBuyNow = (product: Product, size: string, color: string) => {
    buyNow(product, size, color, 1);
  };

  return (
    <div className="w-full bg-transparent min-h-screen text-[#171717] dark:text-white font-sans pb-28 animate-fade-in">
      
      {/* 1. STORE HERO: High-Performance Obsidian & Crimson Atmosphere */}
      <StoreHeroBanner
        cartCount={cartCount}
        onOpenCart={() => setIsCartOpen(true)}
        onSelectCategory={(cat) => setSelectedCategory(cat as any)}
      />

      {/* 2. EXPLORATION & FILTER TOOLBAR: View Switcher, Search, Sliders & Pills */}
      <StoreFilterBar
        categories={categories}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        sortBy={sortBy}
        onSortChange={setSortBy}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        selectedPriceRange={selectedPriceRange}
        onPriceRangeChange={setSelectedPriceRange}
        selectedSize={selectedSize}
        onSizeChange={setSelectedSize}
        inStockOnly={inStockOnly}
        onInStockChange={setInStockOnly}
        isFilterDrawerOpen={isFilterDrawerOpen}
        setIsFilterDrawerOpen={setIsFilterDrawerOpen}
        onResetFilters={handleResetFilters}
        activeFilterCount={activeFilterCount}
      />

      {/* 3. MAIN CATALOG / EXPLORATION CANVAS */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">

        {/* Paystack Order Verification Feedback Banners */}
        {verifyingOrder && (
          <div className="mb-6 p-4 rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-white flex items-center gap-3 shadow-sm">
            <Loader2 className="w-5 h-5 text-[#E53935] animate-spin shrink-0" />
            <div className="text-xs font-bold">
              Confirming your Paystack order payment with the server...
            </div>
          </div>
        )}

        {paymentVerifyError && (
          <div className="mb-6 p-4 rounded-2xl bg-rose-50 dark:bg-[#E53935]/10 border border-rose-200 dark:border-[#E53935]/30 text-rose-800 dark:text-rose-200 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs">
              <AlertCircle className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
              <div>
                <p className="font-black uppercase tracking-wider text-[11px] text-[#171717] dark:text-white">Payment Verification Notice</p>
                <p className="mt-0.5 font-medium">{paymentVerifyError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPaymentVerifyError(null)}
              className="p-1.5 min-w-[36px] min-h-[36px] flex items-center justify-center text-rose-600 dark:text-rose-300 hover:text-[#171717] dark:hover:text-white cursor-pointer"
              aria-label="Dismiss payment error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {verifiedOrder && (
          <div className="mb-6 p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Payment Verified &bull; Order #{verifiedOrder.orderNumber} Confirmed
                </p>
                <p className="text-[#333333] dark:text-neutral-200 font-medium">
                  Total paid: <strong className="font-mono text-[#8A6D12] dark:text-[#F4D06F]">₦{Number(verifiedOrder.totalAmount || 0).toLocaleString()}</strong>. Confirmation details recorded for <strong className="text-[#171717] dark:text-white">{verifiedOrder.customerEmail}</strong>.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={`https://wa.me/2349015798601?text=Hello%20Coach%20Alex,%20I%20just%20paid%20for%20order%20%23${verifiedOrder.orderNumber}%20on%20ALEXFITNESSHUB%20Store!`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2.5 min-h-[40px] flex items-center rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider transition"
              >
                Track on WhatsApp
              </a>
              <button
                type="button"
                onClick={() => setVerifiedOrder(null)}
                className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 rounded-lg cursor-pointer"
                aria-label="Dismiss confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        
        {/* Results Metadata Bar */}
        <div className="flex items-center justify-between pb-4 border-b border-[#E5E5E5] dark:border-neutral-800 mb-6">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white">
              {selectedCategory === "All" ? "Full Collection" : selectedCategory}
            </span>
            <span className="text-xs font-bold text-[#555555] dark:text-neutral-400">
              &bull; {filteredProducts.length} {filteredProducts.length === 1 ? "piece" : "pieces"} available
            </span>
          </div>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-bold text-[#E53935] hover:text-rose-500 dark:hover:text-rose-400 flex items-center gap-1 cursor-pointer min-h-[36px]"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear {activeFilterCount} {activeFilterCount === 1 ? "filter" : "filters"}</span>
            </button>
          )}
        </div>

        {/* Loading State */}
        {isLoadingProducts && products.length === 0 ? (
          <div className="py-24 text-center space-y-4">
            <div className="w-12 h-12 border-4 border-[#E53935] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-bold text-[#555555] dark:text-neutral-400 uppercase tracking-wider">
              Loading High-Performance Atelier Catalog...
            </p>
          </div>
        ) : filteredProducts.length === 0 ? (
          /* Empty Search or Filters State */
          <div className="py-20 text-center max-w-md mx-auto space-y-4 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 p-8 shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-[#E53935]/15 text-[#E53935] border border-[#E53935]/30 flex items-center justify-center mx-auto">
              <PackageSearch className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-black text-[#171717] dark:text-white uppercase">
                No Matching Pieces Found
              </h3>
              <p className="text-xs text-[#555555] dark:text-neutral-400">
                We couldn't find any products matching your current filters or search terms.
              </p>
            </div>
            <div className="pt-2 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-4 py-2.5 min-h-[44px] bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Reset All Filters
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={resetToDefaultProducts}
                  className="px-4 py-2.5 min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#ECECEF] dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reload Defaults</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Dynamic View Mode Render */
          <div>
            {/* 1. GRID SHOWCASE (Default 3-4 Column) */}
            {viewMode === "grid" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 sm:gap-6 animate-fade-in">
                {filteredProducts.map((product) => (
                  <StoreProductCard
                    key={product.id}
                    product={product}
                    isAdmin={isAdmin}
                    onOpenDetail={handleOpenDetail}
                    onAddToCart={handleAddToCart}
                    onBuyNow={handleBuyNow}
                    onDeletePrompt={setProductToDelete}
                  />
                ))}
              </div>
            )}

            {/* 2. EDITORIAL LOOKBOOK (Magazine Split Card) */}
            {viewMode === "lookbook" && (
              <div className="space-y-8 max-w-5xl mx-auto animate-fade-in">
                {filteredProducts.map((product) => (
                  <StoreLookbookCard
                    key={product.id}
                    product={product}
                    isAdmin={isAdmin}
                    onOpenDetail={handleOpenDetail}
                    onAddToCart={handleAddToCart}
                    onBuyNow={handleBuyNow}
                    onDeletePrompt={setProductToDelete}
                  />
                ))}
              </div>
            )}

            {/* 3. QUICK ORDER COMPACT LIST */}
            {viewMode === "compact" && (
              <div className="space-y-2.5 max-w-5xl mx-auto animate-fade-in">
                {filteredProducts.map((product) => (
                  <StoreCompactRow
                    key={product.id}
                    product={product}
                    isAdmin={isAdmin}
                    onOpenDetail={handleOpenDetail}
                    onAddToCart={handleAddToCart}
                    onBuyNow={handleBuyNow}
                    onDeletePrompt={setProductToDelete}
                  />
                ))}
              </div>
            )}
          </div>
        )}

      </main>

      {/* Admin Permanent Delete Confirmation Modal */}
      <ProductPermanentDeleteModal
        product={productToDelete}
        isOpen={!!productToDelete}
        onClose={() => setProductToDelete(null)}
      />

    </div>
  );
};

export default StoreView;
