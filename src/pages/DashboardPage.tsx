import { useState, useMemo } from 'react';
import {
  ArrowRight,
  Camera,
  Clock,
  Send,
  CalendarDays,
  Award,
  Flame,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { computeRecipeMatch, daysUntilExpiry } from '../lib/ingredientMatch';
import { ACHIEVEMENTS, getLevelInfo } from '../lib/gamification';
import { computeShoppingBudgetSummary, formatMoney } from '../lib/budget';
import { IMAGES } from '../lib/images';
import { DAYS_OF_WEEK } from '../lib/seedData';
import { FoodImage } from '../components/FoodImage';
import { MacroPieChart } from '../components/MacroPieChart';

export function DashboardPage() {
  const { state, activeMember, activeMealPlan, setActivePage, setSelectedRecipe, setPendingAssistantPrompt } = usePantry();
  const [quickPrompt, setQuickPrompt] = useState('');

  const expiringSoon = useMemo(() => {
    return state.inventory
      .map((item) => ({ item, days: daysUntilExpiry(item.expiryDate) }))
      .filter((x) => x.days !== null && x.days <= 3)
      .sort((a, b) => (a.days ?? 99) - (b.days ?? 99));
  }, [state.inventory]);

  const rankedRecipes = useMemo(() => {
    return [...state.recipes]
      .map((r) => ({ recipe: r, match: computeRecipeMatch(r, state.inventory) }))
      .sort((a, b) => b.match.matchPercent - a.match.matchPercent);
  }, [state.recipes, state.inventory]);

  const topRec = rankedRecipes[0];
  const level = getLevelInfo(state.profile.xp);
  const uncheckedShopping = state.shopping.filter((i) => !i.checked).length;
  const currency = state.profile.budgetCurrency || 'GBP';
  const budgetSummary = useMemo(
    () => computeShoppingBudgetSummary(state.shopping, state.profile.weeklyBudget ?? 110),
    [state.shopping, state.profile.weeklyBudget]
  );

  const personalizedSubtitle = useMemo(() => {
    if (expiringSoon.length >= 2) {
      return `Your ${expiringSoon[0].item.name.toLowerCase()} and ${expiringSoon[1].item.name.toLowerCase()} are best used soon. Here is a quick dinner built around what you already have.`;
    }
    if (expiringSoon.length === 1) {
      return `Your ${expiringSoon[0].item.name.toLowerCase()} is ready to shine tonight. Dinner takes about ${state.profile.typicalCookTime} minutes for ${state.profile.householdSize}.`;
    }
    return `You have ${state.inventory.length} ingredients ready across your kitchen, tailored for ${state.profile.householdSize} people.`;
  }, [expiringSoon, state.inventory.length, state.profile.householdSize, state.profile.typicalCookTime]);

  const sendToAssistant = (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    setPendingAssistantPrompt(trimmed);
    setActivePage('assistant');
  };

  const recentUnlocked = ACHIEVEMENTS.filter((a) => state.profile.unlockedAchievements.includes(a.id)).slice(0, 2);

  return (
    <div className="space-y-8">
      {/* Greeting Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[#56526d]">
            {activeMember ? `${activeMember.name} · ${activeMember.role}` : `${state.profile.displayName} · ${state.profile.householdSize} servings`}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#1d1a39] mt-1 leading-tight">
            Good evening! What are we cooking today?
          </h1>
          <p className="text-[15px] text-[#56526d] mt-2 leading-relaxed">
            {personalizedSubtitle}
          </p>
        </div>
        <button
          onClick={() => setActivePage('kitchen')}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2e5e3e] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#234930] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Camera className="h-4 w-4" />
          Scan Kitchen
        </button>
      </section>

      {/* Dominant Focal Anchor: Today's Recommendation */}
      {topRec && (
        <section className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden bg-[#fcfbf6] border border-[#d7e1ce] items-stretch">
          <div className="lg:col-span-7 relative min-h-[260px] lg:min-h-[340px]">
            <FoodImage
              src={topRec.recipe.imageUrl}
              alt={topRec.recipe.title}
              className="h-full w-full lg:h-full object-cover"
            />
          </div>
          <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div>
              <p className="text-xs font-semibold text-[#2e5e3e]">
                Today&apos;s Recommendation · {topRec.match.matchPercent}% kitchen match
              </p>
              <h2 className="font-display text-2xl sm:text-[28px] font-semibold text-[#1d1a39] mt-2 leading-tight">
                {topRec.recipe.title}
              </h2>
              <p className="text-sm text-[#56526d] mt-3 leading-relaxed">
                {topRec.recipe.description}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#56526d] tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-[#2e5e3e]" />
                  {topRec.recipe.totalTime} min total
                </span>
                <span>·</span>
                <span>{topRec.recipe.difficulty}</span>
                <span>·</span>
                <span>{topRec.match.available.length} of {topRec.recipe.ingredients.length} ingredients ready</span>
              </div>
              <MacroPieChart nutrition={topRec.recipe.nutrition} variant="card" className="mt-4" />
              {topRec.recipe.usageNote && (
                <p className="mt-3 text-xs text-[#8a5a10] bg-[#fbf3d5] rounded-lg px-3 py-2">
                  {topRec.recipe.usageNote}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => setSelectedRecipe(topRec.recipe)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1d1a39] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#2c2854] transition-colors whitespace-nowrap"
              >
                View Recipe
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => setActivePage('recipes')}
                className="inline-flex items-center gap-1 px-2 py-2 text-sm font-medium text-[#2e5e3e] hover:underline whitespace-nowrap"
              >
                More ideas
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Clean Full-Width 4-Metric Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-[#d7e1ce] py-5 tabular-nums">
        <div>
          <p className="text-xs text-[#56526d]">Kitchen inventory</p>
          <p className="font-display text-2xl font-semibold text-[#1d1a39] mt-0.5">{state.inventory.length} items</p>
          <p className="text-xs text-[#8a5a10] mt-0.5">
            {expiringSoon.length > 0 ? `${expiringSoon.length} expiring soon` : 'All looking fresh'}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#56526d]">Meals planned ({activeMember ? activeMember.name : 'Family'})</p>
          <p className="font-display text-2xl font-semibold text-[#1d1a39] mt-0.5">{activeMealPlan.length} this week</p>
          <p className="text-xs text-[#56526d] mt-0.5">
            {activeMealPlan.filter((m) => m.cooked).length} cooked so far
          </p>
        </div>
        <div>
          <p className="text-xs text-[#56526d]">Shopping &amp; budget</p>
          <p className="font-display text-2xl font-semibold text-[#1d1a39] mt-0.5">{uncheckedShopping} to buy</p>
          <p className={`text-xs mt-0.5 ${budgetSummary.overBudget ? 'text-[#a33226] font-medium' : 'text-[#2e5e3e]'}`}>
            {budgetSummary.weeklyBudget > 0
              ? `${formatMoney(budgetSummary.totalEstimated, currency)} / ${formatMoney(budgetSummary.weeklyBudget, currency)}`
              : formatMoney(budgetSummary.totalEstimated, currency)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#56526d]">Cooking streak</p>
          <p className="font-display text-2xl font-semibold text-[#1d1a39] mt-0.5 flex items-center gap-1.5">
            <Flame className="h-5 w-5 text-[#8a5a10]" />
            {state.profile.dailyStreak} days
          </p>
          <p className="text-xs text-[#56526d] mt-0.5">Level {level.level} · {level.title}</p>
        </div>
      </section>

      {/* Ask Your AI Chef */}
      <section className="rounded-2xl bg-[#e5ede0] p-6 sm:p-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#1d1a39]">
              Ask your kitchen assistant
            </h2>
            <p className="text-sm text-[#56526d] mt-0.5">
              Always remembers your allergies ({state.profile.allergies.join(', ') || 'none'}) and what is in your fridge.
            </p>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={quickPrompt}
            onChange={(e) => setQuickPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') sendToAssistant(quickPrompt);
            }}
            placeholder="e.g., What can I make in 20 minutes with what I have?"
            className="flex-1 h-12 rounded-xl border border-[#d7e1ce] bg-[#fcfbf6] px-4 text-sm text-[#1d1a39] placeholder:text-[#78748f]"
          />
          <button
            onClick={() => sendToAssistant(quickPrompt || 'What should I cook tonight?')}
            className="h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-[#2e5e3e] px-5 text-sm font-medium text-white hover:bg-[#234930] transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" />
            Ask Chef
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            'What can I cook tonight?',
            'Use up my leftover ingredients.',
            'Give me a quick dinner idea.',
            'Can you adapt Tuesday pasta to be dairy-free?',
          ].map((prompt) => (
            <button
              key={prompt}
              onClick={() => sendToAssistant(prompt)}
              className="rounded-lg bg-[#fcfbf6] px-3 py-1.5 text-xs font-medium text-[#1d1a39] hover:bg-white transition-colors border border-[#d7e1ce]"
            >
              {prompt}
            </button>
          ))}
        </div>
      </section>

      {/* Secondary Row: Your Kitchen + This Week + Your Progress */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Your Kitchen */}
        <div className="lg:col-span-4 rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] overflow-hidden flex flex-col">
          <div className="h-36 overflow-hidden">
            <FoodImage src={IMAGES.fridgePreview} alt="Stocked kitchen refrigerator" className="h-full w-full" />
          </div>
          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#1d1a39]">Your Kitchen</h3>
              <p className="text-xs text-[#56526d] mt-1">
                {state.inventory.filter((i) => i.area === 'Fridge').length} fridge ·{' '}
                {state.inventory.filter((i) => i.area === 'Pantry' || i.area === 'Cupboard').length} pantry ·{' '}
                {state.inventory.filter((i) => i.area === 'Freezer').length} freezer
              </p>
              {expiringSoon.length > 0 && (
                <ul className="mt-3 space-y-1.5 text-sm">
                  {expiringSoon.slice(0, 3).map(({ item, days }) => (
                    <li key={item.id} className="flex items-center justify-between text-[#1d1a39]">
                      <span className="truncate">{item.name}</span>
                      <span className="text-xs font-medium text-[#a33226] tabular-nums shrink-0 ml-2">
                        {days !== null && days <= 0 ? 'Today' : `${days}d left`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button
              onClick={() => setActivePage('kitchen')}
              className="w-full rounded-lg border border-[#d7e1ce] bg-white py-2 text-sm font-medium text-[#1d1a39] hover:bg-[#f2f6ec] transition-colors"
            >
              Manage inventory
            </button>
          </div>
        </div>

        {/* This Week */}
        <div className="lg:col-span-4 rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#1d1a39]">This Week</h3>
              <CalendarDays className="h-4 w-4 text-[#2e5e3e]" />
            </div>
            <ul className="mt-3 divide-y divide-[#e5ede0]">
              {DAYS_OF_WEEK.slice(0, 5).map((day) => {
                const slot = activeMealPlan.find((s) => s.day === day && s.mealType === 'Dinner');
                return (
                  <li key={day} className="py-2.5 flex items-baseline justify-between gap-3">
                    <span className="text-xs font-semibold text-[#56526d] w-20 shrink-0">{day.slice(0, 3)}</span>
                    <span className={`text-sm truncate flex-1 text-right ${slot ? 'text-[#1d1a39] font-medium' : 'text-[#78748f]'}`}>
                      {slot ? slot.recipeTitle : 'Unplanned'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          <button
            onClick={() => setActivePage('planner')}
            className="w-full rounded-lg border border-[#d7e1ce] bg-white py-2 text-sm font-medium text-[#1d1a39] hover:bg-[#f2f6ec] transition-colors"
          >
            Open meal planner
          </button>
        </div>

        {/* Your Progress */}
        <div className="lg:col-span-4 rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#1d1a39]">Your Progress</h3>
              <Award className="h-4 w-4 text-[#8a5a10]" />
            </div>
            <p className="text-sm text-[#56526d] mt-1">
              Level {level.level} · <strong className="text-[#1d1a39]">{level.title}</strong>
            </p>
            <div className="mt-3">
              <div className="flex items-center justify-between text-xs text-[#56526d] tabular-nums mb-1.5">
                <span>{state.profile.xp} XP</span>
                <span>{level.maxXp} XP</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#e5ede0]">
                <div
                  className="h-full rounded-full bg-[#2e5e3e] transition-all duration-300"
                  style={{ width: `${level.progressPct}%` }}
                />
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <p className="text-xs font-semibold text-[#56526d]">Recent achievements</p>
              {recentUnlocked.length > 0 ? (
                recentUnlocked.map((a) => (
                  <div key={a.id} className="rounded-lg bg-[#fbf3d5] px-3 py-2">
                    <p className="text-xs font-semibold text-[#1d1a39]">{a.title}</p>
                    <p className="text-[11px] text-[#56526d]">{a.description}</p>
                  </div>
                ))
              ) : (
                <p className="text-xs text-[#78748f]">Cook your first meal to unlock badges.</p>
              )}
            </div>
          </div>
          <button
            onClick={() => setActivePage('progress')}
            className="w-full rounded-lg border border-[#d7e1ce] bg-white py-2 text-sm font-medium text-[#1d1a39] hover:bg-[#f2f6ec] transition-colors"
          >
            View all progress
          </button>
        </div>
      </section>
    </div>
  );
}
