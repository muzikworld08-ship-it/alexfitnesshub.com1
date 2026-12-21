import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  X,
  Sparkles,
  Image as ImageIcon,
} from "lucide-react";
import { Product } from "../../types";
import { MAX_PRODUCT_IMAGES, getCachedFallbackImage } from "../../utils/productImageUpload";

interface ProductImageGalleryProps {
  product: Pick<Product, "id" | "name"> & {
    images?: string[];
    frontImage?: string;
    backImage?: string;
    coverImage?: string;
  };
  selectedColor?: string;
  className?: string;
}

export const ProductImageGallery: React.FC<ProductImageGalleryProps> = ({
  product,
  className = "",
}) => {
  // Extract all valid image URLs from product (up to 6 images, no Unsplash placeholder fallback)
  const rawImages: string[] = React.useMemo(() => {
    const list: string[] = [];
    if (Array.isArray(product.images) && product.images.length > 0) {
      product.images.forEach((img) => {
        const resolved = getCachedFallbackImage(img).trim();
        if (resolved && !list.includes(resolved)) {
          list.push(resolved);
        }
      });
    }
    const primary = getCachedFallbackImage(product.frontImage || product.coverImage).trim();
    if (primary && !list.includes(primary)) {
      list.unshift(primary);
    }
    const back = getCachedFallbackImage(product.backImage).trim();
    if (back && !list.includes(back)) {
      list.push(back);
    }
    return list.slice(0, MAX_PRODUCT_IMAGES);
  }, [product.images, product.frontImage, product.backImage, product.coverImage]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setActiveIndex(0);
  }, [product.id]);

  // Touch Swipe Gesture State
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);
  const minSwipeDistance = 40;

  const handleNext = useCallback(() => {
    if (rawImages.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % rawImages.length);
  }, [rawImages.length]);

  const handlePrev = useCallback(() => {
    if (rawImages.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + rawImages.length) % rawImages.length);
  }, [rawImages.length]);

  const onTouchStart = (e: React.TouchEvent) => {
    touchEndX.current = null;
    touchStartX.current = e.targetTouches[0].clientX;
  };

  const onTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.targetTouches[0].clientX;
  };

  const onTouchEnd = () => {
    if (touchStartX.current === null || touchEndX.current === null) return;
    const distance = touchStartX.current - touchEndX.current;
    if (distance > minSwipeDistance) {
      handleNext();
    } else if (distance < -minSwipeDistance) {
      handlePrev();
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isLightboxOpen && rawImages.length > 0) {
        if (e.key === "Escape") setIsLightboxOpen(false);
        if (e.key === "ArrowRight") setLightboxIndex((prev) => (prev + 1) % rawImages.length);
        if (e.key === "ArrowLeft") setLightboxIndex((prev) => (prev - 1 + rawImages.length) % rawImages.length);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isLightboxOpen, rawImages.length]);

  const safeIndex = Math.min(activeIndex, Math.max(0, rawImages.length - 1));
  const currentMainImage = rawImages[safeIndex] || "";
  const isCurrentBroken = !currentMainImage || Boolean(imageErrors[currentMainImage]);

  return (
    <div className={`flex flex-col gap-3 w-full select-none ${className}`}>
      {/* MAIN HERO IMAGE CONTAINER */}
      <div
        className="relative w-full aspect-4/5 sm:aspect-square bg-[var(--surface)] dark:bg-[#141418] rounded-2xl sm:rounded-3xl overflow-hidden border border-[#E5E5E5] dark:border-neutral-800 shadow-xs group"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {isCurrentBroken ? (
          <div className="w-full h-full flex flex-col items-center justify-center bg-[var(--surface)] dark:bg-[#141418] text-neutral-500 p-6 text-center">
            <ImageIcon className="w-10 h-10 mb-2 opacity-60" />
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] dark:text-neutral-400">
              {product.name}
            </span>
          </div>
        ) : (
          <img
            src={currentMainImage}
            alt={`${product.name} - View ${safeIndex + 1}`}
            onError={() => setImageErrors((prev) => ({ ...prev, [currentMainImage]: true }))}
            className="w-full h-full object-cover object-center transition-all duration-300 group-hover:scale-[1.02]"
            loading={safeIndex === 0 ? "eager" : "lazy"}
            decoding="async"
          />
        )}

        {/* Primary Image Ribbon */}
        {safeIndex === 0 && rawImages.length > 0 && (
          <div className="absolute top-3 left-3 z-10">
            <span className="px-2.5 py-1 bg-[#E53935] text-white text-[10px] font-black uppercase tracking-wider rounded-lg shadow-sm flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              Cover View
            </span>
          </div>
        )}

        {/* Counter Pill */}
        {rawImages.length > 0 && (
          <div className="absolute bottom-3 right-3 z-10 px-2.5 py-1 bg-black/80 text-white rounded-full text-[11px] font-mono font-black tracking-wider border border-[var(--border)] dark:border-white/15 shadow-md">
            {safeIndex + 1} / {rawImages.length}
          </div>
        )}

        {/* Lightbox / Zoom Trigger */}
        {!isCurrentBroken && (
          <button
            type="button"
            onClick={() => {
              setLightboxIndex(safeIndex);
              setIsLightboxOpen(true);
            }}
            className="absolute top-3 right-3 z-10 p-2 rounded-xl bg-black/80 hover:bg-black text-white border border-[var(--border)] dark:border-white/15 shadow-md transition-all cursor-pointer opacity-90 hover:opacity-100 hover:scale-105"
            title="Open Fullscreen Gallery"
            aria-label="Zoom image"
          >
            <Maximize2 className="w-4 h-4 text-white" />
          </button>
        )}

        {/* Navigation Arrows */}
        {rawImages.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handlePrev();
              }}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 p-2 sm:p-2.5 rounded-full bg-black/80 hover:bg-black text-white border border-[var(--border)] dark:border-white/15 shadow-md transition-all cursor-pointer opacity-85 sm:opacity-0 sm:group-hover:opacity-100 hover:scale-110 active:scale-95"
              aria-label="Previous image"
            >
              <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleNext();
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 p-2 sm:p-2.5 rounded-full bg-black/80 hover:bg-black text-white border border-[var(--border)] dark:border-white/15 shadow-md transition-all cursor-pointer opacity-85 sm:opacity-0 sm:group-hover:opacity-100 hover:scale-110 active:scale-95"
              aria-label="Next image"
            >
              <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            </button>
          </>
        )}

        {/* Swipe instruction hint on mobile */}
        {rawImages.length > 1 && (
          <div className="sm:hidden absolute bottom-3 left-3 z-10 text-[10px] text-white/80 font-mono tracking-tight bg-black/60 px-2 py-0.5 rounded-md pointer-events-none">
            Swipe to explore
          </div>
        )}
      </div>

      {/* DOT INDICATORS (Mobile + Desktop) */}
      {rawImages.length > 1 && (
        <div className="flex items-center justify-center gap-1.5 py-1">
          {rawImages.map((_, idx) => (
            <button
              key={`dot-${idx}`}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                safeIndex === idx
                  ? "w-6 bg-[#E53935]"
                  : "w-1.5 bg-[#D4D4D4] dark:bg-neutral-700 hover:bg-[#999999] dark:hover:bg-neutral-500"
              }`}
              aria-label={`Go to slide ${idx + 1}`}
            />
          ))}
        </div>
      )}

      {/* THUMBNAIL STRIP (Up to 6 slots) */}
      {rawImages.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin scrollbar-thumb-neutral-400 dark:scrollbar-thumb-neutral-700">
          {rawImages.map((imgUrl, idx) => {
            const isActive = safeIndex === idx;
            const isPrimary = idx === 0;
            const isBroken = Boolean(imageErrors[imgUrl]);

            return (
              <button
                key={`thumb-${idx}-${imgUrl.slice(-15)}`}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`relative shrink-0 w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border-2 transition-all cursor-pointer bg-[var(--surface)] dark:bg-[#141418] ${
                  isActive
                    ? "border-[#E53935] ring-2 ring-red-500/25 scale-102"
                    : "border-[#E5E5E5] dark:border-neutral-800 hover:border-[#999999] dark:hover:border-neutral-600 opacity-75 hover:opacity-100"
                }`}
              >
                {isBroken ? (
                  <div className="w-full h-full flex items-center justify-center bg-[var(--surface)] dark:bg-[#141418]">
                    <ImageIcon className="w-4 h-4 text-neutral-500" />
                  </div>
                ) : (
                  <img
                    src={imgUrl}
                    alt={`Thumbnail ${idx + 1}`}
                    className="w-full h-full object-cover object-center"
                    loading="lazy"
                    decoding="async"
                    onError={() => setImageErrors((prev) => ({ ...prev, [imgUrl]: true }))}
                  />
                )}
                {isPrimary && (
                  <span className="absolute top-0.5 left-0.5 bg-[#E53935] text-white text-[7px] font-black uppercase px-1 rounded shadow-xs">
                    Main
                  </span>
                )}
                <span className="absolute bottom-0.5 right-0.5 bg-black/75 text-white text-[8px] font-mono font-bold px-1 rounded">
                  {idx + 1}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* FULLSCREEN LIGHTBOX MODAL */}
      {isLightboxOpen && rawImages.length > 0 && (
        <div className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6 animate-fade-in">
          <div className="flex items-center justify-between text-white max-w-5xl mx-auto w-full">
            <div className="flex items-center gap-3">
              <span className="text-sm font-black uppercase tracking-wider text-white">
                {product.name}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-xs font-mono font-bold">
                {lightboxIndex + 1} of {rawImages.length}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsLightboxOpen(false)}
              className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-all cursor-pointer hover:scale-105"
              aria-label="Close fullscreen gallery"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          <div className="relative flex-1 flex items-center justify-center p-2 sm:p-6 max-h-[78vh]">
            <img
              src={rawImages[lightboxIndex] || currentMainImage}
              alt={`${product.name} Fullscreen View`}
              className="max-h-full max-w-full object-contain rounded-xl shadow-2xl transition-all duration-300"
              decoding="async"
            />

            {rawImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setLightboxIndex((prev) => (prev - 1 + rawImages.length) % rawImages.length)}
                  className="absolute left-4 top-1/2 -translate-y-1/2 p-3.5 rounded-full bg-black/60 hover:bg-black/90 text-white border border-[var(--border)] dark:border-white/20 transition-all cursor-pointer hover:scale-110"
                  aria-label="Previous fullscreen image"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>

                <button
                  type="button"
                  onClick={() => setLightboxIndex((prev) => (prev + 1) % rawImages.length)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 p-3.5 rounded-full bg-black/60 hover:bg-black/90 text-white border border-[var(--border)] dark:border-white/20 transition-all cursor-pointer hover:scale-110"
                  aria-label="Next fullscreen image"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </>
            )}
          </div>

          <div className="flex items-center justify-center gap-2 overflow-x-auto py-2 max-w-3xl mx-auto w-full">
            {rawImages.map((img, idx) => (
              <button
                key={`lb-thumb-${idx}`}
                type="button"
                onClick={() => setLightboxIndex(idx)}
                className={`shrink-0 w-12 h-12 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                  lightboxIndex === idx
                    ? "border-red-500 scale-110 ring-2 ring-red-500/40"
                    : "border-[var(--border)] dark:border-white/20 opacity-60 hover:opacity-100"
                }`}
              >
                <img src={img} alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
