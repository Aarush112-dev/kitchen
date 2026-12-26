import type {
  MealPlanSlot,
  NutritionGoalFocus,
  NutritionGoalTier,
  NutritionGoals,
  Recipe,
} from '../types';

export interface MacroGoalOption {
  tier: NutritionGoalTier;
  label: string;
  note: string;
  dailyProteinGrams: number;
  dailyFiberGrams: number;
  dailyCalories: number;
  macroSplit: string;
}

export interface GoalArchetype {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  focus: NutritionGoalFocus;
  rangeSummary: string;
  options: MacroGoalOption[];
}

export const GOAL_ARCHETYPES: GoalArchetype[] = [
  {
    id: 'bodybuilder',
    label: 'Bodybuilding & Muscle Gain',
    shortLabel: 'Bodybuilding',
    description: 'High protein to build and recover lean muscle after strength training.',
    focus: 'high-protein',
    rangeSummary: '150–210g protein',
    options: [
      {
        tier: 'starter',
        label: 'Lean Recomp',
        note: 'Steady muscle gain with minimal fat gain',
        dailyProteinGrams: 150,
        dailyFiberGrams: 30,
        dailyCalories: 2500,
        macroSplit: '24% P · 48% C · 28% F',
      },
      {
        tier: 'recommended',
        label: 'Classic Bulk',
        note: 'Recommended target for most lifters (~2g/kg)',
        dailyProteinGrams: 180,
        dailyFiberGrams: 34,
        dailyCalories: 2850,
        macroSplit: '25% P · 49% C · 26% F',
      },
      {
        tier: 'intensive',
        label: 'Heavy Training',
        note: 'Higher protein & carbs for intense lifting',
        dailyProteinGrams: 210,
        dailyFiberGrams: 38,
        dailyCalories: 3200,
        macroSplit: '26% P · 50% C · 24% F',
      },
    ],
  },
  {
    id: 'fat-loss',
    label: 'Weight Loss & Fat Cut',
    shortLabel: 'Fat Cut',
    description: 'Keep protein and fibre high so meals stay filling on fewer calories.',
    focus: 'protein-and-fiber',
    rangeSummary: '120–155g P · 30–38g fib',
    options: [
      {
        tier: 'starter',
        label: 'Gentle Cut',
        note: 'Sustainable everyday calorie deficit',
        dailyProteinGrams: 120,
        dailyFiberGrams: 30,
        dailyCalories: 1850,
        macroSplit: '26% P · 44% C · 30% F',
      },
      {
        tier: 'recommended',
        label: 'Lean Cut',
        note: 'Protects muscle while keeping hunger low',
        dailyProteinGrams: 140,
        dailyFiberGrams: 34,
        dailyCalories: 1650,
        macroSplit: '34% P · 38% C · 28% F',
      },
      {
        tier: 'intensive',
        label: 'Aggressive Cut',
        note: 'Maximum fullness and protein retention',
        dailyProteinGrams: 155,
        dailyFiberGrams: 38,
        dailyCalories: 1500,
        macroSplit: '41% P · 34% C · 25% F',
      },
    ],
  },
  {
    id: 'gut-health',
    label: 'Gut Health & High Fibre',
    shortLabel: 'Gut Health',
    description: 'Plant-rich meals built on beans, lentils, greens, oats, and whole grains.',
    focus: 'high-fiber',
    rangeSummary: '32–48g fibre',
    options: [
      {
        tier: 'starter',
        label: 'Daily Reset',
        note: 'Comfortable ramp-up for everyday digestion',
        dailyProteinGrams: 85,
        dailyFiberGrams: 32,
        dailyCalories: 2000,
        macroSplit: '17% P · 55% C · 28% F',
      },
      {
        tier: 'recommended',
        label: 'High Fibre Focus',
        note: 'Hits optimal plant diversity and fullness',
        dailyProteinGrams: 95,
        dailyFiberGrams: 40,
        dailyCalories: 2050,
        macroSplit: '19% P · 54% C · 27% F',
      },
      {
        tier: 'intensive',
        label: 'Microbiome Boost',
        note: 'Legume- and vegetable-packed meals daily',
        dailyProteinGrams: 105,
        dailyFiberGrams: 48,
        dailyCalories: 2150,
        macroSplit: '20% P · 55% C · 25% F',
      },
    ],
  },
  {
    id: 'endurance',
    label: 'Endurance & Runners',
    shortLabel: 'Endurance',
    description: 'Smart carbs to fuel long sessions paired with steady recovery protein.',
    focus: 'balanced',
    rangeSummary: '105–140g P · high carb',
    options: [
      {
        tier: 'starter',
        label: 'Active Runner',
        note: 'Great for 3–4 runs or rides per week',
        dailyProteinGrams: 105,
        dailyFiberGrams: 30,
        dailyCalories: 2400,
        macroSplit: '18% P · 56% C · 26% F',
      },
      {
        tier: 'recommended',
        label: 'Half-Marathon Prep',
        note: 'Balanced glycogen fuel and recovery protein',
        dailyProteinGrams: 125,
        dailyFiberGrams: 34,
        dailyCalories: 2700,
        macroSplit: '19% P · 58% C · 23% F',
      },
      {
        tier: 'intensive',
        label: 'Peak Endurance',
        note: 'High energy intake for heavy mileage weeks',
        dailyProteinGrams: 140,
        dailyFiberGrams: 36,
        dailyCalories: 3100,
        macroSplit: '18% P · 60% C · 22% F',
      },
    ],
  },
  {
    id: 'balanced',
    label: 'Everyday Family Balance',
    shortLabel: 'Family Balance',
    description: 'Well-rounded, kid-friendly dinners with steady energy and vegetables.',
    focus: 'balanced',
    rangeSummary: '80–110g P · 25–35g fib',
    options: [
      {
        tier: 'starter',
        label: 'Light & Easy',
        note: 'Simple everyday portions for busy weeks',
        dailyProteinGrams: 80,
        dailyFiberGrams: 25,
        dailyCalories: 1900,
        macroSplit: '17% P · 50% C · 33% F',
      },
      {
        tier: 'recommended',
        label: 'Balanced Classic',
        note: 'All-round family nutrition benchmark',
        dailyProteinGrams: 95,
        dailyFiberGrams: 30,
        dailyCalories: 2050,
        macroSplit: '19% P · 50% C · 31% F',
      },
      {
        tier: 'intensive',
        label: 'Active Family',
        note: 'Extra protein & fibre for sporty households',
        dailyProteinGrams: 110,
        dailyFiberGrams: 35,
        dailyCalories: 2250,
        macroSplit: '20% P · 50% C · 30% F',
      },
    ],
  },
  {
    id: 'lower-carb',
    label: 'Lower Carb & Steady Energy',
    shortLabel: 'Lower Carb',
    description: 'Fewer refined starches, more leafy greens, healthy fats, and protein.',
    focus: 'lower-carb',
    rangeSummary: '110–150g P · low starch',
    options: [
      {
        tier: 'starter',
        label: 'Moderate Lower-Carb',
        note: 'Swap white rice/pasta for veg & whole grains',
        dailyProteinGrams: 110,
        dailyFiberGrams: 28,
        dailyCalories: 1950,
        macroSplit: '23% P · 30% C · 47% F',
      },
      {
        tier: 'recommended',
        label: 'Steady Blood Sugar',
        note: 'High fibre and protein to flatten spikes',
        dailyProteinGrams: 130,
        dailyFiberGrams: 32,
        dailyCalories: 1850,
        macroSplit: '28% P · 24% C · 48% F',
      },
      {
        tier: 'intensive',
        label: 'Strict Low-Carb',
        note: 'Protein, greens, and healthy fats first',
        dailyProteinGrams: 150,
        dailyFiberGrams: 36,
        dailyCalories: 1800,
        macroSplit: '33% P · 18% C · 49% F',
      },
    ],
  },
  {
    id: 'plant-performance',
    label: 'Plant-Based Performance',
    shortLabel: 'Plant-Based',
    description: 'Hits athletic protein and fibre goals using tofu, lentils, chickpeas, and grains.',
    focus: 'protein-and-fiber',
    rangeSummary: '100–140g P · 36–48g fib',
    options: [
      {
        tier: 'starter',
        label: 'Everyday Plant',
        note: 'Balanced vegan/vegetarian protein staples',
        dailyProteinGrams: 100,
        dailyFiberGrams: 36,
        dailyCalories: 2050,
        macroSplit: '20% P · 54% C · 26% F',
      },
      {
        tier: 'recommended',
        label: 'Plant Athlete',
        note: 'Strong legume & soy protein at every meal',
        dailyProteinGrams: 120,
        dailyFiberGrams: 42,
        dailyCalories: 2200,
        macroSplit: '22% P · 52% C · 26% F',
      },
      {
        tier: 'intensive',
        label: 'Plant Strength',
        note: 'High-protein plant fuel for lifting & sports',
        dailyProteinGrams: 140,
        dailyFiberGrams: 48,
        dailyCalories: 2450,
        macroSplit: '23% P · 52% C · 25% F',
      },
    ],
  },
  {
    id: 'healthy-ageing',
    label: 'Healthy Ageing & Strength',
    shortLabel: 'Healthy Ageing',
    description: 'Supports muscle retention, bone health, and digestion with gentle whole foods.',
    focus: 'protein-and-fiber',
    rangeSummary: '100–130g P · 28–36g fib',
    options: [
      {
        tier: 'starter',
        label: 'Everyday Vitality',
        note: 'Steady protein with anti-inflammatory greens',
        dailyProteinGrams: 100,
        dailyFiberGrams: 28,
        dailyCalories: 1850,
        macroSplit: '22% P · 46% C · 32% F',
      },
      {
        tier: 'recommended',
        label: 'Strength Maintenance',
        note: 'Recommended target to preserve lean mass',
        dailyProteinGrams: 115,
        dailyFiberGrams: 32,
        dailyCalories: 1950,
        macroSplit: '24% P · 45% C · 31% F',
      },
      {
        tier: 'intensive',
        label: 'Active Longevity',
        note: 'Extra protein & fibre for active older adults',
        dailyProteinGrams: 130,
        dailyFiberGrams: 36,
        dailyCalories: 2050,
        macroSplit: '25% P · 45% C · 30% F',
      },
    ],
  },
];

export function getArchetypeById(id?: string): GoalArchetype | undefined {
  if (!id) return undefined;
  return GOAL_ARCHETYPES.find((a) => a.id === id);
}

export function getGoalFocusLabel(focus?: NutritionGoalFocus, archetypeLabel?: string): string {
  if (archetypeLabel) return archetypeLabel;
  switch (focus) {
    case 'high-protein':
      return 'High Protein';
    case 'high-fiber':
      return 'High Fibre';
    case 'protein-and-fiber':
      return 'Protein + Fibre';
    case 'lower-carb':
      return 'Lower Carb';
    default:
      return 'Balanced';
  }
}

export function buildGoalsFromArchetypeOption(
  archetype: GoalArchetype,
  option: MacroGoalOption
): NutritionGoals {
  return {
    focus: archetype.focus,
    archetypeId: archetype.id,
    archetypeLabel: archetype.shortLabel,
    tier: option.tier,
    dailyProteinGrams: option.dailyProteinGrams,
    dailyFiberGrams: option.dailyFiberGrams,
    dailyCalories: option.dailyCalories,
  };
}

export interface DailyNutritionSummary {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  mealCount: number;
}

export function computeDayNutrition(
  slots: MealPlanSlot[],
  getRecipeById: (id: string, fallback?: Recipe) => Recipe | undefined
): DailyNutritionSummary {
  const totals: DailyNutritionSummary = {
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    fiber: 0,
    mealCount: 0,
  };
  for (const slot of slots) {
    const rec = getRecipeById(slot.recipeId, slot.recipeData);
    if (!rec?.nutrition) continue;
    totals.calories += Math.round(rec.nutrition.calories || 0);
    totals.protein += Math.round(rec.nutrition.protein || 0);
    totals.carbs += Math.round(rec.nutrition.carbs || 0);
    totals.fat += Math.round(rec.nutrition.fat || 0);
    totals.fiber += Math.round(rec.nutrition.fiber || 0);
    totals.mealCount += 1;
  }
  return totals;
}

export function formatGoalSummary(goals?: NutritionGoals): string {
  if (!goals) return '';
  const parts: string[] = [];
  if (goals.dailyProteinGrams && goals.dailyProteinGrams > 0) {
    parts.push(`${Math.round(goals.dailyProteinGrams)}g protein`);
  }
  if (goals.dailyFiberGrams && goals.dailyFiberGrams > 0) {
    parts.push(`${Math.round(goals.dailyFiberGrams)}g fibre`);
  }
  if (goals.dailyCalories && goals.dailyCalories > 0) {
    parts.push(`${Math.round(goals.dailyCalories)} kcal`);
  }
  return parts.join(' · ');
}
