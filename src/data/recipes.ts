export interface RecipeItem {
  id: string;
  title: string;
  description?: string;
  category: "breakfast" | "lunch" | "dinner" | "snack" | "smoothie";
  dietary: string[];
  prepMinutes: number;
  cookMinutes?: number;
  servings: number;
  tags: string[];
  ingredients: Array<{ name: string; quantity: string; group: string }>;
  steps: string[];
  estimatedCaloriesPerServing: number;
  estimatedProteinG: number;
  estimatedCarbsG: number;
  estimatedFatG: number;
  estimatedFiberG?: number;
  photos?: string[];
  nutritionLabel: "Estimated";
  isCustom?: boolean;
  isAdminCatalog?: boolean;
  userId?: string;
  source?: "builtin" | "custom" | "admin" | "themealdb";
  externalId?: string;
  area?: string;
  mealCategoryLabel?: string;
  youtubeUrl?: string;
  sourceUrl?: string;
  hasNutritionData?: boolean;
  isSummaryOnly?: boolean;
}

export const BUILTIN_RECIPES: RecipeItem[] = [
  {
    id: "rcp_nigerian_jollof_chicken",
    title: "Smoky Nigerian Jollof Rice & Grilled Chicken",
    category: "dinner",
    dietary: ["Gluten-Free", "High Protein"],
    prepMinutes: 35,
    servings: 2,
    tags: ["Nigerian", "African", "Signature", "High Protein"],
    area: "Nigerian",
    ingredients: [
      { name: "Long grain parboiled rice", quantity: "200 g", group: "Grains" },
      { name: "Boneless chicken breast", quantity: "300 g", group: "Protein" },
      { name: "Tomato-pepper paste blend", quantity: "1 cup", group: "Produce" },
      { name: "Chicken stock / seasoning", quantity: "1.5 cups", group: "Pantry" },
      { name: "Olive oil or vegetable oil", quantity: "1 tbsp", group: "Pantry" },
    ],
    steps: [
      "Sear seasoned chicken breast until golden brown and cooked through (6–8 mins per side).",
      "Fry blended tomato, bell pepper, and scotch bonnet base in oil until reduced.",
      "Add seasoned chicken broth, stir in washed rice, cover with foil and tight lid, and steam on low heat until tender.",
      "Serve with grilled chicken breast and steamed vegetables."
    ],
    estimatedCaloriesPerServing: 520,
    estimatedProteinG: 42,
    estimatedCarbsG: 62,
    estimatedFatG: 12,
    nutritionLabel: "Estimated",
  },
  {
    id: "rcp_moi_moi_plantain",
    title: "Steamed Moi Moi & Boiled Plantain Energy Plate",
    category: "lunch",
    dietary: ["Gluten-Free", "High Fiber", "High Protein"],
    prepMinutes: 30,
    servings: 2,
    tags: ["Nigerian", "African", "Clean Fuel", "Post-Workout"],
    area: "Nigerian",
    ingredients: [
      { name: "Peeled brown / black-eyed beans", quantity: "200 g", group: "Protein" },
      { name: "Hard-boiled eggs, sliced", quantity: "2", group: "Protein" },
      { name: "Red bell pepper & onion", quantity: "1 each", group: "Produce" },
      { name: "Semi-ripe plantain, boiled", quantity: "1 large", group: "Produce" },
      { name: "Ground crayfish & seasoning", quantity: "1 tbsp", group: "Spices" },
    ],
    steps: [
      "Blend peeled beans with bell pepper, onion, and crayfish into a smooth airy batter.",
      "Season batter lightly, fold into leaf wraps or ramekins, and top with boiled egg slices.",
      "Steam for 35 minutes until firm to the touch.",
      "Serve hot alongside slices of tender boiled plantain."
    ],
    estimatedCaloriesPerServing: 420,
    estimatedProteinG: 26,
    estimatedCarbsG: 64,
    estimatedFatG: 7,
    nutritionLabel: "Estimated",
  },
  {
    id: "rcp_suya_chicken_bowl",
    title: "Spiced Suya Chicken & Sweet Potato Bowl",
    category: "lunch",
    dietary: ["Gluten-Free", "Dairy-Free", "High Protein"],
    prepMinutes: 30,
    servings: 2,
    tags: ["Nigerian", "African", "Meal Prep", "Muscle"],
    area: "Nigerian",
    ingredients: [
      { name: "Chicken breast, cubed", quantity: "350 g", group: "Protein" },
      { name: "Sweet potatoes, diced", quantity: "400 g", group: "Produce" },
      { name: "Yaji / suya spice blend", quantity: "1.5 tbsp", group: "Spices" },
      { name: "Olive oil", quantity: "1 tbsp", group: "Pantry" },
      { name: "Cucumber & red onion", quantity: "1 cup diced", group: "Produce" },
    ],
    steps: [
      "Toss sweet potato cubes with half the oil and roast at 200°C for 22 minutes.",
      "Coat chicken cubes in suya spice and remaining oil; pan-sear or grill 7–9 minutes until cooked through.",
      "Assemble bowls with roasted sweet potatoes, spiced chicken, and fresh cucumber-onion relish.",
    ],
    estimatedCaloriesPerServing: 485,
    estimatedProteinG: 41,
    estimatedCarbsG: 48,
    estimatedFatG: 14,
    nutritionLabel: "Estimated",
  },
  {
    id: "rcp_fish_pepper_soup",
    title: "Light Catfish / Tilapia Pepper Soup",
    category: "dinner",
    dietary: ["Gluten-Free", "Low Carb", "High Protein"],
    prepMinutes: 25,
    servings: 2,
    tags: ["African", "Comfort", "Lean"],
    ingredients: [
      { name: "Firm white fish steaks", quantity: "400 g", group: "Protein" },
      { name: "Pepper soup spice blend", quantity: "1 tbsp", group: "Spices" },
      { name: "Fresh ginger & garlic, minced", quantity: "1 tbsp", group: "Produce" },
      { name: "Scent leaf or basil", quantity: "1 handful", group: "Produce" },
      { name: "Low-sodium stock or water", quantity: "700 ml", group: "Pantry" },
    ],
    steps: [
      "Bring water, ginger, garlic, and pepper soup spice to a gentle boil for 8 minutes.",
      "Slide fish pieces in gently and simmer 10–12 minutes without over-stirring.",
      "Finish with chopped scent leaf and serve hot.",
    ],
    estimatedCaloriesPerServing: 270,
    estimatedProteinG: 36,
    estimatedCarbsG: 5,
    estimatedFatG: 11,
    nutritionLabel: "Estimated",
  },
  {
    id: "rcp_high_protein_oats",
    title: "Banana Peanut Protein Oats",
    category: "breakfast",
    dietary: ["Vegetarian", "High Protein"],
    prepMinutes: 10,
    servings: 1,
    tags: ["Quick", "Pre-Workout", "Budget"],
    ingredients: [
      { name: "Rolled oats", quantity: "60 g", group: "Grains" },
      { name: "Milk or unsweetened soy milk", quantity: "250 ml", group: "Dairy/Alt" },
      { name: "Ripe banana", quantity: "1 medium", group: "Produce" },
      { name: "Natural peanut butter", quantity: "1 tbsp", group: "Pantry" },
      { name: "Ground cinnamon", quantity: "1/2 tsp", group: "Spices" },
    ],
    steps: [
      "Simmer rolled oats and milk in a small pot for 5 minutes, stirring occasionally.",
      "Mash half the banana directly into the warm oats for natural sweetness.",
      "Transfer to a bowl, top with remaining banana slices, peanut butter, and cinnamon.",
    ],
    estimatedCaloriesPerServing: 460,
    estimatedProteinG: 18,
    estimatedCarbsG: 65,
    estimatedFatG: 14,
    nutritionLabel: "Estimated",
  },
  {
    id: "rcp_egg_veggie_frittata",
    title: "Garden Veggie Egg Muffins",
    category: "breakfast",
    dietary: ["Vegetarian", "Gluten-Free", "Low Carb"],
    prepMinutes: 25,
    servings: 3,
    tags: ["Meal Prep", "High Protein", "Grab & Go"],
    ingredients: [
      { name: "Large eggs", quantity: "6", group: "Protein" },
      { name: "Spinach, chopped", quantity: "2 cups", group: "Produce" },
      { name: "Bell pepper, diced", quantity: "1 medium", group: "Produce" },
      { name: "Onion, finely chopped", quantity: "1/2 small", group: "Produce" },
      { name: "Pinch salt & black pepper", quantity: "to taste", group: "Spices" },
    ],
    steps: [
      "Preheat oven to 180°C and lightly grease a 6-cup muffin tray.",
      "Divide spinach, bell pepper, and onion evenly among the muffin cups.",
      "Whisk eggs with seasoning, pour over veggies, and bake 18–20 minutes until set.",
    ],
    estimatedCaloriesPerServing: 185,
    estimatedProteinG: 14,
    estimatedCarbsG: 6,
    estimatedFatG: 11,
    nutritionLabel: "Estimated",
  },
  {
    id: "rcp_green_recovery_smoothie",
    title: "Mango Spinach Recovery Smoothie",
    category: "smoothie",
    dietary: ["Vegetarian", "Gluten-Free"],
    prepMinutes: 5,
    servings: 1,
    tags: ["Post-Workout", "Quick", "Hydration"],
    ingredients: [
      { name: "Frozen mango chunks", quantity: "1 cup", group: "Produce" },
      { name: "Fresh spinach", quantity: "1 large handful", group: "Produce" },
      { name: "Plain Greek yogurt", quantity: "150 g", group: "Dairy/Alt" },
      { name: "Water or coconut water", quantity: "200 ml", group: "Pantry" },
      { name: "Ground flaxseed", quantity: "1 tbsp", group: "Pantry" },
    ],
    steps: [
      "Add liquid and spinach to blender first and blend until smooth.",
      "Add frozen mango, yogurt, and flaxseed; blend 45 seconds until creamy.",
      "Serve immediately chilled.",
    ],
    estimatedCaloriesPerServing: 295,
    estimatedProteinG: 18,
    estimatedCarbsG: 42,
    estimatedFatG: 6,
    nutritionLabel: "Estimated",
  },
  {
    id: "rcp_bean_quinoa_salad",
    title: "Black-Eyed Pea & Avocado Power Salad",
    category: "lunch",
    dietary: ["Vegan", "Gluten-Free", "High Fiber"],
    prepMinutes: 15,
    servings: 2,
    tags: ["No-Cook", "Plant-Based", "Fresh"],
    ingredients: [
      { name: "Cooked black-eyed peas", quantity: "1.5 cups", group: "Pantry" },
      { name: "Ripe avocado, diced", quantity: "1 medium", group: "Produce" },
      { name: "Cherry tomatoes, halved", quantity: "1 cup", group: "Produce" },
      { name: "Lime juice", quantity: "2 tbsp", group: "Produce" },
      { name: "Extra virgin olive oil", quantity: "1 tbsp", group: "Pantry" },
    ],
    steps: [
      "Rinse and drain cooked black-eyed peas into a large mixing bowl.",
      "Fold in diced avocado and cherry tomatoes gently.",
      "Drizzle lime juice and olive oil, season with black pepper, and toss lightly.",
    ],
    estimatedCaloriesPerServing: 365,
    estimatedProteinG: 13,
    estimatedCarbsG: 37,
    estimatedFatG: 19,
    nutritionLabel: "Estimated",
  },
];
