import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Bookmark,
  CheckSquare,
  Clock,
  ExternalLink,
  Heart,
  Loader2,
  Plus,
  History,
  Search,
  ShoppingCart,
  Shuffle,
  Square,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { BUILTIN_RECIPES, type RecipeItem } from "../../data/recipes";
import {
  createCustomRecipe,
  deleteCustomRecipe,
  listCustomRecipes,
} from "../../services/customRecipesService";
import { listPublishedRecipes } from "../../services/nutritionCatalogService";
import {
  loadRecipePreferences,
  saveRecipePreferences,
} from "../../services/recipePreferencesService";
import {
  filterMealDb,
  getMealDbAreas,
  getMealDbCategories,
  getMealDbStatus,
  lookupMealDbById,
  MealDbServiceError,
  searchMealDb,
  getRandomMealDbRecipe,
  type MealDbCategoryDTO,
} from "../../services/mealDbService";
import {
  DraggableBottomSheet,
  EmptyStateCard,
  InlineToast,
  InlineValidationText,
  SwipeableRow,
  triggerRecordHaptic,
} from "../ui/InteractivePrimitives";
import { FoodPhotoThumb } from "../../utils/foodPhotos";

interface RecipesPanelProps {
  userId?: string;
}

function isSafeHttpUrl(url?: string): url is string {
  return typeof url === "string" && /^https?:\/\//i.test(url.trim());
}

export default function RecipesPanel({ userId }: RecipesPanelProps) {
  const [customRecipes, setCustomRecipes] = useState<RecipeItem[]>([]);
  const [adminRecipes, setAdminRecipes] = useState<RecipeItem[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Firestore Preferences & Collections
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [recentRecipes, setRecentRecipes] = useState<RecipeItem[]>([]);
  const [activeTab, setActiveTab] = useState<"all" | "favorites" | "saved" | "recent">("all");

  // TheMealDB discovery state
  const [mealDbConfigured, setMealDbConfigured] = useState<boolean | null>(null);
  const [mealDbCategories, setMealDbCategories] = useState<MealDbCategoryDTO[]>([]);
  const [mealDbAreas, setMealDbAreas] = useState<string[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [selectedMealCategory, setSelectedMealCategory] = useState("");
  const [selectedArea, setSelectedArea] = useState("");
  const [selectedIngredient, setSelectedIngredient] = useState("");
  const [mealDbResults, setMealDbResults] = useState<RecipeItem[]>([]);
  const [mealDbLoading, setMealDbLoading] = useState(false);
  const [mealDbError, setMealDbError] = useState<string | null>(null);
  const [mealDbMessage, setMealDbMessage] = useState<string | null>(null);
  const [hydratedMealDb, setHydratedMealDb] = useState<Record<string, RecipeItem>>({});
  const [hydratingId, setHydratingId] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [surpriseLoading, setSurpriseLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const [selectedRecipe, setSelectedRecipe] = useState<RecipeItem | null>(null);
  const [shoppingIds, setShoppingIds] = useState<string[]>([]);
  const [checkedIngredients, setCheckedIngredients] = useState<Record<string, boolean>>({});
  const [showShopping, setShowShopping] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingUndo, setPendingUndo] = useState<RecipeItem | null>(null);

  // Form state for custom recipe
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<RecipeItem["category"]>("lunch");
  const [prepMinutes, setPrepMinutes] = useState("20");
  const [ingredientsText, setIngredientsText] = useState("");
  const [stepsText, setStepsText] = useState("");
  const [calories, setCalories] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Load official coach recipes & user recipe preferences (favorites, saved, recent) from Firestore
  useEffect(() => {
    let active = true;
    listPublishedRecipes()
      .then((items) => {
        if (active) {
          setAdminRecipes(items);
          setCatalogError(null);
        }
      })
      .catch(() => {
        if (active) {
          setCatalogError("Live coach recipes could not be loaded right now. Showing built-in recipes.");
        }
      });

    if (userId) {
      loadRecipePreferences(userId).then((prefs) => {
        if (active) {
          setFavoriteIds(prefs.favoriteIds || []);
          setSavedIds(prefs.savedIds || []);
          setRecentRecipes(prefs.recentRecipes || []);
        }
      });
    }

    return () => {
      active = false;
    };
  }, [userId]);

  // Load user's saved custom recipes
  useEffect(() => {
    if (!userId) return;
    let active = true;
    listCustomRecipes(userId).then((items) => {
      if (active) setCustomRecipes(items);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  // Check whether TheMealDB server proxy is configured & load category/cuisine lists
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    getMealDbStatus(controller.signal)
      .then(async ({ configured }) => {
        if (!active) return;
        setMealDbConfigured(configured);
        if (!configured) return;
        const [catsRes, areasRes] = await Promise.allSettled([
          getMealDbCategories(controller.signal),
          getMealDbAreas(controller.signal),
        ]);
        if (!active) return;
        if (catsRes.status === "fulfilled") setMealDbCategories(catsRes.value);
        if (areasRes.status === "fulfilled") setMealDbAreas(areasRes.value);
      })
      .catch(() => {
        if (active) setMealDbConfigured(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  // Debounce search text into activeQuery
  useEffect(() => {
    const trimmed = searchInput.trim();
    const timer = window.setTimeout(() => {
      setActiveQuery(trimmed);
      if (trimmed) {
        setSelectedMealCategory("");
        setSelectedArea("");
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Execute TheMealDB search / category / area requests
  useEffect(() => {
    if (!mealDbConfigured) return;

    const hasQuery = activeQuery.length > 0;
    const hasCat = selectedMealCategory.length > 0;
    const hasArea = selectedArea.length > 0;

    if (!hasQuery && !hasCat && !hasArea) {
      if (abortRef.current) abortRef.current.abort();
      setMealDbResults([]);
      setMealDbError(null);
      setMealDbMessage(null);
      setMealDbLoading(false);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setMealDbLoading(true);
    setMealDbError(null);
    setMealDbMessage(null);

    const request = hasQuery
      ? searchMealDb(activeQuery, controller.signal)
      : hasCat
      ? filterMealDb({ category: selectedMealCategory }, controller.signal)
      : filterMealDb({ area: selectedArea }, controller.signal);

    request
      .then((res) => {
        if (controller.signal.aborted) return;
        setMealDbResults(res.recipes);
        setMealDbMessage(res.message || null);
        // Cache full recipes returned by search.php immediately
        const fullEntries: Record<string, RecipeItem> = {};
        res.recipes.forEach((r) => {
          if (!r.isSummaryOnly) fullEntries[r.id] = r;
        });
        if (Object.keys(fullEntries).length > 0) {
          setHydratedMealDb((prev) => ({ ...prev, ...fullEntries }));
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof MealDbServiceError) {
          if (!err.configured) setMealDbConfigured(false);
          setMealDbError(err.message);
        } else {
          setMealDbError("Online recipes could not be reached right now. Local recipes remain available.");
        }
        setMealDbResults([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setMealDbLoading(false);
      });

    return () => controller.abort();
  }, [mealDbConfigured, activeQuery, selectedMealCategory, selectedArea]);

  const localRecipes = useMemo(
    () => [...customRecipes, ...adminRecipes, ...BUILTIN_RECIPES],
    [customRecipes, adminRecipes]
  );

  const filteredLocalRecipes = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    const cat = selectedMealCategory.trim().toLowerCase();
    const area = selectedArea.trim().toLowerCase();

    return localRecipes.filter((recipe) => {
      if (q) {
        const haystack = [
          recipe.title,
          recipe.description || "",
          recipe.category,
          recipe.area || "",
          ...recipe.dietary,
          ...recipe.tags,
          ...recipe.ingredients.map((i) => i.name),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (cat) {
        const catMatch =
          recipe.category.toLowerCase() === cat ||
          recipe.dietary.some((d) => d.toLowerCase() === cat) ||
          recipe.tags.some((t) => t.toLowerCase().includes(cat)) ||
          recipe.title.toLowerCase().includes(cat);
        if (!catMatch) return false;
      }
      if (area) {
        const areaMatch =
          (recipe.area || "").toLowerCase() === area ||
          recipe.tags.some((t) => t.toLowerCase() === area) ||
          recipe.dietary.some((d) => d.toLowerCase() === area);
        if (!areaMatch) return false;
      }
      return true;
    });
  }, [localRecipes, searchInput, selectedMealCategory, selectedArea]);

  // Merge local + TheMealDB results with deduplication
  const displayedRecipes = useMemo(() => {
    const seen = new Set<string>();
    const merged: RecipeItem[] = [];
    for (const r of filteredLocalRecipes) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        merged.push(r);
      }
    }
    for (const r of mealDbResults) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        merged.push(hydratedMealDb[r.id] || r);
      }
    }
    return merged;
  }, [filteredLocalRecipes, mealDbResults, hydratedMealDb]);

  const tabFilteredRecipes = useMemo(() => {
    let list = displayedRecipes;
    if (activeTab === "favorites") {
      list = displayedRecipes.filter((r) => favoriteIds.includes(r.id));
    } else if (activeTab === "saved") {
      list = displayedRecipes.filter((r) => savedIds.includes(r.id));
    } else if (activeTab === "recent") {
      list = recentRecipes;
    }

    if (selectedIngredient.trim()) {
      const ingLower = selectedIngredient.trim().toLowerCase();
      list = list.filter((r) =>
        r.ingredients.some((i) => i.name.toLowerCase().includes(ingLower))
      );
    }

    // Always sort local (Nigerian/African) recipes first unless explicit non-African search or area filter
    if (!searchInput.trim() && (!selectedArea || selectedArea.toLowerCase() === "african" || selectedArea.toLowerCase() === "nigerian")) {
      const isAfrican = (r: RecipeItem) => {
        const text = `${r.title} ${r.area || ""} ${(r.tags || []).join(" ")} ${(r.dietary || []).join(" ")} ${r.description || ""}`.toLowerCase();
        return (
          text.includes("nigeria") ||
          text.includes("african") ||
          text.includes("suya") ||
          text.includes("jollof") ||
          text.includes("moi moi") ||
          text.includes("pepper soup") ||
          text.includes("plantain") ||
          text.includes("egusi")
        );
      };
      list = [...list].sort((a, b) => (isAfrican(b) ? 1 : 0) - (isAfrican(a) ? 1 : 0));
    }

    return list;
  }, [displayedRecipes, activeTab, favoriteIds, savedIds, recentRecipes, selectedIngredient, searchInput, selectedArea]);

  const [visibleCount, setVisibleCount] = useState(16);

  useEffect(() => {
    setVisibleCount(16);
  }, [activeTab, activeQuery, selectedMealCategory, selectedArea, selectedIngredient]);

  const visibleRecipes = useMemo(
    () => tabFilteredRecipes.slice(0, visibleCount),
    [tabFilteredRecipes, visibleCount]
  );

  const toggleFavorite = (recipe: RecipeItem) => {
    const next = favoriteIds.includes(recipe.id)
      ? favoriteIds.filter((id) => id !== recipe.id)
      : [...favoriteIds, recipe.id];
    setFavoriteIds(next);
    triggerRecordHaptic(10);
    if (userId) {
      void saveRecipePreferences(userId, { favoriteIds: next });
    }
    setToast(next.includes(recipe.id) ? "Added to Favorites" : "Removed from Favorites");
  };

  const toggleBookmark = (recipe: RecipeItem) => {
    const next = savedIds.includes(recipe.id)
      ? savedIds.filter((id) => id !== recipe.id)
      : [...savedIds, recipe.id];
    setSavedIds(next);
    triggerRecordHaptic(10);
    if (userId) {
      void saveRecipePreferences(userId, { savedIds: next });
    }
    setToast(next.includes(recipe.id) ? "Saved recipe bookmarked" : "Removed bookmark");
  };

  // All known recipes (including cached TheMealDB items) so Shopping List persists across searches
  const recipeLookupMap = useMemo(() => {
    const map = new Map<string, RecipeItem>();
    localRecipes.forEach((r) => map.set(r.id, r));
    mealDbResults.forEach((r) => map.set(r.id, hydratedMealDb[r.id] || r));
    Object.values(hydratedMealDb).forEach((r) => map.set(r.id, r));
    return map;
  }, [localRecipes, mealDbResults, hydratedMealDb]);

  const shoppingList = useMemo(() => {
    const rows: Array<{ key: string; name: string; quantity: string; group: string; recipe: string }> = [];
    shoppingIds.forEach((id) => {
      const r = recipeLookupMap.get(id);
      if (!r) return;
      r.ingredients.forEach((ing, idx) => {
        rows.push({
          key: `${r.id}_${idx}`,
          name: ing.name,
          quantity: ing.quantity,
          group: ing.group || "Other",
          recipe: r.title,
        });
      });
    });
    return rows;
  }, [recipeLookupMap, shoppingIds]);

  const ensureFullRecipe = async (recipe: RecipeItem): Promise<RecipeItem> => {
    if (hydratedMealDb[recipe.id] && !hydratedMealDb[recipe.id].isSummaryOnly) {
      return hydratedMealDb[recipe.id];
    }
    if (!recipe.isSummaryOnly || !recipe.externalId) {
      return recipe;
    }
    setHydratingId(recipe.id);
    try {
      const full = await lookupMealDbById(recipe.externalId);
      if (full) {
        setHydratedMealDb((prev) => ({ ...prev, [full.id]: full }));
        return full;
      }
      return recipe;
    } finally {
      setHydratingId(null);
    }
  };

  const handleViewRecipe = async (recipe: RecipeItem) => {
    setDetailError(null);
    const cached = hydratedMealDb[recipe.id] || recipe;
    setSelectedRecipe(cached);

    const nextRecent = [cached, ...recentRecipes.filter((r) => r.id !== cached.id)].slice(0, 20);
    setRecentRecipes(nextRecent);
    if (userId) {
      void saveRecipePreferences(userId, { recentRecipes: nextRecent });
    }

    if (cached.isSummaryOnly && cached.externalId) {
      try {
        const full = await ensureFullRecipe(cached);
        setSelectedRecipe((current) => (current?.id === full.id ? full : current));
        if (full.isSummaryOnly) {
          setDetailError("Full ingredients and steps could not be loaded for this recipe right now.");
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : "Could not load full recipe details right now.";
        setDetailError(msg);
      }
    }
  };

  const toggleInShopping = async (recipe: RecipeItem) => {
    if (shoppingIds.includes(recipe.id)) {
      setShoppingIds((prev) => prev.filter((x) => x !== recipe.id));
      triggerRecordHaptic(12);
      return;
    }
    const cached = hydratedMealDb[recipe.id] || recipe;
    if (cached.isSummaryOnly && cached.externalId) {
      try {
        const full = await ensureFullRecipe(cached);
        if (full.ingredients.length === 0) {
          setToast("Could not load ingredients for this recipe right now.");
          return;
        }
        setShoppingIds((prev) => (prev.includes(full.id) ? prev : [...prev, full.id]));
        triggerRecordHaptic(12);
        setToast(`Added ${full.ingredients.length} ingredients to list`);
      } catch {
        setToast("Could not load ingredients right now. Please try again.");
      }
      return;
    }
    setShoppingIds((prev) => [...prev, cached.id]);
    triggerRecordHaptic(12);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    if (trimmed) {
      setSelectedMealCategory("");
      setSelectedArea("");
    }
    setActiveQuery(trimmed);
  };

  const handleCategoryChange = (value: string) => {
    setSelectedMealCategory(value);
    if (value) {
      setSelectedArea("");
      setSearchInput("");
      setActiveQuery("");
    }
  };

  const handleAreaChange = (value: string) => {
    setSelectedArea(value);
    if (value) {
      setSelectedMealCategory("");
      setSearchInput("");
      setActiveQuery("");
    }
  };

  const clearFilters = () => {
    setSearchInput("");
    setActiveQuery("");
    setSelectedMealCategory("");
    setSelectedArea("");
    setMealDbError(null);
    setMealDbMessage(null);
  };

  const handleSurpriseMe = async () => {
    if (!mealDbConfigured || surpriseLoading) return;
    setSurpriseLoading(true);
    setMealDbError(null);
    setDetailError(null);
    try {
      const meal = await getRandomMealDbRecipe();
      if (!meal) {
        setToast("No random recipe returned right now.");
        return;
      }
      setHydratedMealDb((prev) => ({ ...prev, [meal.id]: meal }));
      setSelectedRecipe(meal);
      triggerRecordHaptic([12, 16]);
    } catch (err: unknown) {
      const msg =
        err instanceof MealDbServiceError
          ? err.message
          : "Could not load a random recipe right now.";
      setMealDbError(msg);
      setToast(msg);
    } finally {
      setSurpriseLoading(false);
    }
  };

  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) {
      setFormError("Please sign in to save custom recipes.");
      return;
    }
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      setFormError("Enter a recipe title (at least 2 characters).");
      return;
    }
    const ingLines = ingredientsText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (ingLines.length === 0) {
      setFormError("Add at least one ingredient (one per line).");
      return;
    }
    const stepLines = stepsText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    setFormError(null);
    setSaving(true);
    try {
      const created = await createCustomRecipe(userId, {
        title: cleanTitle,
        category,
        dietary: ["Custom"],
        prepMinutes: Math.max(1, Number(prepMinutes) || 15),
        servings: 1,
        tags: ["My Recipe"],
        ingredients: ingLines.map((line) => ({ name: line, quantity: "as needed", group: "Custom" })),
        steps: stepLines.length ? stepLines : ["Prepare ingredients and cook to preference."],
        estimatedCaloriesPerServing: Math.max(0, Number(calories) || 0),
        estimatedProteinG: 0,
        estimatedCarbsG: 0,
        estimatedFatG: 0,
      });
      setCustomRecipes((prev) => [created, ...prev]);
      setTitle("");
      setIngredientsText("");
      setStepsText("");
      setCalories("");
      setShowCreate(false);
      triggerRecordHaptic([16, 20, 16]);
      setToast("Custom recipe saved");
    } catch {
      setFormError("Could not save recipe right now. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCustom = async (recipe: RecipeItem) => {
    setCustomRecipes((prev) => prev.filter((r) => r.id !== recipe.id));
    setPendingUndo(recipe);
    setToast(`Removed "${recipe.title}"`);
    try {
      await deleteCustomRecipe(recipe.id);
    } catch {
      setCustomRecipes((prev) => [recipe, ...prev]);
      setToast("Could not delete recipe");
    }
  };

  const hasActiveFilters = Boolean(searchInput.trim() || selectedMealCategory || selectedArea);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-black uppercase tracking-tight text-[var(--fg)]">
            Find Recipes
          </h2>
          <p className="text-xs text-[var(--fg-muted)]">
            Search your saved, coach, and online recipes. Nutrition is shown only when available.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowShopping(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>List ({shoppingIds.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-bold cursor-pointer active:scale-95"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Recipe</span>
          </button>
        </div>
      </div>

      {/* Unified Search & Online Discovery Controls */}
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-3 space-y-2.5">
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[var(--fg-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search recipes by name (e.g., chicken, oats, pasta)"
              aria-label="Search recipes"
              className="w-full h-10 pl-9 pr-8 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:outline-none focus:border-[var(--primary)]"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchInput("");
                  setActiveQuery("");
                }}
                className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--fg-muted)] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="h-10 px-3 rounded-xl bg-[var(--primary)] text-white text-xs font-bold shrink-0 cursor-pointer active:scale-95"
          >
            Search
          </button>
        </form>

        {mealDbConfigured && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedMealCategory}
              onChange={(e) => handleCategoryChange(e.target.value)}
              aria-label="Filter by category"
              className="flex-1 min-w-[125px] h-9 px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-semibold text-[var(--fg)]"
            >
              <option value="">All categories</option>
              {mealDbCategories.map((c) => (
                <option key={c.idCategory} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={selectedArea}
              onChange={(e) => handleAreaChange(e.target.value)}
              aria-label="Filter by cuisine"
              className="flex-1 min-w-[125px] h-9 px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-semibold text-[var(--fg)]"
            >
              <option value="">All cuisines</option>
              {mealDbAreas.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void handleSurpriseMe()}
              disabled={surpriseLoading}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] shrink-0 cursor-pointer disabled:opacity-60"
            >
              {surpriseLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Shuffle className="w-3.5 h-3.5" />
              )}
              <span>Surprise Me</span>
            </button>
          </div>
        )}

        {hasActiveFilters && (
          <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-[var(--fg-muted)]">
            <span className="truncate">
              {mealDbLoading
                ? "Searching recipes..."
                : `Showing ${displayedRecipes.length} recipe${displayedRecipes.length === 1 ? "" : "s"}`}
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="text-[var(--primary)] font-bold shrink-0 cursor-pointer"
            >
              Clear filters
            </button>
          </div>
        )}

        {mealDbConfigured === false && (
          <p className="text-[11px] text-[var(--fg-muted)] leading-snug">
            Online recipe search (TheMealDB) is not configured on the server yet. Showing your saved, coach, and built-in recipes.
          </p>
        )}
      </div>

      {/* Tabs & Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {[
          { id: "all", label: "All Recipes" },
          { id: "favorites", label: `Favorites (${favoriteIds.length})`, icon: Heart },
          { id: "saved", label: `Saved (${savedIds.length})`, icon: Bookmark },
          { id: "recent", label: `Recent (${recentRecipes.length})`, icon: History },
        ].map((tab) => {
          const IconComponent = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                active
                  ? "bg-[var(--primary)] text-white shadow-sm"
                  : "bg-[var(--surface)] border border-[var(--line)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              {IconComponent && <IconComponent className="w-3.5 h-3.5" />}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {catalogError && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--fg-muted)]">
          {catalogError}
        </div>
      )}

      {mealDbError && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--fg-muted)]">
          {mealDbError}
        </div>
      )}

      {mealDbMessage && !mealDbError && mealDbResults.length === 0 && !mealDbLoading && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--fg-muted)]">
          {mealDbMessage}
        </div>
      )}

      {mealDbLoading && tabFilteredRecipes.length === 0 ? (
        <div className="space-y-2.5" aria-label="Loading recipes">
          {[1, 2, 3].map((n) => (
            <div key={n} className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 flex gap-3 animate-pulse">
              <div className="w-16 h-16 rounded-xl bg-[var(--surface-2)] shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-24 rounded bg-[var(--surface-2)]" />
                <div className="h-4 w-2/3 rounded bg-[var(--surface-2)]" />
                <div className="h-3 w-1/2 rounded bg-[var(--surface-2)]" />
              </div>
            </div>
          ))}
        </div>
      ) : tabFilteredRecipes.length === 0 && !mealDbLoading ? (
        <EmptyStateCard
          icon={Search}
          title={activeTab === "favorites" ? "No favorite recipes yet" : activeTab === "saved" ? "No saved recipes yet" : activeTab === "recent" ? "No recent recipes viewed yet" : "No matching recipes found"}
          description={activeTab === "favorites" ? "Tap the heart icon on any recipe to add it to your favorites." : activeTab === "saved" ? "Bookmark recipes to easily find them here." : "Try another recipe name, pick a different category or cuisine, or clear your filters."}
          actionLabel={hasActiveFilters ? "Clear filters" : undefined}
          onAction={hasActiveFilters ? clearFilters : undefined}
        />
      ) : (
        <div className="space-y-2.5">
          {visibleRecipes.map((recipe) => {
            const inList = shoppingIds.includes(recipe.id);
            const isFav = favoriteIds.includes(recipe.id);
            const isSaved = savedIds.includes(recipe.id);
            const firstPhoto = recipe.photos && recipe.photos.length > 0 ? recipe.photos[0] : null;
            const isExternal = recipe.source === "themealdb";
            const isHydrating = hydratingId === recipe.id;
            const hasMacros = recipe.hasNutritionData !== false && recipe.estimatedCaloriesPerServing > 0;
            const totalMinutes = recipe.prepMinutes + (recipe.cookMinutes || 0);

            return (
              <SwipeableRow
                key={recipe.id}
                onDelete={recipe.isCustom ? () => void handleDeleteCustom(recipe) : undefined}
              >
                <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="relative w-16 h-16 shrink-0">
                        {firstPhoto ? (
                          <img
                            src={firstPhoto}
                            alt={recipe.title}
                            loading="lazy"
                            className="w-16 h-16 rounded-xl object-cover border border-[var(--line)]"
                          />
                        ) : (
                          <FoodPhotoThumb
                            name={`${recipe.title} ${recipe.ingredients.slice(0, 2).map((i) => i.name).join(" ")}`}
                            className="w-16 h-16 rounded-xl"
                          />
                        )}
                        {recipe.photos && recipe.photos.length > 1 && (
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-[var(--bg)]/85 text-[9px] font-bold text-[var(--fg)]">
                            {recipe.photos.length} photos
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-semibold text-[var(--fg-muted)] capitalize flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>{recipe.mealCategoryLabel || recipe.category}</span>
                          {recipe.area && <span>{recipe.area}</span>}
                          {totalMinutes > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" /> {totalMinutes}m
                            </span>
                          )}
                          {recipe.isCustom && (
                            <span className="text-[var(--primary)] font-bold">Saved</span>
                          )}
                          {recipe.isAdminCatalog && (
                            <span className="text-[var(--primary)] font-bold">Official</span>
                          )}
                          {isExternal && (
                            <span className="text-[var(--primary)] font-bold">TheMealDB</span>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-[var(--fg)] mt-0.5 line-clamp-2">
                          {recipe.title}
                        </h3>
                        {recipe.description && (
                          <p className="text-[11px] text-[var(--fg-muted)] line-clamp-1 mt-0.5">
                            {recipe.description}
                          </p>
                        )}
                        {hasMacros ? (
                          <p className="text-[11px] text-[var(--fg-muted)] tabular-nums">
                            ~{recipe.estimatedCaloriesPerServing} kcal/serving (Estimated)
                          </p>
                        ) : isExternal ? (
                          <p className="text-[11px] text-[var(--fg-muted)]">
                            Nutrition not provided
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label="Toggle favorite"
                        onClick={() => toggleFavorite(recipe)}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center border cursor-pointer ${
                          isFav
                            ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                            : "bg-[var(--surface-2)] text-[var(--fg-muted)] border-[var(--line)]"
                        }`}
                      >
                        <Heart className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Bookmark recipe"
                        onClick={() => toggleBookmark(recipe)}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center border cursor-pointer ${
                          isSaved
                            ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                            : "bg-[var(--surface-2)] text-[var(--fg-muted)] border-[var(--line)]"
                        }`}
                      >
                        <Bookmark className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={isHydrating}
                        onClick={() => void toggleInShopping(recipe)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer disabled:opacity-60 ${
                          inList
                            ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                            : "bg-[var(--surface-2)] text-[var(--fg)] border-[var(--line)]"
                        }`}
                      >
                        {isHydrating && !inList ? "..." : inList ? "In list" : "+ List"}
                      </button>
                      {recipe.isCustom && (
                        <button
                          type="button"
                          aria-label={`Delete ${recipe.title}`}
                          onClick={() => void handleDeleteCustom(recipe)}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--danger)] hover:bg-[var(--surface-2)] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[var(--line)]">
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold text-[var(--fg-muted)]">
                      {recipe.dietary.slice(0, 3).map((d) => (
                        <span key={d} className="px-2 py-0.5 rounded-md bg-[var(--surface-2)]">
                          {d}
                        </span>
                      ))}
                      {isExternal && recipe.isSummaryOnly && (
                        <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)]">
                          Tap View for steps
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleViewRecipe(recipe)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[var(--primary)] shrink-0 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" /> View
                    </button>
                  </div>
                </div>
              </SwipeableRow>
            );
          })}
          {tabFilteredRecipes.length > visibleRecipes.length && (
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 16)}
              className="w-full min-h-[44px] rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer active:scale-[0.99]"
            >
              Load More Recipes ({tabFilteredRecipes.length - visibleRecipes.length} remaining)
            </button>
          )}
        </div>
      )}

      {/* Recipe Detail Bottom Sheet */}
      <DraggableBottomSheet
        open={!!selectedRecipe}
        onClose={() => {
          setSelectedRecipe(null);
          setDetailError(null);
        }}
        title={selectedRecipe?.title || "Recipe"}
      >
        {selectedRecipe && (
          <div className="space-y-4">
            {selectedRecipe.photos && selectedRecipe.photos.length > 0 ? (
              <div
                className={
                  selectedRecipe.photos.length === 1
                    ? "grid grid-cols-1"
                    : "grid grid-cols-2 gap-2"
                }
              >
                {selectedRecipe.photos.slice(0, 3).map((url, idx) => (
                  <img
                    key={`${url}_${idx}`}
                    src={url}
                    alt={`${selectedRecipe.title} photo ${idx + 1}`}
                    className={`w-full object-cover rounded-2xl border border-[var(--line)] ${
                      selectedRecipe.photos!.length === 3 && idx === 0
                        ? "col-span-2 h-44"
                        : selectedRecipe.photos!.length === 1
                        ? "h-44"
                        : "h-28"
                    }`}
                  />
                ))}
              </div>
            ) : (
              <FoodPhotoThumb
                name={`${selectedRecipe.title} ${selectedRecipe.ingredients.slice(0, 2).map((i) => i.name).join(" ")}`}
                className="w-full h-40 rounded-2xl"
              />
            )}

            {selectedRecipe.description && (
              <p className="text-sm text-[var(--fg-muted)] leading-relaxed">
                {selectedRecipe.description}
              </p>
            )}

            <div className="text-xs text-[var(--fg-muted)] space-y-1">
              {selectedRecipe.source === "themealdb" ? (
                <>
                  <p className="font-medium text-[var(--fg)]">
                    {[selectedRecipe.mealCategoryLabel, selectedRecipe.area, "Source: TheMealDB"]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p>Nutrition and prep time are not provided by TheMealDB.</p>
                </>
              ) : (
                <>
                  <p>
                    Prep {selectedRecipe.prepMinutes} min
                    {selectedRecipe.cookMinutes ? ` · Cook ${selectedRecipe.cookMinutes} min` : ""} ·{" "}
                    {selectedRecipe.servings} serving(s)
                  </p>
                  {(selectedRecipe.estimatedCaloriesPerServing > 0 ||
                    selectedRecipe.estimatedProteinG > 0 ||
                    selectedRecipe.estimatedCarbsG > 0 ||
                    selectedRecipe.estimatedFatG > 0) && (
                    <p className="font-semibold text-[var(--fg)] tabular-nums">
                      ~{selectedRecipe.estimatedCaloriesPerServing} kcal · P{" "}
                      {selectedRecipe.estimatedProteinG}g · C {selectedRecipe.estimatedCarbsG}g · F{" "}
                      {selectedRecipe.estimatedFatG}g
                      {selectedRecipe.estimatedFiberG ? ` · Fiber ${selectedRecipe.estimatedFiberG}g` : ""}{" "}
                      <span className="font-normal text-[var(--fg-muted)]">(Estimated)</span>
                    </p>
                  )}
                </>
              )}
            </div>

            {selectedRecipe.source === "themealdb" &&
              (isSafeHttpUrl(selectedRecipe.youtubeUrl) || isSafeHttpUrl(selectedRecipe.sourceUrl)) && (
                <div className="flex flex-wrap gap-2">
                  {isSafeHttpUrl(selectedRecipe.youtubeUrl) && (
                    <a
                      href={selectedRecipe.youtubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)]"
                    >
                      <Video className="w-3.5 h-3.5 text-[var(--primary)]" />
                      <span>Watch Video</span>
                    </a>
                  )}
                  {isSafeHttpUrl(selectedRecipe.sourceUrl) && (
                    <a
                      href={selectedRecipe.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)]"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[var(--primary)]" />
                      <span>Original Source</span>
                    </a>
                  )}
                </div>
              )}

            {hydratingId === selectedRecipe.id && (
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--fg-muted)] py-2">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--primary)]" />
                <span>Loading full ingredients and cooking steps...</span>
              </div>
            )}

            {detailError && (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--fg-muted)]">
                {detailError}
              </div>
            )}

            {selectedRecipe.ingredients.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                    Ingredients
                  </h4>
                  <button
                    type="button"
                    onClick={() => void toggleInShopping(selectedRecipe)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                      shoppingIds.includes(selectedRecipe.id)
                        ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                        : "bg-[var(--surface-2)] text-[var(--fg)] border-[var(--line)]"
                    }`}
                  >
                    {shoppingIds.includes(selectedRecipe.id) ? "In Shopping List" : "+ Add to Shopping List"}
                  </button>
                </div>
                <ul className="space-y-1.5 text-sm text-[var(--fg)]">
                  {selectedRecipe.ingredients.map((ing, i) => (
                    <li
                      key={`${ing.name}_${i}`}
                      className="flex justify-between gap-2 border-b border-[var(--line)] pb-1"
                    >
                      <span>{ing.name}</span>
                      <span className="text-[var(--fg-muted)] shrink-0">{ing.quantity}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {selectedRecipe.steps.length > 0 && (
              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-[var(--fg)] mb-2">
                  Steps
                </h4>
                <ol className="space-y-2 text-sm text-[var(--fg-muted)] list-decimal list-inside">
                  {selectedRecipe.steps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}
      </DraggableBottomSheet>

      {/* Shopping List Bottom Sheet */}
      <DraggableBottomSheet
        open={showShopping}
        onClose={() => setShowShopping(false)}
        title="Shopping List"
      >
        {shoppingList.length === 0 ? (
          <EmptyStateCard
            icon={ShoppingCart}
            title="Your shopping list is empty"
            description="Tap '+ List' on any recipe to add its ingredients here."
          />
        ) : (
          <div className="space-y-2">
            {shoppingList.map((row) => {
              const checked = !!checkedIngredients[row.key];
              return (
                <button
                  key={row.key}
                  type="button"
                  onClick={() =>
                    setCheckedIngredients((prev) => ({ ...prev, [row.key]: !prev[row.key] }))
                  }
                  className="w-full flex items-center gap-2.5 p-2.5 rounded-xl bg-[var(--surface-2)] text-left cursor-pointer"
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-[var(--success)] shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-semibold ${
                        checked ? "line-through text-[var(--fg-subtle)]" : "text-[var(--fg)]"
                      }`}
                    >
                      {row.name}
                    </p>
                    <p className="text-[11px] text-[var(--fg-muted)]">
                      {row.quantity} · {row.recipe}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </DraggableBottomSheet>

      {/* Add Custom Recipe Sheet */}
      <DraggableBottomSheet
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Add Custom Recipe"
      >
        <form onSubmit={handleSaveRecipe} className="space-y-3">
          <div>
            <label className="text-xs font-bold text-[var(--fg)]">Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Grilled Mackerel Bowl"
              className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-xs font-bold text-[var(--fg)]">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as RecipeItem["category"])}
                className="mt-1 w-full h-10 px-2 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--fg)]"
              >
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snack">Snack</option>
                <option value="smoothie">Smoothie</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-[var(--fg)]">Prep (min)</label>
              <input
                type="number"
                min="1"
                value={prepMinutes}
                onChange={(e) => setPrepMinutes(e.target.value)}
                className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[var(--fg)]">Est. kcal</label>
              <input
                type="number"
                min="0"
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
                placeholder="Optional"
                className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-[var(--fg)]">Ingredients (one per line)</label>
            <textarea
              rows={3}
              value={ingredientsText}
              onChange={(e) => setIngredientsText(e.target.value)}
              placeholder={"200g mackerel\n1 cup brown rice"}
              className="mt-1 w-full p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-[var(--fg)]">Steps (one per line)</label>
            <textarea
              rows={3}
              value={stepsText}
              onChange={(e) => setStepsText(e.target.value)}
              placeholder={"Season fish\nGrill 10 min each side"}
              className="mt-1 w-full p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
            />
          </div>
          <InlineValidationText error={formError} />
          <button
            type="submit"
            disabled={saving}
            className="w-full h-11 rounded-xl bg-[var(--primary)] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save Recipe"}
          </button>
        </form>
      </DraggableBottomSheet>

      <InlineToast
        message={toast}
        actionLabel={pendingUndo ? "Undo" : undefined}
        onAction={
          pendingUndo && userId
            ? () => {
                const item = pendingUndo;
                setPendingUndo(null);
                void createCustomRecipe(userId, {
                  title: item.title,
                  category: item.category,
                  dietary: item.dietary,
                  prepMinutes: item.prepMinutes,
                  servings: item.servings,
                  tags: item.tags,
                  ingredients: item.ingredients,
                  steps: item.steps,
                  estimatedCaloriesPerServing: item.estimatedCaloriesPerServing,
                  estimatedProteinG: item.estimatedProteinG,
                  estimatedCarbsG: item.estimatedCarbsG,
                  estimatedFatG: item.estimatedFatG,
                }).then((restored) => setCustomRecipes((prev) => [restored, ...prev]));
              }
            : undefined
        }
        onDismiss={() => {
          setToast(null);
          setPendingUndo(null);
        }}
      />
    </section>
  );
}
