import React, { useState, useEffect, useMemo, useRef } from "react";
import { 
  FileText, Plus, Edit2, Trash2, CheckCircle2, AlertCircle, 
  Clock, Download, RefreshCw, Eye, Search, Filter, Upload, 
  X, Sparkles, ShieldCheck, DollarSign, Layers, ExternalLink, Sliders
} from "lucide-react";
import { PrintablePdfProduct, PrintablePdfOrder, PersonalizationConfig } from "../../types/printablePdf";
import { printablePdfService } from "../../services/printablePdfService";
import { db } from "../../lib/firebase";
import { collection, doc, onSnapshot } from "firebase/firestore";

export const AdminPdfManager: React.FC = () => {
  const [activeSubTab, setActiveSubTab] = useState<"products" | "orders">("products");
  const [products, setProducts] = useState<PrintablePdfProduct[]>([]);
  const [orders, setOrders] = useState<PrintablePdfOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  // Search & Filter
  const [productSearch, setProductSearch] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("all");

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<PrintablePdfProduct | null>(null);
  const [productToDelete, setProductToDelete] = useState<PrintablePdfProduct | null>(null);

  // Form State
  const [formTitle, setFormTitle] = useState("");
  const [formCategory, setFormCategory] = useState<any>("Journal");
  const [formPrice, setFormPrice] = useState<number>(4500);
  const [formOriginalPrice, setFormOriginalPrice] = useState<number | undefined>(6000);
  const [formPageCount, setFormPageCount] = useState<number>(60);
  const [formShortDesc, setFormShortDesc] = useState("");
  const [formFullDesc, setFormFullDesc] = useState("");
  const [formCoverImage, setFormCoverImage] = useState("");
  const [formBenefits, setFormBenefits] = useState<string[]>([]);
  const [benefitInput, setBenefitInput] = useState("");
  const [formRequiresPersonalization, setFormRequiresPersonalization] = useState(false);
  const [formIsActive, setFormIsActive] = useState(true);

  // Photo Personalization Coordinates Config
  const [photoPage, setPhotoPage] = useState<number>(1);
  const [photoX, setPhotoX] = useState<number>(200);
  const [photoY, setPhotoY] = useState<number>(350);
  const [photoWidth, setPhotoWidth] = useState<number>(200);
  const [photoHeight, setPhotoHeight] = useState<number>(250);

  // Master PDF upload state
  const [masterPdfFilename, setMasterPdfFilename] = useState("");
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);

  const coverFileInputRef = useRef<HTMLInputElement>(null);
  const pdfFileInputRef = useRef<HTMLInputElement>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      const [prods, ords] = await Promise.all([
        printablePdfService.getAdminProducts(),
        printablePdfService.getAdminOrders(),
      ]);
      setProducts(prods);
      setOrders(ords);
    } catch (err: any) {
      console.warn("Failed to load admin PDF data:", err);
      setMessage({ text: err.message || "Failed to load PDF data.", isError: true });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    // Listen to local catalog change events
    const handleCatalogChanged = () => {
      loadData();
    };
    window.addEventListener("fit-pdf-catalog-changed", handleCatalogChanged);

    // Real-time Firestore sync across devices (mobile <-> desktop)
    let unsubProducts: () => void = () => {};
    let unsubDeleted: () => void = () => {};

    if (db) {
      try {
        unsubProducts = onSnapshot(collection(db, "printable_pdf_products"), (snap) => {
          if (!snap.empty) {
            loadData();
          }
        }, (err) => {
          console.warn("[Admin PDF] Real-time products sync notice:", err);
        });

        unsubDeleted = onSnapshot(doc(db, "app_settings", "deleted_pdf_products"), (snap) => {
          if (snap.exists()) {
            loadData();
          }
        }, (err) => {
          console.warn("[Admin PDF] Real-time deleted products sync notice:", err);
        });
      } catch (e) {
        console.warn("[Admin PDF] Real-time listener init notice:", e);
      }
    }

    return () => {
      window.removeEventListener("fit-pdf-catalog-changed", handleCatalogChanged);
      unsubProducts();
      unsubDeleted();
    };
  }, []);

  const openAddModal = () => {
    setEditingProduct(null);
    setFormTitle("");
    setFormCategory("Journal");
    setFormPrice(4500);
    setFormOriginalPrice(6000);
    setFormPageCount(60);
    setFormShortDesc("");
    setFormFullDesc("");
    setFormCoverImage("https://images.unsplash.com/photo-1544717305-2782549b5136?w=900&auto=format&fit=crop&q=80");
    setFormBenefits([
      "High-resolution vector printable design",
      "Comprehensive daily habit and workout tracking matrix",
      "Instant secure delivery"
    ]);
    setFormRequiresPersonalization(false);
    setFormIsActive(true);
    setPhotoPage(1);
    setPhotoX(200);
    setPhotoY(350);
    setPhotoWidth(200);
    setPhotoHeight(250);
    setMasterPdfFilename("");
    setIsModalOpen(true);
  };

  const openEditModal = (p: PrintablePdfProduct) => {
    setEditingProduct(p);
    setFormTitle(p.title);
    setFormCategory(p.category);
    setFormPrice(p.priceNGN);
    setFormOriginalPrice(p.originalPriceNGN);
    setFormPageCount(p.pageCount);
    setFormShortDesc(p.shortDescription);
    setFormFullDesc(p.fullDescription);
    setFormCoverImage(p.coverImage);
    setFormBenefits(p.benefits || []);
    setFormRequiresPersonalization(p.requiresPersonalization);
    setFormIsActive(p.isActive !== false);

    if (p.personalizationConfig) {
      setPhotoPage(p.personalizationConfig.page || 1);
      setPhotoX(p.personalizationConfig.x || 200);
      setPhotoY(p.personalizationConfig.y || 350);
      setPhotoWidth(p.personalizationConfig.width || 200);
      setPhotoHeight(p.personalizationConfig.height || 250);
    } else {
      setPhotoPage(1);
      setPhotoX(200);
      setPhotoY(350);
      setPhotoWidth(200);
      setPhotoHeight(250);
    }

    setMasterPdfFilename(p.masterPdfFilename || "");
    setIsModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      setMessage({ text: "Please provide a product title.", isError: true });
      return;
    }

    setActionLoading(true);
    try {
      const payload: Partial<PrintablePdfProduct> = {
        ...(editingProduct ? { id: editingProduct.id } : {}),
        title: formTitle.trim(),
        category: formCategory,
        priceNGN: Number(formPrice),
        originalPriceNGN: formOriginalPrice ? Number(formOriginalPrice) : undefined,
        pageCount: Number(formPageCount),
        shortDescription: formShortDesc.trim(),
        fullDescription: formFullDesc.trim(),
        coverImage: formCoverImage.trim(),
        benefits: formBenefits,
        requiresPersonalization: formRequiresPersonalization,
        isActive: formIsActive,
        masterPdfFilename: masterPdfFilename || undefined,
        personalizationConfig: formRequiresPersonalization ? {
          page: Number(photoPage),
          x: Number(photoX),
          y: Number(photoY),
          width: Number(photoWidth),
          height: Number(photoHeight),
        } : undefined,
      };

      await printablePdfService.saveProduct(payload);
      window.dispatchEvent(new CustomEvent("fit-pdf-catalog-changed"));
      setMessage({ text: "Product saved successfully! Master template and details are securely preserved.", isError: false });
      setIsModalOpen(false);
      await loadData();
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to save product.", isError: true });
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteProduct = async () => {
    if (!productToDelete) return;
    setActionLoading(true);
    try {
      await printablePdfService.deleteProduct(productToDelete.id);
      window.dispatchEvent(new CustomEvent("fit-pdf-catalog-changed"));
      setMessage({ text: `Product "${productToDelete.title}" deleted.`, isError: false });
      setProductToDelete(null);
      await loadData();
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to delete product.", isError: true });
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleProductStatus = async (product: PrintablePdfProduct) => {
    try {
      await printablePdfService.saveProduct({
        ...product,
        isActive: !product.isActive,
      });
      window.dispatchEvent(new CustomEvent("fit-pdf-catalog-changed"));
      await loadData();
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to toggle status.", isError: true });
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        setIsUploadingCover(true);
        const res = await printablePdfService.uploadAsset(
          reader.result as string,
          file.name,
          file.type,
          "cover"
        );
        setFormCoverImage(res.url);
        setMessage({ text: "Cover image uploaded and mirrored to cloud storage.", isError: false });
      } catch (err: any) {
        setMessage({ text: err.message || "Failed to upload cover.", isError: true });
      } finally {
        setIsUploadingCover(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleMasterPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setMessage({ text: "Please select a valid .pdf file.", isError: true });
      return;
    }
    e.target.value = "";

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        setIsUploadingPdf(true);
        const res = await printablePdfService.uploadAsset(
          reader.result as string,
          file.name,
          "application/pdf",
          "master_pdf"
        );
        setMasterPdfFilename(res.filename);
        setMessage({ text: `Master PDF "${file.name}" uploaded successfully! Chunked and secured in permanent cloud storage so it survives Render spin-downs.`, isError: false });
      } catch (err: any) {
        setMessage({ text: err.message || "Failed to upload PDF.", isError: true });
      } finally {
        setIsUploadingPdf(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRegeneratePdf = async (orderId: string) => {
    try {
      await printablePdfService.regenerateOrderPdf(orderId);
      setMessage({ text: "PDF regenerated successfully!", isError: false });
      await loadData();
    } catch (err: any) {
      setMessage({ text: err.message || "Failed to regenerate PDF.", isError: true });
    }
  };

  // Stats calculation
  const totalRevenue = useMemo(() => {
    return orders
      .filter((o) => o.paymentStatus === "paid")
      .reduce((sum, o) => sum + (o.amountNGN || 0), 0);
  }, [orders]);

  const totalDownloads = useMemo(() => {
    return orders.reduce((sum, o) => sum + (o.downloadCount || 0), 0);
  }, [orders]);

  const paidOrdersCount = useMemo(() => {
    return orders.filter((o) => o.paymentStatus === "paid").length;
  }, [orders]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) =>
      p.title.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.category.toLowerCase().includes(productSearch.toLowerCase())
    );
  }, [products, productSearch]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchesSearch =
        o.id.toLowerCase().includes(orderSearch.toLowerCase()) ||
        (o.customerEmail && o.customerEmail.toLowerCase().includes(orderSearch.toLowerCase())) ||
        (o.paymentReference && o.paymentReference.toLowerCase().includes(orderSearch.toLowerCase())) ||
        (o.productTitle && o.productTitle.toLowerCase().includes(orderSearch.toLowerCase()));
      const matchesStatus = orderStatusFilter === "all" || o.paymentStatus === orderStatusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [orders, orderSearch, orderStatusFilter]);

  return (
    <div className="space-y-6 w-full max-w-full">
      {/* Top Banner & Stats */}
      <div className="p-4 sm:p-6 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 w-full shadow-2xs">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1 bg-[#E53935]/15 text-[#E53935] text-[10px] font-mono font-black uppercase px-2.5 py-1 rounded-full border border-[#E53935]/30">
              <FileText className="w-3.5 h-3.5 text-[#E53935]" />
              Digital Goods Control
            </span>
            <span className="text-[10px] font-mono text-[#525252] dark:text-neutral-300 bg-[#F7F7F7] dark:bg-[#18181D] px-2 py-0.5 rounded-full border border-[#E5E5E5] dark:border-neutral-800">
              Secure Delivery Engine
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white tracking-tight">
            Printable PDF Products & Order Management
          </h2>
          <p className="text-xs text-[#737373] dark:text-neutral-400 mt-0.5">
            Create products, configure photo personalization coordinates, manage master PDF templates, and monitor customer orders.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto justify-between sm:justify-start">
          <button
            onClick={openAddModal}
            className="flex-1 sm:flex-initial min-h-[42px] py-2.5 px-4 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add PDF Product</span>
          </button>
          <button
            onClick={loadData}
            className="min-w-[42px] min-h-[42px] flex items-center justify-center p-2.5 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#E5E5E5] dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-800 text-[#525252] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white rounded-xl transition-colors cursor-pointer shrink-0"
            title="Refresh Data"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {message && (
        <div className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 ${
          message.isError
            ? "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-200"
            : "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-200"
        }`}>
          <span>{message.text}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="px-2 py-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[11px] font-black uppercase cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 w-full">
        <div className="p-4 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl min-w-0 shadow-2xs">
          <span className="text-[10px] font-mono uppercase font-bold text-[#737373] dark:text-neutral-400 block truncate">Total Revenue</span>
          <p className="text-lg sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 truncate tabular-nums">
            ₦{totalRevenue.toLocaleString()}
          </p>
          <span className="text-[10px] text-[#737373] dark:text-neutral-500 font-mono block truncate">From paid PDF orders</span>
        </div>

        <div className="p-4 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl min-w-0 shadow-2xs">
          <span className="text-[10px] font-mono uppercase font-bold text-[#737373] dark:text-neutral-400 block truncate">Active Products</span>
          <p className="text-lg sm:text-2xl font-black text-[#171717] dark:text-white mt-1 truncate tabular-nums">
            {products.filter((p) => p.isActive).length} / {products.length}
          </p>
          <span className="text-[10px] text-[#737373] dark:text-neutral-500 font-mono block truncate">Catalog editions</span>
        </div>

        <div className="p-4 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl min-w-0 shadow-2xs">
          <span className="text-[10px] font-mono uppercase font-bold text-[#737373] dark:text-neutral-400 block truncate">Paid Orders</span>
          <p className="text-lg sm:text-2xl font-black text-blue-600 dark:text-blue-400 mt-1 truncate tabular-nums">
            {paidOrdersCount}
          </p>
          <span className="text-[10px] text-[#737373] dark:text-neutral-500 font-mono block truncate">Confirmed transactions</span>
        </div>

        <div className="p-4 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl min-w-0 shadow-2xs">
          <span className="text-[10px] font-mono uppercase font-bold text-[#737373] dark:text-neutral-400 block truncate">Total Downloads</span>
          <p className="text-lg sm:text-2xl font-black text-amber-600 dark:text-[#F4D06F] mt-1 truncate tabular-nums">
            {totalDownloads}
          </p>
          <span className="text-[10px] text-[#737373] dark:text-neutral-500 font-mono block truncate">Secure PDF requests</span>
        </div>
      </div>

      {/* Sub-tab Navigation */}
      <div className="flex border-b border-[#E5E5E5] dark:border-neutral-800 gap-4 sm:gap-6 overflow-x-auto scrollbar-none">
        <button
          onClick={() => setActiveSubTab("products")}
          className={`min-h-[40px] pb-3 text-xs font-black uppercase tracking-wider transition-all cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap ${
            activeSubTab === "products"
              ? "border-[#E53935] text-[#E53935]"
              : "border-transparent text-[#737373] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Product Catalog ({products.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab("orders")}
          className={`min-h-[40px] pb-3 text-xs font-black uppercase tracking-wider transition-all cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap ${
            activeSubTab === "orders"
              ? "border-[#E53935] text-[#E53935]"
              : "border-transparent text-[#737373] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
          }`}
        >
          <DollarSign className="w-4 h-4" />
          <span>Orders & Deliveries ({orders.length})</span>
        </button>
      </div>

      {/* Tab 1: Products List */}
      {activeSubTab === "products" && (
        <div className="space-y-4">
          {/* Search bar */}
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-[#737373] dark:text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              placeholder="Search products by title or category..."
              className="w-full min-h-[42px] pl-9 pr-4 py-2 bg-white dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl text-xs font-medium text-[#171717] dark:text-white placeholder:text-[#737373] dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E53935]"
            />
          </div>

          <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden shadow-2xs">
            <div className="sm:hidden px-4 py-2 bg-[#F7F7F7] dark:bg-[#18181D] border-b border-[#E5E5E5] dark:border-neutral-800 text-[11px] font-mono text-[#737373] dark:text-neutral-400 flex items-center justify-between">
              <span>← Scroll horizontally to inspect columns</span>
              <span>Edit / Delete at right →</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-[#F7F7F7] dark:bg-[#18181D] border-b border-[#E5E5E5] dark:border-neutral-800 text-[#737373] dark:text-neutral-400 font-mono uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Price</th>
                    <th className="py-3 px-4">Pages</th>
                    <th className="py-3 px-4">Personalization</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800/80">
                  {filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#FAFAFA] dark:hover:bg-[#18181D] transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={p.coverImage}
                            alt={p.title}
                            className="w-10 h-12 object-cover rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-[#111] shrink-0"
                          />
                          <div className="min-w-0">
                            <span className="font-black text-[#171717] dark:text-white block truncate max-w-xs">
                              {p.title}
                            </span>
                            <span className="text-[10px] text-[#737373] dark:text-neutral-400 font-mono truncate block">
                              {p.masterPdfFilename ? `PDF: ${p.masterPdfFilename}` : "Standard master template"}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-[#525252] dark:text-neutral-200">{p.category}</td>
                      <td className="py-3.5 px-4 font-black text-amber-600 dark:text-[#F4D06F] font-mono tabular-nums">₦{p.priceNGN.toLocaleString()}</td>
                      <td className="py-3.5 px-4 font-mono text-[#525252] dark:text-neutral-300 tabular-nums">{p.pageCount} pgs</td>
                      <td className="py-3.5 px-4">
                        {p.requiresPersonalization ? (
                          <span className="inline-flex items-center gap-1 bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-bold px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-500/30">
                            <Sparkles className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                            Photo Required
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#737373] dark:text-neutral-400 font-mono">Standard</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          onClick={() => handleToggleProductStatus(p)}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border cursor-pointer transition-colors ${
                            p.isActive
                              ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100 dark:hover:bg-emerald-950"
                              : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#737373] dark:text-neutral-400 border-[#D4D4D4] dark:border-neutral-700 hover:bg-[#E5E5E5] dark:hover:bg-neutral-800"
                          }`}
                        >
                          {p.isActive ? "Active (Live)" : "Disabled"}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => openEditModal(p)}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center p-1.5 text-[#737373] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] rounded-lg transition-colors cursor-pointer"
                            title="Edit Product"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setProductToDelete(p)}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center p-1.5 text-rose-500 dark:text-rose-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
                            title="Delete Product"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Orders List */}
      {activeSubTab === "orders" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {/* Search */}
            <div className="relative max-w-sm w-full">
              <Search className="w-4 h-4 text-[#737373] dark:text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search email, order ID or reference..."
                className="w-full min-h-[42px] pl-9 pr-4 py-2 bg-white dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl text-xs font-medium text-[#171717] dark:text-white placeholder:text-[#737373] dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E53935]"
              />
            </div>

            {/* Filter */}
            <div className="flex items-center gap-1.5 bg-white dark:bg-[#121216] p-1 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 overflow-x-auto scrollbar-none">
              {["all", "paid", "pending", "failed"].map((st) => (
                <button
                  key={st}
                  onClick={() => setOrderStatusFilter(st)}
                  className={`min-h-[34px] py-1.5 px-3 rounded-lg text-xs font-bold uppercase transition-colors cursor-pointer ${
                    orderStatusFilter === st
                      ? "bg-[#E53935] text-white"
                      : "text-[#737373] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden shadow-2xs">
            <div className="sm:hidden px-4 py-2 bg-[#F7F7F7] dark:bg-[#18181D] border-b border-[#E5E5E5] dark:border-neutral-800 text-[11px] font-mono text-[#737373] dark:text-neutral-400 flex items-center justify-between">
              <span>← Scroll horizontally to inspect orders</span>
              <span>Actions at right →</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] text-left text-xs">
                <thead className="bg-[#F7F7F7] dark:bg-[#18181D] border-b border-[#E5E5E5] dark:border-neutral-800 text-[#737373] dark:text-neutral-400 font-mono uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Order ID</th>
                    <th className="py-3 px-4">Customer Email</th>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Paystack Ref</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Downloads</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800/80">
                  {filteredOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-[#FAFAFA] dark:hover:bg-[#18181D] transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-[#171717] dark:text-neutral-200">
                        {o.orderNumber || o.id}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-[#525252] dark:text-neutral-300">
                        {o.customerEmail}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-[#171717] dark:text-white">
                        <span className="block truncate max-w-xs">{o.productTitle}</span>
                        {o.personalizationRequired && (
                          <span className="text-[10px] text-amber-600 dark:text-amber-400 font-mono block">Personalized Photo</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-black text-amber-600 dark:text-[#F4D06F] font-mono tabular-nums">
                        ₦{o.amountNGN.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[11px] text-[#737373] dark:text-neutral-400">
                        {o.paymentReference}
                      </td>
                      <td className="py-3.5 px-4">
                        {o.paymentStatus === "paid" ? (
                          <span className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/30">
                            <CheckCircle2 className="w-3 h-3" />
                            PAID
                          </span>
                        ) : o.paymentStatus === "failed" ? (
                          <span className="inline-flex items-center gap-1 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-bold px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-500/30">
                            FAILED
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-bold px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-500/30">
                            PENDING
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-[#525252] dark:text-neutral-300 tabular-nums">
                        {o.downloadCount || 0} times
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {o.personalizationRequired && o.paymentStatus === "paid" && (
                          <button
                            onClick={() => handleRegeneratePdf(o.id)}
                            className="min-h-[34px] py-1 px-2.5 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#E5E5E5] dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 rounded-lg text-[10px] font-bold uppercase transition-colors cursor-pointer inline-flex items-center gap-1"
                            title="Regenerate personalized PDF from customer photo"
                          >
                            <RefreshCw className="w-3 h-3 text-[#E53935]" />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6 bg-black/75 dark:bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="relative w-full max-w-3xl bg-white dark:bg-[#121216] rounded-3xl shadow-2xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden my-8">
            <div className="p-5 border-b border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between bg-[#F7F7F7] dark:bg-[#18181D]">
              <h3 className="text-base font-black text-[#171717] dark:text-white">
                {editingProduct ? "Edit Printable PDF Product" : "Add New Printable PDF Product"}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#737373] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white rounded-lg cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase">Product Title *</label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="e.g. ALEXFITNESSHUB Weight Loss Journal"
                    className="w-full min-h-[42px] px-3.5 py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl text-xs font-bold text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase">Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as any)}
                    className="w-full min-h-[42px] px-3.5 py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  >
                    <option value="Journal">Journal</option>
                    <option value="Meal Planner">Meal Planner</option>
                    <option value="Nutrition">Nutrition</option>
                    <option value="Workout">Workout</option>
                    <option value="Guides">Guides</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase">Price in Naira (NGN) *</label>
                  <input
                    type="number"
                    required
                    min={100}
                    value={formPrice}
                    onChange={(e) => setFormPrice(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3.5 py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase">Original Price (Strikeout)</label>
                  <input
                    type="number"
                    value={formOriginalPrice || ""}
                    onChange={(e) => setFormOriginalPrice(e.target.value ? Number(e.target.value) : undefined)}
                    className="w-full min-h-[42px] px-3.5 py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase">Page Count</label>
                  <input
                    type="number"
                    min={1}
                    value={formPageCount}
                    onChange={(e) => setFormPageCount(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3.5 py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] font-mono"
                  />
                </div>
              </div>

              {/* Cover Image & Upload */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase">Product Cover Image</label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <input
                    type="text"
                    value={formCoverImage}
                    onChange={(e) => setFormCoverImage(e.target.value)}
                    placeholder="Cover image URL or upload below..."
                    className="flex-1 min-h-[42px] px-3.5 py-2 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl text-xs font-medium text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                  />
                  <button
                    type="button"
                    onClick={() => coverFileInputRef.current?.click()}
                    disabled={isUploadingCover}
                    className="min-h-[42px] py-2 px-3 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#E5E5E5] dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-white rounded-xl text-xs font-bold uppercase transition-colors cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isUploadingCover ? "Uploading..." : "Upload Cover"}</span>
                  </button>
                  <input
                    ref={coverFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleCoverUpload}
                    className="hidden"
                  />
                </div>
                {formCoverImage && (
                  <div className="w-20 h-24 rounded-lg overflow-hidden border border-[#E5E5E5] dark:border-neutral-800 bg-[#111] mt-1">
                    <img src={formCoverImage} alt="Cover preview" className="w-full h-full object-cover" />
                  </div>
                )}
              </div>

              {/* Master PDF File Upload */}
              <div className="space-y-2 p-4 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-[#171717] dark:text-white uppercase block">Master PDF Template</span>
                    <span className="text-[11px] text-[#737373] dark:text-neutral-400">
                      Private protected storage. Never publicly exposed.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => pdfFileInputRef.current?.click()}
                    disabled={isUploadingPdf}
                    className="min-h-[40px] py-2 px-3.5 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isUploadingPdf ? "Uploading PDF..." : "Upload Master PDF"}</span>
                  </button>
                  <input
                    ref={pdfFileInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={handleMasterPdfUpload}
                    className="hidden"
                  />
                </div>

                {masterPdfFilename ? (
                  <div className="flex flex-col gap-1 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-500/30 mt-2">
                    <div className="flex items-center gap-2 font-bold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Master Template File: {masterPdfFilename}</span>
                    </div>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 pl-6">
                      ✓ Chunked and synced to Cloud Firestore — permanently protected against Render spin-downs.
                    </span>
                  </div>
                ) : (
                  <div className="text-[11px] text-[#737373] dark:text-neutral-400 font-mono mt-1">
                    No custom master PDF uploaded yet. The system will use its auto-compiled high-resolution master template.
                  </div>
                )}
              </div>

              {/* Descriptions */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase">Short Description *</label>
                <textarea
                  required
                  rows={2}
                  value={formShortDesc}
                  onChange={(e) => setFormShortDesc(e.target.value)}
                  placeholder="Summary shown on cards and catalogs..."
                  className="w-full px-3.5 py-2 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl text-xs font-medium text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase">Full Description</label>
                <textarea
                  rows={4}
                  value={formFullDesc}
                  onChange={(e) => setFormFullDesc(e.target.value)}
                  placeholder="Detailed breakdown shown on product page..."
                  className="w-full px-3.5 py-2 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl text-xs font-medium text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                />
              </div>

              {/* Personalization Section & Coordinates Configuration */}
              <div className="p-4 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-black uppercase text-[#171717] dark:text-white block">
                      Customer Photo Personalization
                    </span>
                    <span className="text-[11px] text-[#737373] dark:text-neutral-400">
                      When enabled, customer uploads exactly 1 photo rendered onto their custom PDF copy.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={formRequiresPersonalization}
                    onChange={(e) => setFormRequiresPersonalization(e.target.checked)}
                    className="w-5 h-5 accent-[#E53935] cursor-pointer shrink-0"
                  />
                </div>

                {formRequiresPersonalization && (
                  <div className="space-y-3 pt-3 border-t border-[#E5E5E5] dark:border-neutral-800">
                    <span className="text-xs font-bold text-[#171717] dark:text-neutral-200 uppercase block">
                      Photo Placement Coordinates & Dimensions (PDF Points)
                    </span>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      <div>
                        <label className="text-[10px] font-mono text-[#737373] dark:text-neutral-400 uppercase block">Page #</label>
                        <input
                          type="number"
                          min={1}
                          value={photoPage}
                          onChange={(e) => setPhotoPage(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-800 rounded-lg text-xs font-bold text-[#171717] dark:text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#737373] dark:text-neutral-400 uppercase block">X Pos (pt)</label>
                        <input
                          type="number"
                          value={photoX}
                          onChange={(e) => setPhotoX(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-800 rounded-lg text-xs font-bold text-[#171717] dark:text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#737373] dark:text-neutral-400 uppercase block">Y Pos (pt)</label>
                        <input
                          type="number"
                          value={photoY}
                          onChange={(e) => setPhotoY(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-800 rounded-lg text-xs font-bold text-[#171717] dark:text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#737373] dark:text-neutral-400 uppercase block">Width (pt)</label>
                        <input
                          type="number"
                          value={photoWidth}
                          onChange={(e) => setPhotoWidth(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-800 rounded-lg text-xs font-bold text-[#171717] dark:text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#737373] dark:text-neutral-400 uppercase block">Height (pt)</label>
                        <input
                          type="number"
                          value={photoHeight}
                          onChange={(e) => setPhotoHeight(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-800 rounded-lg text-xs font-bold text-[#171717] dark:text-white font-mono"
                        />
                      </div>
                    </div>

                    {/* Interactive Visual Placement Preview Simulation */}
                    <div className="pt-2">
                      <span className="text-[10px] font-mono uppercase text-[#737373] dark:text-neutral-400 block mb-1.5">
                        Interactive Visual Placement Preview (Page {photoPage} Simulation):
                      </span>
                      <div className="relative w-48 h-64 bg-white border-2 border-[#D4D4D4] dark:border-neutral-700 rounded-lg mx-auto shadow-inner overflow-hidden">
                        {/* Simulated page content lines */}
                        <div className="p-3 space-y-1.5 opacity-30 select-none">
                          <div className="h-2 w-3/4 bg-slate-400 rounded" />
                          <div className="h-1.5 w-1/2 bg-slate-300 rounded" />
                          <div className="h-1.5 w-full bg-slate-200 rounded" />
                          <div className="h-1.5 w-4/5 bg-slate-200 rounded" />
                        </div>

                        {/* Customer Photo Box Preview mapped proportionally */}
                        <div
                          style={{
                            position: "absolute",
                            left: `${Math.min(80, Math.max(5, (photoX / 612) * 100))}%`,
                            bottom: `${Math.min(80, Math.max(5, (photoY / 792) * 100))}%`,
                            width: `${Math.min(80, Math.max(15, (photoWidth / 612) * 100))}%`,
                            height: `${Math.min(80, Math.max(15, (photoHeight / 792) * 100))}%`,
                          }}
                          className="bg-red-500/20 border-2 border-red-600 rounded flex flex-col items-center justify-center text-[8px] font-mono font-bold text-red-700 shadow-sm"
                        >
                          <span>Photo Target</span>
                          <span>{photoWidth}x{photoHeight}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Active Toggle */}
              <div className="flex items-center justify-between p-3 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl">
                <div>
                  <span className="text-xs font-bold text-[#171717] dark:text-white uppercase block">Product Visibility</span>
                  <span className="text-[11px] text-[#737373] dark:text-neutral-400">Live products appear in the public PDF store.</span>
                </div>
                <input
                  type="checkbox"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="w-5 h-5 accent-emerald-500 cursor-pointer"
                />
              </div>

              {/* Submit CTA */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="min-h-[42px] py-2.5 px-4 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#E5E5E5] dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#525252] dark:text-neutral-300 rounded-xl text-xs font-bold uppercase transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="min-h-[42px] py-2.5 px-6 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
                >
                  {actionLoading ? "Saving..." : editingProduct ? "Update Product" : "Create Product"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {productToDelete && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/75 dark:bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-md bg-white dark:bg-[#121216] rounded-3xl p-6 shadow-2xl border border-[#E5E5E5] dark:border-neutral-800 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-black text-[#171717] dark:text-white">Delete PDF Product?</h3>
            <p className="text-xs text-[#737373] dark:text-neutral-400">
              Are you sure you want to remove <span className="font-bold text-[#171717] dark:text-white">"{productToDelete.title}"</span>? Customers who have already purchased will maintain their download access.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={() => setProductToDelete(null)}
                className="min-h-[42px] py-2.5 px-4 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#E5E5E5] dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#525252] dark:text-neutral-300 rounded-xl text-xs font-bold uppercase cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteProduct}
                disabled={actionLoading}
                className="min-h-[42px] py-2.5 px-5 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
              >
                {actionLoading ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
