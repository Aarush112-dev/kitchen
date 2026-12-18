import { KitchenItem, Recipe, RecipeIngredient } from '../types';

function normalizeToken(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(fresh|dried|frozen|chopped|diced|sliced|minced|large|small|medium|organic|extra|virgin|whole|raw|cooked|ripe|baby|cloves?|bunch|can|cans|jar|pack|packet|tbsp|tsp|cup|cups|pinch|to taste)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchIngredientStatus(
  ingredient: RecipeIngredient,
  inventory: KitchenItem[]
): 'available' | 'partial' | 'missing' {
  const target = normalizeToken(ingredient.name);
  if (!target) return 'missing';
  const targetWords = target.split(' ').filter((w) => w.length >= 3);

  // Common household staples often count as partial if not listed
  const pantryStaples = new Set(['salt', 'pepper', 'water', 'oil', 'olive oil', 'black pepper']);
  if (pantryStaples.has(target)) {
    const exactStaple = inventory.some((item) => normalizeToken(item.name).includes(target));
    return exactStaple ? 'available' : 'partial';
  }

  for (const item of inventory) {
    const invNorm = normalizeToken(item.name);
    if (!invNorm) continue;
    if (invNorm === target || invNorm.includes(target) || target.includes(invNorm)) {
      return item.uncertain ? 'partial' : 'available';
    }
    const overlap = targetWords.filter((w) => invNorm.includes(w) || invNorm.includes(w.replace(/s$/, '')));
    if (overlap.length > 0 && overlap.length >= Math.min(targetWords.length, 1)) {
      return overlap.length === targetWords.length && !item.uncertain ? 'available' : 'partial';
    }
  }
  return 'missing';
}

export interface RecipeMatchSummary {
  available: RecipeIngredient[];
  partial: RecipeIngredient[];
  missing: RecipeIngredient[];
  matchPercent: number;
}

export function computeRecipeMatch(recipe: Recipe, inventory: KitchenItem[]): RecipeMatchSummary {
  const available: RecipeIngredient[] = [];
  const partial: RecipeIngredient[] = [];
  const missing: RecipeIngredient[] = [];

  for (const ing of recipe.ingredients) {
    const status = matchIngredientStatus(ing, inventory);
    const enriched = { ...ing, status };
    if (status === 'available') available.push(enriched);
    else if (status === 'partial') partial.push(enriched);
    else missing.push(enriched);
  }

  const total = Math.max(1, recipe.ingredients.length);
  const score = available.length + partial.length * 0.5;
  return {
    available,
    partial,
    missing,
    matchPercent: Math.round((score / total) * 100),
  };
}

export function daysUntilExpiry(expiryDate?: string): number | null {
  if (!expiryDate) return null;
  const target = new Date(expiryDate);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export function mapIngredientCategoryToShopping(cat: string):
  | 'Fruit and vegetables'
  | 'Meat and fish'
  | 'Dairy'
  | 'Bakery'
  | 'Dry goods'
  | 'Frozen'
  | 'Other' {
  switch (cat) {
    case 'Vegetables':
    case 'Fruit':
      return 'Fruit and vegetables';
    case 'Meat & Fish':
      return 'Meat and fish';
    case 'Dairy':
      return 'Dairy';
    case 'Bakery':
      return 'Bakery';
    case 'Grains & Pasta':
    case 'Pantry & Spices':
      return 'Dry goods';
    case 'Frozen':
      return 'Frozen';
    default:
      return 'Other';
  }
}
