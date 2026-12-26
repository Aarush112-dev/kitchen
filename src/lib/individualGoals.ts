import { DAYS_OF_WEEK } from './seedData';
import { getArchetypeById, getGoalFocusLabel } from './nutritionGoals';
import type {
  HouseholdMember,
  MealPlanSlot,
  NutritionGoals,
  Recipe,
} from '../types';

export interface SpecialisedGoalItem {
  id: string;
  title: string;
  description: string;
  current: number;
  target: number;
  unit: string;
  progressPct: number;
  met: boolean;
  tone: 'protein' | 'fiber' | 'calories' | 'specialty';
  tip?: string;
}

export interface ProfileGoalsSummary {
  profileId: string;
  profileName: string;
  archetypeId: string;
  archetypeLabel: string;
  goals: NutritionGoals;
  planSourceLabel: string;
  daysPlanned: number;
  mealsPlanned: number;
  mealsCooked: number;
  avgProtein: number;
  avgFiber: number;
  avgCalories: number;
  avgCarbs: number;
  goalsMetCount: number;
  items: SpecialisedGoalItem[];
  scopedSlots: MealPlanSlot[];
}

function getEffectiveRecipeNutrition(recipe: Recipe | undefined, memberId: string) {
  const base = recipe?.nutrition;
  if (!base) return null;
  const tweak = memberId !== 'family'
    ? recipe?.memberTweaks?.find((t) => t.memberId === memberId)
    : undefined;
  const d = tweak?.nutritionDelta;
  return {
    calories: Math.max(0, Math.round((base.calories || 0) + (d?.calories || 0))),
    protein: Math.max(0, Math.round((base.protein || 0) + (d?.protein || 0))),
    carbs: Math.max(0, Math.round((base.carbs || 0) + (d?.carbs || 0))),
    fat: Math.max(0, Math.round((base.fat || 0) + (d?.fat || 0))),
    fiber: Math.max(0, Math.round((base.fiber || 0) + (d?.fiber || 0))),
  };
}

const PLANT_KEYWORDS = [
  'spinach', 'tomato', 'broccoli', 'pepper', 'chickpea', 'lentil', 'bean', 'pea',
  'tofu', 'avocado', 'cucumber', 'carrot', 'kale', 'oat', 'quinoa', 'rice',
  'onion', 'garlic', 'mushroom', 'zucchini', 'courgette', 'eggplant', 'sweet potato',
  'berr', 'apple', 'seed', 'walnut', 'almond', 'herb', 'cabbage', 'cauliflower',
  'sprout', 'edamame', 'corn', 'lettuce', 'rocket', 'arugula', 'basil',
];

function isPlantOrLegumeIngredient(name: string): boolean {
  const lower = name.toLowerCase();
  return PLANT_KEYWORDS.some((kw) => lower.includes(kw));
}

function makeGoalItem(params: {
  id: string;
  title: string;
  description: string;
  current: number;
  target: number;
  unit: string;
  tone: SpecialisedGoalItem['tone'];
  tip?: string;
  lowerIsBetter?: boolean;
}): SpecialisedGoalItem {
  const safeTarget = Math.max(1, Math.round(params.target));
  const safeCurrent = Math.max(0, Math.round(params.current));

  if (params.lowerIsBetter) {
    const hasData = safeCurrent > 0;
    const met = hasData && safeCurrent <= safeTarget;
    const pct = !hasData
      ? 0
      : safeCurrent <= safeTarget
        ? 100
        : Math.max(10, Math.round((safeTarget / safeCurrent) * 100));
    return {
      id: params.id,
      title: params.title,
      description: params.description,
      current: safeCurrent,
      target: safeTarget,
      unit: params.unit,
      progressPct: pct,
      met,
      tone: params.tone,
      tip: met ? undefined : params.tip,
    };
  }

  const pct = Math.min(100, Math.round((safeCurrent / safeTarget) * 100));
  const met = safeCurrent >= safeTarget;
  return {
    id: params.id,
    title: params.title,
    description: params.description,
    current: safeCurrent,
    target: safeTarget,
    unit: params.unit,
    progressPct: pct,
    met,
    tone: params.tone,
    tip: met ? undefined : params.tip,
  };
}

export function computeProfileGoalsSummary(params: {
  profileId: string;
  profileName: string;
  goals: NutritionGoals;
  member?: HouseholdMember | null;
  allSlots: MealPlanSlot[];
  getRecipeById: (id: string, fallback?: Recipe) => Recipe | undefined;
}): ProfileGoalsSummary {
  const { profileId, profileName, goals, allSlots, getRecipeById } = params;
  const archetypeId = goals.archetypeId || 'balanced';
  const archetype = getArchetypeById(archetypeId);
  const archetypeLabel =
    archetype?.shortLabel || getGoalFocusLabel(goals.focus, goals.archetypeLabel);

  const personalSlots = profileId !== 'family'
    ? allSlots.filter((s) => s.memberId === profileId)
    : [];
  const sharedSlots = allSlots.filter((s) => !s.memberId || s.memberId === 'family');

  const usingPersonal = personalSlots.length > 0;
  const scopedSlots = profileId === 'family'
    ? sharedSlots
    : usingPersonal
      ? personalSlots
      : sharedSlots;

  const planSourceLabel = profileId === 'family'
    ? 'Shared Family plan'
    : usingPersonal
      ? `${profileName}'s personal meal plan`
      : `Shared Family plan + ${profileName}'s tweaks`;

  const proteinTarget = Math.max(40, Math.round(goals.dailyProteinGrams || 95));
  const fiberTarget = Math.max(15, Math.round(goals.dailyFiberGrams || 30));
  const calorieTarget = Math.max(1200, Math.round(goals.dailyCalories || 2050));

  // Per-day nutrition totals
  const dailyTotals = DAYS_OF_WEEK.map((day) => {
    const daySlots = scopedSlots.filter((s) => s.day === day);
    let calories = 0;
    let protein = 0;
    let carbs = 0;
    let fiber = 0;
    let count = 0;
    for (const s of daySlots) {
      const rec = getEffectiveRecipeNutrition(getRecipeById(s.recipeId, s.recipeData), profileId);
      if (!rec) continue;
      calories += rec.calories;
      protein += rec.protein;
      carbs += rec.carbs;
      fiber += rec.fiber;
      count += 1;
    }
    return { day, calories, protein, carbs, fiber, count };
  }).filter((d) => d.count > 0);

  const daysPlanned = dailyTotals.length;
  const avgProtein = daysPlanned
    ? Math.round(dailyTotals.reduce((sum, d) => sum + d.protein, 0) / daysPlanned)
    : 0;
  const avgFiber = daysPlanned
    ? Math.round(dailyTotals.reduce((sum, d) => sum + d.fiber, 0) / daysPlanned)
    : 0;
  const avgCalories = daysPlanned
    ? Math.round(dailyTotals.reduce((sum, d) => sum + d.calories, 0) / daysPlanned)
    : 0;
  const avgCarbs = daysPlanned
    ? Math.round(dailyTotals.reduce((sum, d) => sum + d.carbs, 0) / daysPlanned)
    : 0;

  // Per-meal stats
  const uniquePlantSet = new Set<string>();
  let highProteinMeals = 0;
  let proteinAnchoredMeals = 0;
  let highFiberMeals = 0;
  let leanFillingMeals = 0;
  let lowerCarbMeals = 0;
  let plantForwardMeals = 0;

  for (const s of scopedSlots) {
    const recipe = getRecipeById(s.recipeId, s.recipeData);
    const nut = getEffectiveRecipeNutrition(recipe, profileId);
    if (nut) {
      if (nut.protein >= 35) highProteinMeals += 1;
      if (nut.protein >= 25) proteinAnchoredMeals += 1;
      if (nut.fiber >= 10) highFiberMeals += 1;
      if (nut.protein >= 25 && nut.calories <= 550) leanFillingMeals += 1;
      if (nut.carbs <= 40) lowerCarbMeals += 1;
    }
    if (recipe) {
      const labels = recipe.dietaryLabels.map((l) => l.toLowerCase());
      const hasPlantLabel = labels.some((l) => l.includes('vegan') || l.includes('vegetarian'));
      const plantIngs = recipe.ingredients.filter((i) => isPlantOrLegumeIngredient(i.name));
      plantIngs.forEach((i) => uniquePlantSet.add(i.name.toLowerCase()));
      if (hasPlantLabel || plantIngs.length >= 4) plantForwardMeals += 1;
      // Also count extra tweak plant ingredients if viewing via shared tweaks
      if (!usingPersonal && profileId !== 'family') {
        const tweak = recipe.memberTweaks?.find((t) => t.memberId === profileId);
        tweak?.extraIngredients?.forEach((i) => {
          if (isPlantOrLegumeIngredient(i.name)) uniquePlantSet.add(i.name.toLowerCase());
        });
      }
    }
  }

  const mealsPlanned = scopedSlots.length;
  const mealsCooked = scopedSlots.filter((s) => s.cooked).length;
  const plantDiversity = uniquePlantSet.size;

  let items: SpecialisedGoalItem[];

  switch (archetypeId) {
    case 'bodybuilder':
      items = [
        makeGoalItem({
          id: 'bb-protein',
          title: 'Daily protein target',
          description: `Average daily protein toward your ${archetypeLabel} goal.`,
          current: avgProtein,
          target: proteinTarget,
          unit: 'g',
          tone: 'protein',
          tip: 'Add Breakfast/Lunch slots or protein tweaks (eggs, Greek yogurt, extra tofu/salmon) to close the gap.',
        }),
        makeGoalItem({
          id: 'bb-meals',
          title: 'High-protein meals (35g+)',
          description: 'Meals built around 35g+ protein to drive muscle recovery.',
          current: highProteinMeals,
          target: 5,
          unit: 'meals',
          tone: 'specialty',
          tip: 'Boost shared dinners with a side serving tweak or swap one slot to a high-protein dish.',
        }),
        makeGoalItem({
          id: 'bb-calories',
          title: 'Recovery calorie target',
          description: 'Daily planned calories supporting lean mass and training.',
          current: avgCalories,
          target: calorieTarget,
          unit: 'kcal',
          tone: 'calories',
          tip: 'Add extra rice, potatoes, or a second protein meal to meet full-day energy needs.',
        }),
        makeGoalItem({
          id: 'bb-fiber',
          title: 'Digestion fibre floor',
          description: 'Enough fibre to support high-protein digestion daily.',
          current: avgFiber,
          target: fiberTarget,
          unit: 'g',
          tone: 'fiber',
          tip: 'Pair lifting meals with broccoli, spinach, oats, or chickpeas.',
        }),
      ];
      break;

    case 'fat-loss':
      items = [
        makeGoalItem({
          id: 'fl-calories',
          title: 'Calorie budget target',
          description: 'Keep planned daily intake at or below your cut target.',
          current: avgCalories,
          target: calorieTarget,
          unit: 'kcal',
          tone: 'calories',
          lowerIsBetter: true,
          tip: 'Swap higher-starch sides for leafy greens or choose lighter sauces.',
        }),
        makeGoalItem({
          id: 'fl-protein',
          title: 'Muscle-protecting protein',
          description: 'Keep protein high so fat loss spares lean muscle.',
          current: avgProtein,
          target: proteinTarget,
          unit: 'g',
          tone: 'protein',
          tip: 'Anchor each meal with fish, eggs, tofu, beans, or Greek yogurt.',
        }),
        makeGoalItem({
          id: 'fl-fiber',
          title: 'Fullness fibre target',
          description: 'Daily fibre to stay satisfied on fewer calories.',
          current: avgFiber,
          target: fiberTarget,
          unit: 'g',
          tone: 'fiber',
          tip: 'Double up on broccoli, snap peas, spinach, or canned chickpeas.',
        }),
        makeGoalItem({
          id: 'fl-lean-meals',
          title: 'Light & filling meals',
          description: 'Meals with 25g+ protein and 550 kcal or fewer.',
          current: leanFillingMeals,
          target: 5,
          unit: 'meals',
          tone: 'specialty',
          tip: 'Adjust portion sizes or use a lighter starch serving on shared dinners.',
        }),
      ];
      break;

    case 'gut-health':
      items = [
        makeGoalItem({
          id: 'gh-fiber',
          title: 'Daily fibre target',
          description: 'Average daily fibre from beans, greens, veg, and grains.',
          current: avgFiber,
          target: fiberTarget,
          unit: 'g',
          tone: 'fiber',
          tip: 'Fold canned chickpeas, extra greens, or snap peas into bowls at plating.',
        }),
        makeGoalItem({
          id: 'gh-diversity',
          title: 'Plant & legume diversity',
          description: 'Unique vegetables, legumes, fruits, and herbs this week.',
          current: plantDiversity,
          target: 8,
          unit: 'plants',
          tone: 'specialty',
          tip: 'Add a new vegetable topping or mixed herb garnish to upcoming meals.',
        }),
        makeGoalItem({
          id: 'gh-fiber-meals',
          title: 'Fibre-rich meals (10g+)',
          description: 'Planned meals delivering at least 10g fibre per serving.',
          current: highFiberMeals,
          target: 5,
          unit: 'meals',
          tone: 'fiber',
          tip: 'Choose chickpea, lentil, broccoli, or tofu stir-fry dishes.',
        }),
        makeGoalItem({
          id: 'gh-protein',
          title: 'Steady protein base',
          description: 'Balanced daily protein alongside high-fibre plant foods.',
          current: avgProtein,
          target: proteinTarget,
          unit: 'g',
          tone: 'protein',
          tip: 'Include eggs, yogurt, salmon, or extra tofu to stay energized.',
        }),
      ];
      break;

    case 'endurance': {
      const carbTarget = Math.round((calorieTarget * 0.55) / 4);
      items = [
        makeGoalItem({
          id: 'en-carbs',
          title: 'Endurance carb fuel',
          description: 'Estimated daily carbs (~55% of calories) to refill glycogen.',
          current: avgCarbs,
          target: carbTarget,
          unit: 'g',
          tone: 'calories',
          tip: 'Add extra rice, pasta, sourdough, or oats around longer training days.',
        }),
        makeGoalItem({
          id: 'en-protein',
          title: 'Recovery protein target',
          description: 'Daily protein to repair muscles after runs or rides.',
          current: avgProtein,
          target: proteinTarget,
          unit: 'g',
          tone: 'protein',
          tip: 'Pair carb-rich meals with salmon, eggs, Greek yogurt, or tofu.',
        }),
        makeGoalItem({
          id: 'en-calories',
          title: 'Training energy target',
          description: 'Daily intake matching active mileage weeks.',
          current: avgCalories,
          target: calorieTarget,
          unit: 'kcal',
          tone: 'specialty',
          tip: 'Schedule Breakfast and Lunch slots for full-day fuel tracking.',
        }),
        makeGoalItem({
          id: 'en-fiber',
          title: 'Balanced fibre target',
          description: 'Consistent everyday fibre without heavy digestion load.',
          current: avgFiber,
          target: fiberTarget,
          unit: 'g',
          tone: 'fiber',
          tip: 'Keep colourful veg in dinner bowls and ease up right before race day.',
        }),
      ];
      break;
    }

    case 'lower-carb':
      items = [
        makeGoalItem({
          id: 'lc-protein',
          title: 'Daily protein target',
          description: 'Protein-first plates for steady satiety and energy.',
          current: avgProtein,
          target: proteinTarget,
          unit: 'g',
          tone: 'protein',
          tip: 'Top dishes with eggs, salmon, tofu, or feta.',
        }),
        makeGoalItem({
          id: 'lc-meals',
          title: 'Lower-carb meals (≤40g)',
          description: 'Planned meals staying modest in starches and sugars.',
          current: lowerCarbMeals,
          target: 5,
          unit: 'meals',
          tone: 'specialty',
          tip: 'Halve the rice or pasta portion and double roasted broccoli or spinach.',
        }),
        makeGoalItem({
          id: 'lc-fiber',
          title: 'Blood-sugar fibre goal',
          description: 'High non-starchy veg fibre to flatten energy spikes.',
          current: avgFiber,
          target: fiberTarget,
          unit: 'g',
          tone: 'fiber',
          tip: 'Load up on broccoli, peppers, tomatoes, and leafy greens.',
        }),
        makeGoalItem({
          id: 'lc-calories',
          title: 'Calorie alignment',
          description: 'Keep daily intake aligned with your steady energy plan.',
          current: avgCalories,
          target: calorieTarget,
          unit: 'kcal',
          tone: 'calories',
          lowerIsBetter: true,
          tip: 'Balance olive oil, feta, and avocado portions cleanly.',
        }),
      ];
      break;

    case 'plant-performance':
      items = [
        makeGoalItem({
          id: 'pp-protein',
          title: 'Plant protein target',
          description: 'Daily protein from tofu, legumes, whole grains, and veg.',
          current: avgProtein,
          target: proteinTarget,
          unit: 'g',
          tone: 'protein',
          tip: 'Double up on firm tofu, chickpeas, or beans in serving tweaks.',
        }),
        makeGoalItem({
          id: 'pp-fiber',
          title: 'Daily fibre target',
          description: 'Plant-powered fibre for recovery and fullness.',
          current: avgFiber,
          target: fiberTarget,
          unit: 'g',
          tone: 'fiber',
          tip: 'Combine leafy greens, snap peas, and legumes every day.',
        }),
        makeGoalItem({
          id: 'pp-meals',
          title: 'Plant-forward meals',
          description: 'Vegetarian, vegan, or vegetable-packed meals this week.',
          current: plantForwardMeals,
          target: 5,
          unit: 'meals',
          tone: 'specialty',
          tip: 'Try crispy tofu stir-fry or warm chickpea skillet rotations.',
        }),
        makeGoalItem({
          id: 'pp-diversity',
          title: 'Whole-plant variety',
          description: 'Unique produce, grains, and legumes rotated this week.',
          current: plantDiversity,
          target: 8,
          unit: 'plants',
          tone: 'fiber',
          tip: 'Swap a different green or pepper into midweek bowls.',
        }),
      ];
      break;

    case 'healthy-ageing':
      items = [
        makeGoalItem({
          id: 'ha-protein',
          title: 'Muscle-support protein',
          description: 'Steady daily protein to protect strength and mobility.',
          current: avgProtein,
          target: proteinTarget,
          unit: 'g',
          tone: 'protein',
          tip: 'Include salmon, eggs, Greek yogurt, or tofu across main meals.',
        }),
        makeGoalItem({
          id: 'ha-anchored',
          title: 'Protein-anchored meals (25g+)',
          description: 'Meals delivering at least 25g protein per serving.',
          current: proteinAnchoredMeals,
          target: 4,
          unit: 'meals',
          tone: 'specialty',
          tip: 'Boost light dinners with a poached egg or extra fish portion.',
        }),
        makeGoalItem({
          id: 'ha-fiber',
          title: 'Gentle fibre target',
          description: 'Daily fibre supporting digestion and heart health.',
          current: avgFiber,
          target: fiberTarget,
          unit: 'g',
          tone: 'fiber',
          tip: 'Pair meals with cooked greens, chickpeas, or tender broccoli.',
        }),
        makeGoalItem({
          id: 'ha-cooked',
          title: 'Home-cooked meals',
          description: 'Whole-food dinners marked cooked this week.',
          current: mealsCooked,
          target: 5,
          unit: 'meals',
          tone: 'calories',
          tip: 'Check off meals on the Meal Planner as you cook them.',
        }),
      ];
      break;

    default:
      items = [
        makeGoalItem({
          id: 'bal-protein',
          title: 'Daily protein target',
          description: 'Well-rounded protein supporting everyday family energy.',
          current: avgProtein,
          target: proteinTarget,
          unit: 'g',
          tone: 'protein',
          tip: 'Add Breakfast or Lunch meals for a complete daily picture.',
        }),
        makeGoalItem({
          id: 'bal-fiber',
          title: 'Daily fibre target',
          description: 'Colourful veg, legumes, and whole grains each day.',
          current: avgFiber,
          target: fiberTarget,
          unit: 'g',
          tone: 'fiber',
          tip: 'Toss extra spinach, broccoli, or chickpeas into family sauces.',
        }),
        makeGoalItem({
          id: 'bal-planned',
          title: 'Balanced meals planned',
          description: 'Keep the week organized with home-cooked meals.',
          current: mealsPlanned,
          target: 5,
          unit: 'meals',
          tone: 'specialty',
          tip: 'Use Generate Weekly Plan to fill out the rest of the week.',
        }),
        makeGoalItem({
          id: 'bal-cooked',
          title: 'Meals cooked together',
          description: 'Track home-cooked dishes completed on your planner.',
          current: mealsCooked,
          target: 4,
          unit: 'meals',
          tone: 'calories',
          tip: 'Tap the check icon on any Meal Planner card when dinner is served.',
        }),
      ];
      break;
  }

  return {
    profileId,
    profileName,
    archetypeId,
    archetypeLabel,
    goals,
    planSourceLabel,
    daysPlanned,
    mealsPlanned,
    mealsCooked,
    avgProtein,
    avgFiber,
    avgCalories,
    avgCarbs,
    goalsMetCount: items.filter((i) => i.met).length,
    items,
    scopedSlots,
  };
}
