import React, { useState, useRef } from "react";
import {
  Upload,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Star,
  Image as ImageIcon,
  AlertCircle,
  RefreshCw,
  Cloud,
  Database,
  Plus,
} from "lucide-react";
import {
  MAX_PRODUCT_IMAGES,
  ProductCollectionName,
  ProductImageUploadMode,
  deleteSingleProductMediaAsset,
  getCachedFallbackImage,
  toPersistedImageRef,
  uploadProductImageFile,
  validateProductImageFile,
} from "../../utils/productImageUpload";

interface UploadProgressItem {
  key: string;
  filename: string;
  progress: number;
}

interface AdminProductGalleryManagerProps {
  productId: string;
  folder: "products" | "pdf-products";
  firestoreCollection: ProductCollectionName;
  images: string[];
  imagePaths?: string[];
  onChange: (images: string[], imagePaths: string[]) => void;
  title?: string;
  helperText?: string;
}

export const AdminProductGalleryManager: React.FC<AdminProductGalleryManagerProps> = ({
  productId,
  folder,
  firestoreCollection,
  images,
  imagePaths = [],
  onChange,
  title = "Product Images (Device Upload)",
  helperText = "Image 1 is the main cover shown on store cards. Choose up to 6 images directly from your device.",
}) => {
  const multiInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null);
  const [uploadingQueue, setUploadingQueue] = useState<UploadProgressItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeMode, setActiveMode] = useState<ProductImageUploadMode | null>(null);

  const currentImages = Array.isArray(images)
    ? images.filter((u) => typeof u === "string" && u.trim().length > 0).slice(0, MAX_PRODUCT_IMAGES)
    : [];
  const currentPaths = Array.isArray(imagePaths)
    ? currentImages.map((img, i) => imagePaths[i] || toPersistedImageRef(img))
    : currentImages.map((img) => toPersistedImageRef(img));

  const remainingSlots = Math.max(0, MAX_PRODUCT_IMAGES - currentImages.length);

  const handleMultiFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = "";

    setErrorMsg(null);

    if (remainingSlots <= 0) {
      setErrorMsg(`Maximum of ${MAX_PRODUCT_IMAGES} images reached. Remove an image to upload another.`);
      return;
    }

    const acceptedFiles = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setErrorMsg(
        `You selected ${files.length} images, but only ${remainingSlots} slot${remainingSlots === 1 ? " is" : "s are"} left (max ${MAX_PRODUCT_IMAGES}). Uploading the first ${acceptedFiles.length}.`
      );
    }

    // Validate before starting uploads
    const validFiles: File[] = [];
    for (const f of acceptedFiles) {
      const err = validateProductImageFile(f);
      if (err) {
        setErrorMsg((prev) => (prev ? `${prev} ${err}` : err));
      } else {
        validFiles.push(f);
      }
    }
    if (validFiles.length === 0) return;

    const queueItems: UploadProgressItem[] = validFiles.map((f, idx) => ({
      key: `${Date.now()}_${idx}_${f.name}`,
      filename: f.name,
      progress: 0,
    }));
    setUploadingQueue(queueItems);

    const nextImages = [...currentImages];
    const nextPaths = [...currentPaths];

    for (let i = 0; i < validFiles.length; i++) {
      const file = validFiles[i];
      const itemKey = queueItems[i].key;
      const targetSlot = nextImages.length;

      try {
        const res = await uploadProductImageFile({
          file,
          folder,
          firestoreCollection,
          productId,
          slotIndex: targetSlot,
          onProgress: (pct) => {
            setUploadingQueue((prev) =>
              prev.map((q) => (q.key === itemKey ? { ...q, progress: pct } : q))
            );
          },
        });
        setActiveMode(res.mode);
        nextImages.push(res.previewUrl);
        nextPaths.push(res.storagePath);
        onChange([...nextImages].slice(0, MAX_PRODUCT_IMAGES), [...nextPaths].slice(0, MAX_PRODUCT_IMAGES));
      } catch (err: any) {
        setErrorMsg(err?.message || `Failed to upload "${file.name}".`);
      }
    }

    setUploadingQueue([]);
  };

  const handleReplaceFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetIdx = replaceIndex;
    e.target.value = "";
    setReplaceIndex(null);

    if (!file || targetIdx === null) return;
    setErrorMsg(null);

    const validationErr = validateProductImageFile(file);
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    const itemKey = `replace_${Date.now()}`;
    setUploadingQueue([{ key: itemKey, filename: file.name, progress: 5 }]);

    try {
      const oldPath = currentPaths[targetIdx];
      const res = await uploadProductImageFile({
        file,
        folder,
        firestoreCollection,
        productId,
        slotIndex: targetIdx,
        onProgress: (pct) => {
          setUploadingQueue((prev) =>
            prev.map((q) => (q.key === itemKey ? { ...q, progress: pct } : q))
          );
        },
      });
      setActiveMode(res.mode);

      const nextImages = [...currentImages];
      const nextPaths = [...currentPaths];
      nextImages[targetIdx] = res.previewUrl;
      nextPaths[targetIdx] = res.storagePath;
      onChange(nextImages, nextPaths);

      if (oldPath && oldPath !== res.storagePath) {
        deleteSingleProductMediaAsset({
          storagePathOrRef: oldPath,
          firestoreCollection,
          productId,
        }).catch(() => {});
      }
    } catch (err: any) {
      setErrorMsg(err?.message || `Failed to replace image with "${file.name}".`);
    } finally {
      setUploadingQueue([]);
    }
  };

  const handleRemove = (index: number) => {
    const removedPath = currentPaths[index];
    const nextImages = [...currentImages];
    const nextPaths = [...currentPaths];
    nextImages.splice(index, 1);
    nextPaths.splice(index, 1);
    onChange(nextImages, nextPaths);

    if (removedPath) {
      deleteSingleProductMediaAsset({
        storagePathOrRef: removedPath,
        firestoreCollection,
        productId,
      }).catch(() => {});
    }
  };

  const handleSetCover = (index: number) => {
    if (index === 0 || !currentImages[index]) return;
    const nextImages = [...currentImages];
    const nextPaths = [...currentPaths];
    const [img] = nextImages.splice(index, 1);
    const [p] = nextPaths.splice(index, 1);
    nextImages.unshift(img);
    nextPaths.unshift(p);
    onChange(nextImages, nextPaths);
  };

  const handleMove = (index: number, direction: "left" | "right") => {
    const target = direction === "left" ? index - 1 : index + 1;
    if (target < 0 || target >= currentImages.length) return;
    const nextImages = [...currentImages];
    const nextPaths = [...currentPaths];
    [nextImages[index], nextImages[target]] = [nextImages[target], nextImages[index]];
    [nextPaths[index], nextPaths[target]] = [nextPaths[target], nextPaths[index]];
    onChange(nextImages, nextPaths);
  };

  const isUploading = uploadingQueue.length > 0;

  return (
    <div className="space-y-4 bg-[#F7F7F7] dark:bg-[#18181D] p-4 sm:p-5 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800">
      {/* Hidden device file pickers (NO URL paste inputs) */}
      <input
        ref={multiInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleMultiFilesSelected}
        className="hidden"
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*"
        onChange={handleReplaceFileSelected}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E5E5] dark:border-neutral-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="text-xs font-black text-[#171717] dark:text-white uppercase tracking-wider">
              {title}
            </h4>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-black font-mono ${
                currentImages.length > 0
                  ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                  : "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30"
              }`}
            >
              {currentImages.length} / {MAX_PRODUCT_IMAGES}
            </span>

            {activeMode && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  activeMode === "storage"
                    ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30"
                    : "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30"
                }`}
              >
                {activeMode === "storage" ? (
                  <>
                    <Cloud className="w-3 h-3" />
                    <span>Firebase Storage</span>
                  </>
                ) : (
                  <>
                    <Database className="w-3 h-3" />
                    <span>Firestore Fallback (&le;150 KB/img)</span>
                  </>
                )}
              </span>
            )}
          </div>
          <p className="text-[11px] text-[#555555] dark:text-neutral-400">{helperText}</p>
        </div>

        <button
          type="button"
          disabled={isUploading || remainingSlots <= 0}
          onClick={() => multiInputRef.current?.click()}
          className="min-h-[40px] px-4 py-2 bg-[#E53935] hover:bg-[#C62828] disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1.5 shrink-0 shadow-xs"
        >
          {isUploading ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Uploading...</span>
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" />
              <span>
                {remainingSlots === 0
                  ? `Limit (${MAX_PRODUCT_IMAGES}/${MAX_PRODUCT_IMAGES})`
                  : "Upload From Device"}
              </span>
            </>
          )}
        </button>
      </div>

      {/* Per-image upload progress list */}
      {uploadingQueue.length > 0 && (
        <div className="space-y-2 p-3 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800">
          {uploadingQueue.map((item) => (
            <div key={item.key} className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#171717] dark:text-neutral-200">
                <span className="truncate max-w-[70%]">{item.filename}</span>
                <span className="font-mono text-[#E53935]">{item.progress}%</span>
              </div>
              <div className="w-full h-1.5 bg-[#E5E5E5] dark:bg-neutral-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#E53935] transition-all duration-150"
                  style={{ width: `${item.progress}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error banner */}
      {errorMsg && (
        <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs border border-red-200 dark:border-red-500/30 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-[10px] font-black uppercase underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Uploaded Images Grid (up to 6) */}
      {currentImages.length === 0 ? (
        <button
          type="button"
          disabled={isUploading}
          onClick={() => multiInputRef.current?.click()}
          className="w-full py-8 px-4 border-2 border-dashed border-[#D4D4D4] dark:border-neutral-700 hover:border-[#E53935] dark:hover:border-[#E53935] rounded-2xl bg-white dark:bg-[#121216] flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer"
        >
          <div className="w-11 h-11 rounded-2xl bg-[#E53935]/10 text-[#E53935] flex items-center justify-center">
            <ImageIcon className="w-5 h-5" />
          </div>
          <div className="text-xs font-black text-[#171717] dark:text-white uppercase">
            Select up to {MAX_PRODUCT_IMAGES} images from your device
          </div>
          <div className="text-[11px] text-[#737373] dark:text-neutral-400">
            Auto-compressed (1600px, max 10 MB input) &bull; PNG, JPG, WebP
          </div>
        </button>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {currentImages.map((rawUrl, idx) => {
            const displayUrl = getCachedFallbackImage(rawUrl);
            const isCover = idx === 0;

            return (
              <div
                key={`prod-img-${idx}-${rawUrl.slice(-16)}`}
                className={`flex flex-col justify-between rounded-xl border-2 p-2 bg-white dark:bg-[#121216] transition-all ${
                  isCover
                    ? "border-[#E53935] ring-2 ring-[#E53935]/15"
                    : "border-[#D4D4D4] dark:border-neutral-700"
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span
                    className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded ${
                      isCover
                        ? "bg-[#E53935] text-white"
                        : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-800"
                    }`}
                  >
                    {isCover ? "Cover" : `#${idx + 1}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemove(idx)}
                    className="p-1 rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                    title="Remove image"
                    aria-label={`Remove image ${idx + 1}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="relative aspect-square w-full rounded-lg overflow-hidden bg-[#111] border border-[#E5E5E5] dark:border-neutral-800 group">
                  <img
                    src={displayUrl}
                    alt={`Product view ${idx + 1}`}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover object-center"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setReplaceIndex(idx);
                      replaceInputRef.current?.click();
                    }}
                    disabled={isUploading}
                    className="absolute bottom-1.5 right-1.5 px-2 py-1 rounded-md bg-black/80 hover:bg-black text-white text-[9px] font-bold flex items-center gap-1 cursor-pointer border border-[var(--border)] dark:border-white/15"
                    title="Replace with another device image"
                  >
                    <Upload className="w-2.5 h-2.5" />
                    <span>Replace</span>
                  </button>
                </div>

                <div className="mt-2 flex items-center justify-between gap-1">
                  {!isCover ? (
                    <button
                      type="button"
                      onClick={() => handleSetCover(idx)}
                      className="text-[9px] font-bold text-[#9A7B1C] dark:text-[#F4D06F] hover:underline cursor-pointer flex items-center gap-0.5"
                      title="Set as main cover image"
                    >
                      <Star className="w-2.5 h-2.5" />
                      <span>Set Cover</span>
                    </button>
                  ) : (
                    <span className="text-[9px] font-bold text-[#9A7B1C] dark:text-[#F4D06F] flex items-center gap-0.5">
                      <Star className="w-2.5 h-2.5 fill-current" />
                      <span>Main</span>
                    </span>
                  )}

                  <div className="flex items-center gap-0.5 ml-auto">
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => handleMove(idx, "left")}
                        className="p-1 hover:bg-[#EAEAEA] dark:hover:bg-[#18181D] text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white rounded cursor-pointer"
                        title="Move Left"
                        aria-label="Move image left"
                      >
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                    )}
                    {idx < currentImages.length - 1 && (
                      <button
                        type="button"
                        onClick={() => handleMove(idx, "right")}
                        className="p-1 hover:bg-[#EAEAEA] dark:hover:bg-[#18181D] text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white rounded cursor-pointer"
                        title="Move Right"
                        aria-label="Move image right"
                      >
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
