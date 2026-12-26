import { useEffect, useState } from 'react';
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
  SlidersHorizontal,
  ShoppingBasket,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { computeRecipeMatch } from '../lib/ingredientMatch';
import { apiAdaptRecipe, apiAnalyzeFeedback, apiBalanceFamilyMeal } from '../lib/api';
import { DAYS_OF_WEEK } from '../lib/seedData';
import type { DayOfWeek, MealType, Recipe } from '../types';
import { FoodImage } from './FoodImage';
import { MacroPieChart } from './MacroPieChart';

export function RecipeDetailModal() {
  const {
    selectedRecipe,
    setSelectedRecipe,
    state,
    activeMemberId,
    effectiveProfile,
    toggleFavoriteRecipe,
    assignMealToSlot,
    markRecipeCooked,
    addRecipes,
    updateRecipeMemberTweaks,
    addShoppingItem,
    addFeedbackEntry,
    pushToast,
  } = usePantry();

  const [adaptPrompt, setAdaptPrompt] = useState('');
  const [adapting, setAdapting] = useState(false);
  const [balancing, setBalancing] = useState(false);
  const [adaptElapsed, setAdaptElapsed] = useState(0);
  const [updatePlannedSlots, setUpdatePlannedSlots] = useState(true);
  const [targetMemberId, setTargetMemberId] = useState<string>(activeMemberId);
  const [planDay, setPlanDay] = useState<DayOfWeek>('Friday');
  const [planMealType, setPlanMealType] = useState<MealType>('Dinner');
  const [servings, setServings] = useState<number>(selectedRecipe?.servings || 4);
  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const liveRecipe = selectedRecipe
    ? state.recipes.find((r) => r.id === selectedRecipe.id) || selectedRecipe
    : null;

  useEffect(() => {
    if (liveRecipe) {
      setServings(liveRecipe.servings || 4);
    }
  }, [liveRecipe?.id, liveRecipe?.servings]);

  useEffect(() => {
    setTargetMemberId(activeMemberId);
  }, [activeMemberId, liveRecipe?.id]);

  useEffect(() => {
    if (!adapting) {
      setAdaptElapsed(0);
      return;
    }
    const id = window.setInterval(() => setAdaptElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [adapting]);

  if (!liveRecipe) return null;

  const match = computeRecipeMatch(liveRecipe, state.inventory);
  const plannedSlots = state.mealPlan.filter((s) => s.recipeId === liveRecipe.id);
  const formatSlotOwner = (memberId?: string) => {
    if (!memberId || memberId === 'family') return 'Shared Family';
    return state.profile.householdMembers.find((m) => m.id === memberId)?.name || 'Family member';
  };
  const formatSlotLabel = (slot: (typeof plannedSlots)[number]) => {
    const owner = formatSlotOwner(slot.memberId);
    return owner === 'Shared Family'
      ? `Shared ${slot.day} ${slot.mealType}`
      : `${owner}'s ${slot.day} ${slot.mealType}`;
  };

  const handleAdapt = async (preset?: string) => {
    const instruction = (preset || adaptPrompt).trim();
    if (!instruction) return;
    setAdapting(true);
    try {
      const { recipe } = await apiAdaptRecipe({
        recipe: liveRecipe,
        instruction,
        inventory: state.inventory,
        profile: effectiveProfile,
      });
      const adapted: Recipe = {
        ...recipe,
        id: `rec-${Date.now().toString(36)}`,
        imageUrl: liveRecipe.imageUrl,
        isFavorite: false,
        createdAt: new Date().toISOString(),
      };
      addRecipes([adapted]);
      if (updatePlannedSlots && plannedSlots.length > 0) {
        plannedSlots.forEach((slot) => {
          assignMealToSlot(slot.day, slot.mealType, adapted, slot.servings, slot.memberId || 'family');
        });
      }
      setSelectedRecipe(adapted);
      setAdaptPrompt('');
      pushToast({
        title: 'Recipe adapted',
        description:
          updatePlannedSlots && plannedSlots.length > 0
            ? `Updated ${plannedSlots.map(formatSlotLabel).join(', ')} to "${adapted.title}".`
            : `Created "${adapted.title}".`,
        tone: 'success',
      });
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

  const handleBalanceFamily = async () => {
    if (state.profile.householdMembers.length === 0) return;
    setBalancing(true);
    try {
      const res = await apiBalanceFamilyMeal({
        recipe: liveRecipe,
        members: state.profile.householdMembers,
        inventory: state.inventory,
      });
      updateRecipeMemberTweaks(liveRecipe.id, res.memberTweaks);
      pushToast({
        title: 'Balanced for family',
        description: res.balanceSummary || `Updated serving tweaks for ${res.memberTweaks.length} household members.`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Could not balance meal',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setBalancing(false);
    }
  };

  const handleAddTweakExtras = () => {
    const tweaks = liveRecipe.memberTweaks || [];
    let count = 0;
    for (const t of tweaks) {
      for (const extra of t.extraIngredients || []) {
        addShoppingItem({
          name: extra.name,
          category: 'Other',
          quantity: extra.quantity || '1',
          unit: extra.unit || '',
          source: 'plan',
          note: `For ${t.memberName}'s tweak (${liveRecipe.title})`,
        });
        count += 1;
      }
    }
    if (count > 0) {
      pushToast({
        title: `Added ${count} tweak item${count === 1 ? '' : 's'}`,
        description: 'Added to your shared shopping list.',
        tone: 'success',
      });
    }
  };

  const memberTweaks = liveRecipe.memberTweaks || [];
  const hasTweakExtras = memberTweaks.some((t) => t.extraIngredients && t.extraIngredients.length > 0);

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
            <MacroPieChart nutrition={liveRecipe.nutrition} variant="full" />
          )}

          {/* Per-person serving tweaks for Shared Family plan */}
          {state.profile.householdMembers.length > 0 && (
            <div className="rounded-2xl border border-[#d7e1ce] bg-[#f2f6ec]/70 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <SlidersHorizontal className="h-4 w-4 text-[#2e5e3e] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#1d1a39]">
                      Per-person serving tweaks
                    </h3>
                    <p className="text-xs text-[#56526d]">
                      Small plating adjustments so everyone shares one dish while meeting their own goals and preferences.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {hasTweakExtras && (
                    <button
                      type="button"
                      onClick={handleAddTweakExtras}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#d7e1ce] bg-white px-3 py-1.5 text-xs font-medium text-[#1d1a39] hover:bg-[#e5ede0] transition-colors whitespace-nowrap"
                    >
                      <ShoppingBasket className="h-3.5 w-3.5 text-[#2e5e3e]" />
                      Add extras to list
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleBalanceFamily}
                    disabled={balancing}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2e5e3e] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#234930] disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    {balancing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                    {balancing
                      ? 'Balancing...'
                      : memberTweaks.length > 0
                        ? 'Rebalance for family'
                        : 'Balance for family'}
                  </button>
                </div>
              </div>

              {memberTweaks.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {memberTweaks.map((t) => {
                    const member = state.profile.householdMembers.find((m) => m.id === t.memberId);
                    const base = liveRecipe.nutrition;
                    const delta = t.nutritionDelta;
                    const estP = base ? Math.max(0, Math.round(base.protein + (delta?.protein || 0))) : null;
                    const estFib = base ? Math.max(0, Math.round((base.fiber || 0) + (delta?.fiber || 0))) : null;
                    const estCal = base ? Math.max(0, Math.round(base.calories + (delta?.calories || 0))) : null;
                    const deltaParts = [
                      delta?.protein ? `${delta.protein > 0 ? '+' : ''}${Math.round(delta.protein)}g P` : null,
                      delta?.fiber ? `${delta.fiber > 0 ? '+' : ''}${Math.round(delta.fiber)}g Fib` : null,
                      delta?.calories ? `${delta.calories > 0 ? '+' : ''}${Math.round(delta.calories)} kcal` : null,
                    ].filter(Boolean);

                    return (
                      <div
                        key={t.memberId}
                        className="rounded-xl bg-[#fcfbf6] border border-[#e5ede0] p-3.5 space-y-2"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-sm font-semibold text-[#1d1a39]">
                            {t.memberName}
                            {member?.nutritionGoals?.archetypeLabel && (
                              <span className="ml-1.5 text-[11px] font-medium text-[#2e5e3e]">
                                · {member.nutritionGoals.archetypeLabel}
                              </span>
                            )}
                          </p>
                          {member && (
                            <span className="text-[11px] text-[#78748f]">{member.role}</span>
                          )}
                        </div>
                        <p className="text-xs text-[#56526d] leading-relaxed">{t.tweak}</p>
                        {t.extraIngredients && t.extraIngredients.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {t.extraIngredients.map((extra, i) => (
                              <span
                                key={`${extra.name}-${i}`}
                                className="rounded-md bg-[#e5ede0] px-2 py-0.5 text-[11px] font-medium text-[#1d1a39] tabular-nums"
                              >
                                + {extra.quantity} {extra.unit} {extra.name}
                              </span>
                            ))}
                          </div>
                        )}
                        {(deltaParts.length > 0 || estP !== null) && (
                          <p className="text-[11px] text-[#56526d] pt-1 border-t border-[#e5ede0] tabular-nums">
                            {deltaParts.length > 0 && (
                              <span className="font-semibold text-[#2e5e3e] mr-2">
                                {deltaParts.join(' · ')}
                              </span>
                            )}
                            {estP !== null && (
                              <span>
                                est. {estP}g P · {estFib}g Fib · {estCal} kcal
                              </span>
                            )}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[#56526d]">
                  Click &ldquo;Balance for family&rdquo; to generate quick plating adjustments for each household member&apos;s goals, dislikes, and allergies.
                </p>
              )}
            </div>
          )}

          {/* Add to Meal Planner */}
          <div className="rounded-xl bg-[#f2f6ec] p-4 flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-[#56526d] mb-1">Profile</label>
              <select
                value={targetMemberId}
                onChange={(e) => setTargetMemberId(e.target.value)}
                className="h-10 rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-3 text-sm text-[#1d1a39]"
              >
                <option value="family">Shared Family</option>
                {state.profile.householdMembers.map((member) => (
                  <option key={member.id} value={member.id}>{member.name}</option>
                ))}
              </select>
            </div>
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
              onClick={() => assignMealToSlot(planDay, planMealType, liveRecipe, servings, targetMemberId)}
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
                className="h-10 inline-flex items-center gap-2 rounded-lg bg-[#2e5e3e] px-4 text-sm font-medium text-white hover:bg-[#234930] disabled:opacity-50 whitespace-nowrap shrink-0 tabular-nums"
              >
                {adapting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                {adapting ? `Adapting... ${adaptElapsed}s` : 'Adapt'}
              </button>
            </div>
            {plannedSlots.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-[#56526d] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={updatePlannedSlots}
                  onChange={(e) => setUpdatePlannedSlots(e.target.checked)}
                  className="h-4 w-4 accent-[#2e5e3e]"
                />
                Also replace {plannedSlots.map(formatSlotLabel).join(', ')} on Meal Planner
              </label>
            )}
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
