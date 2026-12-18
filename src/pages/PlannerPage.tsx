import { useState } from 'react';
import {
  Loader2,
  RefreshCw,
  Trash2,
  CheckCircle2,
  Sparkles,
  ShoppingBasket,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { apiGenerateWeekPlan } from '../lib/api';
import { DAYS_OF_WEEK } from '../lib/seedData';
import { pickRecipeImage } from '../lib/images';
import type { DayOfWeek, MealPlanSlot, MealType, Recipe } from '../types';

const MEAL_TYPES: MealType[] = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

export function PlannerPage() {
  const {
    state,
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

  const toggleMealType = (type: MealType) => {
    setSelectedMealTypes((prev) =>
      prev.includes(type) ? (prev.length > 1 ? prev.filter((t) => t !== type) : prev) : [...prev, type]
    );
  };

  const handleGenerateWeek = async () => {
    setGeneratingWeek(true);
    try {
      const res = await apiGenerateWeekPlan({
        inventory: state.inventory,
        profile: state.profile,
        mealTypes: selectedMealTypes,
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
          servings: state.profile.householdSize,
          cooked: false,
          recipeData: rec,
        });
      });
      replaceMealPlan(newSlots, newRecipes);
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
      const res = await apiGenerateWeekPlan({
        inventory: state.inventory,
        profile: state.profile,
        mealTypes: [mealType],
        targetDay: day,
        customNote: `Pick a different dish from what is already on the week plan.`,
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
        assignMealToSlot(day, mealType, rec, state.profile.householdSize);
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

  // Aggregate unique ingredients needed across the entire week
  const weeklyIngredients = (() => {
    const map = new Map<string, { name: string; count: number; sampleQty: string }>();
    for (const slot of state.mealPlan) {
      const rec = getRecipeById(slot.recipeId, slot.recipeData);
      if (!rec) continue;
      for (const ing of rec.ingredients) {
        const k = ing.name.toLowerCase();
        const prev = map.get(k);
        if (prev) prev.count += 1;
        else map.set(k, { name: ing.name, count: 1, sampleQty: `${ing.quantity} ${ing.unit}`.trim() });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  })();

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
          {generatingWeek ? 'Optimizing Week...' : 'Generate Weekly Plan'}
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
              <div key={item.name} className="flex items-center justify-between border-b border-[#e5ede0] py-1.5">
                <span className="text-[#1d1a39]">{item.name}</span>
                <span className="text-xs text-[#56526d] tabular-nums">
                  {item.count > 1 ? `Reused in ${item.count} meals` : item.sampleQty}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Monday–Sunday Calendar Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-3">
        {DAYS_OF_WEEK.map((day) => (
          <div
            key={day}
            className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-3 flex flex-col gap-3 min-h-[260px]"
          >
            <h2 className="font-display text-base font-semibold text-[#1d1a39] border-b border-[#e5ede0] pb-2">
              {day}
            </h2>
            <div className="space-y-2.5 flex-1">
              {MEAL_TYPES.filter(
                (mt) => selectedMealTypes.includes(mt) || state.mealPlan.some((s) => s.day === day && s.mealType === mt)
              ).map((mealType) => {
                const slotKey = `${day}-${mealType}`;
                const slot = state.mealPlan.find((s) => s.day === day && s.mealType === mealType);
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

                    {slot ? (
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
                            const r = getRecipeById(slot.recipeId, slot.recipeData);
                            if (r) setSelectedRecipe(r);
                          }}
                          className={`text-left text-xs font-semibold leading-snug hover:text-[#2e5e3e] transition-colors ${
                            slot.cooked ? 'line-through text-[#78748f]' : 'text-[#1d1a39]'
                          }`}
                        >
                          {slot.recipeTitle}
                        </button>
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
                    ) : (
                      <p className="mt-1.5 text-[11px] text-[#78748f]">Drop a meal or click Add</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
