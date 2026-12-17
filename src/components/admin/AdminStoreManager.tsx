import React, { useState } from "react";
import { 
  ShoppingBag, Package, Plus, Edit2, Trash2, CheckCircle2, 
  Clock, Truck, AlertCircle, Search, Filter, ExternalLink, 
  MessageSquare, Save, X, DollarSign, Tag, RefreshCw, Eye
} from "lucide-react";
import { useStore } from "../../context/StoreContext";
import { Product, StoreOrder, ProductCategory, ProductColor } from "../../types";
import { AdminProductGalleryManager } from "./AdminProductGalleryManager";
import { ProductPermanentDeleteModal } from "../store/ProductPermanentDeleteModal";
import { MAX_PRODUCT_IMAGES, toPersistedImageRef } from "../../utils/productImageUpload";

export const AdminStoreManager: React.FC = () => {
  const { 
    products, 
    orders, 
    addProduct, 
    updateProduct, 
    deleteProduct,
    permanentlyDeleteProduct, 
    updateOrderStatus,
    resetToDefaultProducts
  } = useStore();

  const [activeSubTab, setActiveSubTab] = useState<"products" | "orders">("products");

  // Product Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);

  // Form State for Add / Edit
  const [formProductId, setFormProductId] = useState("");
  const [formName, setFormName] = useState("");
  const [formCategory, setFormCategory] = useState<ProductCategory>("Men");
  const [formPrice, setFormPrice] = useState<number>(18500);
  const [formOriginalPrice, setFormOriginalPrice] = useState<number | undefined>(22000);
  const [formFrontImage, setFormFrontImage] = useState("");
  const [formBackImage, setFormBackImage] = useState("");
  const [formImages, setFormImages] = useState<string[]>([]);
  const [formImagePaths, setFormImagePaths] = useState<string[]>([]);
  const [formDescription, setFormDescription] = useState("");
  const [formSizes, setFormSizes] = useState<string[]>(["S", "M", "L", "XL"]);
  const [formColors, setFormColors] = useState<ProductColor[]>([
    { name: "Black", hex: "#111827" },
    { name: "Crimson Red", hex: "#E53935" }
  ]);
  const [formStock, setFormStock] = useState<number>(30);
  const [formFabric, setFormFabric] = useState("88% Polyester, 12% Spandex");
  const [formBadge, setFormBadge] = useState("");
  const [formFitType, setFormFitType] = useState<any>("Athletic Tapered");
  const [formStatusMsg, setFormStatusMsg] = useState<{ text: string; isError: boolean } | null>(null);

  // Orders Filter & State
  const [orderFilterStatus, setOrderFilterStatus] = useState<string>("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [editingOrder, setEditingOrder] = useState<StoreOrder | null>(null);
  const [orderTrackingInput, setOrderTrackingInput] = useState("");
  const [orderNotesInput, setOrderNotesInput] = useState("");

  // Populate form for Editing
  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setFormProductId(p.id);
    setFormName(p.name);
    setFormCategory(p.category);
    setFormPrice(p.price);
    setFormOriginalPrice(p.originalPrice);
    setFormFrontImage(p.frontImage);
    setFormBackImage(p.backImage || "");
    const initialImages = (
      Array.isArray(p.images) && p.images.length > 0
        ? [...p.images]
        : ([p.frontImage, p.backImage].filter(Boolean) as string[])
    ).slice(0, MAX_PRODUCT_IMAGES);
    setFormImages(initialImages);
    setFormImagePaths(
      Array.isArray(p.imagePaths)
        ? p.imagePaths.slice(0, MAX_PRODUCT_IMAGES)
        : initialImages.map((u) => toPersistedImageRef(u))
    );
    setFormDescription(p.description);
    setFormSizes([...p.sizes]);
    setFormColors(p.colors ? [...p.colors] : [{ name: "Black", hex: "#111827" }]);
    setFormStock(p.stock);
    setFormFabric(p.fabric || "");
    setFormBadge(p.badge || "");
    setFormFitType(p.sizeGuide?.fitType || "Athletic Tapered");
    setFormStatusMsg(null);
  };

  // Reset form for Adding
  const openAddModal = () => {
    const newId = `afh_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    setEditingProduct(null);
    setFormProductId(newId);
    setFormName("");
    setFormCategory("Men");
    setFormPrice(18500);
    setFormOriginalPrice(22000);
    setFormFrontImage("");
    setFormBackImage("");
    setFormImages([]);
    setFormImagePaths([]);
    setFormDescription("");
    setFormSizes(["S", "M", "L", "XL", "XXL"]);
    setFormColors([
      { name: "Onyx Black", hex: "#111827" },
      { name: "Crimson Red", hex: "#E53935" }
    ]);
    setFormStock(30);
    setFormFabric("88% Microfiber, 12% Spandex (4-Way Stretch)");
    setFormBadge("New Release");
    setFormFitType("Athletic Tapered");
    setFormStatusMsg(null);
    setIsAddModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const validImages = formImages.map(s => (s || "").trim()).filter(Boolean).slice(0, MAX_PRODUCT_IMAGES);
    const frontImg = validImages[0] || formFrontImage.trim();
    const backImg = validImages[1] || formBackImage.trim() || frontImg;

    if (!formName.trim() || !frontImg) {
      setFormStatusMsg({ text: "Name and at least 1 uploaded Product Image are required.", isError: true });
      return;
    }

    const persistedImages = validImages.map(toPersistedImageRef);
    const persistedPaths = (formImagePaths.length > 0 ? formImagePaths : persistedImages)
      .filter(Boolean)
      .slice(0, MAX_PRODUCT_IMAGES);

    const payload = {
      id: formProductId,
      name: formName.trim(),
      category: formCategory,
      price: Number(formPrice),
      originalPrice: formOriginalPrice ? Number(formOriginalPrice) : undefined,
      frontImage: toPersistedImageRef(frontImg),
      backImage: backImg ? toPersistedImageRef(backImg) : undefined,
      images: persistedImages.length > 0 ? persistedImages : [toPersistedImageRef(frontImg)],
      imagePaths: persistedPaths,
      description: formDescription.trim(),
      sizes: formSizes,
      colors: formColors,
      stock: Number(formStock),
      fabric: formFabric.trim(),
      badge: formBadge.trim() || undefined,
      sizeGuide: {
        fitType: formFitType,
        notes: `Standard ${formFitType}. Choose true to size.`
      }
    };

    if (editingProduct) {
      const res = await updateProduct(editingProduct.id, payload);
      if (res.success) {
        setEditingProduct(null);
      } else {
        setFormStatusMsg({ text: res.error || "Failed to update product.", isError: true });
      }
    } else {
      const res = await addProduct(payload as any);
      if (res.success) {
        setIsAddModalOpen(false);
      } else {
        setFormStatusMsg({ text: res.error || "Failed to add product.", isError: true });
      }
    }
  };

  const handleDeleteProduct = async (id: string) => {
    await deleteProduct(id);
    setProductToDelete(null);
  };

  // KPIs
  const totalRevenue = orders
    .filter(o => o.paymentStatus === "paid")
    .reduce((sum, o) => sum + o.totalAmount, 0);

  const lowStockItems = products.filter(p => p.stock <= 5);

  // Filtered Orders
  const filteredOrders = orders.filter((ord) => {
    const matchesStatus = orderFilterStatus === "all" || ord.orderStatus === orderFilterStatus;
    const matchesSearch = orderSearch.trim() === "" ||
      ord.orderNumber.toLowerCase().includes(orderSearch.toLowerCase()) ||
      ord.customerName.toLowerCase().includes(orderSearch.toLowerCase()) ||
      ord.customerEmail.toLowerCase().includes(orderSearch.toLowerCase()) ||
      ord.customerPhone.includes(orderSearch);
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-6 animate-fade-in">
      
      {/* 1. Header & Overview KPIs */}
      <div className="p-5 sm:p-6 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 space-y-6 shadow-2xs">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-[#E53935]/15 border border-[#E53935]/30 text-[#E53935]">
                <ShoppingBag className="w-5 h-5" />
              </span>
              <h2 className="text-xl font-black text-[#171717] dark:text-white uppercase tracking-tight">
                ALEXFITNESSHUB Store & Merch Desk
              </h2>
            </div>
            <p className="text-xs text-[#737373] dark:text-neutral-400 font-medium">
              Manage athletic clothing catalog, stock levels, sizes, colors, front/back imagery, and customer delivery orders.
            </p>
          </div>

          {/* Sub Tabs */}
          <div className="flex items-center gap-2 p-1.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl w-full sm:w-auto">
            <button
              onClick={() => setActiveSubTab("products")}
              className={`flex-1 sm:flex-initial min-h-[40px] px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-2 ${
                activeSubTab === "products"
                  ? "bg-[#E53935] text-white"
                  : "text-[#525252] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
              }`}
            >
              <Package className="w-4 h-4" />
              <span>Products ({products.length})</span>
            </button>
            <button
              onClick={() => setActiveSubTab("orders")}
              className={`flex-1 sm:flex-initial min-h-[40px] px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-2 ${
                activeSubTab === "orders"
                  ? "bg-[#E53935] text-white"
                  : "text-[#525252] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
              }`}
            >
              <Truck className="w-4 h-4" />
              <span>Orders ({orders.length})</span>
            </button>
          </div>
        </div>

        {/* 4 Metric Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#737373] dark:text-neutral-400">Catalog Items</span>
            <div className="text-2xl font-black text-[#171717] dark:text-white font-mono tabular-nums">{products.length}</div>
            <span className="text-[10px] text-[#737373] dark:text-neutral-500">Active apparel items</span>
          </div>

          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#737373] dark:text-neutral-400">Total Orders</span>
            <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 font-mono tabular-nums">{orders.length}</div>
            <span className="text-[10px] text-[#737373] dark:text-neutral-500">Placed store orders</span>
          </div>

          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#737373] dark:text-neutral-400">Paid Store Revenue</span>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">₦{totalRevenue.toLocaleString()}</div>
            <span className="text-[10px] text-[#737373] dark:text-neutral-500">Secured via Paystack</span>
          </div>

          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#737373] dark:text-neutral-400">Low Stock Items</span>
            <div className={`text-2xl font-black font-mono tabular-nums ${lowStockItems.length > 0 ? "text-amber-600 dark:text-amber-400" : "text-[#737373] dark:text-neutral-400"}`}>
              {lowStockItems.length}
            </div>
            <span className="text-[10px] text-[#737373] dark:text-neutral-500">&le; 5 units available</span>
          </div>
        </div>
      </div>

      {/* 2. TAB A: PRODUCTS CATALOG MANAGEMENT */}
      {activeSubTab === "products" && (
        <div className="space-y-6 animate-fade-in">
          
          {/* Action Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-[#525252] dark:text-neutral-300">
                Products List ({products.length})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={resetToDefaultProducts}
                className="min-h-[40px] px-3 py-2 bg-white dark:bg-[#18181D] hover:bg-[#F7F7F7] dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-800 text-[#525252] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                title="Reload default starter products into Firestore"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reload Defaults</span>
              </button>

              <button
                type="button"
                onClick={openAddModal}
                className="min-h-[40px] px-4 py-2 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Product</span>
              </button>
            </div>
          </div>

          {/* Products Table */}
          <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden shadow-2xs">
            <div className="sm:hidden px-4 py-2 bg-[#F7F7F7] dark:bg-[#18181D] border-b border-[#E5E5E5] dark:border-neutral-800 text-[11px] font-mono text-[#737373] dark:text-neutral-400 flex items-center justify-between">
              <span>← Scroll horizontally to see all columns</span>
              <span>Edit / Delete at right →</span>
            </div>
            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-[#F7F7F7] dark:bg-[#18181D] text-[#737373] dark:text-neutral-400 font-bold uppercase tracking-wider border-b border-[#E5E5E5] dark:border-neutral-800">
                  <tr>
                    <th className="py-3.5 px-4">Views</th>
                    <th className="py-3.5 px-4">Product Name</th>
                    <th className="py-3.5 px-4">Category</th>
                    <th className="py-3.5 px-4">Price</th>
                    <th className="py-3.5 px-4">Sizes</th>
                    <th className="py-3.5 px-4">Stock</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800/80">
                  {products.map((p) => (
                    <tr key={p.id} className="hover:bg-[#FAFAFA] dark:hover:bg-[#18181D] transition-colors">
                      {/* Front & Gallery Thumbnails */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <div className="w-10 h-12 rounded-lg overflow-hidden bg-[#111] border border-[#E5E5E5] dark:border-neutral-800 shrink-0" title="Primary View">
                            <img src={p.frontImage} alt="Primary" className="w-full h-full object-cover" />
                          </div>
                          {p.images && p.images.length > 1 ? (
                            <span className="text-[10px] font-mono font-bold bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-300 px-1.5 py-0.5 rounded border border-[#D4D4D4] dark:border-neutral-700 shrink-0" title={`${p.images.length} photos in gallery`}>
                              +{p.images.length - 1}
                            </span>
                          ) : p.backImage ? (
                            <div className="w-10 h-12 rounded-lg overflow-hidden bg-[#111] border border-[#E5E5E5] dark:border-neutral-800 shrink-0" title="Back View">
                              <img src={p.backImage} alt="Back" className="w-full h-full object-cover" />
                            </div>
                          ) : null}
                        </div>
                      </td>

                      {/* Name & Badge */}
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-bold text-[#171717] dark:text-white line-clamp-1">{p.name}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {p.badge && (
                            <span className="text-[10px] font-black uppercase px-1.5 py-0.5 bg-[#E53935]/15 text-[#E53935] border border-[#E53935]/30 rounded">
                              {p.badge}
                            </span>
                          )}
                          <span className="text-[10px] text-[#737373] dark:text-neutral-500">ID: {p.id}</span>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="py-3 px-4">
                        <span className="font-bold text-[#525252] dark:text-neutral-200 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 px-2 py-1 rounded-md">
                          {p.category}
                        </span>
                      </td>

                      {/* Price */}
                      <td className="py-3 px-4 font-mono font-bold text-amber-600 dark:text-[#F4D06F] tabular-nums">
                        ₦{p.price.toLocaleString()}
                        {p.originalPrice && (
                          <div className="text-[10px] text-[#737373] dark:text-neutral-500 line-through">
                            ₦{p.originalPrice.toLocaleString()}
                          </div>
                        )}
                      </td>

                      {/* Sizes */}
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {p.sizes.map((s) => (
                            <span key={s} className="px-1.5 py-0.5 text-[10px] font-bold bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-800 rounded">
                              {s}
                            </span>
                          ))}
                        </div>
                      </td>

                      {/* Stock */}
                      <td className="py-3 px-4">
                        <span className={`font-mono font-bold tabular-nums ${p.stock <= 5 ? "text-rose-600 dark:text-rose-400" : "text-[#171717] dark:text-neutral-200"}`}>
                          {p.stock} units
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center p-1.5 text-[#737373] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] rounded-lg transition-colors cursor-pointer"
                            title="Edit Product"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setProductToDelete(p)}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center p-1.5 text-[#737373] dark:text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer group"
                            title="Permanently Delete Product"
                          >
                            <Trash2 className="w-4 h-4 group-hover:scale-110 transition-transform" />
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

      {/* 3. TAB B: ORDERS & SHIPMENTS MANAGEMENT */}
      {activeSubTab === "orders" && (
        <div className="space-y-6 animate-fade-in">
          
          {/* Controls */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-[#525252] dark:text-neutral-300">
                Customer Orders ({filteredOrders.length})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="w-3.5 h-3.5 text-[#737373] dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search order #, customer, phone..."
                  className="w-full min-h-[40px] pl-8 pr-3 py-1.5 text-xs rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-white dark:bg-[#18181D] text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                />
              </div>

              <select
                value={orderFilterStatus}
                onChange={(e) => setOrderFilterStatus(e.target.value)}
                className="min-h-[40px] text-xs font-bold text-[#171717] dark:text-neutral-200 bg-white dark:bg-[#18181D] px-3 py-1.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 focus:outline-none focus:border-[#E53935] cursor-pointer"
              >
                <option value="all">All Orders</option>
                <option value="processing">Processing</option>
                <option value="shipped">Shipped</option>
                <option value="delivered">Delivered</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          {/* Orders List */}
          {filteredOrders.length === 0 ? (
            <div className="p-12 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 text-center space-y-3 shadow-2xs">
              <Package className="w-10 h-10 text-[#A3A3A3] dark:text-neutral-600 mx-auto" />
              <h3 className="text-sm font-bold text-[#171717] dark:text-white">No Orders Found</h3>
              <p className="text-xs text-[#737373] dark:text-neutral-400">Customer orders placed through the store checkout will appear here.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredOrders.map((ord) => (
                <div key={ord.id} className="p-5 bg-white dark:bg-[#121216] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 space-y-4 shadow-2xs">
                  
                  {/* Order Card Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E5E5E5] dark:border-neutral-800">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-sm text-[#171717] dark:text-white">
                          #{ord.orderNumber}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          ord.orderStatus === "delivered" ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30" :
                          ord.orderStatus === "shipped" ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30" :
                          ord.orderStatus === "processing" ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30" :
                          "bg-[#F7F7F7] dark:bg-[#18181D] text-[#737373] dark:text-neutral-400 border border-[#D4D4D4] dark:border-neutral-700"
                        }`}>
                          {ord.orderStatus}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                          PAID
                        </span>
                      </div>
                      <span className="text-[11px] text-[#737373] dark:text-neutral-400">
                        Placed on {new Date(ord.createdAt).toLocaleDateString()} at {new Date(ord.createdAt).toLocaleTimeString()}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <span className="text-[11px] text-[#737373] dark:text-neutral-400 block font-medium">Order Total</span>
                        <span className="font-mono font-black text-amber-600 dark:text-[#F4D06F] text-sm tabular-nums">₦{ord.totalAmount.toLocaleString()}</span>
                      </div>

                      {/* WhatsApp Link to Customer */}
                      <a
                        href={`https://wa.me/${ord.customerPhone.replace(/[^0-9]/g, "")}?text=Hello%20${encodeURIComponent(ord.customerName)},%20this%20is%20Coach%20Alex%20from%20ALEXFITNESSHUB%20regarding%20your%20Order%20%23${ord.orderNumber}.`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                        title="Chat with customer on WhatsApp"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">WhatsApp</span>
                      </a>
                    </div>
                  </div>

                  {/* Customer Info & Destination */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-[#525252] dark:text-neutral-300 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 p-3.5 rounded-xl">
                    <div>
                      <span className="font-bold text-[#171717] dark:text-white block mb-0.5">Customer</span>
                      <p className="font-medium text-[#171717] dark:text-neutral-200">{ord.customerName}</p>
                      <p className="text-[11px] text-[#737373] dark:text-neutral-400">{ord.customerEmail}</p>
                      <p className="text-[11px] text-[#737373] dark:text-neutral-400 font-mono">{ord.customerPhone}</p>
                    </div>

                    <div className="sm:col-span-2">
                      <span className="font-bold text-[#171717] dark:text-white block mb-0.5">Delivery Destination</span>
                      <p className="text-[#171717] dark:text-neutral-200 leading-normal">
                        {ord.shippingAddress?.address}, {ord.shippingAddress?.city}, {ord.shippingAddress?.state} ({ord.shippingAddress?.country})
                      </p>
                      {ord.shippingAddress?.deliveryNotes && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300 italic mt-0.5">
                          Notes: {ord.shippingAddress.deliveryNotes}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Items Ordered List */}
                  <div className="divide-y divide-[#E5E5E5] dark:divide-neutral-800/80">
                    {ord.items.map((item, idx) => (
                      <div key={idx} className="py-2 first:pt-0 flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2.5">
                          <img src={item.image} alt={item.name} className="w-9 h-11 object-cover rounded-lg bg-[#111] border border-[#E5E5E5] dark:border-neutral-800" />
                          <div>
                            <span className="font-bold text-[#171717] dark:text-white">{item.name}</span>
                            <span className="text-[#737373] dark:text-neutral-400 block text-[11px]">
                              Size: {item.size} • Color: {item.color} • Qty: {item.quantity}
                            </span>
                          </div>
                        </div>
                        <span className="font-mono font-bold text-[#171717] dark:text-neutral-200 tabular-nums">
                          ₦{(item.price * item.quantity).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Status Management Bar */}
                  <div className="pt-3 border-t border-[#E5E5E5] dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#525252] dark:text-neutral-300">Update Status:</span>
                      <select
                        value={ord.orderStatus}
                        onChange={(e) => updateOrderStatus(ord.id, e.target.value as any)}
                        className="min-h-[36px] text-xs font-bold text-[#171717] dark:text-white bg-[#F7F7F7] dark:bg-[#18181D] px-2.5 py-1.5 rounded-lg border border-[#D4D4D4] dark:border-neutral-700 cursor-pointer"
                      >
                        <option value="pending">Pending</option>
                        <option value="processing">Processing</option>
                        <option value="shipped">Shipped</option>
                        <option value="delivered">Delivered</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </div>

                    {ord.trackingNumber && (
                      <span className="text-xs text-[#737373] dark:text-neutral-400 font-mono">
                        Tracking: <strong className="text-[#171717] dark:text-white">{ord.trackingNumber}</strong>
                      </span>
                    )}
                  </div>

                </div>
              ))}
            </div>
          )}

        </div>
      )}

      {/* 4. MODAL: ADD / EDIT PRODUCT */}
      {(isAddModalOpen || editingProduct) && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/75 dark:bg-black/80 backdrop-blur-md animate-fade-in overflow-y-auto">
          <div 
            className="relative w-full max-w-2xl bg-white dark:bg-[#121216] rounded-3xl shadow-2xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-5 border-b border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D]">
              <h3 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight">
                {editingProduct ? "Edit Store Apparel" : "Add New Apparel Product"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsAddModalOpen(false);
                  setEditingProduct(null);
                }}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#737373] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white rounded-full cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSaveProduct} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {formStatusMsg && (
                <div className={`p-3 rounded-xl text-xs ${formStatusMsg.isError ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30" : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"}`}>
                  {formStatusMsg.text}
                </div>
              )}

              {/* Name */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase tracking-wider">Product Name *</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. ALEXFITNESSHUB Pro-Mesh Performance Tee"
                  className="w-full min-h-[42px] text-xs font-medium px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935] bg-[#F7F7F7] dark:bg-[#18181D]"
                />
              </div>

              {/* Category & Badge */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase tracking-wider">Category *</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as any)}
                    className="w-full min-h-[42px] text-xs font-bold px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white bg-[#F7F7F7] dark:bg-[#18181D] focus:outline-none focus:border-[#E53935] cursor-pointer"
                  >
                    <option value="Men">Men</option>
                    <option value="Women">Women</option>
                    <option value="ALEXFITNESSHUB Collections">ALEXFITNESSHUB Collections</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase tracking-wider">Badge (e.g. Best Seller, New)</label>
                  <input
                    type="text"
                    value={formBadge}
                    onChange={(e) => setFormBadge(e.target.value)}
                    placeholder="Signature Series / Best Seller"
                    className="w-full min-h-[42px] text-xs font-medium px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 bg-[#F7F7F7] dark:bg-[#18181D] focus:outline-none focus:border-[#E53935]"
                  />
                </div>
              </div>

              {/* Price & Original Price */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase tracking-wider">Price (₦) *</label>
                  <input
                    type="number"
                    required
                    value={formPrice}
                    onChange={(e) => setFormPrice(Number(e.target.value))}
                    className="w-full min-h-[42px] text-xs font-bold px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white bg-[#F7F7F7] dark:bg-[#18181D] focus:outline-none focus:border-[#E53935] font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase tracking-wider">Strike Price (₦)</label>
                  <input
                    type="number"
                    value={formOriginalPrice || ""}
                    onChange={(e) => setFormOriginalPrice(e.target.value ? Number(e.target.value) : undefined)}
                    className="w-full min-h-[42px] text-xs font-bold px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white bg-[#F7F7F7] dark:bg-[#18181D] focus:outline-none focus:border-[#E53935] font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase tracking-wider">Stock Units *</label>
                  <input
                    type="number"
                    required
                    value={formStock}
                    onChange={(e) => setFormStock(Number(e.target.value))}
                    className="w-full min-h-[42px] text-xs font-bold px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white bg-[#F7F7F7] dark:bg-[#18181D] focus:outline-none focus:border-[#E53935] font-mono"
                  />
                </div>
              </div>

              {/* Product Image Gallery Manager (Up to 6 Device-Uploaded Images) */}
              <div className="space-y-1">
                <AdminProductGalleryManager
                  productId={formProductId || `afh_${Date.now()}`}
                  folder="products"
                  firestoreCollection="products"
                  images={formImages}
                  imagePaths={formImagePaths}
                  onChange={(newImgs, newPaths) => {
                    setFormImages(newImgs);
                    setFormImagePaths(newPaths);
                    setFormFrontImage(newImgs[0] || "");
                    setFormBackImage(newImgs[1] || "");
                  }}
                />
              </div>

              {/* Description */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase tracking-wider">Description</label>
                <textarea
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Engineered for high volume lifting..."
                  className="w-full text-xs font-medium p-3 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 bg-[#F7F7F7] dark:bg-[#18181D] focus:outline-none focus:border-[#E53935]"
                />
              </div>

              {/* Fabric */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase tracking-wider">Fabric Composition</label>
                <input
                  type="text"
                  value={formFabric}
                  onChange={(e) => setFormFabric(e.target.value)}
                  placeholder="88% Nylon, 12% Spandex (4-Way Stretch)"
                  className="w-full min-h-[42px] text-xs font-medium px-3.5 py-2 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 bg-[#F7F7F7] dark:bg-[#18181D] focus:outline-none focus:border-[#E53935]"
                />
              </div>

              {/* Sizes Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 uppercase tracking-wider">Available Sizes</label>
                <div className="flex flex-wrap gap-2">
                  {["XS", "S", "M", "L", "XL", "XXL", "3XL", "One Size"].map((sz) => {
                    const isChecked = formSizes.includes(sz);
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          if (isChecked) {
                            setFormSizes(formSizes.filter(s => s !== sz));
                          } else {
                            setFormSizes([...formSizes, sz]);
                          }
                        }}
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          isChecked ? "bg-[#E53935] text-white border-[#E53935]" : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:border-[#A3A3A3] dark:hover:border-neutral-600"
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="pt-4 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t border-[#E5E5E5] dark:border-neutral-800">
                <div>
                  {editingProduct && (
                    <button
                      type="button"
                      onClick={() => setProductToDelete(editingProduct)}
                      className="min-h-[42px] px-3.5 py-2.5 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-rose-700 dark:text-rose-300 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1.5 border border-rose-200 dark:border-rose-500/30"
                      title="Permanently remove from catalog"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Permanently Delete</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddModalOpen(false);
                      setEditingProduct(null);
                    }}
                    className="min-h-[42px] px-4 py-2.5 text-xs font-bold text-[#737373] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-[42px] px-6 py-2.5 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Save className="w-4 h-4" />
                    <span>{editingProduct ? "Update Product" : "Save Product"}</span>
                  </button>
                </div>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* Permanent Deletion Confirmation Modal */}
      <ProductPermanentDeleteModal
        product={productToDelete}
        isOpen={!!productToDelete}
        onClose={() => setProductToDelete(null)}
        onDeleted={(deletedId) => {
          if (editingProduct?.id === deletedId) {
            setEditingProduct(null);
            setIsAddModalOpen(false);
          }
        }}
      />

    </div>
  );
};
