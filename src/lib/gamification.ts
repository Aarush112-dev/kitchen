import { AchievementDef, UserProfile } from '../types';

export interface LevelInfo {
  level: number;
  title: string;
  minXp: number;
  maxXp: number;
  progressPct: number;
}

export const LEVELS: Array<{ level: number; title: string; minXp: number; nextXp: number }> = [
  { level: 1, title: 'Kitchen Beginner', minXp: 0, nextXp: 250 },
  { level: 2, title: 'Home Cook', minXp: 250, nextXp: 600 },
  { level: 3, title: 'Confident Chef', minXp: 600, nextXp: 1100 },
  { level: 4, title: 'Kitchen Explorer', minXp: 1100, nextXp: 1800 },
  { level: 5, title: 'Master Chef', minXp: 1800, nextXp: 2800 },
];

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first-recipe',
    title: 'First Recipe',
    description: 'Cook your first home-planned meal.',
    xpBonus: 50,
    target: 1,
    metric: 'cooked',
  },
  {
    id: 'zero-waste',
    title: 'Zero Waste Hero',
    description: 'Use up 3 ingredients nearing their expiry date.',
    xpBonus: 100,
    target: 3,
    metric: 'waste',
  },
  {
    id: 'explorer',
    title: 'Cuisine Explorer',
    description: 'Cook dishes from 5 different cuisines.',
    xpBonus: 150,
    target: 5,
    metric: 'cuisines',
  },
  {
    id: 'consistency',
    title: 'Full Week Planned',
    description: 'Schedule at least 7 meals across your weekly calendar.',
    xpBonus: 120,
    target: 7,
    metric: 'planned',
  },
  {
    id: 'inventive-chef',
    title: 'Inventive Chef',
    description: 'Cook 3 meals using ingredients already in your kitchen.',
    xpBonus: 110,
    target: 3,
    metric: 'pantryOnly',
  },
  {
    id: 'feedback-partner',
    title: 'Taste Curator',
    description: 'Share feedback on 3 meals to train your assistant.',
    xpBonus: 80,
    target: 3,
    metric: 'feedback',
  },
  {
    id: 'streak-keeper',
    title: 'Steady Rhythm',
    description: 'Maintain a 5-day home cooking streak.',
    xpBonus: 140,
    target: 5,
    metric: 'streak',
  },
];

export function getLevelInfo(xp: number): LevelInfo {
  let current = LEVELS[0];
  for (const lvl of LEVELS) {
    if (xp >= lvl.minXp) {
      current = lvl;
    }
  }
  const span = Math.max(1, current.nextXp - current.minXp);
  const progressPct = Math.min(100, Math.max(0, Math.round(((xp - current.minXp) / span) * 100)));
  return {
    level: current.level,
    title: current.title,
    minXp: current.minXp,
    maxXp: current.nextXp,
    progressPct,
  };
}

export function getAchievementProgress(
  def: AchievementDef,
  profile: UserProfile,
  plannedCount: number,
  feedbackCount: number
): number {
  switch (def.metric) {
    case 'cooked':
      return profile.cookedCount;
    case 'cuisines':
      return profile.cuisinesTried.length;
    case 'waste':
      return profile.wasteSavedCount;
    case 'pantryOnly':
      return profile.pantryOnlyCount;
    case 'planned':
      return plannedCount;
    case 'feedback':
      return feedbackCount;
    case 'streak':
      return profile.dailyStreak;
  }
}

export function checkNewAchievements(
  profile: UserProfile,
  plannedCount: number,
  feedbackCount: number
): AchievementDef[] {
  const already = new Set(profile.unlockedAchievements);
  return ACHIEVEMENTS.filter(
    (def) => !already.has(def.id) && getAchievementProgress(def, profile, plannedCount, feedbackCount) >= def.target
  );
}
