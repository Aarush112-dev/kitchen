import type { BudgetCurrency, ShoppingCategory, ShoppingItem } from '../types';

export function getCurrencySymbol(currency: BudgetCurrency = 'GBP'): string {
  switch (currency) {
    case 'USD':
      return '$';
    case 'EUR':
      return '€';
    case 'GBP':
    default:
      return '£';
  }
}

export function formatMoney(amount: number, currency: BudgetCurrency = 'GBP'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const symbol = getCurrencySymbol(currency);
  const abs = Math.abs(safe).toFixed(2);
  return safe < 0 ? `-${symbol}${abs}` : `${symbol}${abs}`;
}

export interface CategorySpend {
  category: ShoppingCategory;
  total: number;
  count: number;
  pct: number;
}

export interface ShoppingBudgetSummary {
  totalEstimated: number;
  checkedSpent: number;
  remainingToBuy: number;
  weeklyBudget: number;
  budgetRemaining: number;
  pctUsed: number;
  overBudget: boolean;
  pricedCount: number;
  unpricedCount: number;
  byCategory: CategorySpend[];
}

export function computeShoppingBudgetSummary(
  items: ShoppingItem[],
  weeklyBudgetInput?: number
): ShoppingBudgetSummary {
  const weeklyBudget = Math.max(0, Number(weeklyBudgetInput) || 0);
  let totalEstimated = 0;
  let checkedSpent = 0;
  let pricedCount = 0;
  let unpricedCount = 0;
  const catTotals = new Map<ShoppingCategory, { total: number; count: number }>();

  for (const item of items) {
    const hasPrice = typeof item.estimatedCost === 'number' && Number.isFinite(item.estimatedCost) && item.estimatedCost >= 0;
    const cost = hasPrice ? item.estimatedCost! : 0;
    if (hasPrice) pricedCount += 1;
    else unpricedCount += 1;

    totalEstimated += cost;
    if (item.checked) checkedSpent += cost;

    const prev = catTotals.get(item.category) || { total: 0, count: 0 };
    catTotals.set(item.category, { total: prev.total + cost, count: prev.count + 1 });
  }

  const remainingToBuy = Math.max(0, totalEstimated - checkedSpent);
  const budgetRemaining = weeklyBudget - totalEstimated;
  const pctUsed = weeklyBudget > 0 ? Math.round((totalEstimated / weeklyBudget) * 100) : 0;
  const overBudget = weeklyBudget > 0 && totalEstimated > weeklyBudget;

  const byCategory: CategorySpend[] = Array.from(catTotals.entries())
    .map(([category, info]) => ({
      category,
      total: Number(info.total.toFixed(2)),
      count: info.count,
      pct: totalEstimated > 0 ? Math.round((info.total / totalEstimated) * 100) : 0,
    }))
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total);

  return {
    totalEstimated: Number(totalEstimated.toFixed(2)),
    checkedSpent: Number(checkedSpent.toFixed(2)),
    remainingToBuy: Number(remainingToBuy.toFixed(2)),
    weeklyBudget,
    budgetRemaining: Number(budgetRemaining.toFixed(2)),
    pctUsed,
    overBudget,
    pricedCount,
    unpricedCount,
    byCategory,
  };
}
