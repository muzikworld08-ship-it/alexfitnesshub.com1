export interface HealthyMealIdea {
  id: string;
  name: string;
  date?: string;
  region: "African" | "International";
  mealType: "breakfast" | "lunch" | "dinner" | "snack";
  prepMinutes: number;
  cookMinutes?: number;
  servings?: number;
  tags: string[];
  summary: string;
  estimatedCalories: number;
  estimatedProteinG: number;
  estimatedCarbsG: number;
  estimatedFatG: number;
  estimatedFiberG?: number;
  ingredients: string[];
  steps?: string[];
  photos?: string[];
  isAdminCatalog?: boolean;
  nutritionLabel: "Estimated";
}

export const HEALTHY_MEAL_IDEAS: HealthyMealIdea[] = [
  {
    id: "hm_akara_oats",
    name: "Moi-Moi & Steamed Plantain Bowl",
    region: "African",
    mealType: "breakfast",
    prepMinutes: 25,
    tags: ["High Protein", "Whole Food", "Gluten-Free"],
    summary: "Steamed black-eyed pea pudding paired with lightly boiled sweet plantain and fresh garden egg slices.",
    estimatedCalories: 430,
    estimatedProteinG: 22,
    estimatedCarbsG: 56,
    estimatedFatG: 12,
    ingredients: ["Black-eyed peas", "Sweet red pepper", "Onions", "Ripe plantain", "Olive or palm oil (1 tsp)"],
    nutritionLabel: "Estimated",
  },
  {
    id: "hm_grilled_tilapia",
    name: "Grilled Tilapia, Brown Rice & Greens",
    region: "African",
    mealType: "lunch",
    prepMinutes: 30,
    tags: ["High Protein", "Lean", "Heart-Smart"],
    summary: "Char-grilled whole tilapia spiced with ginger and thyme beside nutty brown rice and sautéed spinach.",
    estimatedCalories: 520,
    estimatedProteinG: 42,
    estimatedCarbsG: 50,
    estimatedFatG: 15,
    ingredients: ["Tilapia fillet", "Brown rice", "Spinach", "Fresh ginger", "Garlic", "Lemon"],
    nutritionLabel: "Estimated",
  },
  {
    id: "hm_jollof_chicken",
    name: "Light Smoky Jollof & Grilled Chicken Breast",
    region: "African",
    mealType: "dinner",
    prepMinutes: 35,
    tags: ["High Protein", "Balanced", "Family Classic"],
    summary: "Measured portion of tomato-pepper parboiled rice with herb-marinated grilled chicken and crunchy cabbage slaw.",
    estimatedCalories: 560,
    estimatedProteinG: 39,
    estimatedCarbsG: 62,
    estimatedFatG: 16,
    ingredients: ["Chicken breast", "Parboiled rice", "Roma tomatoes", "Bell peppers", "Cabbage", "Carrot"],
    nutritionLabel: "Estimated",
  },
  {
    id: "hm_groundnut_banana",
    name: "Roasted Groundnuts & Banana Snack",
    region: "African",
    mealType: "snack",
    prepMinutes: 2,
    tags: ["Quick", "Energy", "Plant-Based"],
    summary: "Steady-energy afternoon pairing of crunchy unsalted roasted peanuts and one medium banana.",
    estimatedCalories: 270,
    estimatedProteinG: 9,
    estimatedCarbsG: 30,
    estimatedFatG: 14,
    ingredients: ["1 medium banana", "30g unsalted roasted groundnuts"],
    nutritionLabel: "Estimated",
  },
  {
    id: "hm_beans_dodo",
    name: "Honey-Bean Stew & Cucumber Salad",
    region: "African",
    mealType: "lunch",
    prepMinutes: 40,
    tags: ["High Fiber", "Plant-Based", "Budget"],
    summary: "Slow-simmered Nigerian honey beans with fresh tomato base and crisp cucumber-tomato side.",
    estimatedCalories: 470,
    estimatedProteinG: 21,
    estimatedCarbsG: 68,
    estimatedFatG: 11,
    ingredients: ["Honey beans", "Tomatoes", "Onions", "Cucumber", "Crayfish (optional)"],
    nutritionLabel: "Estimated",
  },
  {
    id: "hm_greek_yogurt_bowl",
    name: "Greek Yogurt, Berry & Chia Parfait",
    region: "International",
    mealType: "breakfast",
    prepMinutes: 5,
    tags: ["High Protein", "No-Cook", "Low Sugar"],
    summary: "Thick plain Greek yogurt topped with seasonal berries, toasted oats, and omega-rich chia seeds.",
    estimatedCalories: 350,
    estimatedProteinG: 26,
    estimatedCarbsG: 34,
    estimatedFatG: 11,
    ingredients: ["Plain Greek yogurt", "Mixed berries", "Chia seeds", "Rolled oats"],
    nutritionLabel: "Estimated",
  },
  {
    id: "hm_egg_avocado_toast",
    name: "Poached Eggs on Whole-Grain Toast",
    region: "International",
    mealType: "breakfast",
    prepMinutes: 10,
    tags: ["High Protein", "Quick", "Healthy Fats"],
    summary: "Two soft eggs over mashed avocado, cracked black pepper, and seeded whole-wheat slices.",
    estimatedCalories: 410,
    estimatedProteinG: 18,
    estimatedCarbsG: 32,
    estimatedFatG: 23,
    ingredients: ["2 eggs", "Half ripe avocado", "2 slices whole-grain bread", "Cherry tomatoes"],
    nutritionLabel: "Estimated",
  },
  {
    id: "hm_salmon_quinoa",
    name: "Baked Salmon, Quinoa & Broccoli",
    region: "International",
    mealType: "dinner",
    prepMinutes: 25,
    tags: ["Omega-3", "High Protein", "Gluten-Free"],
    summary: "Oven-baked salmon glazed with lemon and herbs alongside fluffy quinoa and steamed broccoli florets.",
    estimatedCalories: 540,
    estimatedProteinG: 38,
    estimatedCarbsG: 42,
    estimatedFatG: 24,
    ingredients: ["Salmon fillet", "Cooked quinoa", "Broccoli", "Olive oil", "Lemon juice"],
    nutritionLabel: "Estimated",
  },
  {
    id: "hm_chicken_wrap",
    name: "Turkey / Chicken Whole-Wheat Wrap",
    region: "International",
    mealType: "lunch",
    prepMinutes: 12,
    tags: ["Portable", "High Protein", "Balanced"],
    summary: "Lean shredded poultry rolled with crisp lettuce, diced bell pepper, and light yogurt dressing.",
    estimatedCalories: 440,
    estimatedProteinG: 34,
    estimatedCarbsG: 44,
    estimatedFatG: 13,
    ingredients: ["Whole-wheat tortilla", "Cooked chicken breast", "Lettuce", "Bell pepper", "Plain yogurt"],
    nutritionLabel: "Estimated",
  },
  {
    id: "hm_cottage_apple",
    name: "Apple Slices & Peanut Butter",
    region: "International",
    mealType: "snack",
    prepMinutes: 3,
    tags: ["Quick", "Fiber", "Vegetarian"],
    summary: "Crisp sliced apple paired with natural unsweetened peanut butter for balanced pre-workout fuel.",
    estimatedCalories: 240,
    estimatedProteinG: 7,
    estimatedCarbsG: 25,
    estimatedFatG: 13,
    ingredients: ["1 medium apple", "2 tbsp natural peanut butter"],
    nutritionLabel: "Estimated",
  },
];
