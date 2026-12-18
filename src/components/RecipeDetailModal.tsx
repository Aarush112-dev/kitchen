import { useState } from 'react';
import {
  X,
  Clock,
  Users,
  Heart,
  CalendarPlus,
  CheckCircle2,
  Loader2,
  Star,
  Wand2,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { computeRecipeMatch } from '../lib/ingredientMatch';
import { apiAdaptRecipe, apiAnalyzeFeedback } from '../lib/api';
import { DAYS_OF_WEEK } from '../lib/seedData';
import type { DayOfWeek, MealType, Recipe } from '../types';
import { FoodImage } from './FoodImage';

export function RecipeDetailModal() {
  const {
    selectedRecipe,
    setSelectedRecipe,
    state,
    toggleFavoriteRecipe,
    assignMealToSlot,
    markRecipeCooked,
    addRecipes,
    addFeedbackEntry,
    pushToast,
  } = usePantry();

  const [adaptPrompt, setAdaptPrompt] = useState('');
  const [adapting, setAdapting] = useState(false);
  const [planDay, setPlanDay] = useState<DayOfWeek>('Friday');
  const [planMealType, setPlanMealType] = useState<MealType>('Dinner');
  const [servings, setServings] = useState<number>(selectedRecipe?.servings || 4);
  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  if (!selectedRecipe) return null;

  const liveRecipe = state.recipes.find((r) => r.id === selectedRecipe.id) || selectedRecipe;
  const match = computeRecipeMatch(liveRecipe, state.inventory);

  const handleAdapt = async (preset?: string) => {
    const instruction = (preset || adaptPrompt).trim();
    if (!instruction) return;
    setAdapting(true);
    try {
      const { recipe } = await apiAdaptRecipe({
        recipe: liveRecipe,
        instruction,
        inventory: state.inventory,
        profile: state.profile,
      });
      const adapted: Recipe = {
        ...recipe,
        id: `rec-${Date.now().toString(36)}`,
        imageUrl: liveRecipe.imageUrl,
        isFavorite: false,
        createdAt: new Date().toISOString(),
      };
      addRecipes([adapted]);
      setSelectedRecipe(adapted);
      setAdaptPrompt('');
      pushToast({ title: 'Recipe adapted', description: `Created "${adapted.title}".`, tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not adapt recipe',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setAdapting(false);
    }
  };

  const handleFeedback = async () => {
    setSubmittingFeedback(true);
    try {
      const analysis = await apiAnalyzeFeedback({
        recipeTitle: liveRecipe.title,
        rating,
        comment,
      });
      addFeedbackEntry(
        {
          id: `fb-${Date.now().toString(36)}`,
          recipeId: liveRecipe.id,
          recipeTitle: liveRecipe.title,
          rating,
          comment,
          learnedNotes: analysis.learnedNotes,
          createdAt: new Date().toISOString(),
        },
        analysis.addDislikes,
        analysis.addFavorites
      );
      setComment('');
      pushToast({ title: 'Feedback analyzed', description: analysis.encouragement, tone: 'info' });
    } catch (err) {
      pushToast({
        title: 'Feedback error',
        description: err instanceof Error ? err.message : 'Could not analyze feedback right now.',
        tone: 'error',
      });
    } finally {
      setSubmittingFeedback(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1d1a39]/45 p-3 sm:p-6 backdrop-blur-[2px]"
      onClick={() => setSelectedRecipe(null)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={liveRecipe.title}
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] shadow-2xl"
      >
        <div className="relative h-60 sm:h-72 w-full overflow-hidden">
          <FoodImage src={liveRecipe.imageUrl} alt={liveRecipe.title} className="h-full w-full" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1d1a39]/80 via-[#1d1a39]/30 to-transparent" />
          <button
            onClick={() => setSelectedRecipe(null)}
            aria-label="Close recipe details"
            className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-full bg-[#fcfbf6]/90 text-[#1d1a39] hover:bg-[#fcfbf6] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="absolute bottom-5 left-6 right-6 text-white">
            <p className="text-xs font-medium text-white/85">
              {liveRecipe.cuisine} · {liveRecipe.difficulty} · {liveRecipe.dietaryLabels.join(' · ') || 'Everyday meal'}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold mt-1 leading-tight">
              {liveRecipe.title}
            </h2>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e5ede0] pb-6">
            <div className="flex flex-wrap items-center gap-6 text-sm text-[#56526d] tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#2e5e3e]" />
                {liveRecipe.prepTime}m prep · {liveRecipe.cookTime}m cook · <strong className="text-[#1d1a39]">{liveRecipe.totalTime}m total</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-4 w-4 text-[#2e5e3e]" />
                {liveRecipe.servings} servings
              </span>
              <span className="text-[#2e5e3e] font-semibold">
                {match.matchPercent}% kitchen match
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => toggleFavoriteRecipe(liveRecipe.id)}
                className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  liveRecipe.isFavorite
                    ? 'border-[#e7cc74] bg-[#fbf3d5] text-[#1d1a39]'
                    : 'border-[#d7e1ce] bg-white text-[#56526d] hover:text-[#1d1a39]'
                }`}
              >
                <Heart className={`h-4 w-4 ${liveRecipe.isFavorite ? 'fill-[#8a5a10] text-[#8a5a10]' : ''}`} />
                {liveRecipe.isFavorite ? 'Saved' : 'Save'}
              </button>
              <button
                onClick={() => markRecipeCooked(liveRecipe)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#2e5e3e] px-4 py-2 text-sm font-medium text-white hover:bg-[#234930] transition-colors whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="h-4 w-4" />
                I cooked this
              </button>
            </div>
          </div>

          <p className="text-[15px] text-[#56526d] leading-relaxed max-w-3xl">
            {liveRecipe.description}
          </p>

          {liveRecipe.nutrition && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-y border-[#e5ede0] py-4 tabular-nums">
              <div>
                <p className="text-xs text-[#78748f]">Calories / serving</p>
                <p className="text-lg font-semibold text-[#1d1a39]">{Math.round(liveRecipe.nutrition.calories)} kcal</p>
              </div>
              <div>
                <p className="text-xs text-[#78748f]">Protein</p>
                <p className="text-lg font-semibold text-[#1d1a39]">{Math.round(liveRecipe.nutrition.protein)} g</p>
              </div>
              <div>
                <p className="text-xs text-[#78748f]">Carbs</p>
                <p className="text-lg font-semibold text-[#1d1a39]">{Math.round(liveRecipe.nutrition.carbs)} g</p>
              </div>
              <div>
                <p className="text-xs text-[#78748f]">Fat</p>
                <p className="text-lg font-semibold text-[#1d1a39]">{Math.round(liveRecipe.nutrition.fat)} g</p>
              </div>
            </div>
          )}

          {/* Add to Meal Planner */}
          <div className="rounded-xl bg-[#f2f6ec] p-4 flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-[#56526d] mb-1">Day</label>
              <select
                value={planDay}
                onChange={(e) => setPlanDay(e.target.value as DayOfWeek)}
                className="h-10 rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-3 text-sm text-[#1d1a39]"
              >
                {DAYS_OF_WEEK.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#56526d] mb-1">Meal</label>
              <select
                value={planMealType}
                onChange={(e) => setPlanMealType(e.target.value as MealType)}
                className="h-10 rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-3 text-sm text-[#1d1a39]"
              >
                {(['Breakfast', 'Lunch', 'Dinner', 'Snack'] as MealType[]).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#56526d] mb-1">Servings</label>
              <input
                type="number"
                min={1}
                max={20}
                value={servings}
                onChange={(e) => setServings(Number(e.target.value) || 4)}
                className="h-10 w-20 rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-3 text-sm text-[#1d1a39] tabular-nums"
              />
            </div>
            <button
              onClick={() => assignMealToSlot(planDay, planMealType, liveRecipe, servings)}
              className="h-10 inline-flex items-center gap-2 rounded-lg bg-[#1d1a39] px-4 text-sm font-medium text-white hover:bg-[#2c2854] transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarPlus className="h-4 w-4" />
              Add to Planner
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="md:col-span-5 space-y-5">
              <h3 className="font-display text-xl font-semibold text-[#1d1a39]">Ingredients</h3>
              <p className="text-xs text-[#56526d]">
                {match.available.length} available · {match.partial.length} partial · {match.missing.length} missing
              </p>
              <ul className="divide-y divide-[#e5ede0]">
                {[...match.available, ...match.partial, ...match.missing].map((ing, idx) => (
                  <li key={`${ing.name}-${idx}`} className="py-2.5 flex items-baseline justify-between gap-3 text-sm">
                    <span className="text-[#1d1a39] font-medium">
                      {ing.name}
                    </span>
                    <span className="text-right text-xs tabular-nums shrink-0">
                      <span className="text-[#56526d]">{ing.quantity} {ing.unit}</span>
                      <span className="mx-1.5 text-[#c2ccb8]">·</span>
                      <span
                        className={
                          ing.status === 'available'
                            ? 'text-[#2e5e3e] font-medium'
                            : ing.status === 'partial'
                              ? 'text-[#8a5a10] font-medium'
                              : 'text-[#a33226] font-medium'
                        }
                      >
                        {ing.status === 'available' ? 'Have it' : ing.status === 'partial' ? 'Partial' : 'Need'}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              {liveRecipe.equipment.length > 0 && (
                <div className="pt-2">
                  <p className="text-xs font-semibold text-[#56526d] mb-1">Equipment needed</p>
                  <p className="text-sm text-[#1d1a39]">{liveRecipe.equipment.join(' · ')}</p>
                </div>
              )}
            </div>

            <div className="md:col-span-7 space-y-5">
              <h3 className="font-display text-xl font-semibold text-[#1d1a39]">Instructions</h3>
              <ol className="space-y-4">
                {liveRecipe.steps.map((step, i) => (
                  <li key={i} className="flex gap-3.5 text-[15px] leading-relaxed text-[#1d1a39]">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e5ede0] text-xs font-semibold text-[#2e5e3e] tabular-nums mt-0.5">
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          {/* AI Recipe Adaptation */}
          <div className="border-t border-[#e5ede0] pt-6 space-y-3">
            <h3 className="font-display text-lg font-semibold text-[#1d1a39]">Adapt this recipe</h3>
            <div className="flex flex-wrap gap-2">
              {['Make it vegetarian', 'Make it 20 minutes faster', 'Dairy-free version', 'Extra kid-friendly'].map((preset) => (
                <button
                  key={preset}
                  disabled={adapting}
                  onClick={() => handleAdapt(preset)}
                  className="rounded-lg bg-[#e5ede0] px-3 py-1.5 text-xs font-medium text-[#1d1a39] hover:bg-[#d7e1ce] transition-colors disabled:opacity-50"
                >
                  {preset}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={adaptPrompt}
                onChange={(e) => setAdaptPrompt(e.target.value)}
                placeholder="Ask to swap an ingredient, change spice level, or fit your diet..."
                className="flex-1 h-10 rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm text-[#1d1a39]"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAdapt();
                }}
              />
              <button
                disabled={adapting || !adaptPrompt.trim()}
                onClick={() => handleAdapt()}
                className="h-10 inline-flex items-center gap-2 rounded-lg bg-[#2e5e3e] px-4 text-sm font-medium text-white hover:bg-[#234930] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {adapting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                {adapting ? 'Adapting...' : 'Adapt'}
              </button>
            </div>
          </div>

          {/* Post-meal feedback */}
          <div className="border-t border-[#e5ede0] pt-6 space-y-3">
            <h3 className="font-display text-lg font-semibold text-[#1d1a39]">Share meal feedback</h3>
            <p className="text-xs text-[#56526d]">
              Help your assistant learn what your family loved or wants adjusted next time (+20 XP).
            </p>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  onClick={() => setRating(star)}
                  aria-label={`Rate ${star} out of 5`}
                  className="p-1"
                >
                  <Star
                    className={`h-6 w-6 transition-colors ${
                      star <= rating ? 'fill-[#f2d06b] text-[#8a5a10]' : 'text-[#c2ccb8]'
                    }`}
                  />
                </button>
              ))}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="e.g., Too spicy for the kids, or loved the lemon sauce"
                className="flex-1 h-10 rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm text-[#1d1a39]"
              />
              <button
                disabled={submittingFeedback}
                onClick={handleFeedback}
                className="h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[#1d1a39] px-4 text-sm font-medium text-white hover:bg-[#2c2854] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {submittingFeedback && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Feedback
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
