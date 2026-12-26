import { useMemo, useState } from 'react';
import {
  Clock,
  Heart,
  Loader2,
  Shuffle,
  Sparkles,
  ChefHat,
  CalendarPlus,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { apiGenerateRecipes } from '../lib/api';
import { computeRecipeMatch } from '../lib/ingredientMatch';
import { pickRecipeImage } from '../lib/images';
import type { Recipe } from '../types';
import { FoodImage } from '../components/FoodImage';
import { MacroPieChart } from '../components/MacroPieChart';
import { formatGoalSummary, getGoalFocusLabel } from '../lib/nutritionGoals';

const FILTER_OPTIONS = [
  'All',
  'Quick',
  'Healthy',
  'Vegetarian',
  'Vegan',
  'High-Protein',
  'Budget-Friendly',
  'Family Favourite',
  'Favourites',
];

const CUISINES = ['Any', 'Italian', 'Japanese', 'Mediterranean', 'Mexican', 'Indian', 'Thai', 'American'];

export function RecipesPage() {
  const {
    state,
    effectiveProfile,
    activeMember,
    addRecipes,
    setSelectedRecipe,
    toggleFavoriteRecipe,
    assignMealToSlot,
    setActivePage,
    pushToast,
  } = usePantry();

  const [activeFilter, setActiveFilter] = useState('All');
  const [cuisine, setCuisine] = useState('Any');
  const [difficulty, setDifficulty] = useState('Any');
  const [maxTime, setMaxTime] = useState(45);
  const [generating, setGenerating] = useState(false);
  const [surpriseLoading, setSurpriseLoading] = useState(false);

  const handleGenerate = async (surpriseMe = false) => {
    if (surpriseMe) setSurpriseLoading(true);
    else setGenerating(true);

    try {
      const filters =
        activeFilter !== 'All' && activeFilter !== 'Favourites' ? [activeFilter] : [];
      const res = await apiGenerateRecipes({
        inventory: state.inventory,
        profile: effectiveProfile,
        filters,
        cuisine: cuisine === 'Any' ? undefined : cuisine,
        maxTime,
        difficulty: difficulty === 'Any' ? undefined : difficulty,
        surpriseMe,
        feedback: state.feedback,
        count: surpriseMe ? 2 : 3,
        existingTitles: state.recipes.map((r) => r.title),
      });

      const created: Recipe[] = res.recipes.map((r, i) => ({
        ...r,
        id: `rec-${Date.now().toString(36)}-${i}`,
        imageUrl: pickRecipeImage(r.cuisine, r.title),
        isFavorite: false,
        timesCooked: 0,
        createdAt: new Date().toISOString(),
      }));
      addRecipes(created);
      pushToast({
        title: surpriseMe ? 'Surprise meal ready' : `${created.length} new recipes created`,
        description: 'Matched against your live kitchen inventory and allergies.',
        tone: 'success',
      });
      if (surpriseMe && created[0]) {
        setSelectedRecipe(created[0]);
      }
    } catch (err) {
      pushToast({
        title: 'Recipe generation failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setGenerating(false);
      setSurpriseLoading(false);
    }
  };

  const displayedRecipes = useMemo(() => {
    return state.recipes
      .filter((r) => {
        if (activeFilter === 'Favourites') return r.isFavorite;
        if (activeFilter !== 'All') {
          const lower = activeFilter.toLowerCase();
          const hasLabel = r.dietaryLabels.some((l) => l.toLowerCase().includes(lower));
          if (activeFilter === 'Quick') return hasLabel || r.totalTime <= 25;
          return hasLabel;
        }
        return true;
      })
      .filter((r) => (cuisine === 'Any' ? true : r.cuisine.toLowerCase().includes(cuisine.toLowerCase())))
      .filter((r) => (difficulty === 'Any' ? true : r.difficulty === difficulty))
      .map((recipe) => ({ recipe, match: computeRecipeMatch(recipe, state.inventory) }))
      .sort((a, b) => b.match.matchPercent - a.match.matchPercent);
  }, [activeFilter, cuisine, difficulty, state.inventory, state.recipes]);

  return (
    <div className="space-y-8">
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1d1a39]">Discover Recipes</h1>
          <p className="text-[15px] text-[#56526d] mt-1">
            Personalized meal ideas ranked by what is already in your kitchen, strictly honoring your allergies.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={() => handleGenerate(true)}
            disabled={surpriseLoading || generating}
            className="inline-flex items-center gap-2 rounded-lg bg-[#fbf3d5] border border-[#e7cc74] px-4 py-2.5 text-sm font-semibold text-[#1d1a39] hover:bg-[#f6e8b5] disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {surpriseLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shuffle className="h-4 w-4 text-[#8a5a10]" />}
            Surprise Me
          </button>
          <button
            onClick={() => handleGenerate(false)}
            disabled={generating || surpriseLoading}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2e5e3e] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#234930] disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChefHat className="h-4 w-4" />}
            {generating ? 'Generating...' : 'Generate Recipes'}
          </button>
        </div>
      </section>

      {/* Filter Toolbar */}
      <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt}
              onClick={() => setActiveFilter(opt)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeFilter === opt
                  ? 'bg-[#1d1a39] text-white'
                  : 'bg-[#f2f6ec] text-[#56526d] hover:text-[#1d1a39]'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#e5ede0]">
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-[#56526d]">Cuisine</label>
            <select
              value={cuisine}
              onChange={(e) => setCuisine(e.target.value)}
              className="h-9 rounded-lg border border-[#d7e1ce] bg-white px-2.5 text-xs text-[#1d1a39]"
            >
              {CUISINES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-[#56526d]">Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="h-9 rounded-lg border border-[#d7e1ce] bg-white px-2.5 text-xs text-[#1d1a39]"
            >
              {['Any', 'Easy', 'Medium', 'Hard'].map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-[#56526d] whitespace-nowrap tabular-nums">
              Max time: {maxTime}m
            </label>
            <input
              type="range"
              min={15}
              max={90}
              step={5}
              value={maxTime}
              onChange={(e) => setMaxTime(Number(e.target.value))}
              className="w-28 accent-[#2e5e3e]"
            />
          </div>
          {formatGoalSummary(effectiveProfile.nutritionGoals) && (
            <button
              type="button"
              onClick={() => setActivePage('planner')}
              className="ml-auto text-xs font-medium text-[#2e5e3e] hover:underline whitespace-nowrap tabular-nums"
            >
              {activeMember ? `${activeMember.name}'s goal` : 'Goal'}: {getGoalFocusLabel(effectiveProfile.nutritionGoals?.focus, effectiveProfile.nutritionGoals?.archetypeLabel)} ({formatGoalSummary(effectiveProfile.nutritionGoals)})
            </button>
          )}
        </div>
      </section>

      {/* Recipe Grid */}
      {displayedRecipes.length === 0 ? (
        <div className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-12 text-center">
          <p className="font-display text-xl text-[#1d1a39]">No recipes match those filters yet</p>
          <p className="text-sm text-[#56526d] mt-1">
            Generate fresh recipes tailored to your filter selection and pantry items.
          </p>
          <button
            onClick={() => handleGenerate(false)}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#2e5e3e] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#234930]"
          >
            <Sparkles className="h-4 w-4" />
            Generate Matching Recipes
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {displayedRecipes.map(({ recipe, match }) => (
            <article
              key={recipe.id}
              className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] overflow-hidden flex flex-col hover:shadow-md transition-shadow"
            >
              <div
                onClick={() => setSelectedRecipe(recipe)}
                className="relative h-48 overflow-hidden cursor-pointer"
              >
                <FoodImage src={recipe.imageUrl} alt={recipe.title} className="h-full w-full" />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium text-[#56526d]">
                      {recipe.cuisine} · {recipe.difficulty}
                    </p>
                    <button
                      onClick={() => toggleFavoriteRecipe(recipe.id)}
                      aria-label={recipe.isFavorite ? 'Remove favorite' : 'Save favorite'}
                      className="p-1 -mt-1 -mr-1 text-[#78748f] hover:text-[#8a5a10] transition-colors"
                    >
                      <Heart className={`h-4 w-4 ${recipe.isFavorite ? 'fill-[#8a5a10] text-[#8a5a10]' : ''}`} />
                    </button>
                  </div>
                  <h2
                    onClick={() => setSelectedRecipe(recipe)}
                    className="font-display text-xl font-semibold text-[#1d1a39] mt-1 leading-snug cursor-pointer hover:text-[#2e5e3e] transition-colors"
                  >
                    {recipe.title}
                  </h2>
                  <p className="text-sm text-[#56526d] mt-2 line-clamp-2 leading-relaxed">
                    {recipe.description}
                  </p>
                  <div className="mt-3 text-xs text-[#56526d] tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#2e5e3e]" />
                      {recipe.totalTime} min
                    </span>
                    <span>·</span>
                    <span className="text-[#2e5e3e] font-semibold">{match.matchPercent}% match</span>
                    <span>·</span>
                    <span>
                      {match.available.length} have · {match.missing.length} need
                    </span>
                  </div>
                  <MacroPieChart nutrition={recipe.nutrition} variant="card" className="mt-3" />
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-[#e5ede0]">
                  <button
                    onClick={() => setSelectedRecipe(recipe)}
                    className="flex-1 rounded-lg bg-[#1d1a39] py-2 text-xs font-medium text-white hover:bg-[#2c2854] transition-colors"
                  >
                    View Recipe
                  </button>
                  <button
                    onClick={() => assignMealToSlot('Friday', 'Dinner', recipe)}
                    title="Add to Friday dinner"
                    aria-label={`Add ${recipe.title} to meal planner`}
                    className="inline-flex items-center justify-center rounded-lg border border-[#d7e1ce] bg-white p-2 text-[#1d1a39] hover:bg-[#e5ede0] transition-colors"
                  >
                    <CalendarPlus className="h-4 w-4 text-[#2e5e3e]" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
