export type NavPage =
  | 'dashboard'
  | 'kitchen'
  | 'recipes'
  | 'planner'
  | 'shopping'
  | 'assistant'
  | 'progress'
  | 'settings';

export type KitchenArea = 'Fridge' | 'Freezer' | 'Cupboard' | 'Pantry';

export type IngredientCategory =
  | 'Vegetables'
  | 'Fruit'
  | 'Meat & Fish'
  | 'Dairy'
  | 'Grains & Pasta'
  | 'Pantry & Spices'
  | 'Bakery'
  | 'Frozen'
  | 'Snacks'
  | 'Other';

export type ShoppingCategory =
  | 'Fruit and vegetables'
  | 'Meat and fish'
  | 'Dairy'
  | 'Bakery'
  | 'Dry goods'
  | 'Frozen'
  | 'Other';

export type DayOfWeek =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export type MealType = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';

export interface KitchenItem {
  id: string;
  name: string;
  category: IngredientCategory;
  area: KitchenArea;
  quantity: string;
  unit: string;
  confidence: number;
  uncertain: boolean;
  expiryDate?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ScanResultItem {
  name: string;
  category: IngredientCategory;
  estimated_quantity: string;
  unit: string;
  confidence: number;
  is_prepared_dish?: boolean;
  estimated_expiry_days?: number;
}

export interface KitchenScanResponse {
  ingredients: ScanResultItem[];
  uncertain_items: Array<{
    name: string;
    reason: string;
    suggested_category?: string;
    estimated_quantity?: string;
    unit?: string;
  }>;
  notes: string[];
}

export interface RecipeIngredient {
  name: string;
  quantity: string;
  unit: string;
  status?: 'available' | 'partial' | 'missing';
}

export interface RecipeNutrition {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
}

export type NutritionGoalFocus =
  | 'balanced'
  | 'high-protein'
  | 'high-fiber'
  | 'protein-and-fiber'
  | 'lower-carb';

export type NutritionGoalTier = 'starter' | 'recommended' | 'intensive';

export interface NutritionGoals {
  focus?: NutritionGoalFocus;
  archetypeId?: string;
  archetypeLabel?: string;
  tier?: NutritionGoalTier;
  dailyProteinGrams?: number;
  dailyFiberGrams?: number;
  dailyCalories?: number;
}

export interface MemberRecipeTweak {
  memberId: string;
  memberName: string;
  tweak: string;
  extraIngredients?: Array<{
    name: string;
    quantity: string;
    unit: string;
  }>;
  nutritionDelta?: {
    calories?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
    fiber?: number;
  };
}

export interface Recipe {
  id: string;
  title: string;
  description: string;
  cuisine: string;
  prepTime: number;
  cookTime: number;
  totalTime: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  servings: number;
  imageUrl?: string;
  dietaryLabels: string[];
  equipment: string[];
  ingredients: RecipeIngredient[];
  steps: string[];
  nutrition?: RecipeNutrition;
  usageNote?: string;
  memberTweaks?: MemberRecipeTweak[];
  isFavorite: boolean;
  timesCooked?: number;
  createdAt?: string;
}

export interface MealPlanSlot {
  id: string;
  day: DayOfWeek;
  mealType: MealType;
  memberId?: string;
  recipeId: string;
  recipeTitle: string;
  servings: number;
  cooked: boolean;
  recipeData?: Recipe;
  feedbackRating?: number;
  feedbackComment?: string;
  updatedAt?: string;
}

export type BudgetCurrency = 'GBP' | 'USD' | 'EUR';

export interface ShoppingItem {
  id: string;
  name: string;
  category: ShoppingCategory;
  quantity: string;
  unit?: string;
  checked: boolean;
  source: 'plan' | 'manual';
  note?: string;
  estimatedCost?: number;
  createdAt?: string;
}

export interface HouseholdMember {
  id: string;
  name: string;
  role: 'Adult' | 'Child' | 'Teen' | 'Guest';
  dietary: string[];
  allergies: string[];
  dislikes: string[];
  nutritionGoals?: NutritionGoals;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  memoryUpdates?: string[];
  suggestedRecipes?: string[];
  createdAt: string;
}

export interface FeedbackEntry {
  id: string;
  recipeId?: string;
  recipeTitle: string;
  rating: number;
  comment: string;
  learnedNotes: string[];
  createdAt: string;
}

export interface UserProfile {
  displayName: string;
  email?: string;
  householdSize: number;
  skillLevel: 'Beginner' | 'Intermediate' | 'Confident';
  typicalCookTime: number;
  spiceTolerance?: 'Mild' | 'Medium' | 'Spicy';
  budgetPreference?: 'Budget-Friendly' | 'Balanced' | 'Flexible';
  weeklyBudget?: number;
  budgetCurrency?: BudgetCurrency;
  goals?: string[];
  nutritionGoals?: NutritionGoals;
  onboardingCompleted?: boolean;
  dietary: string[];
  allergies: string[];
  dislikes: string[];
  favoriteCuisines: string[];
  favoriteIngredients: string[];
  equipment: string[];
  memoryNotes: string[];
  householdMembers: HouseholdMember[];
  xp: number;
  dailyStreak: number;
  weeklyStreak: number;
  lastCookedDate?: string;
  cookedCount: number;
  wasteSavedCount: number;
  pantryOnlyCount: number;
  cuisinesTried: string[];
  unlockedAchievements: string[];
  updatedAt?: string;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  xpBonus: number;
  target: number;
  metric: 'cooked' | 'cuisines' | 'waste' | 'pantryOnly' | 'planned' | 'feedback' | 'streak';
}

export interface AppStateData {
  profile: UserProfile;
  inventory: KitchenItem[];
  recipes: Recipe[];
  mealPlan: MealPlanSlot[];
  shopping: ShoppingItem[];
  messages: ChatMessage[];
  feedback: FeedbackEntry[];
}
