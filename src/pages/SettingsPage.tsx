import { useState } from 'react';
import { Loader2, Plus, Trash2, Sparkles, RotateCcw, LogIn, LogOut } from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { apiInterpretPreferences } from '../lib/api';
import { NutritionGoalPicker } from '../components/NutritionGoalPicker';
import type { HouseholdMember } from '../types';

function TagListEditor({
  label,
  values,
  onChange,
  placeholder,
}: {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
}) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const clean = draft.trim();
    if (!clean) return;
    if (!values.includes(clean)) onChange([...values, clean]);
    setDraft('');
  };

  return (
    <div className="space-y-2">
      <label className="text-xs font-semibold text-[#56526d]">{label}</label>
      <div className="flex flex-wrap gap-1.5 text-xs text-[#1d1a39]">
        {values.map((v) => (
          <span key={v} className="inline-flex items-center gap-1.5 rounded-lg bg-[#f2f6ec] px-2.5 py-1 border border-[#e5ede0]">
            {v}
            <button
              onClick={() => onChange(values.filter((x) => x !== v))}
              aria-label={`Remove ${v}`}
              className="text-[#78748f] hover:text-[#a33226]"
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          placeholder={placeholder}
          className="h-9 flex-1 rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm"
        />
        <button
          type="button"
          onClick={add}
          className="h-9 rounded-lg border border-[#d7e1ce] bg-white px-3 text-xs font-medium text-[#1d1a39] hover:bg-[#e5ede0]"
        >
          Add
        </button>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const {
    state,
    user,
    activeMemberId,
    activeMember,
    effectiveProfile,
    setActiveMemberId,
    setActivePage,
    updateProfile,
    updateActiveNutritionGoals,
    openLoginPage,
    handleSignIn,
    handleSignOut,
    resetDemoData,
    pushToast,
  } = usePantry();
  const [naturalText, setNaturalText] = useState('');
  const [interpreting, setInterpreting] = useState(false);

  // Add household member
  const [memName, setMemName] = useState('');
  const [memRole, setMemRole] = useState<HouseholdMember['role']>('Child');
  const [memNote, setMemNote] = useState('');

  const handleInterpret = async () => {
    if (!naturalText.trim()) return;
    setInterpreting(true);
    try {
      const res = await apiInterpretPreferences(naturalText);
      const merge = (a: string[], b: string[]) => Array.from(new Set([...a, ...b]));
      updateProfile({
        dietary: merge(state.profile.dietary, res.dietary),
        allergies: merge(state.profile.allergies, res.allergies),
        dislikes: merge(state.profile.dislikes, res.dislikes),
        favoriteCuisines: merge(state.profile.favoriteCuisines, res.favoriteCuisines),
        favoriteIngredients: merge(state.profile.favoriteIngredients, res.favoriteIngredients),
        memoryNotes: merge(res.memoryNotes, state.profile.memoryNotes).slice(0, 50),
      });
      setNaturalText('');
      pushToast({ title: 'Preferences updated', description: res.summary, tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not interpret note',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setInterpreting(false);
    }
  };

  const addMember = () => {
    if (!memName.trim()) return;
    const member: HouseholdMember = {
      id: `mem-${Date.now().toString(36)}`,
      name: memName.trim(),
      role: memRole,
      dietary: memNote.trim() ? [memNote.trim()] : [],
      allergies: [],
      dislikes: [],
    };
    const nextMembers = [...state.profile.householdMembers, member];
    updateProfile({ householdMembers: nextMembers, householdSize: nextMembers.length });
    setMemName('');
    setMemNote('');
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <section>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1d1a39]">Settings</h1>
        <p className="text-[15px] text-[#56526d] mt-1">
          Manage your household profiles, allergies, cooking preferences, and assistant memory.
        </p>
      </section>

      {/* Account Sync */}
      <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#1d1a39]">Household account</h2>
          <p className="text-sm text-[#56526d] mt-0.5">
            {user
              ? `Signed in as ${user.email}. Your kitchen, plans, and memory sync automatically across devices.`
              : 'Currently saved on this browser. Sign in with Google anytime to back up and sync across devices.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={openLoginPage}
            className="inline-flex items-center gap-2 rounded-lg border border-[#d7e1ce] bg-white px-4 py-2 text-sm font-medium text-[#1d1a39] hover:bg-[#f2f6ec] whitespace-nowrap shrink-0"
          >
            Family setup wizard
          </button>
          {user ? (
            <button
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 rounded-lg border border-[#d7e1ce] bg-white px-4 py-2 text-sm font-medium text-[#1d1a39] hover:bg-[#f2f6ec] whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          ) : (
            <button
              onClick={handleSignIn}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2e5e3e] px-4 py-2 text-sm font-medium text-white hover:bg-[#234930] whitespace-nowrap shrink-0"
            >
              <LogIn className="h-4 w-4" />
              Sign in with Google
            </button>
          )}
        </div>
      </section>

      {/* Natural Language Preference Update */}
      <section className="rounded-2xl bg-[#e5ede0] p-6 space-y-3">
        <h2 className="font-display text-xl font-semibold text-[#1d1a39]">Tell Pantrywise about your family</h2>
        <p className="text-sm text-[#56526d]">
          Write a quick note and we will automatically sort dietary needs, allergies, dislikes, and cuisines.
        </p>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={naturalText}
            onChange={(e) => setNaturalText(e.target.value)}
            placeholder="e.g., No shellfish, we love Thai curries, and weeknight dinners should stay under 25 minutes."
            className="flex-1 h-11 rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-4 text-sm"
          />
          <button
            onClick={handleInterpret}
            disabled={interpreting || !naturalText.trim()}
            className="h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-[#1d1a39] px-5 text-sm font-medium text-white hover:bg-[#2c2854] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {interpreting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Apply Note
          </button>
        </div>
      </section>

      {/* Core Preferences */}
      <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 space-y-6">
        <h2 className="font-display text-xl font-semibold text-[#1d1a39]">Kitchen preferences</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#56526d] mb-1">Household name</label>
            <input
              value={state.profile.displayName}
              onChange={(e) => updateProfile({ displayName: e.target.value })}
              className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#56526d] mb-1">Skill level</label>
            <select
              value={state.profile.skillLevel}
              onChange={(e) => updateProfile({ skillLevel: e.target.value as typeof state.profile.skillLevel })}
              className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Confident">Confident</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#56526d] mb-1">Typical cook time (min)</label>
            <input
              type="number"
              min={10}
              max={180}
              value={state.profile.typicalCookTime}
              onChange={(e) => updateProfile({ typicalCookTime: Number(e.target.value) || 30 })}
              className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="settings-weekly-budget" className="block text-xs font-semibold text-[#56526d] mb-1">
              Weekly grocery budget
            </label>
            <div className="flex gap-2">
              <select
                aria-label="Budget currency"
                value={state.profile.budgetCurrency || 'GBP'}
                onChange={(e) => updateProfile({ budgetCurrency: e.target.value as 'GBP' | 'USD' | 'EUR' })}
                className="h-10 rounded-lg border border-[#d7e1ce] bg-white px-2.5 text-sm text-[#1d1a39]"
              >
                <option value="GBP">£ GBP</option>
                <option value="USD">$ USD</option>
                <option value="EUR">€ EUR</option>
              </select>
              <input
                id="settings-weekly-budget"
                type="number"
                min={0}
                max={50000}
                step="5"
                value={state.profile.weeklyBudget ?? 110}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n >= 0) updateProfile({ weeklyBudget: n });
                }}
                className="h-10 flex-1 rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm tabular-nums"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
          <TagListEditor
            label="Dietary preferences"
            values={state.profile.dietary}
            onChange={(dietary) => updateProfile({ dietary })}
            placeholder="e.g., Vegetarian, High-protein"
          />
          <TagListEditor
            label="Allergies (strictly avoided)"
            values={state.profile.allergies}
            onChange={(allergies) => updateProfile({ allergies })}
            placeholder="e.g., Peanuts, Dairy"
          />
          <TagListEditor
            label="Disliked ingredients"
            values={state.profile.dislikes}
            onChange={(dislikes) => updateProfile({ dislikes })}
            placeholder="e.g., Olives, Coriander"
          />
          <TagListEditor
            label="Favorite cuisines"
            values={state.profile.favoriteCuisines}
            onChange={(favoriteCuisines) => updateProfile({ favoriteCuisines })}
            placeholder="e.g., Mexican, Thai"
          />
          <TagListEditor
            label="Favorite ingredients"
            values={state.profile.favoriteIngredients}
            onChange={(favoriteIngredients) => updateProfile({ favoriteIngredients })}
            placeholder="e.g., Lemon, Garlic"
          />
          <TagListEditor
            label="Available equipment"
            values={state.profile.equipment}
            onChange={(equipment) => updateProfile({ equipment })}
            placeholder="e.g., Air Fryer, Dutch Oven"
          />
        </div>
      </section>

      {/* Daily Nutrition Goals */}
      <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#1d1a39]">
              {activeMember ? `${activeMember.name}'s daily nutrition goals` : 'Shared Family daily nutrition goals'}
            </h2>
            <p className="text-sm text-[#56526d] mt-0.5">
              Each family profile can follow its own goal (such as Bodybuilding, Fat Cut, or Gut Health) with separate meal plan targets.
            </p>
          </div>
          <div className="shrink-0">
            <label htmlFor="settings-goal-profile" className="block text-[11px] font-semibold text-[#56526d] mb-1">
              Editing profile
            </label>
            <select
              id="settings-goal-profile"
              value={activeMemberId}
              onChange={(e) => setActiveMemberId(e.target.value)}
              className="h-9 rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm text-[#1d1a39]"
            >
              <option value="family">Shared Family</option>
              {state.profile.householdMembers.map((member) => (
                <option key={member.id} value={member.id}>{member.name}</option>
              ))}
            </select>
          </div>
        </div>
        <NutritionGoalPicker
          value={effectiveProfile.nutritionGoals}
          onChange={updateActiveNutritionGoals}
        />
      </section>

      {/* Household Profiles */}
      <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#1d1a39]">
          Household members ({state.profile.householdMembers.length})
        </h2>
        <div className="divide-y divide-[#e5ede0]">
          {state.profile.householdMembers.map((m) => {
            const goalSummary = m.nutritionGoals
              ? [
                  m.nutritionGoals.archetypeLabel,
                  m.nutritionGoals.dailyProteinGrams ? `${m.nutritionGoals.dailyProteinGrams}g protein` : null,
                  m.nutritionGoals.dailyFiberGrams ? `${m.nutritionGoals.dailyFiberGrams}g fibre` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : 'Uses Shared Family goals';
            const restrictionSummary =
              [...m.dietary, ...m.allergies.map((a) => `No ${a}`), ...m.dislikes.map((d) => `Dislikes ${d}`)].join(' · ') ||
              'No restrictions';
            const mealCount = state.mealPlan.filter((s) => s.memberId === m.id).length;

            return (
              <div key={m.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#1d1a39]">
                    {m.name} <span className="font-normal text-[#56526d]">· {m.role} · {mealCount} planned</span>
                  </p>
                  <p className="text-xs text-[#2e5e3e] font-medium mt-0.5">{goalSummary}</p>
                  <p className="text-xs text-[#56526d]">{restrictionSummary}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMemberId(m.id);
                      setActivePage('planner');
                    }}
                    className="rounded-lg border border-[#d7e1ce] bg-white px-3 py-1.5 text-xs font-medium text-[#1d1a39] hover:bg-[#e5ede0] whitespace-nowrap"
                  >
                    Switch to profile
                  </button>
                  <button
                    onClick={() => {
                      const next = state.profile.householdMembers.filter((x) => x.id !== m.id);
                      updateProfile({ householdMembers: next, householdSize: Math.max(1, next.length) });
                    }}
                    aria-label={`Remove ${m.name}`}
                    className="p-1.5 text-[#78748f] hover:text-[#a33226]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2">
          <input
            value={memName}
            onChange={(e) => setMemName(e.target.value)}
            placeholder="Name"
            className="sm:col-span-4 h-10 rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm"
          />
          <select
            value={memRole}
            onChange={(e) => setMemRole(e.target.value as HouseholdMember['role'])}
            className="sm:col-span-3 h-10 rounded-lg border border-[#d7e1ce] bg-white px-2 text-sm"
          >
            <option value="Adult">Adult</option>
            <option value="Teen">Teen</option>
            <option value="Child">Child</option>
            <option value="Guest">Guest</option>
          </select>
          <input
            value={memNote}
            onChange={(e) => setMemNote(e.target.value)}
            placeholder="Preference (e.g., Mild spice)"
            className="sm:col-span-4 h-10 rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm"
          />
          <button
            type="button"
            onClick={addMember}
            className="sm:col-span-1 h-10 inline-flex items-center justify-center rounded-lg bg-[#2e5e3e] text-white hover:bg-[#234930]"
            aria-label="Add member"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* Memory Reset */}
      <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#1d1a39]">Reset starter kitchen</h2>
          <p className="text-xs text-[#56526d] mt-0.5">
            Restore the original sample inventory and starter recipes on this device.
          </p>
        </div>
        <button
          onClick={resetDemoData}
          className="inline-flex items-center gap-2 rounded-lg border border-[#d7e1ce] bg-white px-4 py-2 text-sm font-medium text-[#56526d] hover:text-[#1d1a39] whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-4 w-4" />
          Reset workspace
        </button>
      </section>
    </div>
  );
}
