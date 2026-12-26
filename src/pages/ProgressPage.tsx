import { useState } from 'react';
import { Award, Flame, CheckCircle2, Star, Target, Users, SlidersHorizontal, RotateCcw } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { usePantry } from '../context/PantryContext';
import {
  ACHIEVEMENTS,
  LEVELS,
  getAchievementProgress,
  getLevelInfo,
} from '../lib/gamification';
import { computeProfileGoalsSummary, type SpecialisedGoalItem } from '../lib/individualGoals';
import { formatGoalSummary } from '../lib/nutritionGoals';
import { DAYS_OF_WEEK } from '../lib/seedData';
import type { NutritionGoals } from '../types';

const DEFAULT_GOALS: NutritionGoals = {
  focus: 'balanced',
  archetypeId: 'balanced',
  archetypeLabel: 'Family Balance',
  tier: 'recommended',
  dailyProteinGrams: 95,
  dailyFiberGrams: 30,
  dailyCalories: 2050,
};

function toneBarColor(tone: SpecialisedGoalItem['tone'], met: boolean): string {
  if (met) return '#2e5e3e';
  switch (tone) {
    case 'protein':
      return '#2e5e3e';
    case 'fiber':
      return '#5b9a72';
    case 'calories':
      return '#d9a441';
    case 'specialty':
      return '#4c467a';
  }
}

export function ProgressPage() {
  const {
    state,
    activeMemberId,
    setActiveMemberId,
    activeMember,
    getRecipeById,
    setActivePage,
    resetProgressStats,
  } = usePantry();
  const [confirmReset, setConfirmReset] = useState(false);

  const level = getLevelInfo(state.profile.xp);
  const sharedGoals = state.profile.nutritionGoals || DEFAULT_GOALS;
  const householdMembers = state.profile.householdMembers;

  const selectedGoals = activeMember?.nutritionGoals || sharedGoals;
  const selectedName = activeMember ? activeMember.name : 'Shared Family';

  const activeSummary = computeProfileGoalsSummary({
    profileId: activeMemberId,
    profileName: selectedName,
    goals: selectedGoals,
    member: activeMember,
    allSlots: state.mealPlan,
    getRecipeById,
  });

  const memberSummaries = householdMembers.map((member) =>
    computeProfileGoalsSummary({
      profileId: member.id,
      profileName: member.name,
      goals: member.nutritionGoals || sharedGoals,
      member,
      allSlots: state.mealPlan,
      getRecipeById,
    })
  );

  const weeklyPlanChartData = DAYS_OF_WEEK.map((day) => ({
    day: day.slice(0, 3),
    planned: activeSummary.scopedSlots.filter((s) => s.day === day).length,
    cooked: activeSummary.scopedSlots.filter((s) => s.day === day && s.cooked).length,
  }));

  const cuisineData = (() => {
    const counts = new Map<string, number>();
    for (const r of state.recipes) {
      const cooked = r.timesCooked || 0;
      if (cooked <= 0) continue;
      counts.set(r.cuisine, (counts.get(r.cuisine) || 0) + cooked);
    }
    return Array.from(counts.entries())
      .map(([cuisine, count]) => ({ cuisine, count }))
      .sort((a, b) => b.count - a.count);
  })();

  const hasProgressStats =
    state.profile.xp > 0 ||
    state.profile.cookedCount > 0 ||
    state.profile.dailyStreak > 0 ||
    state.feedback.length > 0;

  return (
    <div className="space-y-8">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1d1a39]">My Progress</h1>
          <p className="text-[15px] text-[#56526d] mt-1">
            Track real cooking activity, habit streaks, and specialised goals based on your actual meal plans.
          </p>
        </div>
        {hasProgressStats && (
          <div className="flex items-center gap-2 shrink-0">
            {confirmReset ? (
              <>
                <span className="text-xs text-[#56526d]">Reset all stats to 0?</span>
                <button
                  type="button"
                  onClick={() => {
                    resetProgressStats();
                    setConfirmReset(false);
                  }}
                  className="rounded-lg bg-[#a33226] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#8a281d]"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-[#d7e1ce] bg-white px-3 py-1.5 text-xs font-medium text-[#56526d] hover:text-[#1d1a39]"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-3.5 py-2 text-xs font-medium text-[#56526d] hover:text-[#1d1a39] transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset progress
              </button>
            )}
          </div>
        )}
      </section>

      {/* Level Banner */}
      <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 flex-1">
          <p className="text-xs font-semibold text-[#2e5e3e]">Level {level.level} of {LEVELS.length}</p>
          <h2 className="font-display text-3xl font-semibold text-[#1d1a39]">{level.title}</h2>
          <div className="max-w-xl pt-2">
            <div className="flex items-baseline justify-between text-xs text-[#56526d] tabular-nums mb-1.5">
              <span>{state.profile.xp} XP earned</span>
              <span>Next level at {level.maxXp} XP</span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-[#e5ede0]">
              <div
                className="h-full rounded-full bg-[#2e5e3e] transition-all duration-300"
                style={{ width: `${level.progressPct}%` }}
              />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-6 border-t lg:border-t-0 lg:border-l border-[#e5ede0] pt-4 lg:pt-0 lg:pl-8 tabular-nums">
          <div>
            <p className="text-xs text-[#56526d]">Daily streak</p>
            <p className="font-display text-2xl font-semibold text-[#1d1a39] flex items-center gap-1 mt-0.5">
              <Flame className="h-5 w-5 text-[#8a5a10]" />
              {state.profile.dailyStreak}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#56526d]">Meals cooked</p>
            <p className="font-display text-2xl font-semibold text-[#1d1a39] mt-0.5">{state.profile.cookedCount}</p>
          </div>
          <div>
            <p className="text-xs text-[#56526d]">Waste saved</p>
            <p className="font-display text-2xl font-semibold text-[#1d1a39] mt-0.5">{state.profile.wasteSavedCount}</p>
          </div>
        </div>
      </section>

      {/* Profile Selector for Specialised Goals */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#56526d] px-2">
            <Users className="h-3.5 w-3.5 text-[#2e5e3e]" />
            Goals for:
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
          </button>
          {memberSummaries.map((summary) => {
            const active = activeMemberId === summary.profileId;
            return (
              <button
                key={summary.profileId}
                type="button"
                onClick={() => setActiveMemberId(summary.profileId)}
                className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#2e5e3e] text-white'
                    : 'bg-[#f2f6ec] text-[#56526d] hover:text-[#1d1a39]'
                }`}
              >
                {summary.profileName}
                <span className={`ml-1.5 text-[10px] ${active ? 'text-white/80' : 'text-[#78748f]'}`}>
                  · {summary.archetypeLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* Specialised Individual Goals Panel */}
        <div className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <Target className="h-5 w-5 text-[#2e5e3e] shrink-0 mt-1" />
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#1d1a39]">
                  {selectedName}&apos;s {activeSummary.archetypeLabel} goals
                </h2>
                <p className="text-xs text-[#56526d] mt-0.5 tabular-nums">
                  {formatGoalSummary(activeSummary.goals)} · Tracking from {activeSummary.planSourceLabel}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="text-xs font-semibold text-[#2e5e3e] tabular-nums px-2 py-1">
                {activeSummary.goalsMetCount} of {activeSummary.items.length} met
              </span>
              <button
                type="button"
                onClick={() => setActivePage('settings')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#d7e1ce] bg-white px-3.5 py-2 text-xs font-medium text-[#1d1a39] hover:bg-[#f2f6ec] transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Edit goals
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeSummary.items.map((goal) => {
              const barColor = toneBarColor(goal.tone, goal.met);
              const statusLabel = goal.met
                ? 'Goal met'
                : goal.progressPct >= 65
                  ? 'On track'
                  : goal.current === 0
                    ? 'Not started'
                    : 'In progress';
              return (
                <div
                  key={goal.id}
                  className={`rounded-2xl border p-5 space-y-3 ${
                    goal.met
                      ? 'bg-[#f2f6ec] border-[#b7ccb0]'
                      : 'bg-white border-[#e5ede0]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-[#1d1a39] leading-snug">
                        {goal.title}
                      </h3>
                      <p className="text-xs text-[#56526d] mt-0.5 leading-relaxed">
                        {goal.description}
                      </p>
                    </div>
                    {goal.met ? (
                      <CheckCircle2 className="h-5 w-5 text-[#2e5e3e] shrink-0 mt-0.5" />
                    ) : (
                      <span
                        className={`text-[11px] font-semibold shrink-0 mt-0.5 ${
                          goal.progressPct >= 65 ? 'text-[#2e5e3e]' : 'text-[#8a5a10]'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-xs tabular-nums">
                      <span className="font-semibold text-[#1d1a39]">
                        {goal.current.toLocaleString()} {goal.unit}
                      </span>
                      <span className="text-[#56526d]">
                        Target {goal.target.toLocaleString()} {goal.unit} · {goal.progressPct}%
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#e5ede0]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${goal.progressPct}%`, backgroundColor: barColor }}
                      />
                    </div>
                  </div>

                  {goal.tip && (
                    <p className="text-[11px] text-[#56526d] pt-1 border-t border-[#e5ede0] leading-relaxed">
                      {goal.tip}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {activeSummary.daysPlanned > 0 && activeSummary.daysPlanned < 7 && (
            <p className="text-[11px] text-[#78748f]">
              Daily averages are based on {activeSummary.daysPlanned} planned day{activeSummary.daysPlanned === 1 ? '' : 's'}. Add Breakfast, Lunch, or Snacks on the Meal Planner to reflect full-day intake.
            </p>
          )}
        </div>

        {/* Household Member Snapshot */}
        {memberSummaries.length > 0 && (
          <div className="space-y-3">
            <h3 className="font-display text-lg font-semibold text-[#1d1a39]">
              Household goal snapshot
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {memberSummaries.map((m) => {
                const isSelected = activeMemberId === m.profileId;
                return (
                  <button
                    key={m.profileId}
                    type="button"
                    onClick={() => setActiveMemberId(m.profileId)}
                    className={`text-left rounded-2xl border p-4 space-y-2 transition-colors ${
                      isSelected
                        ? 'bg-[#e5ede0] border-[#2e5e3e]'
                        : 'bg-[#fcfbf6] border-[#d7e1ce] hover:border-[#8fae81]'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-display text-base font-semibold text-[#1d1a39]">
                        {m.profileName}
                      </span>
                      <span className="text-[11px] font-semibold text-[#2e5e3e] tabular-nums">
                        {m.goalsMetCount}/{m.items.length} met
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#56526d]">{m.archetypeLabel}</p>
                    <div className="text-[11px] text-[#56526d] tabular-nums pt-1 border-t border-[#d7e1ce]/70 space-y-0.5">
                      <p>Avg {m.avgProtein}g protein · {m.avgFiber}g fibre</p>
                      <p className="text-[#78748f] truncate">{m.planSourceLabel}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold text-[#1d1a39]">
            Weekly cooking rhythm ({selectedName})
          </h3>
          {activeSummary.mealsPlanned > 0 ? (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyPlanChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5ede0" vertical={false} />
                  <XAxis dataKey="day" tick={{ fill: '#56526d', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#56526d', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#fcfbf6', borderColor: '#d7e1ce', borderRadius: 10 }} />
                  <Bar dataKey="planned" name="Planned" fill="#c7d8bb" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="cooked" name="Cooked" fill="#2e5e3e" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center rounded-xl border border-dashed border-[#d7e1ce] bg-[#f2f6ec]/50 px-6 text-center">
              <p className="text-sm text-[#56526d]">
                No meals planned yet for {selectedName}. Plan meals in the Meal Planner to see weekly activity.
              </p>
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold text-[#1d1a39]">Cuisines cooked</h3>
          {cuisineData.length > 0 ? (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cuisineData} layout="vertical" margin={{ left: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5ede0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: '#56526d', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="cuisine" width={100} tick={{ fill: '#1d1a39', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#fcfbf6', borderColor: '#d7e1ce', borderRadius: 10 }} />
                  <Bar dataKey="count" name="Cooked dishes" fill="#f2d06b" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center rounded-xl border border-dashed border-[#d7e1ce] bg-[#f2f6ec]/50 px-6 text-center">
              <p className="text-sm text-[#56526d]">
                No dishes cooked yet. Mark a recipe or planned meal as cooked to track the cuisines you actually make.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Achievements */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl font-semibold text-[#1d1a39]">Achievements</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {ACHIEVEMENTS.map((def) => {
            const unlocked = state.profile.unlockedAchievements.includes(def.id);
            const current = getAchievementProgress(def, state.profile, state.mealPlan.length, state.feedback.length);
            const pct = Math.min(100, Math.round((current / def.target) * 100));

            return (
              <div
                key={def.id}
                className={`rounded-2xl border p-5 space-y-3 ${
                  unlocked
                    ? 'bg-[#fbf3d5] border-[#e7cc74]'
                    : 'bg-[#fcfbf6] border-[#d7e1ce]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#1d1a39]">{def.title}</h3>
                    <p className="text-xs text-[#56526d] mt-0.5">{def.description}</p>
                  </div>
                  {unlocked ? (
                    <CheckCircle2 className="h-5 w-5 text-[#2e5e3e] shrink-0" />
                  ) : (
                    <Award className="h-5 w-5 text-[#78748f] shrink-0" />
                  )}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#56526d] tabular-nums">
                    <span>{unlocked ? 'Completed' : `${Math.min(current, def.target)} / ${def.target}`}</span>
                    <span className="font-semibold text-[#1d1a39]">+{def.xpBonus} XP</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#e5ede0]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${unlocked ? 'bg-[#2e5e3e]' : 'bg-[#8fae81]'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Recent Feedback */}
      {state.feedback.length > 0 && (
        <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#1d1a39]">Recent meal feedback</h2>
          <ul className="divide-y divide-[#e5ede0]">
            {state.feedback.slice(0, 6).map((fb) => (
              <li key={fb.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#1d1a39]">{fb.recipeTitle}</p>
                  {fb.comment && <p className="text-sm text-[#56526d] mt-0.5">{fb.comment}</p>}
                  {fb.learnedNotes.length > 0 && (
                    <p className="text-xs text-[#2e5e3e] mt-1">Learned: {fb.learnedNotes.join(' · ')}</p>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#8a5a10] tabular-nums shrink-0">
                  <Star className="h-4 w-4 fill-[#f2d06b] text-[#8a5a10]" />
                  {fb.rating}/5
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
