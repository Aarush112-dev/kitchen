import { useState } from 'react';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import {
  GOAL_ARCHETYPES,
  buildGoalsFromArchetypeOption,
  getArchetypeById,
} from '../lib/nutritionGoals';
import type { NutritionGoals } from '../types';

interface NutritionGoalPickerProps {
  value?: NutritionGoals;
  onChange: (next: NutritionGoals) => void;
}

export function NutritionGoalPicker({ value, onChange }: NutritionGoalPickerProps) {
  const activeGoals: NutritionGoals = value || {
    focus: 'balanced',
    archetypeId: 'balanced',
    archetypeLabel: 'Family Balance',
    tier: 'recommended',
    dailyProteinGrams: 95,
    dailyFiberGrams: 30,
    dailyCalories: 2050,
  };

  const selectedArchetype =
    getArchetypeById(activeGoals.archetypeId) ||
    GOAL_ARCHETYPES.find((a) => a.focus === activeGoals.focus) ||
    GOAL_ARCHETYPES[4]; // Everyday Family Balance fallback

  const [showCustom, setShowCustom] = useState(false);

  const handleSelectArchetype = (archetypeId: string) => {
    const arch = getArchetypeById(archetypeId);
    if (!arch) return;
    const recommended = arch.options.find((o) => o.tier === 'recommended') || arch.options[0];
    onChange(buildGoalsFromArchetypeOption(arch, recommended));
  };

  const patchCustom = (patch: Partial<NutritionGoals>) => {
    onChange({
      ...activeGoals,
      tier: undefined,
      ...patch,
    });
  };

  return (
    <div className="space-y-5">
      {/* Step 1: Choose goal option / profile */}
      <div className="space-y-2.5">
        <p className="text-xs font-semibold text-[#56526d]">
          1. Pick your goal profile
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {GOAL_ARCHETYPES.map((arch) => {
            const active = selectedArchetype.id === arch.id;
            return (
              <button
                key={arch.id}
                type="button"
                onClick={() => handleSelectArchetype(arch.id)}
                className={`text-left rounded-xl border p-3 transition-colors flex flex-col justify-between gap-1.5 ${
                  active
                    ? 'border-[#2e5e3e] bg-[#e5ede0] text-[#1d1a39]'
                    : 'border-[#d7e1ce] bg-white text-[#1d1a39] hover:border-[#8fae81] hover:bg-[#f2f6ec]/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold leading-snug">{arch.shortLabel}</span>
                  {active && <Check className="h-3.5 w-3.5 text-[#2e5e3e] shrink-0 mt-0.5" />}
                </div>
                <p className="text-[11px] text-[#56526d] leading-snug line-clamp-2">
                  {arch.description}
                </p>
                <p className="text-[10px] font-medium text-[#2e5e3e] tabular-nums pt-0.5">
                  {arch.rangeSummary}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Choose macro goal tier tailored to the selected option */}
      <div className="space-y-2.5 pt-3 border-t border-[#e5ede0]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#56526d]">
            2. Choose your macro target for{' '}
            <span className="text-[#1d1a39]">{selectedArchetype.label}</span>
          </p>
          <button
            type="button"
            onClick={() => setShowCustom((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#2e5e3e] hover:underline"
          >
            Fine-tune exact grams
            {showCustom ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {selectedArchetype.options.map((opt) => {
            const active =
              activeGoals.archetypeId === selectedArchetype.id &&
              activeGoals.tier === opt.tier;
            return (
              <button
                key={opt.tier}
                type="button"
                onClick={() => onChange(buildGoalsFromArchetypeOption(selectedArchetype, opt))}
                className={`text-left rounded-xl border p-3.5 transition-colors space-y-2 ${
                  active
                    ? 'border-[#2e5e3e] bg-[#2e5e3e] text-white'
                    : 'border-[#d7e1ce] bg-white text-[#1d1a39] hover:border-[#8fae81] hover:bg-[#f2f6ec]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{opt.label}</span>
                  {opt.tier === 'recommended' && (
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                        active ? 'bg-white/20 text-white' : 'bg-[#fbf3d5] text-[#8a5a10]'
                      }`}
                    >
                      Recommended
                    </span>
                  )}
                </div>
                <p className={`text-[11px] leading-snug ${active ? 'text-white/85' : 'text-[#56526d]'}`}>
                  {opt.note}
                </p>
                <div className={`text-xs font-semibold tabular-nums flex flex-wrap gap-x-2 gap-y-0.5 ${active ? 'text-white' : 'text-[#1d1a39]'}`}>
                  <span>{opt.dailyProteinGrams}g protein</span>
                  <span>·</span>
                  <span>{opt.dailyFiberGrams}g fibre</span>
                  <span>·</span>
                  <span>{opt.dailyCalories.toLocaleString()} kcal</span>
                </div>
                <p className={`text-[10px] tabular-nums ${active ? 'text-white/75' : 'text-[#78748f]'}`}>
                  Split: {opt.macroSplit}
                </p>
              </button>
            );
          })}
        </div>

        {showCustom && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 rounded-xl bg-[#f2f6ec] p-3.5 border border-[#e5ede0]">
            <div>
              <label className="block text-[11px] font-semibold text-[#56526d] mb-1">
                Custom protein (g/day)
              </label>
              <input
                type="number"
                min={0}
                max={400}
                value={activeGoals.dailyProteinGrams ?? ''}
                onChange={(e) =>
                  patchCustom({
                    dailyProteinGrams: e.target.value === '' ? 0 : Number(e.target.value),
                  })
                }
                className="h-9 w-full rounded-lg border border-[#d7e1ce] bg-white px-2.5 text-sm text-[#1d1a39] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#56526d] mb-1">
                Custom fibre (g/day)
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={activeGoals.dailyFiberGrams ?? ''}
                onChange={(e) =>
                  patchCustom({
                    dailyFiberGrams: e.target.value === '' ? 0 : Number(e.target.value),
                  })
                }
                className="h-9 w-full rounded-lg border border-[#d7e1ce] bg-white px-2.5 text-sm text-[#1d1a39] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#56526d] mb-1">
                Custom calories (kcal/day)
              </label>
              <input
                type="number"
                min={0}
                max={6000}
                step={50}
                placeholder="Any"
                value={activeGoals.dailyCalories || ''}
                onChange={(e) =>
                  patchCustom({
                    dailyCalories: e.target.value === '' ? undefined : Number(e.target.value),
                  })
                }
                className="h-9 w-full rounded-lg border border-[#d7e1ce] bg-white px-2.5 text-sm text-[#1d1a39] tabular-nums"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
