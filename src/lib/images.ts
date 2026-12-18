export const IMAGES = {
  heroDinner: '/src/assets/images/hero_dinner_table_1797617825255.jpg',
  pastaSpinach: '/src/assets/images/recipe_pasta_spinach_1797617826564.jpg',
  salmonBowl: '/src/assets/images/recipe_salmon_bowl_1797617827880.jpg',
  chickpeaSkillet: '/src/assets/images/recipe_mediterranean_chickpea_1797617826797.jpg',
  stirFry: '/src/assets/images/recipe_stir_fry_1797617828423.jpg',
  fridgePreview: '/src/assets/images/kitchen_fridge_preview_1797617829137.jpg',
} as const;

export function pickRecipeImage(cuisine = '', title = ''): string {
  const hay = `${cuisine} ${title}`.toLowerCase();
  if (hay.includes('pasta') || hay.includes('italian') || hay.includes('spinach') || hay.includes('lemon') || hay.includes('risotto')) {
    return IMAGES.pastaSpinach;
  }
  if (hay.includes('salmon') || hay.includes('fish') || hay.includes('japanese') || hay.includes('bowl') || hay.includes('poke') || hay.includes('teriyaki')) {
    return IMAGES.salmonBowl;
  }
  if (hay.includes('chickpea') || hay.includes('mediterranean') || hay.includes('middle eastern') || hay.includes('curry') || hay.includes('skillet') || hay.includes('stew') || hay.includes('shakshuka')) {
    return IMAGES.chickpeaSkillet;
  }
  if (hay.includes('stir') || hay.includes('tofu') || hay.includes('asian') || hay.includes('thai') || hay.includes('chinese') || hay.includes('noodle') || hay.includes('rice')) {
    return IMAGES.stirFry;
  }
  return IMAGES.heroDinner;
}
