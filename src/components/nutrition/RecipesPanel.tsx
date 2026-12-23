import React, { useEffect, useMemo, useState } from "react";
import { BookOpen, CheckSquare, Clock, Plus, ShoppingCart, Square, Trash2 } from "lucide-react";
import { BUILTIN_RECIPES, type RecipeItem } from "../../data/recipes";
import {
  createCustomRecipe,
  deleteCustomRecipe,
  listCustomRecipes,
} from "../../services/customRecipesService";
import { listPublishedRecipes } from "../../services/nutritionCatalogService";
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

export default function RecipesPanel({ userId }: RecipesPanelProps) {
  const [customRecipes, setCustomRecipes] = useState<RecipeItem[]>([]);
  const [adminRecipes, setAdminRecipes] = useState<RecipeItem[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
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
    return () => {
      active = false;
    };
  }, []);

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

  const allRecipes = useMemo(
    () => [...customRecipes, ...adminRecipes, ...BUILTIN_RECIPES],
    [customRecipes, adminRecipes]
  );

  const shoppingList = useMemo(() => {
    const picked = allRecipes.filter((r) => shoppingIds.includes(r.id));
    const rows: Array<{ key: string; name: string; quantity: string; group: string; recipe: string }> = [];
    picked.forEach((r) => {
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
  }, [allRecipes, shoppingIds]);

  const toggleInShopping = (id: string) => {
    setShoppingIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
    triggerRecordHaptic(12);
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

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-black uppercase tracking-tight text-[var(--fg)]">
            Recipes &amp; Shopping List
          </h2>
          <p className="text-xs text-[var(--fg-muted)]">
            Step-by-step meals, your saved recipes, and a checkable shopping list. Macros are <strong>Estimated</strong>.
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

      {catalogError && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--fg-muted)]">
          {catalogError}
        </div>
      )}

      <div className="space-y-2.5">
        {allRecipes.map((recipe) => {
          const inList = shoppingIds.includes(recipe.id);
          const firstPhoto = recipe.photos && recipe.photos.length > 0 ? recipe.photos[0] : null;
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
                        <span>{recipe.category}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {recipe.prepMinutes + (recipe.cookMinutes || 0)}m
                        </span>
                        {recipe.isCustom && (
                          <span className="text-[var(--primary)] font-bold">Saved</span>
                        )}
                        {recipe.isAdminCatalog && (
                          <span className="text-[var(--primary)] font-bold">Official</span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-[var(--fg)] mt-0.5 line-clamp-2">{recipe.title}</h3>
                      {recipe.description && (
                        <p className="text-[11px] text-[var(--fg-muted)] line-clamp-1 mt-0.5">
                          {recipe.description}
                        </p>
                      )}
                      {recipe.estimatedCaloriesPerServing > 0 && (
                        <p className="text-[11px] text-[var(--fg-muted)] tabular-nums">
                          ~{recipe.estimatedCaloriesPerServing} kcal/serving (Estimated)
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleInShopping(recipe.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        inList
                          ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                          : "bg-[var(--surface-2)] text-[var(--fg)] border-[var(--line)]"
                      }`}
                    >
                      {inList ? "In list" : "+ List"}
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
                    {recipe.dietary.map((d) => (
                      <span key={d} className="px-2 py-0.5 rounded-md bg-[var(--surface-2)]">
                        {d}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedRecipe(recipe)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[var(--primary)] cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" /> View
                  </button>
                </div>
              </div>
            </SwipeableRow>
          );
        })}
      </div>

      {/* Recipe Detail Bottom Sheet */}
      <DraggableBottomSheet
        open={!!selectedRecipe}
        onClose={() => setSelectedRecipe(null)}
        title={selectedRecipe?.title || "Recipe"}
      >
        {selectedRecipe && (
          <div className="space-y-4">
            {selectedRecipe.photos && selectedRecipe.photos.length > 0 ? (
              <div
                className={
                  selectedRecipe.photos.length === 1
                    ? "grid grid-cols-1"
                    : selectedRecipe.photos.length === 2
                    ? "grid grid-cols-2 gap-2"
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
                  ~{selectedRecipe.estimatedCaloriesPerServing} kcal · P {selectedRecipe.estimatedProteinG}g · C{" "}
                  {selectedRecipe.estimatedCarbsG}g · F {selectedRecipe.estimatedFatG}g
                  {selectedRecipe.estimatedFiberG ? ` · Fiber ${selectedRecipe.estimatedFiberG}g` : ""}{" "}
                  <span className="font-normal text-[var(--fg-muted)]">(Estimated)</span>
                </p>
              )}
            </div>
            <div>
              <h4 className="text-xs font-black uppercase tracking-wider text-[var(--fg)] mb-2">
                Ingredients
              </h4>
              <ul className="space-y-1.5 text-sm text-[var(--fg)]">
                {selectedRecipe.ingredients.map((ing, i) => (
                  <li key={`${ing.name}_${i}`} className="flex justify-between gap-2 border-b border-[var(--line)] pb-1">
                    <span>{ing.name}</span>
                    <span className="text-[var(--fg-muted)] shrink-0">{ing.quantity}</span>
                  </li>
                ))}
              </ul>
            </div>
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
                    <p className={`text-sm font-semibold ${checked ? "line-through text-[var(--fg-subtle)]" : "text-[var(--fg)]"}`}>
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
