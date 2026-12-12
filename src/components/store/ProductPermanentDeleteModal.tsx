import React, { useState } from "react";
import { Trash2, AlertTriangle, X, Loader2, CheckCircle2, ShieldAlert } from "lucide-react";
import { Product } from "../../types";
import { useStore } from "../../context/StoreContext";

interface ProductPermanentDeleteModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onDeleted?: (productId: string) => void;
}

export const ProductPermanentDeleteModal: React.FC<ProductPermanentDeleteModalProps> = ({
  product,
  isOpen,
  onClose,
  onDeleted
}) => {
  const { permanentlyDeleteProduct } = useStore();
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  if (!isOpen || !product) return null;

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    setErrorMessage(null);

    try {
      const res = await permanentlyDeleteProduct(product.id);
      if (res.success) {
        setSuccess(true);
        if (onDeleted) {
          onDeleted(product.id);
        }
        setTimeout(() => {
          setSuccess(false);
          setIsDeleting(false);
          onClose();
        }, 1200);
      } else {
        setErrorMessage(res.error || "Failed to permanently delete product.");
        setIsDeleting(false);
      }
    } catch (err: any) {
      setErrorMessage(err.message || "An unexpected error occurred during deletion.");
      setIsDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 dark:bg-black/75 backdrop-blur-xs animate-fade-in"
      onClick={() => {
        if (!isDeleting) onClose();
      }}
    >
      <div
        className="relative w-full max-w-md bg-white dark:bg-[#121216] rounded-3xl border border-red-500/30 shadow-2xl overflow-hidden animate-scale-in p-6 sm:p-7 text-[#171717] dark:text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          type="button"
          disabled={isDeleting}
          onClick={onClose}
          className="absolute top-4 right-4 min-w-[36px] min-h-[36px] flex items-center justify-center p-2 text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 transition-colors cursor-pointer disabled:opacity-50"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        {success ? (
          <div className="py-8 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-black text-[#171717] dark:text-white uppercase tracking-tight">
                Product Permanently Deleted
              </h3>
              <p className="text-xs text-[#555555] dark:text-neutral-400">
                "{product.name}" has been permanently purged from the store catalog & database.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Header Icon & Title */}
            <div className="flex items-start gap-3.5 pr-8">
              <div className="p-3 rounded-2xl bg-red-500/15 text-[#E53935] shrink-0 border border-red-500/30">
                <Trash2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-[#E53935] text-white">
                    Admin Action
                  </span>
                  <span className="text-[11px] font-bold text-[#E53935] uppercase">
                    Irreversible
                  </span>
                </div>
                <h3 className="text-lg font-black text-[#171717] dark:text-white uppercase tracking-tight">
                  Permanently Delete Product?
                </h3>
              </div>
            </div>

            {/* Product Card Preview */}
            <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 flex items-center gap-3.5">
              <div className="w-14 h-16 rounded-xl overflow-hidden bg-white dark:bg-[#0B0B0F] shrink-0 border border-[#E5E5E5] dark:border-neutral-800">
                <img
                  src={product.frontImage}
                  alt={product.name}
                  className="w-full h-full object-cover"
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-xs font-black text-[#171717] dark:text-white truncate">
                  {product.name}
                </div>
                <div className="flex items-center gap-2 text-[11px] text-[#555555] dark:text-neutral-400">
                  <span className="font-bold text-[#333333] dark:text-neutral-200">{product.category}</span>
                  <span>&bull;</span>
                  <span className="font-mono font-bold text-[#8A6D12] dark:text-[#F4D06F]">₦{product.price.toLocaleString()}</span>
                  <span>&bull;</span>
                  <span>{product.stock} in stock</span>
                </div>
                <div className="text-[10px] font-mono text-[#737373] dark:text-neutral-500 truncate">
                  ID: {product.id}
                </div>
              </div>
            </div>

            {/* Warning Message Box */}
            <div className="p-3.5 rounded-2xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 flex items-start gap-2.5 text-xs text-[#333333] dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-[#8A6D12] dark:text-[#F4D06F] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-[#8A6D12] dark:text-[#F4D06F]">This deletion is permanent and immediate:</p>
                <ul className="text-[11px] text-[#444444] dark:text-neutral-300 list-disc list-inside space-y-0.5">
                  <li>Document will be expunged from Firestore `products`</li>
                  <li>Item will be purged from all user shopping carts</li>
                  <li>Catalog and search index will be instantly refreshed</li>
                  <li>This item will not reappear on restart or reload</li>
                </ul>
              </div>
            </div>

            {/* Error Message */}
            {errorMessage && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300 font-medium">
                {errorMessage}
              </div>
            )}

            {/* Action Buttons */}
            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={onClose}
                className="min-h-[42px] px-4 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-700 text-[#333333] dark:text-neutral-300 text-xs font-bold hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] hover:text-[#171717] dark:hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="min-h-[42px] px-5 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider shadow-md hover:shadow-lg transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Permanently Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
