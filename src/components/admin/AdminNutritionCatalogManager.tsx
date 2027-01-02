import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChefHat,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Link2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Star,
  Trash2,
  Upload,
  Utensils,
  X,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import AdminMealDbImportPanel from "./AdminMealDbImportPanel";
import {
  deleteAdminDailyMeal,
  deleteAdminRecipe,
  DATE_KEY_PATTERN,
  formatCatalogDateLabel,
  getTodayDateKey,
  listAllAdminDailyMeals,
  listAllAdminRecipes,
  MAX_NUTRITION_PHOTOS,
  saveAdminDailyMeal,
  saveAdminRecipe,
  slugifyCatalogId,
  toggleAdminDailyMealPublished,
  toggleAdminRecipeFeatured,
  toggleAdminRecipePublished,
  uploadNutritionPhoto,
  type AdminDailyMealDoc,
  type AdminRecipeDoc,
  type DailyMealRegion,
  type DailyMealType,
  type RecipeCategory,
  type RecipeIngredient,
} from "../../services/nutritionCatalogService";

type ManagerTab = "recipes" | "daily_meals" | "mealdb";
type StatusFilter = "all" | "published" | "draft";

interface RecipeDraft {
  existingId?: string;
  existingCreatedBy?: string;
  existingCreatedAt?: any;
  tempStorageId: string;
  title: string;
  description: string;
  category: RecipeCategory;
  dietaryText: string;
  tagsText: string;
  prepMinutes: string;
  cookMinutes: string;
  servings: string;
  calories: string;
  proteinG: string;
  carbsG: string;
  fatG: string;
  fiberG: string;
  ingredients: RecipeIngredient[];
  stepsText: string;
  photos: string[];
  published: boolean;
}

interface DailyMealDraft {
  existingId?: string;
  existingCreatedBy?: string;
  existingCreatedAt?: any;
  tempStorageId: string;
  title: string;
  description: string;
  date: string;
  region: DailyMealRegion;
  mealType: DailyMealType;
  tagsText: string;
  prepMinutes: string;
  cookMinutes: string;
  servings: string;
  calories: string;
  proteinG: string;
  carbsG: string;
  fatG: string;
  fiberG: string;
  ingredientsText: string;
  stepsText: string;
  photos: string[];
  published: boolean;
}

function emptyRecipeDraft(): RecipeDraft {
  return {
    tempStorageId: slugifyCatalogId("draft", "rcp"),
    title: "",
    description: "",
    category: "lunch",
    dietaryText: "",
    tagsText: "",
    prepMinutes: "15",
    cookMinutes: "15",
    servings: "2",
    calories: "",
    proteinG: "",
    carbsG: "",
    fatG: "",
    fiberG: "",
    ingredients: [{ name: "", quantity: "", group: "General" }],
    stepsText: "",
    photos: [],
    published: true,
  };
}

function recipeToDraft(r: AdminRecipeDoc): RecipeDraft {
  return {
    existingId: r.id,
    existingCreatedBy: r.createdBy,
    existingCreatedAt: r.createdAt,
    tempStorageId: r.id,
    title: r.title,
    description: r.description,
    category: r.category,
    dietaryText: r.dietary.join(", "),
    tagsText: r.tags.join(", "),
    prepMinutes: String(r.prepMinutes || 0),
    cookMinutes: String(r.cookMinutes || 0),
    servings: String(r.servings || 1),
    calories: r.calories ? String(r.calories) : "",
    proteinG: r.proteinG ? String(r.proteinG) : "",
    carbsG: r.carbsG ? String(r.carbsG) : "",
    fatG: r.fatG ? String(r.fatG) : "",
    fiberG: r.fiberG ? String(r.fiberG) : "",
    ingredients:
      r.ingredients.length > 0
        ? r.ingredients.map((ing) => ({ ...ing }))
        : [{ name: "", quantity: "", group: "General" }],
    stepsText: r.steps.join("\n"),
    photos: [...r.photos],
    published: r.published,
  };
}

function emptyDailyMealDraft(): DailyMealDraft {
  return {
    tempStorageId: slugifyCatalogId("draft", "meal"),
    title: "",
    description: "",
    date: getTodayDateKey(),
    region: "African",
    mealType: "lunch",
    tagsText: "",
    prepMinutes: "15",
    cookMinutes: "15",
    servings: "1",
    calories: "",
    proteinG: "",
    carbsG: "",
    fatG: "",
    fiberG: "",
    ingredientsText: "",
    stepsText: "",
    photos: [],
    published: true,
  };
}

function mealToDraft(m: AdminDailyMealDoc): DailyMealDraft {
  return {
    existingId: m.id,
    existingCreatedBy: m.createdBy,
    existingCreatedAt: m.createdAt,
    tempStorageId: m.id,
    title: m.title,
    description: m.description,
    date: m.date || getTodayDateKey(),
    region: m.region,
    mealType: m.mealType,
    tagsText: m.tags.join(", "),
    prepMinutes: String(m.prepMinutes || 0),
    cookMinutes: String(m.cookMinutes || 0),
    servings: String(m.servings || 1),
    calories: m.calories ? String(m.calories) : "",
    proteinG: m.proteinG ? String(m.proteinG) : "",
    carbsG: m.carbsG ? String(m.carbsG) : "",
    fatG: m.fatG ? String(m.fatG) : "",
    fiberG: m.fiberG ? String(m.fiberG) : "",
    ingredientsText: m.ingredients.join("\n"),
    stepsText: m.steps.join("\n"),
    photos: [...m.photos],
    published: m.published,
  };
}

function splitCommaList(text: string): string[] {
  return text
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitLineList(text: string): string[] {
  return text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

interface PhotoSlotsEditorProps {
  kind: "recipes" | "daily-meals";
  itemId: string;
  photos: string[];
  onChange: (photos: string[]) => void;
  onError: (msg: string) => void;
}

const PhotoSlotsEditor: React.FC<PhotoSlotsEditorProps> = ({
  kind,
  itemId,
  photos,
  onChange,
  onError,
}) => {
  const [uploadingSlot, setUploadingSlot] = useState<number | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [urlInput, setUrlInput] = useState("");

  const handleFilePick = async (slotIndex: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadingSlot(slotIndex);
    setUploadProgress(5);
    try {
      const url = await uploadNutritionPhoto(kind, itemId, file, slotIndex, setUploadProgress);
      const next = [...photos];
      if (slotIndex < next.length) {
        next[slotIndex] = url;
      } else {
        next.push(url);
      }
      onChange(next.slice(0, MAX_NUTRITION_PHOTOS));
    } catch (err: any) {
      onError(
        err?.message ||
          "Photo upload failed. Make sure Storage rules are deployed and your file is an image under 10 MB."
      );
    } finally {
      setUploadingSlot(null);
      setUploadProgress(0);
    }
  };

  const handleAddUrl = () => {
    const clean = urlInput.trim();
    if (!clean) return;
    if (!/^https?:\/\//i.test(clean)) {
      onError("Photo URL must start with https:// or http://");
      return;
    }
    if (photos.length >= MAX_NUTRITION_PHOTOS) {
      onError(`Maximum ${MAX_NUTRITION_PHOTOS} photos allowed.`);
      return;
    }
    onChange([...photos, clean].slice(0, MAX_NUTRITION_PHOTOS));
    setUrlInput("");
  };

  const handleRemove = (index: number) => {
    onChange(photos.filter((_, i) => i !== index));
  };

  const slots = [0, 1, 2];

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-extrabold uppercase tracking-wider text-[var(--fg)] flex items-center gap-1.5">
          <ImageIcon className="w-3.5 h-3.5 text-[var(--primary)]" />
          Photos ({photos.length}/{MAX_NUTRITION_PHOTOS})
        </label>
        <span className="text-[11px] text-[var(--fg-muted)]">JPG, PNG, WebP · max 10 MB each</span>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        {slots.map((slotIndex) => {
          const src = photos[slotIndex];
          const isBusy = uploadingSlot === slotIndex;
          return (
            <div
              key={slotIndex}
              className="relative aspect-square rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface)] overflow-hidden flex flex-col items-center justify-center"
            >
              {src ? (
                <>
                  <img
                    src={src}
                    alt={`Photo ${slotIndex + 1}`}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-1 bg-[var(--bg)]/80 backdrop-blur-sm flex items-center justify-between gap-1">
                    <label className="flex-1 text-center text-[10px] font-bold text-[var(--fg)] py-1 rounded bg-[var(--surface-2)] cursor-pointer">
                      Replace
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingSlot !== null}
                        onChange={(e) => void handleFilePick(slotIndex, e)}
                      />
                    </label>
                    <button
                      type="button"
                      aria-label={`Remove photo ${slotIndex + 1}`}
                      onClick={() => handleRemove(slotIndex)}
                      className="p-1 rounded bg-[var(--danger)] text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </>
              ) : (
                <label className="w-full h-full flex flex-col items-center justify-center gap-1 p-2 text-center cursor-pointer">
                  {isBusy ? (
                    <>
                      <RefreshCw className="w-4 h-4 text-[var(--primary)] animate-spin" />
                      <span className="text-[10px] font-bold text-[var(--fg)]">
                        {uploadProgress}%
                      </span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4 text-[var(--fg-muted)]" />
                      <span className="text-[10px] font-bold text-[var(--fg-muted)]">
                        Photo {slotIndex + 1}
                      </span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingSlot !== null}
                    onChange={(e) => void handleFilePick(slotIndex, e)}
                  />
                </label>
              )}
              {isBusy && src && (
                <div className="absolute inset-0 bg-[var(--bg)]/75 flex flex-col items-center justify-center gap-1">
                  <RefreshCw className="w-4 h-4 text-[var(--primary)] animate-spin" />
                  <span className="text-[10px] font-bold text-[var(--fg)]">{uploadProgress}%</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {photos.length < MAX_NUTRITION_PHOTOS && (
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <div className="relative flex-1">
            <Link2 className="w-3.5 h-3.5 text-[var(--fg-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Or paste an image URL (https://...)"
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)]"
            />
          </div>
          <button
            type="button"
            onClick={handleAddUrl}
            className="h-9 px-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer shrink-0"
          >
            Add URL
          </button>
        </div>
      )}
    </div>
  );
};

export const AdminNutritionCatalogManager: React.FC = () => {
  const { user } = useApp();
  const [activeTab, setActiveTab] = useState<ManagerTab>("recipes");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [recipes, setRecipes] = useState<AdminRecipeDoc[]>([]);
  const [meals, setMeals] = useState<AdminDailyMealDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [recipeDraft, setRecipeDraft] = useState<RecipeDraft | null>(null);
  const [mealDraft, setMealDraft] = useState<DailyMealDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [rcps, dMeals] = await Promise.all([
        listAllAdminRecipes(),
        listAllAdminDailyMeals(),
      ]);
      setRecipes(rcps);
      setMeals(dMeals);
    } catch (err: any) {
      setLoadError(
        err?.message ||
          "Could not load Recipes & Daily Meals. Verify Firestore rules are deployed."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recipes.filter((r) => {
      if (statusFilter === "published" && !r.published) return false;
      if (statusFilter === "draft" && r.published) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.tags.some((t) => t.toLowerCase().includes(q)) ||
        r.dietary.some((d) => d.toLowerCase().includes(q))
      );
    });
  }, [recipes, statusFilter, searchQuery]);

  const filteredMeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return meals.filter((m) => {
      if (statusFilter === "published" && !m.published) return false;
      if (statusFilter === "draft" && m.published) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.mealType.toLowerCase().includes(q) ||
        m.region.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [meals, statusFilter, searchQuery]);

  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipeDraft || !user?.uid) {
      setFeedback({ type: "error", text: "Sign in as an admin to save recipes." });
      return;
    }
    const cleanTitle = recipeDraft.title.trim();
    if (cleanTitle.length < 2) {
      setFeedback({ type: "error", text: "Enter a recipe title (at least 2 characters)." });
      return;
    }
    const cleanIngredients = recipeDraft.ingredients
      .map((ing) => ({
        name: ing.name.trim(),
        quantity: ing.quantity.trim() || "as needed",
        group: ing.group.trim() || "General",
      }))
      .filter((ing) => ing.name.length > 0);
    if (cleanIngredients.length === 0) {
      setFeedback({ type: "error", text: "Add at least one ingredient." });
      return;
    }
    const steps = splitLineList(recipeDraft.stepsText);

    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveAdminRecipe(
        {
          title: cleanTitle,
          description: recipeDraft.description,
          category: recipeDraft.category,
          dietary: splitCommaList(recipeDraft.dietaryText),
          tags: splitCommaList(recipeDraft.tagsText),
          prepMinutes: Number(recipeDraft.prepMinutes) || 0,
          cookMinutes: Number(recipeDraft.cookMinutes) || 0,
          servings: Math.max(1, Number(recipeDraft.servings) || 1),
          calories: Number(recipeDraft.calories) || 0,
          proteinG: Number(recipeDraft.proteinG) || 0,
          carbsG: Number(recipeDraft.carbsG) || 0,
          fatG: Number(recipeDraft.fatG) || 0,
          fiberG: Number(recipeDraft.fiberG) || 0,
          ingredients: cleanIngredients,
          steps,
          photos: recipeDraft.photos.slice(0, MAX_NUTRITION_PHOTOS),
          published: recipeDraft.published,
        },
        {
          existingId: recipeDraft.existingId,
          existingCreatedBy: recipeDraft.existingCreatedBy,
          existingCreatedAt: recipeDraft.existingCreatedAt,
          uid: user.uid,
        }
      );
      setRecipes((prev) => {
        const idx = prev.findIndex((x) => x.id === saved.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = saved;
          return copy;
        }
        return [saved, ...prev];
      });
      setRecipeDraft(null);
      setFeedback({
        type: "success",
        text: `Recipe "${saved.title}" ${saved.published ? "published" : "saved as draft"}.`,
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Failed to save recipe. Check admin permissions and rules.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mealDraft || !user?.uid) {
      setFeedback({ type: "error", text: "Sign in as an admin to save daily meals." });
      return;
    }
    const cleanTitle = mealDraft.title.trim();
    if (cleanTitle.length < 2) {
      setFeedback({ type: "error", text: "Enter a meal title (at least 2 characters)." });
      return;
    }
    const cleanDate = mealDraft.date.trim();
    if (!DATE_KEY_PATTERN.test(cleanDate)) {
      setFeedback({ type: "error", text: "Choose a valid meal date." });
      return;
    }
    const ingredients = splitLineList(mealDraft.ingredientsText);
    if (ingredients.length === 0) {
      setFeedback({ type: "error", text: "Add at least one ingredient (one per line)." });
      return;
    }
    const steps = splitLineList(mealDraft.stepsText);

    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveAdminDailyMeal(
        {
          title: cleanTitle,
          description: mealDraft.description,
          date: cleanDate,
          region: mealDraft.region,
          mealType: mealDraft.mealType,
          tags: splitCommaList(mealDraft.tagsText),
          prepMinutes: Number(mealDraft.prepMinutes) || 0,
          cookMinutes: Number(mealDraft.cookMinutes) || 0,
          servings: Math.max(1, Number(mealDraft.servings) || 1),
          calories: Number(mealDraft.calories) || 0,
          proteinG: Number(mealDraft.proteinG) || 0,
          carbsG: Number(mealDraft.carbsG) || 0,
          fatG: Number(mealDraft.fatG) || 0,
          fiberG: Number(mealDraft.fiberG) || 0,
          ingredients,
          steps,
          photos: mealDraft.photos.slice(0, MAX_NUTRITION_PHOTOS),
          published: mealDraft.published,
        },
        {
          existingId: mealDraft.existingId,
          existingCreatedBy: mealDraft.existingCreatedBy,
          existingCreatedAt: mealDraft.existingCreatedAt,
          uid: user.uid,
        }
      );
      setMeals((prev) => {
        const idx = prev.findIndex((x) => x.id === saved.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = saved;
          return copy;
        }
        return [saved, ...prev];
      });
      setMealDraft(null);
      setFeedback({
        type: "success",
        text: `Daily meal "${saved.title}" ${saved.published ? "published" : "saved as draft"}.`,
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Failed to save daily meal. Check admin permissions and rules.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRecipePublish = async (r: AdminRecipeDoc) => {
    setBusyId(r.id);
    setFeedback(null);
    const next = !r.published;
    try {
      await toggleAdminRecipePublished(r.id, next);
      setRecipes((prev) => prev.map((x) => (x.id === r.id ? { ...x, published: next } : x)));
      setFeedback({
        type: "success",
        text: `"${r.title}" is now ${next ? "published to members" : "hidden (draft)"}.`,
      });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Could not update publish status." });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRecipeFeatured = async (r: AdminRecipeDoc) => {
    setBusyId(r.id);
    setFeedback(null);
    const next = !r.featured;
    try {
      await toggleAdminRecipeFeatured(r.id, next);
      setRecipes((prev) => prev.map((x) => (x.id === r.id ? { ...x, featured: next } : x)));
      setFeedback({
        type: "success",
        text: `"${r.title}" ${next ? "marked as featured" : "removed from featured"}.`,
      });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Could not update featured status." });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleMealPublish = async (m: AdminDailyMealDoc) => {
    setBusyId(m.id);
    setFeedback(null);
    const next = !m.published;
    try {
      await toggleAdminDailyMealPublished(m.id, next);
      setMeals((prev) => prev.map((x) => (x.id === m.id ? { ...x, published: next } : x)));
      setFeedback({
        type: "success",
        text: `"${m.title}" is now ${next ? "published to members" : "hidden (draft)"}.`,
      });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Could not update publish status." });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRecipe = async (r: AdminRecipeDoc) => {
    if (confirmDeleteId !== r.id) {
      setConfirmDeleteId(r.id);
      return;
    }
    setConfirmDeleteId(null);
    setBusyId(r.id);
    setFeedback(null);
    try {
      await deleteAdminRecipe(r.id);
      setRecipes((prev) => prev.filter((x) => x.id !== r.id));
      setFeedback({ type: "success", text: `Deleted recipe "${r.title}".` });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Could not delete recipe." });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteMeal = async (m: AdminDailyMealDoc) => {
    if (confirmDeleteId !== m.id) {
      setConfirmDeleteId(m.id);
      return;
    }
    setConfirmDeleteId(null);
    setBusyId(m.id);
    setFeedback(null);
    try {
      await deleteAdminDailyMeal(m.id);
      setMeals((prev) => prev.filter((x) => x.id !== m.id));
      setFeedback({ type: "success", text: `Deleted daily meal "${m.title}".` });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Could not delete daily meal." });
    } finally {
      setBusyId(null);
    }
  };

  const isEditing = recipeDraft !== null || mealDraft !== null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-3xl bg-[var(--surface)] border border-[var(--line)] p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
              <ChefHat className="w-5 h-5 text-[var(--primary)]" />
              Recipes &amp; Daily Meals Manager
            </h3>
            <p className="text-xs text-[var(--fg-muted)] mt-1 max-w-2xl">
              Add, edit, publish, or remove official recipes and daily meal ideas with up to{" "}
              <strong>3 photos</strong> each. Published items appear live inside Nutrition alongside existing built-ins.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              className="h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            {!isEditing && activeTab !== "mealdb" && (
              <button
                type="button"
                onClick={() => {
                  setFeedback(null);
                  setConfirmDeleteId(null);
                  if (activeTab === "recipes") {
                    setRecipeDraft(emptyRecipeDraft());
                  } else {
                    setMealDraft(emptyDailyMealDraft());
                  }
                }}
                className="h-10 px-3.5 rounded-xl bg-[var(--primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {activeTab === "recipes" ? "New Recipe" : "New Daily Meal"}
              </button>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3">
          <button
            type="button"
            onClick={() => {
              setActiveTab("recipes");
              setRecipeDraft(null);
              setMealDraft(null);
              setConfirmDeleteId(null);
            }}
            className={`h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 border cursor-pointer ${
              activeTab === "recipes"
                ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                : "bg-[var(--surface-2)] text-[var(--fg-muted)] border-[var(--line)]"
            }`}
          >
            <ChefHat className="w-3.5 h-3.5" />
            Recipes ({recipes.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("daily_meals");
              setRecipeDraft(null);
              setMealDraft(null);
              setConfirmDeleteId(null);
            }}
            className={`h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 border cursor-pointer ${
              activeTab === "daily_meals"
                ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                : "bg-[var(--surface-2)] text-[var(--fg-muted)] border-[var(--line)]"
            }`}
          >
            <Utensils className="w-3.5 h-3.5" />
            Daily Meals ({meals.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("mealdb");
              setRecipeDraft(null);
              setMealDraft(null);
              setConfirmDeleteId(null);
            }}
            className={`h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 border cursor-pointer ${
              activeTab === "mealdb"
                ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                : "bg-[var(--surface-2)] text-[var(--fg-muted)] border-[var(--line)]"
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            TheMealDB Import
          </button>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
              feedback.type === "success"
                ? "bg-[var(--surface-2)] border-[var(--success)] text-[var(--success)]"
                : "bg-[var(--surface-2)] border-[var(--danger)] text-[var(--danger)]"
            }`}
          >
            <span className="flex items-center gap-2">
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              {feedback.text}
            </span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1 cursor-pointer text-[var(--fg-muted)]"
              aria-label="Dismiss message"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {loadError && (
          <div className="p-3 rounded-xl border border-[var(--danger)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--danger)] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}
      </div>

      {/* RECIPE FORM */}
      {recipeDraft && (
        <form
          onSubmit={handleSaveRecipe}
          className="rounded-3xl bg-[var(--surface)] border border-[var(--line)] p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <h4 className="text-sm font-black uppercase tracking-wider text-[var(--fg)]">
              {recipeDraft.existingId ? "Edit Recipe" : "Create Recipe"}
            </h4>
            <button
              type="button"
              onClick={() => setRecipeDraft(null)}
              className="h-9 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-[var(--fg)]">Title *</label>
              <input
                value={recipeDraft.title}
                onChange={(e) => setRecipeDraft({ ...recipeDraft, title: e.target.value })}
                placeholder="e.g., High-Protein Suya Chicken Bowl"
                className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-[var(--fg)]">Description</label>
              <textarea
                rows={2}
                value={recipeDraft.description}
                onChange={(e) => setRecipeDraft({ ...recipeDraft, description: e.target.value })}
                placeholder="Short summary of flavor, goal, and prep style..."
                className="mt-1 w-full p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[var(--fg)]">Category</label>
              <select
                value={recipeDraft.category}
                onChange={(e) =>
                  setRecipeDraft({
                    ...recipeDraft,
                    category: e.target.value as RecipeCategory,
                  })
                }
                className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
              >
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snack">Snack</option>
                <option value="smoothie">Smoothie</option>
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-xs font-bold text-[var(--fg)]">Prep (m)</label>
                <input
                  type="number"
                  min="0"
                  value={recipeDraft.prepMinutes}
                  onChange={(e) => setRecipeDraft({ ...recipeDraft, prepMinutes: e.target.value })}
                  className="mt-1 w-full h-10 px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[var(--fg)]">Cook (m)</label>
                <input
                  type="number"
                  min="0"
                  value={recipeDraft.cookMinutes}
                  onChange={(e) => setRecipeDraft({ ...recipeDraft, cookMinutes: e.target.value })}
                  className="mt-1 w-full h-10 px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[var(--fg)]">Servings</label>
                <input
                  type="number"
                  min="1"
                  value={recipeDraft.servings}
                  onChange={(e) => setRecipeDraft({ ...recipeDraft, servings: e.target.value })}
                  className="mt-1 w-full h-10 px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
                />
              </div>
            </div>
          </div>

          {/* Macros */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-3.5 space-y-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--fg)]">
              Estimated Nutrition (Per Serving)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                { key: "calories" as const, label: "Calories (kcal)" },
                { key: "proteinG" as const, label: "Protein (g)" },
                { key: "carbsG" as const, label: "Carbs (g)" },
                { key: "fatG" as const, label: "Fat (g)" },
                { key: "fiberG" as const, label: "Fiber (g)" },
              ].map((field) => (
                <div key={field.key}>
                  <label className="text-[11px] font-semibold text-[var(--fg-muted)]">
                    {field.label}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={recipeDraft[field.key]}
                    onChange={(e) =>
                      setRecipeDraft({ ...recipeDraft, [field.key]: e.target.value })
                    }
                    className="mt-1 w-full h-9 px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-sm text-[var(--fg)] tabular-nums"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Photos (max 3) */}
          <PhotoSlotsEditor
            kind="recipes"
            itemId={recipeDraft.existingId || recipeDraft.tempStorageId}
            photos={recipeDraft.photos}
            onChange={(nextPhotos) => setRecipeDraft({ ...recipeDraft, photos: nextPhotos })}
            onError={(msg) => setFeedback({ type: "error", text: msg })}
          />

          {/* Structured Ingredients */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold uppercase tracking-wider text-[var(--fg)]">
                Ingredients *
              </label>
              <button
                type="button"
                onClick={() =>
                  setRecipeDraft({
                    ...recipeDraft,
                    ingredients: [
                      ...recipeDraft.ingredients,
                      { name: "", quantity: "", group: "General" },
                    ],
                  })
                }
                className="h-8 px-2.5 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Row
              </button>
            </div>
            <div className="space-y-2">
              {recipeDraft.ingredients.map((ing, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    value={ing.name}
                    onChange={(e) => {
                      const next = [...recipeDraft.ingredients];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setRecipeDraft({ ...recipeDraft, ingredients: next });
                    }}
                    placeholder="Ingredient name"
                    className="col-span-5 h-9 px-2.5 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--fg)]"
                  />
                  <input
                    value={ing.quantity}
                    onChange={(e) => {
                      const next = [...recipeDraft.ingredients];
                      next[idx] = { ...next[idx], quantity: e.target.value };
                      setRecipeDraft({ ...recipeDraft, ingredients: next });
                    }}
                    placeholder="Qty (e.g. 200 g)"
                    className="col-span-3 h-9 px-2.5 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--fg)]"
                  />
                  <input
                    value={ing.group}
                    onChange={(e) => {
                      const next = [...recipeDraft.ingredients];
                      next[idx] = { ...next[idx], group: e.target.value };
                      setRecipeDraft({ ...recipeDraft, ingredients: next });
                    }}
                    placeholder="Group"
                    className="col-span-3 h-9 px-2.5 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--fg)]"
                  />
                  <button
                    type="button"
                    aria-label="Remove ingredient"
                    onClick={() => {
                      const next = recipeDraft.ingredients.filter((_, i) => i !== idx);
                      setRecipeDraft({
                        ...recipeDraft,
                        ingredients:
                          next.length > 0 ? next : [{ name: "", quantity: "", group: "General" }],
                      });
                    }}
                    className="col-span-1 h-9 rounded-lg flex items-center justify-center text-[var(--danger)] hover:bg-[var(--surface-2)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Steps */}
          <div>
            <label className="text-xs font-bold text-[var(--fg)]">
              Instructions / Steps (one step per line)
            </label>
            <textarea
              rows={4}
              value={recipeDraft.stepsText}
              onChange={(e) => setRecipeDraft({ ...recipeDraft, stepsText: e.target.value })}
              placeholder={"Season chicken with spices.\nGrill 7–9 min each side.\nServe with fresh salad."}
              className="mt-1 w-full p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[var(--fg)]">
                Dietary labels (comma-separated)
              </label>
              <input
                value={recipeDraft.dietaryText}
                onChange={(e) => setRecipeDraft({ ...recipeDraft, dietaryText: e.target.value })}
                placeholder="High Protein, Gluten-Free"
                className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[var(--fg)]">Tags (comma-separated)</label>
              <input
                value={recipeDraft.tagsText}
                onChange={(e) => setRecipeDraft({ ...recipeDraft, tagsText: e.target.value })}
                placeholder="Meal Prep, Quick, African"
                className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[var(--line)]">
            <label className="inline-flex items-center gap-2 text-sm font-bold text-[var(--fg)] cursor-pointer">
              <input
                type="checkbox"
                checked={recipeDraft.published}
                onChange={(e) => setRecipeDraft({ ...recipeDraft, published: e.target.checked })}
                className="w-4 h-4 accent-[var(--primary)]"
              />
              Published (visible to members)
            </label>
            <button
              type="submit"
              disabled={saving}
              className="h-11 px-5 rounded-xl bg-[var(--primary)] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? "Saving..." : recipeDraft.existingId ? "Update Recipe" : "Save Recipe"}
            </button>
          </div>
        </form>
      )}

      {/* DAILY MEAL FORM */}
      {mealDraft && (
        <form
          onSubmit={handleSaveMeal}
          className="rounded-3xl bg-[var(--surface)] border border-[var(--line)] p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <h4 className="text-sm font-black uppercase tracking-wider text-[var(--fg)]">
              {mealDraft.existingId ? "Edit Daily Meal" : "Create Daily Meal"}
            </h4>
            <button
              type="button"
              onClick={() => setMealDraft(null)}
              className="h-9 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-[var(--fg)]">Title *</label>
              <input
                value={mealDraft.title}
                onChange={(e) => setMealDraft({ ...mealDraft, title: e.target.value })}
                placeholder="e.g., Grilled Tilapia & Brown Rice"
                className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-[var(--fg)]">Description</label>
              <textarea
                rows={2}
                value={mealDraft.description}
                onChange={(e) => setMealDraft({ ...mealDraft, description: e.target.value })}
                placeholder="Short summary shown on the Daily Meals card..."
                className="mt-1 w-full p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
              />
            </div>

            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="text-xs font-bold text-[var(--fg)]">Meal Date *</label>
                <input
                  type="date"
                  required
                  value={mealDraft.date}
                  onChange={(e) => setMealDraft({ ...mealDraft, date: e.target.value })}
                  className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[var(--fg)]">Meal Type</label>
                <select
                  value={mealDraft.mealType}
                  onChange={(e) =>
                    setMealDraft({ ...mealDraft, mealType: e.target.value as DailyMealType })
                  }
                  className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
                >
                  <option value="breakfast">Breakfast</option>
                  <option value="lunch">Lunch</option>
                  <option value="dinner">Dinner</option>
                  <option value="snack">Snack</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-[var(--fg)]">Region</label>
                <select
                  value={mealDraft.region}
                  onChange={(e) =>
                    setMealDraft({ ...mealDraft, region: e.target.value as DailyMealRegion })
                  }
                  className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
                >
                  <option value="African">African</option>
                  <option value="International">International</option>
                </select>
              </div>
            </div>

            <div className="sm:col-span-2 grid grid-cols-3 gap-2">
              <div>
                <label className="text-xs font-bold text-[var(--fg)]">Prep (m)</label>
                <input
                  type="number"
                  min="0"
                  value={mealDraft.prepMinutes}
                  onChange={(e) => setMealDraft({ ...mealDraft, prepMinutes: e.target.value })}
                  className="mt-1 w-full h-10 px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[var(--fg)]">Cook (m)</label>
                <input
                  type="number"
                  min="0"
                  value={mealDraft.cookMinutes}
                  onChange={(e) => setMealDraft({ ...mealDraft, cookMinutes: e.target.value })}
                  className="mt-1 w-full h-10 px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[var(--fg)]">Servings</label>
                <input
                  type="number"
                  min="1"
                  value={mealDraft.servings}
                  onChange={(e) => setMealDraft({ ...mealDraft, servings: e.target.value })}
                  className="mt-1 w-full h-10 px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
                />
              </div>
            </div>
          </div>

          {/* Macros */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-3.5 space-y-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--fg)]">
              Estimated Nutrition (Per Serving)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                { key: "calories" as const, label: "Calories (kcal)" },
                { key: "proteinG" as const, label: "Protein (g)" },
                { key: "carbsG" as const, label: "Carbs (g)" },
                { key: "fatG" as const, label: "Fat (g)" },
                { key: "fiberG" as const, label: "Fiber (g)" },
              ].map((field) => (
                <div key={field.key}>
                  <label className="text-[11px] font-semibold text-[var(--fg-muted)]">
                    {field.label}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={mealDraft[field.key]}
                    onChange={(e) => setMealDraft({ ...mealDraft, [field.key]: e.target.value })}
                    className="mt-1 w-full h-9 px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-sm text-[var(--fg)] tabular-nums"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Photos (max 3) */}
          <PhotoSlotsEditor
            kind="daily-meals"
            itemId={mealDraft.existingId || mealDraft.tempStorageId}
            photos={mealDraft.photos}
            onChange={(nextPhotos) => setMealDraft({ ...mealDraft, photos: nextPhotos })}
            onError={(msg) => setFeedback({ type: "error", text: msg })}
          />

          <div>
            <label className="text-xs font-bold text-[var(--fg)]">
              Ingredients * (one per line)
            </label>
            <textarea
              rows={3}
              value={mealDraft.ingredientsText}
              onChange={(e) => setMealDraft({ ...mealDraft, ingredientsText: e.target.value })}
              placeholder={"200g tilapia fillet\n1 cup cooked brown rice\nSteamed spinach"}
              className="mt-1 w-full p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[var(--fg)]">
              Prep Steps (optional, one per line)
            </label>
            <textarea
              rows={3}
              value={mealDraft.stepsText}
              onChange={(e) => setMealDraft({ ...mealDraft, stepsText: e.target.value })}
              placeholder={"Grill fish with herbs.\nServe alongside rice and greens."}
              className="mt-1 w-full p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[var(--fg)]">Tags (comma-separated)</label>
            <input
              value={mealDraft.tagsText}
              onChange={(e) => setMealDraft({ ...mealDraft, tagsText: e.target.value })}
              placeholder="High Protein, Lean, Whole Food"
              className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[var(--line)]">
            <label className="inline-flex items-center gap-2 text-sm font-bold text-[var(--fg)] cursor-pointer">
              <input
                type="checkbox"
                checked={mealDraft.published}
                onChange={(e) => setMealDraft({ ...mealDraft, published: e.target.checked })}
                className="w-4 h-4 accent-[var(--primary)]"
              />
              Published (visible to members)
            </label>
            <button
              type="submit"
              disabled={saving}
              className="h-11 px-5 rounded-xl bg-[var(--primary)] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? "Saving..." : mealDraft.existingId ? "Update Meal" : "Save Meal"}
            </button>
          </div>
        </form>
      )}

      {/* THEMEALDB IMPORT PANEL */}
      {!isEditing && activeTab === "mealdb" && user?.uid && (
        <AdminMealDbImportPanel
          adminUid={user.uid}
          existingRecipes={recipes}
          onImported={(saved) => {
            setRecipes((prev) => [saved, ...prev.filter((x) => x.id !== saved.id)]);
          }}
        />
      )}

      {/* LIST VIEW */}
      {!isEditing && activeTab !== "mealdb" && (
        <div className="rounded-3xl bg-[var(--surface)] border border-[var(--line)] p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--fg-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${activeTab === "recipes" ? "recipes" : "daily meals"}...`}
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
              />
            </div>
            <div className="flex items-center gap-1.5">
              {(["all", "published", "draft"] as StatusFilter[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`h-10 px-3 rounded-xl text-xs font-bold capitalize border cursor-pointer ${
                    statusFilter === st
                      ? "bg-[var(--fg)] text-[var(--bg)] border-[var(--fg)]"
                      : "bg-[var(--surface-2)] text-[var(--fg-muted)] border-[var(--line)]"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-[var(--fg-muted)] flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-[var(--primary)]" />
              Loading {activeTab === "recipes" ? "recipes" : "daily meals"}...
            </div>
          ) : activeTab === "recipes" ? (
            filteredRecipes.length === 0 ? (
              <div className="py-10 text-center rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface-2)] px-4 space-y-2">
                <ChefHat className="w-7 h-7 text-[var(--fg-muted)] mx-auto" />
                <p className="text-sm font-bold text-[var(--fg)]">No admin recipes yet</p>
                <p className="text-xs text-[var(--fg-muted)] max-w-sm mx-auto">
                  Built-in recipes remain visible to members. Tap <strong>New Recipe</strong> to publish your own recipes with up to 3 photos.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredRecipes.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-3.5 flex flex-col sm:flex-row sm:items-center gap-3"
                  >
                    <div className="w-16 h-16 rounded-xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden shrink-0 flex items-center justify-center">
                      {r.photos[0] ? (
                        <img src={r.photos[0]} alt={r.title} className="w-full h-full object-cover" />
                      ) : (
                        <ChefHat className="w-6 h-6 text-[var(--fg-muted)]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--fg-muted)]">
                        <span className="capitalize font-bold">{r.category}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="w-3 h-3" /> {r.prepMinutes + r.cookMinutes}m
                        </span>
                        <span>·</span>
                        <span>{r.photos.length}/3 photos</span>
                        <span>·</span>
                        <span
                          className={`font-bold ${
                            r.published ? "text-[var(--success)]" : "text-[var(--fg-subtle)]"
                          }`}
                        >
                          {r.published ? "Published" : "Draft"}
                        </span>
                        {(r.source === "themealdb" || r.source === "spoonacular") && (
                          <>
                            <span>·</span>
                            <span className="font-bold text-[#E10600]">
                              {r.source === "spoonacular" ? "Spoonacular (Read-only)" : "TheMealDB (Read-only)"}
                            </span>
                          </>
                        )}
                      </div>
                      <h5 className="text-sm font-bold text-[var(--fg)] truncate">{r.title}</h5>
                      <p className="text-xs text-[var(--fg-muted)] tabular-nums">
                        {r.calories > 0 || r.proteinG > 0
                          ? `${r.calories} kcal · P ${r.proteinG}g · C ${r.carbsG}g · F ${r.fatG}g${r.fiberG > 0 ? ` · Fiber ${r.fiberG}g` : ""}`
                          : r.source === "themealdb" || r.source === "spoonacular"
                            ? "External recipe — read-only"
                            : "Nutrition not set (edit to add verified macros)"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void handleToggleRecipeFeatured(r)}
                        title={r.featured ? "Remove featured" : "Feature recipe"}
                        aria-label={r.featured ? `Unfeature ${r.title}` : `Feature ${r.title}`}
                        className={`h-9 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                          r.featured
                            ? "bg-amber-500/15 border-amber-500/50 text-amber-500"
                            : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg-muted)]"
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${r.featured ? "fill-amber-500" : ""}`} />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void handleToggleRecipePublish(r)}
                        title={r.published ? "Unpublish" : "Publish"}
                        className="h-9 px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {r.published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span className="hidden sm:inline">{r.published ? "Hide" : "Publish"}</span>
                      </button>
                      {r.source !== "themealdb" && r.source !== "spoonacular" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            setRecipeDraft(recipeToDraft(r));
                          }}
                          aria-label={`Edit ${r.title}`}
                          className="h-9 px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span
                          className="h-9 px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[11px] font-semibold text-[var(--fg-muted)] inline-flex items-center"
                          title="External API recipes cannot be edited"
                        >
                          Read-only
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void handleDeleteRecipe(r)}
                        className={`h-9 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                          confirmDeleteId === r.id
                            ? "bg-[var(--danger)] text-white"
                            : "bg-[var(--surface)] border border-[var(--line)] text-[var(--danger)]"
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {confirmDeleteId === r.id && <span>Confirm</span>}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : filteredMeals.length === 0 ? (
            <div className="py-10 text-center rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface-2)] px-4 space-y-2">
              <Utensils className="w-7 h-7 text-[var(--fg-muted)] mx-auto" />
              <p className="text-sm font-bold text-[var(--fg)]">No admin daily meals yet</p>
              <p className="text-xs text-[var(--fg-muted)] max-w-sm mx-auto">
                Daily Spoonacular meals appear automatically. Tap <strong>New Daily Meal</strong> to publish your own custom Alex Fitness meals with up to 3 photos.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredMeals.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-3.5 flex flex-col sm:flex-row sm:items-center gap-3"
                >
                  <div className="w-16 h-16 rounded-xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden shrink-0 flex items-center justify-center">
                    {m.photos[0] ? (
                      <img src={m.photos[0]} alt={m.title} className="w-full h-full object-cover" />
                    ) : (
                      <Utensils className="w-6 h-6 text-[var(--fg-muted)]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--fg-muted)]">
                      {m.date && (
                        <>
                          <span className="inline-flex items-center gap-1 font-bold text-[var(--primary)]">
                            <Calendar className="w-3 h-3" /> {formatCatalogDateLabel(m.date)}
                          </span>
                          <span>·</span>
                        </>
                      )}
                      <span className="font-bold">{m.region}</span>
                      <span>·</span>
                      <span className="capitalize font-bold">{m.mealType}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="w-3 h-3" /> {m.prepMinutes + m.cookMinutes}m
                      </span>
                      <span>·</span>
                      <span>{m.photos.length}/3 photos</span>
                      <span>·</span>
                      <span
                        className={`font-bold ${
                          m.published ? "text-[var(--success)]" : "text-[var(--fg-subtle)]"
                        }`}
                      >
                        {m.published ? "Published" : "Draft"}
                      </span>
                      {(m.source === "themealdb" || m.source === "spoonacular") && (
                        <>
                          <span>·</span>
                          <span className="font-bold text-[#E10600]">
                            {m.source === "spoonacular" ? "Spoonacular (Read-only)" : "TheMealDB (Read-only)"}
                          </span>
                        </>
                      )}
                    </div>
                    <h5 className="text-sm font-bold text-[var(--fg)] truncate">{m.title}</h5>
                    <p className="text-xs text-[var(--fg-muted)] tabular-nums">
                      {m.calories} kcal · P {m.proteinG}g · C {m.carbsG}g · F {m.fatG}g
                      {m.fiberG > 0 ? ` · Fiber ${m.fiberG}g` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() => void handleToggleMealPublish(m)}
                      title={m.published ? "Unpublish" : "Publish"}
                      className="h-9 px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1 cursor-pointer"
                    >
                      {m.published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span className="hidden sm:inline">{m.published ? "Hide" : "Publish"}</span>
                    </button>
                    {m.source !== "themealdb" && m.source !== "spoonacular" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setMealDraft(mealToDraft(m));
                        }}
                        aria-label={`Edit ${m.title}`}
                        className="h-9 px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <span
                        className="h-9 px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[11px] font-semibold text-[var(--fg-muted)] inline-flex items-center"
                        title="External API meals cannot be edited"
                      >
                        Read-only
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() => void handleDeleteMeal(m)}
                      className={`h-9 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                        confirmDeleteId === m.id
                          ? "bg-[var(--danger)] text-white"
                          : "bg-[var(--surface)] border border-[var(--line)] text-[var(--danger)]"
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {confirmDeleteId === m.id && <span>Confirm</span>}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AdminNutritionCatalogManager;
