import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Search,
  Utensils,
} from "lucide-react";
import {
  filterMealDb,
  getMealDbCategories,
  lookupMealDbById,
  searchMealDb,
  type MealDbCategoryDTO,
} from "../../services/mealDbService";
import type { RecipeItem } from "../../data/recipes";
import {
  saveAdminRecipe,
  type AdminRecipeDoc,
  type RecipeCategory,
} from "../../services/nutritionCatalogService";

interface AdminMealDbImportPanelProps {
  adminUid: string;
  existingRecipes: AdminRecipeDoc[];
  onImported: (saved: AdminRecipeDoc) => void;
}

function mapCategory(rawCategory?: string): RecipeCategory {
  const lower = String(rawCategory || "").toLowerCase();
  if (lower.includes("breakfast")) return "breakfast";
  if (lower.includes("dessert") || lower.includes("side") || lower.includes("starter")) return "snack";
  if (lower.includes("dinner")) return "dinner";
  return "lunch";
}

function extractMealDbExternalId(recipe: RecipeItem): string {
  if (recipe.id.startsWith("mealdb_")) return recipe.id;
  return `mealdb_${recipe.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

export default function AdminMealDbImportPanel({
  adminUid,
  existingRecipes,
  onImported,
}: AdminMealDbImportPanelProps) {
  const [queryText, setQueryText] = useState("chicken");
  const [categories, setCategories] = useState<MealDbCategoryDTO[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [ingredientFilter, setIngredientFilter] = useState("");
  const [results, setResults] = useState<RecipeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const importedExternalIds = useMemo(() => {
    const set = new Set<string>();
    for (const r of existingRecipes) {
      if (r.externalId) set.add(r.externalId);
      if (r.id.startsWith("mealdb_")) set.add(r.id);
    }
    return set;
  }, [existingRecipes]);

  useEffect(() => {
    let active = true;
    getMealDbCategories()
      .then((cats) => {
        if (active) setCategories(cats);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, []);

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      let items: RecipeItem[] = [];
      if (selectedCategory) {
        const res = await filterMealDb({ category: selectedCategory });
        items = res.recipes;
      } else if (ingredientFilter.trim()) {
        const res = await filterMealDb({ ingredient: ingredientFilter.trim() });
        items = res.recipes;
      } else {
        const q = queryText.trim() || "chicken";
        const res = await searchMealDb(q);
        items = res.recipes;
      }
      setResults(items);
      if (items.length === 0) {
        setNotice("No matching meals found on TheMealDB. Try a different keyword or category.");
      }
    } catch (err: any) {
      setError(err?.message || "Could not reach TheMealDB right now.");
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleImportRecipe = async (summaryRecipe: RecipeItem) => {
    const externalId = extractMealDbExternalId(summaryRecipe);
    if (importedExternalIds.has(externalId)) {
      setNotice(`"${summaryRecipe.title}" is already imported in your central recipes database.`);
      return;
    }

    setImportingId(summaryRecipe.id);
    setError(null);
    setNotice(null);
    try {
      // Hydrate full details (ingredients, instructions, photo, attribution links)
      const numericId = summaryRecipe.id.replace(/^mealdb_/, "");
      const hydrated = (await lookupMealDbById(numericId)) || summaryRecipe;

      const safeIngredients =
        hydrated.ingredients && hydrated.ingredients.length > 0
          ? hydrated.ingredients.map((ing) => ({
              name: String(ing.name || "").trim() || "Ingredient",
              quantity: String(ing.quantity || "").trim() || "to taste",
              group: String(ing.group || "Main").trim() || "Main",
            }))
          : [{ name: hydrated.title, quantity: "1 serving", group: "Main" }];

      const saved = await saveAdminRecipe(
        {
          title: hydrated.title,
          description: hydrated.area
            ? `${hydrated.area} recipe imported from TheMealDB.`
            : "Recipe imported from TheMealDB. Add verified macro values if desired.",
          category: mapCategory(hydrated.category),
          dietary: [],
          tags: Array.from(
            new Set(["TheMealDB", ...(hydrated.tags || []), ...(hydrated.area ? [hydrated.area] : [])])
          ).slice(0, 12),
          prepMinutes: 15,
          cookMinutes: 25,
          servings: 2,
          // Never invent nutritional values when the source API does not provide them
          calories: 0,
          proteinG: 0,
          carbsG: 0,
          fatG: 0,
          fiberG: 0,
          ingredients: safeIngredients,
          steps: hydrated.steps && hydrated.steps.length > 0 ? hydrated.steps : ["Prepare ingredients and cook per source directions."],
          photos: hydrated.photos && hydrated.photos.length > 0 ? hydrated.photos.slice(0, 3) : [],
          published: true,
          featured: false,
          source: "themealdb",
          externalId,
          nutritionVerified: false,
          ...(hydrated.sourceUrl ? { sourceUrl: hydrated.sourceUrl } : {}),
          ...(hydrated.youtubeUrl ? { youtubeUrl: hydrated.youtubeUrl } : {}),
          ...(hydrated.area ? { area: hydrated.area } : {}),
        },
        { uid: adminUid }
      );

      onImported(saved);
      setNotice(`Imported "${saved.title}" into central Recipes (nutrition left blank — never invented).`);
    } catch (err: any) {
      setError(err?.message || "Failed to import recipe into Firestore.");
    } finally {
      setImportingId(null);
    }
  };

  return (
    <div className="rounded-3xl bg-[var(--surface)] border border-[var(--line)] p-4 sm:p-5 space-y-4">
      <div className="space-y-1">
        <h4 className="text-sm font-black uppercase tracking-wider text-[var(--fg)]">
          Import From TheMealDB
        </h4>
        <p className="text-xs text-[var(--fg-muted)]">
          Search official TheMealDB recipes by name, category, or ingredient. Imported recipes save
          to your central Firestore database with duplicate protection and editable fields.
          Missing nutrition values are never invented.
        </p>
      </div>

      <form onSubmit={runSearch} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 text-[var(--fg-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={queryText}
            onChange={(e) => {
              setQueryText(e.target.value);
              setSelectedCategory("");
            }}
            placeholder="Search meal name (e.g., salmon, curry, rice)..."
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
          />
        </div>

        <select
          value={selectedCategory}
          onChange={(e) => {
            setSelectedCategory(e.target.value);
            if (e.target.value) setIngredientFilter("");
          }}
          className="h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-semibold text-[var(--fg)]"
        >
          <option value="">All Categories</option>
          {categories.map((cat) => (
            <option key={cat.idCategory} value={cat.name}>
              {cat.name}
            </option>
          ))}
        </select>

        <input
          value={ingredientFilter}
          onChange={(e) => {
            setIngredientFilter(e.target.value);
            if (e.target.value) setSelectedCategory("");
          }}
          placeholder="Ingredient (e.g., avocado)"
          className="h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--fg)]"
        />

        <div className="sm:col-span-4 flex items-center justify-end">
          <button
            type="submit"
            disabled={loading}
            className="h-10 px-4 rounded-xl bg-[#E10600] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            Search TheMealDB
          </button>
        </div>
      </form>

      {error && (
        <div className="p-3 rounded-xl border border-[var(--danger)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--danger)] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl border border-[var(--success)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--success)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--fg-muted)]">
          <Loader2 className="w-4 h-4 animate-spin text-[#E10600]" />
          <span>Loading meals from TheMealDB...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {results.map((meal) => {
            const extId = extractMealDbExternalId(meal);
            const alreadyImported = importedExternalIds.has(extId);
            const isBusy = importingId === meal.id;
            return (
              <div
                key={meal.id}
                className="rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-3 flex items-center gap-3"
              >
                <div className="w-16 h-16 rounded-xl overflow-hidden bg-[var(--surface)] border border-[var(--line)] shrink-0 flex items-center justify-center">
                  {meal.photos?.[0] ? (
                    <img
                      src={meal.photos[0]}
                      alt={meal.title}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Utensils className="w-5 h-5 text-[var(--fg-muted)]" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-bold text-[var(--fg)] truncate">{meal.title}</p>
                  <p className="text-[11px] text-[var(--fg-muted)] truncate">
                    {[meal.category, meal.area].filter(Boolean).join(" · ") || "TheMealDB Recipe"}
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    {meal.sourceUrl && (
                      <a
                        href={meal.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-semibold text-[#E10600] inline-flex items-center gap-0.5 hover:underline"
                      >
                        Source <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                    <span className="text-[10px] text-[var(--fg-subtle)]">
                      Macros unverified
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={alreadyImported || isBusy}
                  onClick={() => void handleImportRecipe(meal)}
                  className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                    alreadyImported
                      ? "bg-[var(--surface)] border border-[var(--success)] text-[var(--success)] opacity-80 cursor-default"
                      : "bg-[#E10600] text-white hover:opacity-90 disabled:opacity-60"
                  }`}
                >
                  {alreadyImported ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Imported
                    </>
                  ) : isBusy ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Saving
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      Import
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
