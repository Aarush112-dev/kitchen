import { useState } from 'react';
import {
  Loader2,
  RefreshCw,
  Trash2,
  CheckCircle2,
  Sparkles,
  ShoppingBasket,
  Target,
  ChevronDown,
  ChevronUp,
  Users,
  Plus,
  SlidersHorizontal,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { apiBalanceFamilyPlan, apiGenerateWeekPlan } from '../lib/api';
import { computeRecipeMatch, daysUntilExpiry, matchIngredientStatus } from '../lib/ingredientMatch';
import { DAYS_OF_WEEK } from '../lib/seedData';
import { pickRecipeImage } from '../lib/images';
import {
  computeDayNutrition,
  formatGoalSummary,
  getGoalFocusLabel,
} from '../lib/nutritionGoals';
import type { DayOfWeek, MealPlanSlot, MealType, NutritionGoals, Recipe } from '../types';
import { MacroPieChart } from '../components/MacroPieChart';
import { NutritionGoalPicker } from '../components/NutritionGoalPicker';

const MEAL_TYPES: MealType[] = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

export function PlannerPage() {
  const {
    state,
    activeMemberId,
    setActiveMemberId,
    activeMember,
    effectiveProfile,
    activeMealPlan,
    updateActiveNutritionGoals,
    updateMultipleRecipeMemberTweaks,
    replaceMealPlan,
    assignMealToSlot,
    moveMealSlot,
    updateMealSlotServings,
    removeMealSlot,
    markRecipeCooked,
    setSelectedRecipe,
    getRecipeById,
    setActivePage,
    pushToast,
  } = usePantry();

  const [selectedMealTypes, setSelectedMealTypes] = useState<MealType[]>(['Dinner']);
  const [generatingWeek, setGeneratingWeek] = useState(false);
  const [regenSlotKey, setRegenSlotKey] = useState<string | null>(null);
  const [draggedSlotId, setDraggedSlotId] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [tips, setTips] = useState<string[]>([]);
  const [summary, setSummary] = useState<string>('');
  const [showIngredientsSummary, setShowIngredientsSummary] = useState(false);
  const [goalPickerOpen, setGoalPickerOpen] = useState(false);
  const [balanceForFamily, setBalanceForFamily] = useState(true);
  const [balancingPlan, setBalancingPlan] = useState(false);
  const [prioritizeInventory, setPrioritizeInventory] = useState(true);
  const [mustUseItems, setMustUseItems] = useState<string[]>([]);

  const activeGoals: NutritionGoals = effectiveProfile.nutritionGoals || {
    focus: 'balanced',
    archetypeId: 'balanced',
    archetypeLabel: 'Family Balance',
    tier: 'recommended',
    dailyProteinGrams: 95,
    dailyFiberGrams: 30,
    dailyCalories: 2050,
  };

  const toggleMealType = (type: MealType) => {
    setSelectedMealTypes((prev) =>
      prev.includes(type) ? (prev.length > 1 ? prev.filter((t) => t !== type) : prev) : [...prev, type]
    );
  };

  const goalLabel = getGoalFocusLabel(activeGoals.focus, activeGoals.archetypeLabel);
  const profileDisplayLabel = activeMember ? activeMember.name : 'Shared Family';

  const isSharedFamily = activeMemberId === 'family';
  const householdMembers = state.profile.householdMembers;

  const handleBalanceCurrentPlan = async () => {
    if (householdMembers.length === 0 || activeMealPlan.length === 0) return;
    setBalancingPlan(true);
    try {
      const seen = new Set<string>();
      const uniqueMeals: Array<{
        recipeId: string;
        title: string;
        ingredients: string[];
        nutrition?: Recipe['nutrition'];
      }> = [];
      for (const slot of activeMealPlan) {
        if (seen.has(slot.recipeId)) continue;
        const rec = getRecipeById(slot.recipeId, slot.recipeData);
        if (!rec) continue;
        seen.add(slot.recipeId);
        uniqueMeals.push({
          recipeId: rec.id,
          title: rec.title,
          ingredients: rec.ingredients.map((i) => `${i.name} (${i.quantity} ${i.unit})`.trim()),
          nutrition: rec.nutrition,
        });
      }
      if (uniqueMeals.length === 0) return;

      const res = await apiBalanceFamilyPlan({
        meals: uniqueMeals,
        members: householdMembers,
        inventory: state.inventory,
      });
      updateMultipleRecipeMemberTweaks(res.updates);
      if (res.summary) setSummary(res.summary);
      pushToast({
        title: 'Shared meals balanced',
        description: `Added tailored serving tweaks for ${householdMembers.length} family members across ${res.updates.length} meal${res.updates.length === 1 ? '' : 's'}.`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Could not balance meals',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setBalancingPlan(false);
    }
  };

  const handleGenerateWeek = async () => {
    setGeneratingWeek(true);
    try {
      const shouldBalance = isSharedFamily && balanceForFamily && householdMembers.length > 0;
      const customNote =
        activeGoals.archetypeLabel || (activeGoals.focus && activeGoals.focus !== 'balanced')
          ? `Specialize this plan for ${profileDisplayLabel}'s ${goalLabel} goal (${activeGoals.dailyProteinGrams || 0}g protein/day, ${activeGoals.dailyFiberGrams || 0}g fibre/day${activeGoals.dailyCalories ? `, ~${activeGoals.dailyCalories} kcal/day` : ''}).`
          : undefined;
      const res = await apiGenerateWeekPlan({
        inventory: state.inventory,
        profile: { ...effectiveProfile, nutritionGoals: activeGoals },
        mealTypes: selectedMealTypes,
        customNote,
        balanceForFamily: shouldBalance,
        prioritizeInventory,
        mustUseItems,
      });
      const newRecipes: Recipe[] = [];
      const newSlots: MealPlanSlot[] = [];
      res.meals.forEach((entry, idx) => {
        const rec: Recipe = {
          ...entry.recipe,
          id: `rec-wk-${Date.now().toString(36)}-${idx}`,
          imageUrl: pickRecipeImage(entry.recipe.cuisine, entry.recipe.title),
          isFavorite: false,
          timesCooked: 0,
          createdAt: new Date().toISOString(),
        };
        newRecipes.push(rec);
        newSlots.push({
          id: `slot-${entry.day.toLowerCase().slice(0, 3)}-${entry.mealType.toLowerCase().slice(0, 2)}`,
          day: entry.day,
          mealType: entry.mealType,
          recipeId: rec.id,
          recipeTitle: rec.title,
          servings: effectiveProfile.householdSize,
          cooked: false,
          recipeData: rec,
        });
      });
      replaceMealPlan(newSlots, newRecipes, activeMemberId);
      setSummary(res.summary);
      setTips(res.wasteSavingTips);
    } catch (err) {
      pushToast({
        title: 'Could not generate weekly plan',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setGeneratingWeek(false);
    }
  };

  const handleRegenerateSlot = async (day: DayOfWeek, mealType: MealType) => {
    const key = `${day}-${mealType}`;
    setRegenSlotKey(key);
    try {
      const shouldBalance = isSharedFamily && balanceForFamily && householdMembers.length > 0;
      const res = await apiGenerateWeekPlan({
        inventory: state.inventory,
        profile: { ...effectiveProfile, nutritionGoals: activeGoals },
        mealTypes: [mealType],
        targetDay: day,
        customNote: `Pick a different dish for ${profileDisplayLabel} from what is already on their week plan.`,
        balanceForFamily: shouldBalance,
        prioritizeInventory,
        mustUseItems,
      });
      const first = res.meals[0];
      if (first) {
        const rec: Recipe = {
          ...first.recipe,
          id: `rec-slot-${Date.now().toString(36)}`,
          imageUrl: pickRecipeImage(first.recipe.cuisine, first.recipe.title),
          isFavorite: false,
          timesCooked: 0,
        };
        assignMealToSlot(day, mealType, rec, effectiveProfile.householdSize, activeMemberId);
      }
    } catch (err) {
      pushToast({
        title: 'Slot regeneration failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setRegenSlotKey(null);
    }
  };

  // Prioritize fridge/pantry items sorted soonest-to-expire first
  const priorityCandidates = [...state.inventory]
    .map((item) => ({ item, days: daysUntilExpiry(item.expiryDate) }))
    .sort((a, b) => {
      if (a.days !== null && b.days !== null) return a.days - b.days;
      if (a.days !== null) return -1;
      if (b.days !== null) return 1;
      return a.item.area === 'Fridge' && b.item.area !== 'Fridge' ? -1 : 0;
    })
    .slice(0, 10);

  const expiringNamesLower = new Set(
    state.inventory
      .filter((i) => {
        const d = daysUntilExpiry(i.expiryDate);
        return d !== null && d <= 3;
      })
      .map((i) => i.name.toLowerCase())
  );

  const toggleMustUse = (name: string) => {
    setMustUseItems((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  // Aggregate unique ingredients needed across the active profile's week
  const weeklyIngredients = (() => {
    const map = new Map<string, { name: string; count: number; sampleQty: string; status: 'available' | 'partial' | 'missing' }>();
    for (const slot of activeMealPlan) {
      const rec = getRecipeById(slot.recipeId, slot.recipeData);
      if (!rec) continue;
      for (const ing of rec.ingredients) {
        const k = ing.name.toLowerCase();
        const prev = map.get(k);
        if (prev) prev.count += 1;
        else {
          map.set(k, {
            name: ing.name,
            count: 1,
            sampleQty: `${ing.quantity} ${ing.unit}`.trim(),
            status: matchIngredientStatus(ing, state.inventory),
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  })();

  // Average planned nutrition per planned day
  const plannedDayStats = (() => {
    const dayTotals = DAYS_OF_WEEK.map((day) =>
      computeDayNutrition(
        activeMealPlan.filter((s) => s.day === day),
        getRecipeById
      )
    ).filter((d) => d.mealCount > 0);
    if (dayTotals.length === 0) {
      return { daysCount: 0, avgProtein: 0, avgFiber: 0, avgCalories: 0 };
    }
    const sum = dayTotals.reduce(
      (acc, d) => ({
        protein: acc.protein + d.protein,
        fiber: acc.fiber + d.fiber,
        calories: acc.calories + d.calories,
      }),
      { protein: 0, fiber: 0, calories: 0 }
    );
    return {
      daysCount: dayTotals.length,
      avgProtein: Math.round(sum.protein / dayTotals.length),
      avgFiber: Math.round(sum.fiber / dayTotals.length),
      avgCalories: Math.round(sum.calories / dayTotals.length),
    };
  })();

  const proteinTarget = Math.max(0, Math.round(activeGoals.dailyProteinGrams || 0));
  const fiberTarget = Math.max(0, Math.round(activeGoals.dailyFiberGrams || 0));
  const calorieTarget = Math.max(0, Math.round(activeGoals.dailyCalories || 0));

  const proteinPct = proteinTarget > 0 ? Math.min(100, Math.round((plannedDayStats.avgProtein / proteinTarget) * 100)) : 0;
  const fiberPct = fiberTarget > 0 ? Math.min(100, Math.round((plannedDayStats.avgFiber / fiberTarget) * 100)) : 0;
  const caloriePct = calorieTarget > 0 ? Math.min(100, Math.round((plannedDayStats.avgCalories / calorieTarget) * 100)) : 0;

  return (
    <div className="space-y-8">
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1d1a39]">Meal Planner</h1>
          <p className="text-[15px] text-[#56526d] mt-1">
            Drag meals between days to rearrange. Generated plans reuse perishable ingredients to minimize food waste.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={() => setShowIngredientsSummary((v) => !v)}
            className="rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-4 py-2.5 text-sm font-medium text-[#1d1a39] hover:bg-white transition-colors whitespace-nowrap"
          >
            {showIngredientsSummary ? 'Hide Week Ingredients' : 'Week Ingredients'}
          </button>
          <button
            onClick={() => setActivePage('shopping')}
            className="inline-flex items-center gap-2 rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-4 py-2.5 text-sm font-medium text-[#1d1a39] hover:bg-white transition-colors whitespace-nowrap"
          >
            <ShoppingBasket className="h-4 w-4 text-[#2e5e3e]" />
            Shopping List
          </button>
        </div>
      </section>

      {/* Family Profile Tabs */}
      <section className="flex flex-wrap items-center gap-2 rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-2.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#56526d] px-2">
          <Users className="h-3.5 w-3.5 text-[#2e5e3e]" />
          Profiles:
        </span>
        <button
          type="button"
          onClick={() => setActiveMemberId('family')}
          className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            activeMemberId === 'family'
              ? 'bg-[#1d1a39] text-white'
              : 'bg-[#f2f6ec] text-[#56526d] hover:text-[#1d1a39]'
          }`}
        >
          Shared Family
          <span className={`ml-1.5 text-[10px] tabular-nums ${activeMemberId === 'family' ? 'text-white/75' : 'text-[#78748f]'}`}>
            {state.mealPlan.filter((s) => !s.memberId || s.memberId === 'family').length}
          </span>
        </button>
        {state.profile.householdMembers.map((m) => {
          const active = activeMemberId === m.id;
          const count = state.mealPlan.filter((s) => s.memberId === m.id).length;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setActiveMemberId(m.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#2e5e3e] text-white'
                  : 'bg-[#f2f6ec] text-[#56526d] hover:text-[#1d1a39]'
              }`}
            >
              {m.name}
              {m.nutritionGoals?.archetypeLabel && (
                <span className={`ml-1.5 text-[10px] ${active ? 'text-white/80' : 'text-[#78748f]'}`}>
                  · {m.nutritionGoals.archetypeLabel}
                </span>
              )}
              <span className={`ml-1.5 text-[10px] tabular-nums ${active ? 'text-white/75' : 'text-[#78748f]'}`}>
                {count}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setActivePage('settings')}
          className="ml-auto inline-flex items-center gap-1 rounded-xl border border-dashed border-[#c2ccb8] px-3 py-2 text-xs font-medium text-[#56526d] hover:text-[#1d1a39] hover:border-[#2e5e3e] transition-colors whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          Manage profiles
        </button>
      </section>

      {/* Nutrition Goals & Specialization */}
      <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Target className="h-5 w-5 text-[#2e5e3e] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#1d1a39]">
                {profileDisplayLabel}&apos;s goal: {goalLabel}
              </h2>
              <p className="text-xs text-[#56526d] tabular-nums">
                {formatGoalSummary(activeGoals) || 'Choose a profile and recommended macro target'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setGoalPickerOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d7e1ce] bg-white px-3.5 py-2 text-xs font-medium text-[#1d1a39] hover:bg-[#f2f6ec] transition-colors self-start sm:self-auto whitespace-nowrap"
          >
            {goalPickerOpen ? 'Hide goal options' : 'Change goal profile'}
            {goalPickerOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Live planned daily progress bars */}
        {plannedDayStats.daysCount > 0 && (
          <div className="pt-3 border-t border-[#e5ede0] space-y-2">
            <p className="text-[11px] font-medium text-[#56526d]">
              Average per planned day ({plannedDayStats.daysCount} day{plannedDayStats.daysCount === 1 ? '' : 's'} planned · add Breakfast/Lunch for full-day totals)
            </p>
            <div className={`grid gap-3 ${calorieTarget > 0 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
              {proteinTarget > 0 && (
                <div className="space-y-1 tabular-nums">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1d1a39]">Protein</span>
                    <span className="text-[#56526d]">
                      <strong className="text-[#2e5e3e]">{plannedDayStats.avgProtein}g</strong> / {proteinTarget}g
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#e5ede0]">
                    <div className="h-full rounded-full bg-[#2e5e3e] transition-all duration-300" style={{ width: `${proteinPct}%` }} />
                  </div>
                </div>
              )}
              {fiberTarget > 0 && (
                <div className="space-y-1 tabular-nums">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1d1a39]">Fibre</span>
                    <span className="text-[#56526d]">
                      <strong className="text-[#2e5e3e]">{plannedDayStats.avgFiber}g</strong> / {fiberTarget}g
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#e5ede0]">
                    <div className="h-full rounded-full bg-[#5b9a72] transition-all duration-300" style={{ width: `${fiberPct}%` }} />
                  </div>
                </div>
              )}
              {calorieTarget > 0 && (
                <div className="space-y-1 tabular-nums">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1d1a39]">Calories</span>
                    <span className="text-[#56526d]">
                      <strong className="text-[#1d1a39]">{plannedDayStats.avgCalories}</strong> / {calorieTarget.toLocaleString()}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#e5ede0]">
                    <div className="h-full rounded-full bg-[#d9a441] transition-all duration-300" style={{ width: `${caloriePct}%` }} />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {goalPickerOpen && (
          <div className="pt-4 border-t border-[#e5ede0]">
            <NutritionGoalPicker
              value={activeGoals}
              onChange={(next) => updateActiveNutritionGoals(next)}
            />
          </div>
        )}
      </section>

      {/* Shared Family Meal Balancing Controls */}
      {isSharedFamily && householdMembers.length > 0 && (
        <section className="rounded-2xl bg-[#f2f6ec] border border-[#d7e1ce] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-[#2e5e3e] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[#1d1a39]">
                Shared meal balancing active
              </p>
              <p className="text-xs text-[#56526d]">
                One core recipe per meal, slightly altered at plating for{' '}
                {householdMembers
                  .map((m) =>
                    m.nutritionGoals?.archetypeLabel
                      ? `${m.name} (${m.nutritionGoals.archetypeLabel})`
                      : m.name
                  )
                  .join(', ')}.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1d1a39] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={balanceForFamily}
                onChange={(e) => setBalanceForFamily(e.target.checked)}
                className="h-4 w-4 accent-[#2e5e3e]"
              />
              Auto-tailor on generate
            </label>
            <button
              type="button"
              onClick={handleBalanceCurrentPlan}
              disabled={balancingPlan || activeMealPlan.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-3.5 py-2 text-xs font-medium text-[#1d1a39] hover:bg-white disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {balancingPlan ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2e5e3e]" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-[#2e5e3e]" />
              )}
              {balancingPlan ? 'Balancing...' : 'Balance current meals'}
            </button>
          </div>
        </section>
      )}

      {/* Fridge & Pantry First Controls */}
      {state.inventory.length > 0 && (
        <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[#1d1a39]">
                Prioritise fridge &amp; pantry items ({state.inventory.length} on hand)
              </p>
              <p className="text-xs text-[#56526d]">
                Tap items below to force them into your next generated plan—expiring items are scheduled earliest automatically.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1d1a39] cursor-pointer select-none shrink-0">
              <input
                type="checkbox"
                checked={prioritizeInventory}
                onChange={(e) => setPrioritizeInventory(e.target.checked)}
                className="h-4 w-4 accent-[#2e5e3e]"
              />
              Use kitchen items first
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {priorityCandidates.map(({ item, days }) => {
              const selected = mustUseItems.includes(item.name);
              const urgent = days !== null && days <= 3;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleMustUse(item.name)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors border tabular-nums ${
                    selected
                      ? 'bg-[#2e5e3e] text-white border-[#2e5e3e]'
                      : urgent
                        ? 'bg-[#fbf3d5] text-[#8a5a10] border-[#e7cc74] hover:bg-[#f6e8b5]'
                        : 'bg-[#f2f6ec] text-[#1d1a39] border-[#d7e1ce] hover:bg-[#e5ede0]'
                  }`}
                >
                  {item.name}
                  {days !== null && (
                    <span className={`ml-1 text-[10px] ${selected ? 'text-white/80' : ''}`}>
                      {days <= 0 ? '(today)' : `(${days}d)`}
                    </span>
                  )}
                </button>
              );
            })}
            {mustUseItems.length > 0 && (
              <button
                type="button"
                onClick={() => setMustUseItems([])}
                className="px-2 py-1 text-xs text-[#56526d] hover:text-[#1d1a39] underline"
              >
                Clear selected ({mustUseItems.length})
              </button>
            )}
          </div>
        </section>
      )}

      {/* AI Week Generator Bar */}
      <section className="rounded-2xl bg-[#e5ede0] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#56526d] mr-1">Include:</span>
          {MEAL_TYPES.map((type) => {
            const active = selectedMealTypes.includes(type);
            return (
              <button
                key={type}
                onClick={() => toggleMealType(type)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active ? 'bg-[#1d1a39] text-white' : 'bg-[#fcfbf6] text-[#56526d] hover:text-[#1d1a39]'
                }`}
              >
                {type}
              </button>
            );
          })}
        </div>
        <button
          onClick={handleGenerateWeek}
          disabled={generatingWeek}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2e5e3e] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#234930] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          {generatingWeek ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {generatingWeek
            ? 'Optimizing Week...'
            : activeGoals.focus && activeGoals.focus !== 'balanced'
              ? `Generate ${goalLabel} Plan`
              : 'Generate Weekly Plan'}
        </button>
      </section>

      {(summary || tips.length > 0) && (
        <section className="rounded-2xl bg-[#fbf3d5] p-5 space-y-2">
          {summary && <p className="text-sm font-medium text-[#1d1a39]">{summary}</p>}
          {tips.length > 0 && (
            <ul className="list-disc list-inside text-xs text-[#56526d] space-y-1">
              {tips.map((t, i) => <li key={i}>{t}</li>)}
            </ul>
          )}
        </section>
      )}

      {showIngredientsSummary && (
        <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-5 space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#1d1a39]">
            Ingredients used across your week ({weeklyIngredients.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-sm">
            {weeklyIngredients.map((item) => (
              <div key={item.name} className="flex items-center justify-between gap-2 border-b border-[#e5ede0] py-1.5">
                <span className="text-[#1d1a39] truncate">{item.name}</span>
                <span className="text-xs tabular-nums shrink-0">
                  <span
                    className={`font-medium mr-2 ${
                      item.status === 'available'
                        ? 'text-[#2e5e3e]'
                        : item.status === 'partial'
                          ? 'text-[#8a5a10]'
                          : 'text-[#a33226]'
                    }`}
                  >
                    {item.status === 'available' ? 'In kitchen' : item.status === 'partial' ? 'Partial' : 'Buy'}
                  </span>
                  <span className="text-[#56526d]">
                    {item.count > 1 ? `×${item.count} meals` : item.sampleQty}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Monday–Sunday Calendar Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-3">
        {DAYS_OF_WEEK.map((day) => {
          const daySlots = activeMealPlan.filter((s) => s.day === day);
          const dayTotals = computeDayNutrition(daySlots, getRecipeById);
          return (
          <div
            key={day}
            className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-3 flex flex-col gap-3 min-h-[260px]"
          >
            <div className="border-b border-[#e5ede0] pb-2">
              <h2 className="font-display text-base font-semibold text-[#1d1a39]">
                {day}
              </h2>
              {dayTotals.mealCount > 0 && (
                <p className="text-[10px] text-[#56526d] tabular-nums mt-0.5">
                  <span className="font-medium text-[#2e5e3e]">{dayTotals.protein}g P</span> ·{' '}
                  <span className="font-medium text-[#5b9a72]">{dayTotals.fiber}g Fib</span>
                </p>
              )}
            </div>
            <div className="space-y-2.5 flex-1">
              {MEAL_TYPES.filter(
                (mt) => selectedMealTypes.includes(mt) || activeMealPlan.some((s) => s.day === day && s.mealType === mt)
              ).map((mealType) => {
                const slotKey = `${day}-${mealType}`;
                const slot = activeMealPlan.find((s) => s.day === day && s.mealType === mealType);
                const isOver = dragOverKey === slotKey;
                const isRegen = regenSlotKey === slotKey;

                return (
                  <div
                    key={slotKey}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverKey(slotKey);
                    }}
                    onDragLeave={() => setDragOverKey(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverKey(null);
                      const dropped = draggedSlotId || e.dataTransfer.getData('text/plain');
                      if (dropped) moveMealSlot(dropped, day, mealType);
                      setDraggedSlotId(null);
                    }}
                    className={`rounded-xl p-2.5 transition-colors border ${
                      isOver
                        ? 'border-[#2e5e3e] bg-[#e0ece2]'
                        : slot
                          ? 'border-[#e5ede0] bg-[#f6f4ec]'
                          : 'border-dashed border-[#d7e1ce] bg-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-medium text-[#78748f]">
                      <span>{mealType}</span>
                      <button
                        onClick={() => handleRegenerateSlot(day, mealType)}
                        disabled={isRegen}
                        title={`Generate ${mealType} for ${day}`}
                        className="text-[#2e5e3e] hover:underline inline-flex items-center gap-1"
                      >
                        {isRegen ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                        {slot ? 'Swap' : 'Add'}
                      </button>
                    </div>

                    {slot ? (() => {
                      const slotRecipe = getRecipeById(slot.recipeId, slot.recipeData);
                      return (
                      <div
                        draggable
                        onDragStart={(e) => {
                          setDraggedSlotId(slot.id);
                          e.dataTransfer.setData('text/plain', slot.id);
                        }}
                        className="mt-1.5 space-y-2 cursor-grab active:cursor-grabbing"
                      >
                        <button
                          onClick={() => {
                            if (slotRecipe) setSelectedRecipe(slotRecipe);
                          }}
                          className={`text-left text-xs font-semibold leading-snug hover:text-[#2e5e3e] transition-colors ${
                            slot.cooked ? 'line-through text-[#78748f]' : 'text-[#1d1a39]'
                          }`}
                        >
                          {slot.recipeTitle}
                        </button>
                        {slotRecipe && (() => {
                          const slotMatch = computeRecipeMatch(slotRecipe, state.inventory);
                          const usesExpiring = slotMatch.available.some((ing) =>
                            Array.from(expiringNamesLower).some((expName) =>
                              ing.name.toLowerCase().includes(expName.split(' ')[0])
                            )
                          );
                          return (
                            <p className="text-[10px] tabular-nums leading-tight">
                              <span
                                className={`font-semibold ${
                                  slotMatch.matchPercent >= 70
                                    ? 'text-[#2e5e3e]'
                                    : slotMatch.matchPercent >= 40
                                      ? 'text-[#8a5a10]'
                                      : 'text-[#78748f]'
                                }`}
                              >
                                {slotMatch.matchPercent}% from kitchen
                              </span>
                              {usesExpiring && (
                                <span className="text-[#8a5a10] ml-1">· uses expiring</span>
                              )}
                            </p>
                          );
                        })()}
                        {slotRecipe?.nutrition && (
                          <MacroPieChart nutrition={slotRecipe.nutrition} variant="compact" />
                        )}
                        {isSharedFamily && slotRecipe?.memberTweaks && slotRecipe.memberTweaks.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedRecipe(slotRecipe)}
                            className="w-full text-left rounded-lg bg-[#e5ede0]/70 hover:bg-[#e5ede0] px-2 py-1.5 transition-colors"
                          >
                            <p className="text-[10px] font-semibold text-[#2e5e3e] leading-tight">
                              Tailored for {slotRecipe.memberTweaks.length} member{slotRecipe.memberTweaks.length === 1 ? '' : 's'}
                            </p>
                            <p className="text-[10px] text-[#56526d] leading-tight mt-0.5 truncate tabular-nums">
                              {slotRecipe.memberTweaks
                                .slice(0, 2)
                                .map((t) => {
                                  const p = t.nutritionDelta?.protein || 0;
                                  const f = t.nutritionDelta?.fiber || 0;
                                  if (p >= 5) return `${t.memberName} +${p}g P`;
                                  if (f >= 3) return `${t.memberName} +${f}g Fib`;
                                  return t.memberName;
                                })
                                .join(' · ')}
                              {slotRecipe.memberTweaks.length > 2 ? ' · …' : ''}
                            </p>
                          </button>
                        )}
                        <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#e5ede0]">
                          <label className="text-[11px] text-[#56526d] flex items-center gap-1 tabular-nums">
                            <input
                              type="number"
                              min={1}
                              max={20}
                              value={slot.servings}
                              onChange={(e) => updateMealSlotServings(slot.id, Number(e.target.value) || 4)}
                              className="w-8 bg-white border border-[#d7e1ce] rounded px-1 text-[11px] text-center"
                            />
                            srv
                          </label>
                          <div className="flex items-center gap-1">
                            {!slot.cooked && (
                              <button
                                onClick={() => {
                                  const r = getRecipeById(slot.recipeId, slot.recipeData);
                                  if (r) markRecipeCooked(r, slot.id);
                                }}
                                title="Mark cooked (+XP)"
                                aria-label={`Mark ${slot.recipeTitle} cooked`}
                                className="p-1 rounded text-[#2e5e3e] hover:bg-[#e0ece2]"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              onClick={() => removeMealSlot(slot.id)}
                              title="Remove meal"
                              aria-label={`Remove ${slot.recipeTitle}`}
                              className="p-1 rounded text-[#78748f] hover:text-[#a33226]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                      );
                    })() : (
                      <p className="mt-1.5 text-[11px] text-[#78748f]">Drop a meal or click Add</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          );
        })}
      </section>
    </div>
  );
}
