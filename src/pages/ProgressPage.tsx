import { Award, Flame, CheckCircle2, Star } from 'lucide-react';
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
import { DAYS_OF_WEEK } from '../lib/seedData';

export function ProgressPage() {
  const { state } = usePantry();
  const level = getLevelInfo(state.profile.xp);

  const weeklyPlanChartData = DAYS_OF_WEEK.map((day) => ({
    day: day.slice(0, 3),
    planned: state.mealPlan.filter((s) => s.day === day).length,
    cooked: state.mealPlan.filter((s) => s.day === day && s.cooked).length,
  }));

  const cuisineData = (() => {
    const counts = new Map<string, number>();
    for (const r of state.recipes) {
      counts.set(r.cuisine, (counts.get(r.cuisine) || 0) + (r.timesCooked || 1));
    }
    return Array.from(counts.entries()).map(([cuisine, count]) => ({ cuisine, count }));
  })();

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1d1a39]">My Progress</h1>
        <p className="text-[15px] text-[#56526d] mt-1">
          Build consistent home-cooking habits, cut down food waste, and explore new cuisines.
        </p>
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

      {/* Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold text-[#1d1a39]">Weekly cooking rhythm</h3>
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
        </div>

        <div className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold text-[#1d1a39]">Cuisines explored</h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cuisineData} layout="vertical" margin={{ left: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5ede0" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fill: '#56526d', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="cuisine" width={100} tick={{ fill: '#1d1a39', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#fcfbf6', borderColor: '#d7e1ce', borderRadius: 10 }} />
                <Bar dataKey="count" name="Dishes" fill="#f2d06b" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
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
