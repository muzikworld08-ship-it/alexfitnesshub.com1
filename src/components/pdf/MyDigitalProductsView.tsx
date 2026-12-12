import React, { useState, useEffect } from "react";
import { 
  FileText, Download, CheckCircle2, Clock, Search, 
  ShoppingBag, ShieldCheck, ArrowRight, RefreshCw, AlertCircle, Sparkles
} from "lucide-react";
import { PrintablePdfOrder } from "../../types/printablePdf";
import { printablePdfService } from "../../services/printablePdfService";
import { useApp } from "../../context/AppContext";

interface MyDigitalProductsViewProps {
  onNavigateStore?: () => void;
}

export const MyDigitalProductsView: React.FC<MyDigitalProductsViewProps> = ({
  onNavigateStore,
}) => {
  const { user } = useApp();
  const [emailInput, setEmailInput] = useState(user?.email || "");
  const [orders, setOrders] = useState<PrintablePdfOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOrdersForEmail = async (emailToQuery: string) => {
    const clean = emailToQuery.trim().toLowerCase();
    if (!clean || !clean.includes("@")) return;

    setLoading(true);
    setError(null);
    try {
      const results = await printablePdfService.getMyOrders(clean);
      setOrders(results);
      setSearched(true);
    } catch (err: any) {
      setError(err.message || "Failed to retrieve digital orders.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.email) {
      setEmailInput(user.email);
      fetchOrdersForEmail(user.email);
    }
  }, [user?.email]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchOrdersForEmail(emailInput);
  };

  const handleDownload = (order: PrintablePdfOrder) => {
    if (!order.downloadToken || order.paymentStatus !== "paid") {
      setError("This order is unpaid or pending confirmation. Downloads are only available for confirmed paid orders.");
      return;
    }
    setError(null);
    const downloadUrl = printablePdfService.getDownloadUrl(order.downloadToken);
    window.location.href = downloadUrl;
  };

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6">
      {/* Header Panel */}
      <div className="p-5 sm:p-7 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1 bg-red-500/15 text-[#E53935] text-[10px] font-mono font-black uppercase px-2.5 py-1 rounded-full border border-red-500/30">
              <FileText className="w-3.5 h-3.5 text-[#E53935]" />
              Digital Library
            </span>
            <span className="text-[10px] font-mono text-[#333333] dark:text-neutral-300 bg-[#F7F7F7] dark:bg-[#18181D] px-2 py-0.5 rounded-full border border-[#E5E5E5] dark:border-neutral-800">
              Instant Download Access
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white tracking-tight font-sans">
            My Digital Products & Printable PDFs
          </h2>
          <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 max-w-xl font-medium">
            Permanent download access for your purchased journals, meal planners, nutrition blueprints, and workout logsheets.
          </p>
        </div>

        {onNavigateStore && (
          <button
            onClick={onNavigateStore}
            className="min-h-[42px] py-2.5 px-4 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EFEFEF] dark:hover:bg-[#22222A] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-1.5 shrink-0"
          >
            <ShoppingBag className="w-4 h-4 text-[#E53935]" />
            <span>Browse PDF Store</span>
          </button>
        )}
      </div>

      {/* Guest/Email Lookup Bar (if not logged in or searching another email) */}
      <form onSubmit={handleSearchSubmit} className="p-4 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl shadow-2xs flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-[#737373] dark:text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="Enter customer email to view purchased PDFs..."
            className="w-full min-h-[42px] pl-9 pr-4 py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl text-xs font-medium text-[#171717] dark:text-white placeholder:text-[#737373] dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-[#E53935] focus:border-[#E53935]"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full sm:w-auto min-h-[42px] py-2.5 px-5 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
        >
          {loading ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Looking up...</span>
            </>
          ) : (
            <>
              <Search className="w-3.5 h-3.5" />
              <span>Lookup Orders</span>
            </>
          )}
        </button>
      </form>

      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl text-xs text-red-700 dark:text-red-300 font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-[#E53935] shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Orders List */}
      {loading ? (
        <div className="py-16 text-center space-y-3">
          <RefreshCw className="w-8 h-8 text-[#E53935] animate-spin mx-auto" />
          <p className="text-xs font-bold text-[#555555] dark:text-neutral-400">Retrieving digital products...</p>
        </div>
      ) : orders.length > 0 ? (
        <div className="space-y-3">
          {orders.map((order) => {
            const isPaid = order.paymentStatus === "paid";
            const isReady = order.pdfGenerationStatus === "ready";
            const dateStr = order.paidAt || order.createdAt;
            const formattedDate = dateStr ? new Date(dateStr).toLocaleDateString("en-NG", {
              day: "numeric",
              month: "short",
              year: "numeric"
            }) : "Recent";

            return (
              <div
                key={order.id}
                className="p-4 sm:p-5 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl shadow-2xs hover:border-[#D4D4D4] dark:hover:border-neutral-600 transition-colors flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
              >
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-[#E53935] shrink-0">
                    <FileText className="w-6 h-6" />
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-black text-[#171717] dark:text-white truncate">
                        {order.productTitle}
                      </h3>
                      {order.personalizationRequired && (
                        <span className="inline-flex items-center gap-1 bg-[#D4AF37]/15 text-[#8A6D12] dark:text-[#F4D06F] text-[10px] font-bold px-2 py-0.5 rounded-full border border-[#D4AF37]/30">
                          <Sparkles className="w-3 h-3 text-[#8A6D12] dark:text-[#F4D06F]" />
                          Personalized
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-[#555555] dark:text-neutral-400 font-mono flex-wrap">
                      <span>Order: {order.orderNumber || order.id}</span>
                      <span>•</span>
                      <span>Purchased: {formattedDate}</span>
                      <span>•</span>
                      <span className="text-[#8A6D12] dark:text-[#F4D06F] font-bold">₦{order.amountNGN.toLocaleString()}</span>
                    </div>
                  </div>
                </div>

                {/* Right Status & Download Button */}
                <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-t-0 pt-3 sm:pt-0 border-[#E5E5E5] dark:border-neutral-800">
                  <div className="text-right">
                    {isPaid ? (
                      <span className="inline-flex items-center gap-1 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 text-[11px] font-bold px-2.5 py-1 rounded-full">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Paid & Verified</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 bg-[#D4AF37]/15 text-[#8A6D12] dark:text-[#F4D06F] border border-[#D4AF37]/30 text-[11px] font-bold px-2.5 py-1 rounded-full">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Payment Pending</span>
                      </span>
                    )}
                  </div>

                  {isPaid ? (
                    <button
                      onClick={() => handleDownload(order)}
                      disabled={!isReady}
                      className="min-h-[40px] py-2.5 px-4 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-xs hover:shadow-md cursor-pointer flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                    >
                      <Download className="w-4 h-4" />
                      <span>{isReady ? "Download PDF" : "Preparing..."}</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-[#737373] dark:text-neutral-500 font-mono">Unpaid</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : searched ? (
        <div className="p-10 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#555555] dark:text-neutral-400 flex items-center justify-center mx-auto">
            <FileText className="w-6 h-6" />
          </div>
          <h3 className="text-base font-black text-[#171717] dark:text-white">No PDF Purchases Found</h3>
          <p className="text-xs text-[#555555] dark:text-neutral-400 max-w-sm mx-auto">
            We couldn't find any printable PDF orders associated with <span className="font-bold text-[#171717] dark:text-white font-mono">{emailInput}</span>. If you used a different email on Paystack, enter that above.
          </p>
          {onNavigateStore && (
            <button
              onClick={onNavigateStore}
              className="min-h-[40px] inline-flex items-center gap-1.5 py-2 px-4 bg-[#E53935] text-white rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-[#C62828] transition-colors cursor-pointer mt-2"
            >
              <span>Explore Printable PDF Catalog</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ) : (
        <div className="p-10 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl text-center space-y-2">
          <FileText className="w-8 h-8 text-[#A3A3A3] dark:text-neutral-600 mx-auto" />
          <p className="text-xs text-[#555555] dark:text-neutral-400">
            Enter your customer email above to retrieve all your past printable PDF downloads.
          </p>
        </div>
      )}
    </div>
  );
};
