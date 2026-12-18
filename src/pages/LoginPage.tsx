import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Plus,
  ShieldAlert,
  Trash2,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { apiInterpretPreferences } from '../lib/api';
import { IMAGES } from '../lib/images';
import type { HouseholdMember, UserProfile } from '../types';
import { FoodImage } from '../components/FoodImage';

const DIETARY_OPTIONS = [
  'Balanced',
  'Vegetarian',
  'Vegan',
  'Pescatarian',
  'High-protein',
  'Gluten-free',
  'Dairy-free',
  'Low-carb',
  'Halal',
  'Kosher',
  'Kid-friendly',
  'Heart-healthy',
];

const ALLERGY_OPTIONS = [
  'Peanuts',
  'Tree nuts',
  'Dairy',
  'Eggs',
  'Gluten / Wheat',
  'Soy',
  'Shellfish',
  'Fish',
  'Sesame',
];

const DISLIKE_OPTIONS = [
  'Olives',
  'Mushrooms',
  'Cilantro',
  'Raw onions',
  'Blue cheese',
  'Spicy peppers',
  'Anchovies',
  'Eggplant',
];

const CUISINE_OPTIONS = [
  'Italian',
  'Japanese',
  'Mediterranean',
  'Mexican',
  'Indian',
  'Thai',
  'Chinese',
  'American',
  'Greek',
  'Korean',
  'Middle Eastern',
  'French',
];

const EQUIPMENT_OPTIONS = [
  'Chef Knife',
  'Skillet',
  'Oven',
  'Air Fryer',
  'Slow Cooker',
  'Instant Pot',
  'Rice Cooker',
  'Blender',
  'Food Processor',
  'Baking Sheet',
  'Grill',
];

const GOAL_OPTIONS = [
  'Save time on weeknights',
  'Cut down food waste',
  'Eat healthier',
  'Kid-approved dinners',
  'Lower grocery bills',
  'Explore new cuisines',
];

function toggleValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

export function LoginPage() {
  const {
    state,
    user,
    handleSignIn,
    completeOnboarding,
    closeLoginPage,
    pushToast,
  } = usePantry();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [signingIn, setSigningIn] = useState(false);
  const [saving, setSaving] = useState(false);

  // Step 1: Account & Household
  const [displayName, setDisplayName] = useState(state.profile.displayName || 'Our Family Kitchen');

  // Step 2: Members, Dietary, Allergies, Dislikes, Spice
  const [members, setMembers] = useState<HouseholdMember[]>(state.profile.householdMembers);
  const [memName, setMemName] = useState('');
  const [memRole, setMemRole] = useState<HouseholdMember['role']>('Child');
  const [memAllergy, setMemAllergy] = useState('');

  const [dietary, setDietary] = useState<string[]>(state.profile.dietary);
  const [allergies, setAllergies] = useState<string[]>(state.profile.allergies);
  const [customAllergy, setCustomAllergy] = useState('');
  const [dislikes, setDislikes] = useState<string[]>(state.profile.dislikes);
  const [customDislike, setCustomDislike] = useState('');
  const [spiceTolerance, setSpiceTolerance] = useState<'Mild' | 'Medium' | 'Spicy'>(
    state.profile.spiceTolerance || 'Mild'
  );

  // Step 3: Habits, Equipment, Cuisines, Budget, Goals & Note
  const [skillLevel, setSkillLevel] = useState<UserProfile['skillLevel']>(state.profile.skillLevel);
  const [typicalCookTime, setTypicalCookTime] = useState<number>(state.profile.typicalCookTime || 30);
  const [budgetPreference, setBudgetPreference] = useState<'Budget-Friendly' | 'Balanced' | 'Flexible'>(
    state.profile.budgetPreference || 'Balanced'
  );
  const [goals, setGoals] = useState<string[]>(state.profile.goals || ['Save time on weeknights', 'Cut down food waste']);
  const [favoriteCuisines, setFavoriteCuisines] = useState<string[]>(state.profile.favoriteCuisines);
  const [equipment, setEquipment] = useState<string[]>(state.profile.equipment);
  const [familyNote, setFamilyNote] = useState('');

  const onGoogleClick = async () => {
    setSigningIn(true);
    try {
      await handleSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  const addMember = () => {
    const clean = memName.trim();
    if (!clean) return;
    const nextMember: HouseholdMember = {
      id: `mem-${Date.now().toString(36)}`,
      name: clean,
      role: memRole,
      dietary: [],
      allergies: memAllergy.trim() ? [memAllergy.trim()] : [],
      dislikes: [],
    };
    setMembers((prev) => [...prev, nextMember]);
    if (memAllergy.trim() && !allergies.includes(memAllergy.trim())) {
      setAllergies((prev) => [...prev, memAllergy.trim()]);
    }
    setMemName('');
    setMemAllergy('');
  };

  const addCustomAllergy = () => {
    const clean = customAllergy.trim();
    if (!clean) return;
    if (!allergies.includes(clean)) setAllergies((prev) => [...prev, clean]);
    setCustomAllergy('');
  };

  const addCustomDislike = () => {
    const clean = customDislike.trim();
    if (!clean) return;
    if (!dislikes.includes(clean)) setDislikes((prev) => [...prev, clean]);
    setCustomDislike('');
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      let extraMemory: string[] = [
        `Spice tolerance: ${spiceTolerance}.`,
        `Budget focus: ${budgetPreference}.`,
      ];
      if (goals.length) {
        extraMemory.push(`Household goals: ${goals.join(', ')}.`);
      }

      let mergedDietary = dietary;
      let mergedAllergies = allergies;
      let mergedDislikes = dislikes;
      let mergedCuisines = favoriteCuisines;

      if (familyNote.trim().length >= 4) {
        try {
          const parsed = await apiInterpretPreferences(familyNote.trim());
          mergedDietary = Array.from(new Set([...mergedDietary, ...parsed.dietary]));
          mergedAllergies = Array.from(new Set([...mergedAllergies, ...parsed.allergies]));
          mergedDislikes = Array.from(new Set([...mergedDislikes, ...parsed.dislikes]));
          mergedCuisines = Array.from(new Set([...mergedCuisines, ...parsed.favoriteCuisines]));
          extraMemory = Array.from(new Set([...parsed.memoryNotes, familyNote.trim(), ...extraMemory]));
        } catch {
          extraMemory = [familyNote.trim(), ...extraMemory];
          pushToast({
            title: 'Note saved to memory',
            description: 'Your kitchen preferences are saved and ready.',
            tone: 'info',
          });
        }
      }

      completeOnboarding(
        {
          displayName: displayName.trim() || 'Our Family Kitchen',
          householdSize: Math.max(1, members.length || state.profile.householdSize || 4),
          householdMembers: members,
          dietary: mergedDietary,
          allergies: mergedAllergies,
          dislikes: mergedDislikes,
          spiceTolerance,
          budgetPreference,
          goals,
          skillLevel,
          typicalCookTime,
          favoriteCuisines: mergedCuisines,
          equipment,
        },
        extraMemory
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f2f6ec] text-[#1d1a39] grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Left Editorial Hero Column */}
      <div className="lg:col-span-5 relative min-h-[280px] lg:min-h-screen flex flex-col justify-between overflow-hidden">
        <FoodImage
          src={IMAGES.heroDinner}
          alt="Freshly cooked family dinner table spread"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#1d1a39]/90 via-[#1d1a39]/50 to-[#1d1a39]/35" />

        <div className="relative z-10 p-6 sm:p-10">
          <span className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
            Pantrywise
          </span>
        </div>

        <div className="relative z-10 p-6 sm:p-10 text-white space-y-5 max-w-md">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold leading-tight">
            Dinner planned in 30 seconds, tailored to your whole table.
          </h1>
          <p className="text-sm sm:text-[15px] text-white/85 leading-relaxed">
            Set up your household once — allergies, picky eaters, spice levels, and favorite cuisines stay remembered across every scan, recipe, and shopping list.
          </p>
          <div className="pt-2 border-t border-white/20 text-xs text-white/80 space-y-1.5">
            <p>Snap your fridge to identify ingredients in seconds</p>
            <p>Strictly avoids every household allergy automatically</p>
            <p>Syncs across devices when signed in with Google</p>
          </div>
        </div>
      </div>

      {/* Right Interactive Login & Family Preferences Column */}
      <div className="lg:col-span-7 bg-[#fcfbf6] flex flex-col min-h-screen">
        {/* Stepper Header */}
        <header className="px-6 sm:px-10 pt-6 pb-4 border-b border-[#e5ede0] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6 text-sm">
            {[
              { n: 1 as const, label: '01. Sign In' },
              { n: 2 as const, label: '02. Family & Allergies' },
              { n: 3 as const, label: '03. Kitchen & Goals' },
            ].map(({ n, label }) => (
              <button
                key={n}
                onClick={() => setStep(n)}
                className={`pb-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  step === n
                    ? 'border-[#2e5e3e] font-semibold text-[#1d1a39]'
                    : step > n
                      ? 'border-transparent text-[#2e5e3e] font-medium'
                      : 'border-transparent text-[#78748f] hover:text-[#1d1a39]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            onClick={closeLoginPage}
            className="text-xs font-medium text-[#56526d] hover:text-[#1d1a39] whitespace-nowrap shrink-0"
          >
            Skip for now
          </button>
        </header>

        {/* Scrollable Step Body */}
        <div className="flex-1 overflow-y-auto px-6 sm:px-10 py-8 max-w-2xl w-full mx-auto">
          {step === 1 && (
            <div className="space-y-8">
              <div>
                <h2 className="font-display text-3xl font-semibold text-[#1d1a39]">
                  Welcome to your kitchen
                </h2>
                <p className="text-[15px] text-[#56526d] mt-1.5 leading-relaxed">
                  Sign in with Google to save and sync your household across phones and laptops, or set up locally right here on this device.
                </p>
              </div>

              {/* Google Sign-In Block */}
              <div className="rounded-2xl bg-[#f2f6ec] border border-[#d7e1ce] p-6 space-y-4">
                {user ? (
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold text-[#2e5e3e]">Signed in and syncing</p>
                      <p className="text-base font-semibold text-[#1d1a39] mt-0.5">
                        {user.displayName || user.email}
                      </p>
                      <p className="text-xs text-[#56526d]">{user.email}</p>
                    </div>
                    <Check className="h-6 w-6 text-[#2e5e3e] shrink-0" />
                  </div>
                ) : (
                  <>
                    <button
                      onClick={onGoogleClick}
                      disabled={signingIn}
                      className="w-full h-12 inline-flex items-center justify-center gap-3 rounded-xl bg-white border border-[#d7e1ce] text-sm font-semibold text-[#1d1a39] hover:bg-[#fcfbf6] transition-colors shadow-xs disabled:opacity-60"
                    >
                      {signingIn ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#2e5e3e]" />
                      ) : (
                        <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                        </svg>
                      )}
                      {signingIn ? 'Opening Google sign-in...' : 'Continue with Google'}
                    </button>
                    <p className="text-xs text-[#56526d] text-center">
                      No Google account needed right now — you can also continue below and save locally.
                    </p>
                  </>
                )}
              </div>

              {/* Household Name */}
              <div className="space-y-2">
                <label htmlFor="family-name" className="block text-sm font-semibold text-[#1d1a39]">
                  What should we call your kitchen?
                </label>
                <input
                  id="family-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g., The Menon Family, Maya's Kitchen"
                  className="h-12 w-full rounded-xl border border-[#d7e1ce] bg-white px-4 text-sm text-[#1d1a39]"
                />
              </div>

              {/* Quick Preview Summary */}
              <div className="border-t border-[#e5ede0] pt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="flex items-start gap-3">
                  <Users className="h-5 w-5 text-[#2e5e3e] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#1d1a39]">Individual profiles</p>
                    <p className="text-xs text-[#56526d] mt-0.5">Add adults, teens, and kids with their own likes and allergies.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <ShieldAlert className="h-5 w-5 text-[#8a5a10] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#1d1a39]">Allergy safety first</p>
                    <p className="text-xs text-[#56526d] mt-0.5">Every recipe and weekly plan filters out listed allergens.</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-8">
              <div>
                <h2 className="font-display text-3xl font-semibold text-[#1d1a39]">
                  Family, preferences &amp; allergies
                </h2>
                <p className="text-[15px] text-[#56526d] mt-1.5">
                  We will strictly avoid every allergy and adjust dinners around everyone&apos;s tastes.
                </p>
              </div>

              {/* Household Members */}
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold text-[#1d1a39]">
                    Who&apos;s eating? ({members.length} {members.length === 1 ? 'person' : 'people'})
                  </h3>
                </div>
                <div className="divide-y divide-[#e5ede0] rounded-xl border border-[#d7e1ce] bg-white px-4">
                  {members.map((m) => (
                    <div key={m.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <span className="font-semibold text-[#1d1a39]">{m.name}</span>
                        <span className="text-xs text-[#78748f]"> · {m.role}</span>
                        {m.allergies.length > 0 && (
                          <span className="text-xs text-[#a33226]"> · No {m.allergies.join(', ')}</span>
                        )}
                      </div>
                      <button
                        onClick={() => setMembers((prev) => prev.filter((x) => x.id !== m.id))}
                        aria-label={`Remove ${m.name}`}
                        className="p-1 text-[#78748f] hover:text-[#a33226]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                  {members.length === 0 && (
                    <p className="py-3 text-xs text-[#78748f]">Add family members below so servings adjust automatically.</p>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    value={memName}
                    onChange={(e) => setMemName(e.target.value)}
                    placeholder="Name (e.g., Leo)"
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
                    value={memAllergy}
                    onChange={(e) => setMemAllergy(e.target.value)}
                    placeholder="Allergy (optional)"
                    className="sm:col-span-4 h-10 rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm"
                  />
                  <button
                    type="button"
                    onClick={addMember}
                    aria-label="Add family member"
                    className="sm:col-span-1 h-10 inline-flex items-center justify-center rounded-lg bg-[#2e5e3e] text-white hover:bg-[#234930]"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </section>

              {/* Allergies */}
              <section className="space-y-3 rounded-2xl bg-[#fbe9e7]/55 border border-[#ecd0cc] p-5">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-[#a33226]" />
                  <h3 className="text-sm font-semibold text-[#7a231a]">Allergies (strictly excluded)</h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ALLERGY_OPTIONS.map((opt) => {
                    const active = allergies.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setAllergies((prev) => toggleValue(prev, opt))}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors border ${
                          active
                            ? 'bg-[#a33226] border-[#a33226] text-white'
                            : 'bg-white border-[#e5d2cf] text-[#1d1a39] hover:border-[#a33226]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                  {allergies
                    .filter((a) => !ALLERGY_OPTIONS.includes(a))
                    .map((custom) => (
                      <button
                        key={custom}
                        type="button"
                        onClick={() => setAllergies((prev) => prev.filter((x) => x !== custom))}
                        className="rounded-lg px-3 py-1.5 text-xs font-medium bg-[#a33226] border border-[#a33226] text-white"
                      >
                        {custom} ×
                      </button>
                    ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={customAllergy}
                    onChange={(e) => setCustomAllergy(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomAllergy();
                      }
                    }}
                    placeholder="Add another allergy (e.g., Mustard, Kiwi)"
                    className="flex-1 h-9 rounded-lg border border-[#e5d2cf] bg-white px-3 text-sm"
                  />
                  <button
                    type="button"
                    onClick={addCustomAllergy}
                    className="h-9 rounded-lg bg-white border border-[#e5d2cf] px-3 text-xs font-medium text-[#7a231a] hover:bg-[#fcfbf6]"
                  >
                    Add
                  </button>
                </div>
              </section>

              {/* Dietary Preferences */}
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-[#1d1a39]">Dietary preferences</h3>
                <div className="flex flex-wrap gap-2">
                  {DIETARY_OPTIONS.map((opt) => {
                    const active = dietary.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setDietary((prev) => toggleValue(prev, opt))}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors border ${
                          active
                            ? 'bg-[#2e5e3e] border-[#2e5e3e] text-white'
                            : 'bg-white border-[#d7e1ce] text-[#1d1a39] hover:border-[#2e5e3e]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Dislikes */}
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-[#1d1a39]">Disliked ingredients</h3>
                <div className="flex flex-wrap gap-2">
                  {DISLIKE_OPTIONS.map((opt) => {
                    const active = dislikes.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setDislikes((prev) => toggleValue(prev, opt))}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors border ${
                          active
                            ? 'bg-[#1d1a39] border-[#1d1a39] text-white'
                            : 'bg-white border-[#d7e1ce] text-[#1d1a39] hover:border-[#1d1a39]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                  {dislikes
                    .filter((d) => !DISLIKE_OPTIONS.includes(d))
                    .map((custom) => (
                      <button
                        key={custom}
                        type="button"
                        onClick={() => setDislikes((prev) => prev.filter((x) => x !== custom))}
                        className="rounded-lg px-3 py-1.5 text-xs font-medium bg-[#1d1a39] border border-[#1d1a39] text-white"
                      >
                        {custom} ×
                      </button>
                    ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={customDislike}
                    onChange={(e) => setCustomDislike(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomDislike();
                      }
                    }}
                    placeholder="Add any ingredient your family avoids"
                    className="flex-1 h-9 rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm"
                  />
                  <button
                    type="button"
                    onClick={addCustomDislike}
                    className="h-9 rounded-lg border border-[#d7e1ce] bg-white px-3 text-xs font-medium text-[#1d1a39] hover:bg-[#e5ede0]"
                  >
                    Add
                  </button>
                </div>
              </section>

              {/* Spice Tolerance */}
              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[#1d1a39]">Spice comfort level</h3>
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#e5ede0] p-1">
                  {(['Mild', 'Medium', 'Spicy'] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setSpiceTolerance(level)}
                      className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                        spiceTolerance === level
                          ? 'bg-[#fcfbf6] text-[#1d1a39] shadow-sm'
                          : 'text-[#56526d] hover:text-[#1d1a39]'
                      }`}
                    >
                      {level === 'Mild' ? 'Mild (kid-friendly)' : level}
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-8">
              <div>
                <h2 className="font-display text-3xl font-semibold text-[#1d1a39]">
                  Cooking style &amp; weekly goals
                </h2>
                <p className="text-[15px] text-[#56526d] mt-1.5">
                  Tell us how much time you have and what equipment sits on your counter.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#56526d] mb-1.5">Cooking confidence</label>
                  <select
                    value={skillLevel}
                    onChange={(e) => setSkillLevel(e.target.value as UserProfile['skillLevel'])}
                    className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm"
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Confident">Confident</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#56526d] mb-1.5">Weeknight time</label>
                  <select
                    value={typicalCookTime}
                    onChange={(e) => setTypicalCookTime(Number(e.target.value))}
                    className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm tabular-nums"
                  >
                    <option value={15}>Under 15 min</option>
                    <option value={20}>Under 20 min</option>
                    <option value={30}>Under 30 min</option>
                    <option value={45}>Under 45 min</option>
                    <option value={60}>60+ min relaxed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#56526d] mb-1.5">Weekly budget</label>
                  <select
                    value={budgetPreference}
                    onChange={(e) => setBudgetPreference(e.target.value as typeof budgetPreference)}
                    className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-white px-3 text-sm"
                  >
                    <option value="Budget-Friendly">Budget-Friendly</option>
                    <option value="Balanced">Balanced</option>
                    <option value="Flexible">Flexible</option>
                  </select>
                </div>
              </div>

              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[#1d1a39]">What matters most right now?</h3>
                <div className="flex flex-wrap gap-2">
                  {GOAL_OPTIONS.map((g) => {
                    const active = goals.includes(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGoals((prev) => toggleValue(prev, g))}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors border ${
                          active
                            ? 'bg-[#2e5e3e] border-[#2e5e3e] text-white'
                            : 'bg-white border-[#d7e1ce] text-[#1d1a39] hover:border-[#2e5e3e]'
                        }`}
                      >
                        {g}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[#1d1a39]">Favorite cuisines</h3>
                <div className="flex flex-wrap gap-2">
                  {CUISINE_OPTIONS.map((c) => {
                    const active = favoriteCuisines.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setFavoriteCuisines((prev) => toggleValue(prev, c))}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors border ${
                          active
                            ? 'bg-[#1d1a39] border-[#1d1a39] text-white'
                            : 'bg-white border-[#d7e1ce] text-[#1d1a39] hover:border-[#1d1a39]'
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[#1d1a39]">Kitchen equipment on hand</h3>
                <div className="flex flex-wrap gap-2">
                  {EQUIPMENT_OPTIONS.map((eq) => {
                    const active = equipment.includes(eq);
                    return (
                      <button
                        key={eq}
                        type="button"
                        onClick={() => setEquipment((prev) => toggleValue(prev, eq))}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors border ${
                          active
                            ? 'bg-[#fbf3d5] border-[#e7cc74] text-[#1d1a39]'
                            : 'bg-white border-[#d7e1ce] text-[#56526d] hover:text-[#1d1a39]'
                        }`}
                      >
                        {eq}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-2">
                <label htmlFor="family-note" className="block text-sm font-semibold text-[#1d1a39]">
                  Anything else your assistant should know? (optional)
                </label>
                <textarea
                  id="family-note"
                  rows={2}
                  value={familyNote}
                  onChange={(e) => setFamilyNote(e.target.value)}
                  placeholder="e.g., Busy soccer practice on Tuesdays so we need 15-min dinners, and Friday is homemade pizza night."
                  className="w-full rounded-xl border border-[#d7e1ce] bg-white px-4 py-3 text-sm text-[#1d1a39]"
                />
              </section>
            </div>
          )}
        </div>

        {/* Sticky Action Footer */}
        <footer className="border-t border-[#e5ede0] bg-[#fcfbf6] px-6 sm:px-10 py-4 flex items-center justify-between gap-4">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="inline-flex items-center gap-2 rounded-lg border border-[#d7e1ce] bg-white px-4 py-2.5 text-sm font-medium text-[#1d1a39] hover:bg-[#f2f6ec] transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
          ) : (
            <span className="text-xs text-[#78748f]">Step {step} of 3</span>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2e5e3e] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#234930] transition-colors"
            >
              {step === 1 ? 'Set Family Preferences' : 'Next: Kitchen & Goals'}
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleFinish}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1d1a39] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#2c2854] disabled:opacity-60 transition-colors"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <UtensilsCrossed className="h-4 w-4" />}
              {saving ? 'Saving Kitchen...' : 'Enter My Kitchen'}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
