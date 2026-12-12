import React, { useState, useEffect } from "react";
import { 
  CheckCircle2, Download, RefreshCw, FileText, ArrowRight, 
  ShieldCheck, AlertCircle, Clock, Sparkles, Home, ShoppingBag
} from "lucide-react";
import { PrintablePdfOrder } from "../../types/printablePdf";
import { printablePdfService } from "../../services/printablePdfService";

interface PdfDownloadSuccessViewProps {
  orderId?: string;
  reference?: string;
  onNavigateHome: () => void;
  onNavigateStore: () => void;
  onNavigateMyProducts: () => void;
}

export const PdfDownloadSuccessView: React.FC<PdfDownloadSuccessViewProps> = ({
  orderId: initialOrderId,
  reference: initialReference,
  onNavigateHome,
  onNavigateStore,
  onNavigateMyProducts,
}) => {
  // Extract from query params if not passed directly
  const [orderId, setOrderId] = useState<string>(() => {
    if (initialOrderId) return initialOrderId;
    const params = new URLSearchParams(window.location.search);
    return params.get("orderId") || "";
  });

  const [reference, setReference] = useState<string>(() => {
    if (initialReference) return initialReference;
    const params = new URLSearchParams(window.location.search);
    return params.get("reference") || params.get("trxref") || "";
  });

  const [order, setOrder] = useState<PrintablePdfOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pollCount, setPollCount] = useState(0);

  // 1. Initial verification & order fetching
  useEffect(() => {
    let isCancelled = false;

    async function init() {
      try {
        setLoading(true);
        if (reference) {
          // Verify with backend
          const verifyRes = await printablePdfService.verifyOrder(reference, orderId);
          if (verifyRes.order && !isCancelled) {
            setOrder(verifyRes.order);
            setOrderId(verifyRes.order.id);
            setLoading(false);
            return;
          }
        }

        if (orderId) {
          const ord = await printablePdfService.getOrderStatus(orderId);
          if (!isCancelled && ord) {
            setOrder(ord);
          }
        }
      } catch (err: any) {
        if (!isCancelled) setError(err.message || "Failed to load order details.");
      } finally {
        if (!isCancelled) setLoading(false);
      }
    }

    init();
    return () => {
      isCancelled = true;
    };
  }, [reference, orderId]);

  // 2. Auto-polling loop if PDF generation is still processing
  useEffect(() => {
    if (!order) return;
    if (order.pdfGenerationStatus === "ready" || order.pdfGenerationStatus === "failed") return;

    // Personalized generation in progress -> poll every 2.5s
    const timer = setTimeout(async () => {
      try {
        const latest = await printablePdfService.getOrderStatus(order.id);
        if (latest) {
          setOrder(latest);
          setPollCount((prev) => prev + 1);
        }
      } catch (e) {
        console.warn("[Polling Error]", e);
      }
    }, 2500);

    return () => clearTimeout(timer);
  }, [order, pollCount]);

  const handleDownload = () => {
    if (!order || !order.downloadToken) return;
    const downloadUrl = printablePdfService.getDownloadUrl(order.downloadToken);
    window.location.href = downloadUrl;
  };

  if (loading) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <RefreshCw className="w-10 h-10 text-[#E53935] animate-spin mx-auto" />
        <h2 className="text-xl font-black text-[#171717] dark:text-white">Verifying Payment...</h2>
        <p className="text-xs text-[#555555] dark:text-neutral-400">Confirming your transaction with Paystack and securing your PDF license.</p>
      </div>
    );
  }

  if (error && !order) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-[#D4AF37]/15 text-[#8A6D12] dark:text-[#F4D06F] border border-[#D4AF37]/30 flex items-center justify-center mx-auto">
          <AlertCircle className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-black text-[#171717] dark:text-white">Order Verification Notice</h2>
        <p className="text-sm text-[#333333] dark:text-neutral-300">{error}</p>
        <div className="pt-2 flex justify-center gap-3">
          <button
            onClick={onNavigateStore}
            className="min-h-[42px] py-2.5 px-5 bg-[#E53935] text-white rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-[#C62828] transition-colors cursor-pointer"
          >
            PDF Store
          </button>
          <button
            onClick={onNavigateHome}
            className="min-h-[42px] py-2.5 px-5 bg-white dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-[#F7F7F7] dark:hover:bg-[#22222A] transition-colors cursor-pointer"
          >
            Home View
          </button>
        </div>
      </div>
    );
  }

  const isReady = order?.pdfGenerationStatus === "ready";
  const isGenerating = order?.pdfGenerationStatus === "processing" || order?.pdfGenerationStatus === "pending";

  return (
    <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16 text-[#171717] dark:text-white">
      <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-xl overflow-hidden">
        {/* Top Success Banner */}
        <div className="p-6 sm:p-8 bg-gradient-to-b from-emerald-500/15 to-white dark:to-[#121216] border-b border-[#E5E5E5] dark:border-neutral-800 text-center space-y-3">
          <div className="w-16 h-16 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-2 border-emerald-500/40 flex items-center justify-center mx-auto shadow-sm">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <div className="inline-flex items-center gap-1.5 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[11px] font-mono font-bold uppercase px-3 py-1 rounded-full border border-emerald-500/30">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Payment Successful</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-[#171717] dark:text-white tracking-tight">
            {isReady ? "Your ALEXFITNESSHUB printable PDF is ready." : "Payment Confirmed!"}
          </h1>

          <p className="text-xs sm:text-sm text-[#333333] dark:text-neutral-300 max-w-lg mx-auto">
            {isReady 
              ? "Your digital edition has been compiled and is ready for immediate download and offline printing."
              : "Thank you for your purchase! We are finalizing your digital file right now."}
          </p>
        </div>

        {/* Order Details Grid */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="p-4 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl space-y-3">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E5E5] dark:border-neutral-800">
              <span className="text-xs font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase">Product Name</span>
              <span className="text-sm font-black text-[#171717] dark:text-white text-right">
                {order?.productTitle || "Printable PDF Edition"}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase">Order Number</span>
              <span className="text-xs font-mono font-bold text-[#171717] dark:text-neutral-200 bg-white dark:bg-[#0B0B0F] px-2 py-0.5 rounded border border-[#E5E5E5] dark:border-neutral-800">
                {order?.orderNumber || order?.id}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase">Delivery Email</span>
              <span className="text-xs font-medium text-[#171717] dark:text-neutral-200 font-mono truncate">
                {order?.customerEmail}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase">Payment Status</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 text-xs font-bold px-2.5 py-0.5 rounded-full">
                <CheckCircle2 className="w-3.5 h-3.5" />
                PAID (₦{order?.amountNGN.toLocaleString()})
              </span>
            </div>

            {order?.personalizationRequired && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase">Personalization</span>
                <span className="inline-flex items-center gap-1 text-[#8A6D12] dark:text-[#F4D06F] bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-xs font-bold px-2 py-0.5 rounded-full">
                  <Sparkles className="w-3 h-3 text-[#8A6D12] dark:text-[#F4D06F]" />
                  Custom Cover Photo Applied
                </span>
              </div>
            )}
          </div>

          {/* Action Zone: Download vs Polling */}
          {isReady ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleDownload}
                className="w-full min-h-[48px] py-4 px-6 bg-[#E53935] hover:bg-[#C62828] text-white rounded-2xl font-black text-sm uppercase tracking-wider shadow-lg shadow-red-950/30 transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-5 h-5" />
                <span>Download PDF Now</span>
              </button>
              <p className="text-[11px] text-center text-[#555555] dark:text-neutral-400 font-mono">
                High-Resolution Printable PDF • Download count: {order?.downloadCount || 0}
              </p>
            </div>
          ) : isGenerating ? (
            <div className="p-6 bg-[#D4AF37]/10 border border-[#D4AF37]/30 rounded-2xl text-center space-y-3">
              <div className="flex items-center justify-center gap-2 text-[#8A6D12] dark:text-[#F4D06F] font-black text-sm uppercase tracking-wide">
                <RefreshCw className="w-4 h-4 animate-spin text-[#8A6D12] dark:text-[#F4D06F]" />
                <span>Your personalized PDF is being prepared...</span>
              </div>
              <p className="text-xs text-[#333333] dark:text-neutral-300 max-w-md mx-auto">
                We are rendering your uploaded photo into the designated photo area while preserving high-resolution vectors and formatting. This usually takes just a few seconds.
              </p>
              <div className="w-full bg-[#EFEFEF] dark:bg-[#18181D] rounded-full h-1.5 overflow-hidden border border-[#E5E5E5] dark:border-neutral-800">
                <div className="bg-[#D4AF37] dark:bg-[#F4D06F] h-1.5 rounded-full animate-pulse w-3/4" />
              </div>
            </div>
          ) : (
            <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl text-center space-y-2">
              <AlertCircle className="w-6 h-6 text-[#E53935] mx-auto" />
              <p className="text-xs font-bold text-red-700 dark:text-red-300">
                PDF generation encountered a slight delay. Please click below to refresh status.
              </p>
              <button
                onClick={() => setPollCount((prev) => prev + 1)}
                className="min-h-[40px] py-2 px-4 bg-[#E53935] text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Check Status Again
              </button>
            </div>
          )}

          {/* Email notice */}
          <div className="p-3.5 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800 text-xs text-[#333333] dark:text-neutral-300 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-[#171717] dark:text-white">Secure Access Token Saved: </span>
              A permanent copy of your download link has been registered to your email. You can also view this anytime under your AlexFitnessHub account in "My Digital Products".
            </div>
          </div>

          {/* Navigation Links */}
          <div className="pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onNavigateMyProducts}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8A6D12] dark:text-[#F4D06F] hover:underline cursor-pointer"
            >
              <span>View In "My Digital Products"</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onNavigateStore}
                className="min-h-[40px] py-2 px-3.5 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EFEFEF] dark:hover:bg-[#22222A] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>PDF Catalog</span>
              </button>
              <button
                type="button"
                onClick={onNavigateHome}
                className="min-h-[40px] py-2 px-3.5 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Return Home</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
