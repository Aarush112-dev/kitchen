import { PieChart, Pie, Cell, Tooltip } from 'recharts';
import type { Recipe } from '../types';

type Nutrition = NonNullable<Recipe['nutrition']>;

interface MacroPieChartProps {
  nutrition?: Nutrition;
  variant?: 'full' | 'card' | 'compact';
  className?: string;
}

const MACRO_META = [
  { key: 'protein', label: 'Protein', short: 'P', color: '#2e5e3e', kcalPerGram: 4 },
  { key: 'carbs', label: 'Carbs', short: 'C', color: '#d9a441', kcalPerGram: 4 },
  { key: 'fat', label: 'Fat', short: 'F', color: '#4c467a', kcalPerGram: 9 },
] as const;

interface MacroSlice {
  name: string;
  short: string;
  grams: number;
  calories: number;
  pct: number;
  color: string;
}

function buildMacroData(nutrition?: Nutrition): { slices: MacroSlice[]; displayCalories: number } | null {
  if (!nutrition) return null;
  const raw = MACRO_META.map((m) => {
    const grams = Math.max(0, Math.round(Number(nutrition[m.key]) || 0));
    return {
      ...m,
      grams,
      kcal: grams * m.kcalPerGram,
    };
  });
  const totalMacroKcal = raw.reduce((sum, item) => sum + item.kcal, 0);
  if (totalMacroKcal <= 0) return null;

  const slices: MacroSlice[] = raw.map((item) => ({
    name: item.label,
    short: item.short,
    grams: item.grams,
    calories: item.kcal,
    pct: Math.round((item.kcal / totalMacroKcal) * 100),
    color: item.color,
  }));

  const displayCalories = Math.round(Number(nutrition.calories) || totalMacroKcal);
  return { slices, displayCalories };
}

function MacroTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: MacroSlice }>;
}) {
  if (!active || !payload?.length) return null;
  const slice = payload[0].payload;
  return (
    <div className="rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-2.5 py-1.5 text-xs shadow-md text-[#1d1a39] tabular-nums whitespace-nowrap z-50">
      <div className="flex items-center gap-1.5 font-semibold">
        <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: slice.color }} />
        <span>{slice.name}</span>
      </div>
      <div className="text-[#56526d] mt-0.5">
        {slice.grams}g · {slice.pct}% of calories
      </div>
    </div>
  );
}

export function MacroPieChart({ nutrition, variant = 'full', className = '' }: MacroPieChartProps) {
  const data = buildMacroData(nutrition);
  if (!data) return null;

  const { slices, displayCalories } = data;
  const visibleSlices = slices.filter((s) => s.calories > 0);
  const fiberGrams = nutrition?.fiber !== undefined ? Math.max(0, Math.round(Number(nutrition.fiber) || 0)) : null;

  if (variant === 'compact') {
    return (
      <div className={`flex items-center gap-2 ${className}`}>
        <div className="shrink-0 relative h-9 w-9">
          <PieChart width={36} height={36}>
            <Pie
              data={visibleSlices}
              dataKey="calories"
              nameKey="name"
              cx={17.5}
              cy={17.5}
              innerRadius={9}
              outerRadius={16}
              paddingAngle={2}
              stroke="none"
              isAnimationActive={false}
            >
              {visibleSlices.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip content={<MacroTooltip />} wrapperStyle={{ zIndex: 40 }} />
          </PieChart>
        </div>
        <div className="min-w-0 text-[10px] leading-tight text-[#56526d] tabular-nums">
          <p className="font-semibold text-[#1d1a39]">
            {displayCalories} kcal{fiberGrams !== null && fiberGrams > 0 ? ` · ${fiberGrams}g fib` : ''}
          </p>
          <p className="truncate mt-0.5">
            {slices.map((s, idx) => (
              <span key={s.short}>
                {idx > 0 && ' · '}
                <span className="font-medium" style={{ color: s.color }}>
                  {s.short}
                </span>{' '}
                {s.grams}g
              </span>
            ))}
          </p>
        </div>
      </div>
    );
  }

  if (variant === 'card') {
    return (
      <div
        className={`flex items-center gap-3 rounded-xl bg-[#f2f6ec] border border-[#e5ede0] px-3 py-2 ${className}`}
      >
        <div className="shrink-0 relative h-12 w-12">
          <PieChart width={48} height={48}>
            <Pie
              data={visibleSlices}
              dataKey="calories"
              nameKey="name"
              cx={23.5}
              cy={23.5}
              innerRadius={13}
              outerRadius={22}
              paddingAngle={2}
              stroke="none"
              isAnimationActive={false}
            >
              {visibleSlices.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip content={<MacroTooltip />} wrapperStyle={{ zIndex: 40 }} />
          </PieChart>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold text-[#1d1a39] tabular-nums">
            {displayCalories} kcal <span className="font-normal text-[#78748f]">/ serving</span>
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#56526d] tabular-nums">
            {slices.map((s) => (
              <span key={s.name} className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                <span className="font-medium text-[#1d1a39]">{s.grams}g</span>
                <span>{s.name}</span>
              </span>
            ))}
            {fiberGrams !== null && fiberGrams > 0 && (
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="h-2 w-2 rounded-full shrink-0 bg-[#5b9a72]" />
                <span className="font-medium text-[#1d1a39]">{fiberGrams}g</span>
                <span>Fibre</span>
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl bg-[#f2f6ec] border border-[#e5ede0] p-5 flex flex-col sm:flex-row items-center gap-6 ${className}`}
    >
      <div className="relative h-[168px] w-[168px] shrink-0">
        <PieChart width={168} height={168}>
          <Pie
            data={visibleSlices}
            dataKey="calories"
            nameKey="name"
            cx={83.5}
            cy={83.5}
            innerRadius={50}
            outerRadius={76}
            paddingAngle={2.5}
            stroke="none"
            isAnimationActive={false}
          >
            {visibleSlices.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip content={<MacroTooltip />} wrapperStyle={{ zIndex: 40 }} />
        </PieChart>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center tabular-nums">
          <span className="font-display text-2xl font-semibold text-[#1d1a39] leading-none">
            {displayCalories}
          </span>
          <span className="text-[11px] text-[#56526d] mt-1">kcal / serving</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-[#1d1a39]">Macros per serving</h3>
          <p className="text-xs text-[#56526d]">Share of total calories from protein, carbs, and fat</p>
        </div>
        <div className="space-y-2.5 tabular-nums">
          {slices.map((s) => (
            <div key={s.name} className="space-y-1">
              <div className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-2 font-medium text-[#1d1a39]">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                  {s.name}
                </span>
                <span className="text-[#56526d]">
                  <strong className="text-[#1d1a39]">{s.grams} g</strong> · {s.pct}% ({s.calories} kcal)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#e5ede0]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${s.pct}%`, backgroundColor: s.color }}
                />
              </div>
            </div>
          ))}
          {fiberGrams !== null && (
            <div className="flex items-center justify-between pt-2 border-t border-[#d7e1ce] text-sm">
              <span className="inline-flex items-center gap-2 font-medium text-[#1d1a39]">
                <span className="h-2.5 w-2.5 rounded-full shrink-0 bg-[#5b9a72]" />
                Fibre
              </span>
              <span className="text-[#56526d]">
                <strong className="text-[#1d1a39]">{fiberGrams} g</strong> · plant fibre within carbs
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
