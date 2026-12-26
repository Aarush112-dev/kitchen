import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Wallet,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { apiOptimizeShopping } from '../lib/api';
import {
  computeShoppingBudgetSummary,
  formatMoney,
  getCurrencySymbol,
} from '../lib/budget';
import type { BudgetCurrency, ShoppingCategory, ShoppingItem } from '../types';

const SHOPPING_CATEGORIES: ShoppingCategory[] = [
  'Fruit and vegetables',
  'Meat and fish',
  'Dairy',
  'Bakery',
  'Dry goods',
  'Frozen',
  'Other',
];

export function ShoppingPage() {
  const {
    state,
    getRecipeById,
    updateProfile,
    replaceShoppingItems,
    addShoppingItem,
    toggleShoppingItem,
    updateShoppingItemCost,
    removeShoppingItem,
    clearCheckedShopping,
    pushToast,
  } = usePantry();

  const [optimizing, setOptimizing] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [newName, setNewName] = useState('');
  const [newQty, setNewQty] = useState('1');
  const [newUnit, setNewUnit] = useState('');
  const [newCost, setNewCost] = useState('');
  const [newCategory, setNewCategory] = useState<ShoppingCategory>('Fruit and vegetables');

  const currency: BudgetCurrency = state.profile.budgetCurrency || 'GBP';
  const currencySymbol = getCurrencySymbol(currency);
  const weeklyBudget = state.profile.weeklyBudget ?? 110;

  const [budgetDraft, setBudgetDraft] = useState<string>(String(weeklyBudget));

  useEffect(() => {
    setBudgetDraft(String(weeklyBudget));
  }, [weeklyBudget]);

  const budgetSummary = useMemo(
    () => computeShoppingBudgetSummary(state.shopping, weeklyBudget),
    [state.shopping, weeklyBudget]
  );

  const checkedCount = state.shopping.filter((i) => i.checked).length;
  const totalCount = state.shopping.length;
  const progressPct = totalCount ? Math.round((checkedCount / totalCount) * 100) : 0;

  const grouped = useMemo(() => {
    const groups = new Map<ShoppingCategory, ShoppingItem[]>();
    for (const cat of SHOPPING_CATEGORIES) groups.set(cat, []);
    for (const item of state.shopping) {
      const list = groups.get(item.category) || groups.get('Other')!;
      list.push(item);
    }
    return SHOPPING_CATEGORIES.map((cat) => ({
      category: cat,
      items: groups.get(cat) || [],
    })).filter((g) => g.items.length > 0);
  }, [state.shopping]);

  const handleSaveBudget = () => {
    const parsed = Number(budgetDraft);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    updateProfile({ weeklyBudget: Number(parsed.toFixed(2)) });
  };

  const handleOptimizeFromPlan = async () => {
    const plannedMeals = state.mealPlan
      .map((slot) => {
        const recipe = getRecipeById(slot.recipeId, slot.recipeData);
        if (!recipe) return null;
        return {
          day: slot.day,
          mealType: slot.mealType,
          recipeTitle: recipe.title,
          servings: slot.servings,
          ingredients: recipe.ingredients.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            unit: i.unit,
          })),
        };
      })
      .filter(Boolean) as Array<{
      day: typeof state.mealPlan[number]['day'];
      mealType: typeof state.mealPlan[number]['mealType'];
      recipeTitle: string;
      servings: number;
      ingredients: Array<{ name: string; quantity: string; unit: string }>;
    }>;

    if (!plannedMeals.length) {
      pushToast({ title: 'No meals planned', description: 'Add meals in the Meal Planner first.', tone: 'info' });
      return;
    }

    setOptimizing(true);
    try {
      const res = await apiOptimizeShopping({
        inventory: state.inventory,
        plannedMeals,
        currency,
        weeklyBudget,
      });
      const items: ShoppingItem[] = res.items.map((i, idx) => ({
        id: `shop-ai-${Date.now().toString(36)}-${idx}`,
        name: i.name,
        category: i.category,
        quantity: i.quantity,
        unit: i.unit || '',
        note: i.note || '',
        ...(typeof i.estimatedCost === 'number' && Number.isFinite(i.estimatedCost)
          ? { estimatedCost: Number(i.estimatedCost.toFixed(2)) }
          : {}),
        checked: false,
        source: 'plan',
      }));
      replaceShoppingItems(items);
      setNotes(res.notes);
      pushToast({
        title: 'Shopping list updated',
        description: `Consolidated ${items.length} items with estimated ${currency} prices after subtracting your pantry.`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Optimization failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setOptimizing(false);
    }
  };

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const parsedCost = newCost.trim() === '' ? undefined : Number(newCost);
    addShoppingItem({
      name: newName.trim(),
      category: newCategory,
      quantity: newQty.trim() || '1',
      unit: newUnit.trim(),
      ...(typeof parsedCost === 'number' && Number.isFinite(parsedCost) && parsedCost >= 0
        ? { estimatedCost: Number(parsedCost.toFixed(2)) }
        : {}),
      source: 'manual',
    });
    setNewName('');
    setNewQty('1');
    setNewUnit('');
    setNewCost('');
  };

  const budgetBarColor = budgetSummary.overBudget
    ? '#a33226'
    : budgetSummary.pctUsed >= 80
      ? '#d9a441'
      : '#2e5e3e';

  return (
    <div className="space-y-8">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1d1a39]">Shopping List</h1>
          <p className="text-[15px] text-[#56526d] mt-1">
            Consolidated from your weekly meal plan with pantry subtraction and live grocery budget tracking.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {checkedCount > 0 && (
            <button
              onClick={clearCheckedShopping}
              className="rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-4 py-2.5 text-sm font-medium text-[#56526d] hover:text-[#1d1a39]"
            >
              Clear checked ({checkedCount})
            </button>
          )}
          <button
            onClick={handleOptimizeFromPlan}
            disabled={optimizing}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2e5e3e] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#234930] disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {optimizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {optimizing ? 'Optimizing...' : 'Sync from Meal Plan'}
          </button>
        </div>
      </section>

      {/* Weekly Grocery Budget Card */}
      <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <Wallet className="h-5 w-5 text-[#2e5e3e] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-xl font-semibold text-[#1d1a39]">Weekly grocery budget</h2>
              <p className="text-xs text-[#56526d] mt-0.5">
                Edit any item&apos;s price below or sync from your meal plan to refresh supermarket estimates.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="budget-currency" className="sr-only">Currency</label>
            <select
              id="budget-currency"
              value={currency}
              onChange={(e) => updateProfile({ budgetCurrency: e.target.value as BudgetCurrency })}
              className="h-9 rounded-lg border border-[#d7e1ce] bg-white px-2.5 text-sm font-medium text-[#1d1a39]"
            >
              <option value="GBP">£ GBP</option>
              <option value="USD">$ USD</option>
              <option value="EUR">€ EUR</option>
            </select>
            <label htmlFor="weekly-budget-input" className="sr-only">Weekly budget amount</label>
            <input
              id="weekly-budget-input"
              type="number"
              min={0}
              max={50000}
              step="5"
              value={budgetDraft}
              onChange={(e) => setBudgetDraft(e.target.value)}
              onBlur={handleSaveBudget}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleSaveBudget();
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
              className="h-9 w-24 rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm text-[#1d1a39] tabular-nums"
            />
            <button
              type="button"
              onClick={handleSaveBudget}
              className="h-9 rounded-lg border border-[#d7e1ce] bg-white px-3 text-xs font-medium text-[#1d1a39] hover:bg-[#f2f6ec] whitespace-nowrap"
            >
              Set budget
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-[#e5ede0] pt-4 tabular-nums">
          <div>
            <p className="text-xs text-[#56526d]">Estimated list total</p>
            <p className="font-display text-2xl font-semibold text-[#1d1a39] mt-0.5">
              {formatMoney(budgetSummary.totalEstimated, currency)}
            </p>
            <p className="text-xs text-[#56526d] mt-0.5">
              {budgetSummary.weeklyBudget > 0
                ? `${budgetSummary.pctUsed}% of ${formatMoney(budgetSummary.weeklyBudget, currency)}`
                : 'No limit set'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#56526d]">In basket (checked)</p>
            <p className="font-display text-2xl font-semibold text-[#2e5e3e] mt-0.5">
              {formatMoney(budgetSummary.checkedSpent, currency)}
            </p>
            <p className="text-xs text-[#56526d] mt-0.5">
              {formatMoney(budgetSummary.remainingToBuy, currency)} still to buy
            </p>
          </div>
          <div>
            <p className="text-xs text-[#56526d]">
              {budgetSummary.overBudget ? 'Over budget by' : 'Budget remaining'}
            </p>
            <p
              className={`font-display text-2xl font-semibold mt-0.5 ${
                budgetSummary.overBudget ? 'text-[#a33226]' : 'text-[#1d1a39]'
              }`}
            >
              {budgetSummary.weeklyBudget > 0
                ? formatMoney(Math.abs(budgetSummary.budgetRemaining), currency)
                : '—'}
            </p>
            <p className="text-xs text-[#56526d] mt-0.5">
              {budgetSummary.unpricedCount > 0
                ? `${budgetSummary.unpricedCount} item${budgetSummary.unpricedCount === 1 ? '' : 's'} missing a price`
                : 'All items priced'}
            </p>
          </div>
        </div>

        {budgetSummary.weeklyBudget > 0 && (
          <div className="space-y-1.5">
            <div className="h-3 w-full overflow-hidden rounded-full bg-[#e5ede0]">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, budgetSummary.pctUsed)}%`,
                  backgroundColor: budgetBarColor,
                }}
              />
            </div>
          </div>
        )}

        {budgetSummary.byCategory.length > 0 && (
          <div className="pt-2 border-t border-[#e5ede0] space-y-2.5">
            <p className="text-xs font-semibold text-[#56526d]">Spend by aisle</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2">
              {budgetSummary.byCategory.map((cat) => (
                <div key={cat.category} className="space-y-1 tabular-nums">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#1d1a39] font-medium truncate">{cat.category}</span>
                    <span className="text-[#56526d] shrink-0 ml-2">
                      {formatMoney(cat.total, currency)} ({cat.pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e5ede0]">
                    <div
                      className="h-full rounded-full bg-[#5b9a72]"
                      style={{ width: `${cat.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Progress Strip */}
      <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-5 space-y-3">
        <div className="flex items-baseline justify-between">
          <span className="text-sm font-semibold text-[#1d1a39]">Shopping progress</span>
          <span className="text-sm text-[#56526d] tabular-nums">
            {checkedCount} of {totalCount} collected ({progressPct}%)
          </span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#e5ede0]">
          <div
            className="h-full rounded-full bg-[#2e5e3e] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        {notes.length > 0 && (
          <p className="text-xs text-[#56526d] pt-1">{notes.join(' · ')}</p>
        )}
      </section>

      {/* Manual Add Form */}
      <form
        onSubmit={handleManualAdd}
        className="rounded-2xl bg-[#e5ede0] p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
      >
        <div className="sm:col-span-4">
          <label className="block text-xs font-medium text-[#56526d] mb-1">Add item</label>
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g., Oat milk"
            className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-3 text-sm"
          />
        </div>
        <div className="sm:col-span-1">
          <label className="block text-xs font-medium text-[#56526d] mb-1">Qty</label>
          <input
            type="text"
            value={newQty}
            onChange={(e) => setNewQty(e.target.value)}
            className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-2.5 text-sm tabular-nums"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-[#56526d] mb-1">Unit</label>
          <input
            type="text"
            value={newUnit}
            onChange={(e) => setNewUnit(e.target.value)}
            placeholder="pack, g..."
            className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-3 text-sm"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-[#56526d] mb-1">Est. price ({currencySymbol})</label>
          <input
            type="number"
            min={0}
            max={5000}
            step="0.01"
            value={newCost}
            onChange={(e) => setNewCost(e.target.value)}
            placeholder="0.00"
            className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-3 text-sm tabular-nums"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-[#56526d] mb-1">Category</label>
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as ShoppingCategory)}
            className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-2 text-sm"
          >
            {SHOPPING_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="sm:col-span-1">
          <button
            type="submit"
            className="h-10 w-full inline-flex items-center justify-center rounded-lg bg-[#1d1a39] text-white hover:bg-[#2c2854]"
            aria-label="Add shopping item"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </form>

      {/* Grouped Shopping Categories */}
      {grouped.length === 0 ? (
        <div className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-12 text-center">
          <p className="font-display text-xl text-[#1d1a39]">Your shopping list is empty</p>
          <p className="text-sm text-[#56526d] mt-1">Sync from your weekly meal plan or add household staples above.</p>
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {grouped.map(({ category, items }) => {
            const catSubtotal = items.reduce((sum, i) => sum + (i.estimatedCost || 0), 0);
            return (
              <div key={category} className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-5 space-y-3">
                <div className="flex items-baseline justify-between border-b border-[#e5ede0] pb-2">
                  <h2 className="font-display text-lg font-semibold text-[#1d1a39]">{category}</h2>
                  <span className="text-xs text-[#56526d] tabular-nums">
                    {items.length} items{catSubtotal > 0 ? ` · ${formatMoney(catSubtotal, currency)}` : ''}
                  </span>
                </div>
                <ul className="divide-y divide-[#e5ede0]">
                  {items.map((item) => (
                    <li key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                      <button
                        onClick={() => toggleShoppingItem(item.id)}
                        className="flex items-start gap-3 text-left flex-1 min-w-0"
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                            item.checked
                              ? 'bg-[#2e5e3e] border-[#2e5e3e] text-white'
                              : 'border-[#b9c6ad] bg-white'
                          }`}
                        >
                          {item.checked && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <div className="min-w-0">
                          <p className={`text-sm font-medium ${item.checked ? 'line-through text-[#78748f]' : 'text-[#1d1a39]'}`}>
                            {item.name}
                          </p>
                          {item.note && (
                            <p className="text-xs text-[#78748f] mt-0.5">{item.note}</p>
                          )}
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs text-[#56526d] tabular-nums">
                          {item.quantity} {item.unit}
                        </span>
                        <label className="inline-flex items-center gap-0.5 text-xs text-[#56526d] bg-white border border-[#d7e1ce] rounded-md px-1.5 py-0.5">
                          <span>{currencySymbol}</span>
                          <input
                            type="number"
                            min={0}
                            max={5000}
                            step="0.01"
                            aria-label={`Price for ${item.name}`}
                            placeholder="0.00"
                            value={item.estimatedCost !== undefined ? item.estimatedCost : ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '') updateShoppingItemCost(item.id, undefined);
                              else {
                                const n = Number(raw);
                                if (Number.isFinite(n) && n >= 0) updateShoppingItemCost(item.id, n);
                              }
                            }}
                            className="w-12 text-xs text-[#1d1a39] bg-transparent outline-none tabular-nums text-right"
                          />
                        </label>
                        <button
                          onClick={() => removeShoppingItem(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="p-1 text-[#78748f] hover:text-[#a33226]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
