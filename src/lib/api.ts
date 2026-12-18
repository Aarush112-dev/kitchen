import type {
  ChatMessage,
  DayOfWeek,
  FeedbackEntry,
  KitchenArea,
  KitchenItem,
  KitchenScanResponse,
  MealPlanSlot,
  MealType,
  Recipe,
  ShoppingCategory,
  UserProfile,
} from '../types';

async function postJson<T>(url: string, body: unknown, timeoutMs = 60000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('The scan took too long and timed out. Try uploading a single clearer photo.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function apiScanKitchen(
  images: Array<{ mimeType: string; data: string }>,
  area: KitchenArea,
  existingNames?: string[]
): Promise<KitchenScanResponse> {
  return postJson<KitchenScanResponse>('/api/ai/scan-kitchen', { images, area, existingNames }, 60000);
}

export async function apiGenerateRecipes(params: {
  inventory: KitchenItem[];
  profile: UserProfile;
  filters?: string[];
  cuisine?: string;
  maxTime?: number;
  difficulty?: string;
  surpriseMe?: boolean;
  feedback?: FeedbackEntry[];
  count?: number;
  existingTitles?: string[];
}): Promise<{ recipes: Array<Omit<Recipe, 'id' | 'isFavorite'>> }> {
  return postJson('/api/ai/generate-recipes', params);
}

export async function apiAdaptRecipe(params: {
  recipe: Recipe;
  instruction: string;
  inventory: KitchenItem[];
  profile: UserProfile;
}): Promise<{ recipe: Omit<Recipe, 'id' | 'isFavorite'> }> {
  return postJson('/api/ai/adapt-recipe', params);
}

export async function apiGenerateWeekPlan(params: {
  inventory: KitchenItem[];
  profile: UserProfile;
  mealTypes: MealType[];
  targetDay?: DayOfWeek;
  customNote?: string;
}): Promise<{
  summary: string;
  wasteSavingTips: string[];
  meals: Array<{
    day: DayOfWeek;
    mealType: MealType;
    recipe: Omit<Recipe, 'id' | 'isFavorite'>;
  }>;
}> {
  return postJson('/api/ai/generate-week-plan', params);
}

export async function apiOptimizeShopping(params: {
  inventory: KitchenItem[];
  plannedMeals: Array<{
    day: DayOfWeek;
    mealType: MealType;
    recipeTitle: string;
    servings: number;
    ingredients: Array<{ name: string; quantity: string; unit: string }>;
  }>;
}): Promise<{
  items: Array<{
    name: string;
    category: ShoppingCategory;
    quantity: string;
    unit?: string;
    note?: string;
  }>;
  notes: string[];
}> {
  return postJson('/api/ai/optimize-shopping', params);
}

export async function apiAssistantChat(params: {
  messages: Array<Pick<ChatMessage, 'role' | 'text'>>;
  inventory: KitchenItem[];
  profile: UserProfile;
  mealPlan: MealPlanSlot[];
  feedback: FeedbackEntry[];
}): Promise<{
  reply: string;
  memoryUpdates: string[];
  suggestedFollowUps: string[];
}> {
  return postJson('/api/ai/assistant', params);
}

export async function apiInterpretPreferences(text: string): Promise<{
  dietary: string[];
  allergies: string[];
  dislikes: string[];
  favoriteCuisines: string[];
  favoriteIngredients: string[];
  memoryNotes: string[];
  summary: string;
}> {
  return postJson('/api/ai/interpret-preferences', { text });
}

export async function apiAnalyzeFeedback(params: {
  recipeTitle: string;
  rating: number;
  comment: string;
}): Promise<{
  learnedNotes: string[];
  encouragement: string;
  addDislikes: string[];
  addFavorites: string[];
}> {
  return postJson('/api/ai/analyze-feedback', params);
}
