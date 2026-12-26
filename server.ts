import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL = 'gemini-4-hydrogen';
const FAST_MODEL = 'gemini-3.5-flash-lite';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function parseJsonSafely<T>(rawText: string | undefined, schema: z.ZodType<T>, label: string): T {
  if (!rawText || !rawText.trim()) {
    throw new Error(`Empty response received for ${label}.`);
  }
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    } else {
      throw new Error(`AI returned invalid JSON for ${label}.`);
    }
  }
  return schema.parse(parsed);
}

function handleApiError(res: Response, err: unknown, context: string) {
  console.error(`[API Error - ${context}]`, err);
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  const status =
    message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')
      ? 403
      : message.includes('RESOURCE_EXHAUSTED') || message.includes('429')
        ? 429
        : 500;
  let userMessage = message;
  if (!process.env.GEMINI_API_KEY) {
    userMessage = 'Gemini API key is not configured. Please check Settings > Secrets.';
  } else if (status === 403) {
    userMessage = 'The Gemini API key could not be authenticated. Please check Settings > Secrets.';
  } else if (status === 429) {
    userMessage = 'Rate limit reached for the Gemini API. Please wait a moment and try again.';
  }
  res.status(status).json({ error: userMessage });
}

function ensureApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({ error: 'Gemini API key is not configured. Please check Settings > Secrets.' });
    return false;
  }
  return true;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

const VALID_CATEGORIES = [
  'Vegetables',
  'Fruit',
  'Meat & Fish',
  'Dairy',
  'Grains & Pasta',
  'Pantry & Spices',
  'Bakery',
  'Frozen',
  'Snacks',
  'Other',
] as const;

const VALID_SHOPPING_CATEGORIES = [
  'Fruit and vegetables',
  'Meat and fish',
  'Dairy',
  'Bakery',
  'Dry goods',
  'Frozen',
  'Other',
] as const;

// 1. Zod Schemas for validating AI JSON output
const scanResponseSchema = z.object({
  ingredients: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        category: z.enum(VALID_CATEGORIES).catch('Other'),
        estimated_quantity: z.string().max(40).default('1'),
        unit: z.string().max(40).default('piece'),
        confidence: z.number().min(0).max(1).default(0.75),
        is_prepared_dish: z.boolean().optional(),
        estimated_expiry_days: z.number().optional(),
      })
    )
    .default([]),
  uncertain_items: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        reason: z.string().max(240).default('Partially obscured or unclear container'),
        suggested_category: z.string().max(60).optional(),
        estimated_quantity: z.string().max(40).optional(),
        unit: z.string().max(40).optional(),
      })
    )
    .default([]),
  notes: z.array(z.string().max(240)).default([]),
});

const memberRecipeTweakSchema = z.object({
  memberId: z.string().min(1).max(80),
  memberName: z.string().min(1).max(80),
  tweak: z.string().min(1).max(280),
  extraIngredients: z
    .array(
      z.object({
        name: z.string().min(1).max(100),
        quantity: z.string().max(40),
        unit: z.string().max(40),
      })
    )
    .max(6)
    .optional(),
  nutritionDelta: z
    .object({
      calories: z.number().optional(),
      protein: z.number().optional(),
      carbs: z.number().optional(),
      fat: z.number().optional(),
      fiber: z.number().optional(),
    })
    .optional(),
});

const recipeItemSchema = z.object({
  title: z.string().min(1).max(140),
  description: z.string().min(1).max(500),
  cuisine: z.string().min(1).max(60),
  prepTime: z.number().min(0).max(360),
  cookTime: z.number().min(0).max(600),
  totalTime: z.number().min(1).max(960),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']).catch('Easy'),
  servings: z.number().min(1).max(20).default(4),
  dietaryLabels: z.array(z.string()).default([]),
  equipment: z.array(z.string()).default([]),
  ingredients: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        quantity: z.string().max(40),
        unit: z.string().max(40),
        status: z.enum(['available', 'partial', 'missing']).optional(),
      })
    )
    .min(1),
  steps: z.array(z.string().min(1)).min(1),
  nutrition: z
    .object({
      calories: z.number().default(0),
      protein: z.number().default(0),
      carbs: z.number().default(0),
      fat: z.number().default(0),
      fiber: z.number().optional(),
    })
    .optional(),
  usageNote: z.string().max(240).optional(),
  memberTweaks: z.array(memberRecipeTweakSchema).max(12).optional(),
});

interface MemberPromptInput {
  id: string;
  name: string;
  role?: string;
  dietary?: string[];
  allergies?: string[];
  dislikes?: string[];
  nutritionGoals?: {
    focus?: string;
    archetypeLabel?: string;
    dailyProteinGrams?: number;
    dailyFiberGrams?: number;
    dailyCalories?: number;
  };
}

function formatHouseholdMembers(members: MemberPromptInput[] | undefined): string {
  if (!members || members.length === 0) return 'None listed';
  return members
    .map((m) => {
      const goal = m.nutritionGoals
        ? [
            m.nutritionGoals.archetypeLabel || m.nutritionGoals.focus,
            m.nutritionGoals.dailyProteinGrams ? `${m.nutritionGoals.dailyProteinGrams}g P/day` : null,
            m.nutritionGoals.dailyFiberGrams ? `${m.nutritionGoals.dailyFiberGrams}g Fib/day` : null,
            m.nutritionGoals.dailyCalories ? `${m.nutritionGoals.dailyCalories} kcal/day` : null,
          ]
            .filter(Boolean)
            .join(', ')
        : 'Shared Family defaults';
      const prefs = [
        m.dietary?.length ? `Diet: ${m.dietary.join('/')}` : null,
        m.allergies?.length ? `ALLERGY: ${m.allergies.join('/')}` : null,
        m.dislikes?.length ? `Dislikes: ${m.dislikes.join('/')}` : null,
      ]
        .filter(Boolean)
        .join('; ');
      return `- id="${m.id}", name="${m.name}" (${m.role || 'Adult'}) | Goal: ${goal}${prefs ? ` | ${prefs}` : ''}`;
    })
    .join('\n');
}

function formatNutritionGoals(
  profile: { nutritionGoals?: { focus?: string; archetypeLabel?: string; dailyProteinGrams?: number; dailyFiberGrams?: number; dailyCalories?: number } } | undefined,
  mealTypesPerDay = 1
): string {
  const g = profile?.nutritionGoals;
  if (!g) return 'Balanced everyday nutrition';
  const focusMap: Record<string, string> = {
    balanced: 'Balanced everyday meals',
    'high-protein': 'High-protein meals (prioritize lean meat, fish, eggs, tofu, beans, Greek yogurt, cottage cheese)',
    'high-fiber': 'High-fibre meals (prioritize legumes, chickpeas, lentils, leafy greens, broccoli, whole grains, oats, seeds, berries)',
    'protein-and-fiber': 'High-protein AND high-fibre meals (combine lean proteins with beans, lentils, greens, broccoli, and whole grains)',
    'lower-carb': 'Lower-carb meals (prioritize protein, non-starchy greens, and healthy fats)',
  };
  const lines: string[] = [];
  if (g.archetypeLabel) lines.push(`Goal Profile: ${g.archetypeLabel}`);
  if (g.focus && focusMap[g.focus]) lines.push(`Focus: ${focusMap[g.focus]}`);
  if (g.dailyProteinGrams && g.dailyProteinGrams > 0) {
    const perMeal = mealTypesPerDay === 1
      ? `aim for ~${Math.round(g.dailyProteinGrams * 0.4)}–${Math.round(g.dailyProteinGrams * 0.5)}g protein per serving for a main meal`
      : `distribute ~${Math.round(g.dailyProteinGrams)}g protein/day across the ${mealTypesPerDay} planned meals`;
    lines.push(`Daily Protein Goal: ${Math.round(g.dailyProteinGrams)}g/person (${perMeal})`);
  }
  if (g.dailyFiberGrams && g.dailyFiberGrams > 0) {
    const perMeal = mealTypesPerDay === 1
      ? `aim for ~${Math.round(g.dailyFiberGrams * 0.35)}–${Math.round(g.dailyFiberGrams * 0.5)}g fibre per serving for a main meal`
      : `distribute ~${Math.round(g.dailyFiberGrams)}g fibre/day across the ${mealTypesPerDay} planned meals`;
    lines.push(`Daily Fibre Goal: ${Math.round(g.dailyFiberGrams)}g/person (${perMeal})`);
  }
  if (g.dailyCalories && g.dailyCalories > 0) {
    lines.push(`Daily Calorie Goal: ~${Math.round(g.dailyCalories)} kcal/person`);
  }
  return lines.length ? lines.join('; ') : 'Balanced everyday nutrition';
}

const recipesResponseSchema = z.object({
  recipes: z.array(recipeItemSchema).min(1),
});

const weekPlanResponseSchema = z.object({
  summary: z.string().max(400).default(''),
  wasteSavingTips: z.array(z.string().max(240)).default([]),
  meals: z
    .array(
      z.object({
        day: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']),
        mealType: z.enum(['Breakfast', 'Lunch', 'Dinner', 'Snack']),
        recipe: recipeItemSchema,
      })
    )
    .min(1),
});

const shoppingResponseSchema = z.object({
  items: z.array(
    z.object({
      name: z.string().min(1).max(140),
      category: z.enum(VALID_SHOPPING_CATEGORIES).catch('Other'),
      quantity: z.string().max(60),
      unit: z.string().max(40).default(''),
      note: z.string().max(200).default(''),
      estimatedCost: z.number().min(0).max(5000).optional(),
    })
  ),
  notes: z.array(z.string().max(240)).default([]),
});

const assistantResponseSchema = z.object({
  reply: z.string().min(1),
  memoryUpdates: z.array(z.string().max(200)).default([]),
  suggestedFollowUps: z.array(z.string().max(120)).default([]),
});

const interpretPrefsSchema = z.object({
  dietary: z.array(z.string()).default([]),
  allergies: z.array(z.string()).default([]),
  dislikes: z.array(z.string()).default([]),
  favoriteCuisines: z.array(z.string()).default([]),
  favoriteIngredients: z.array(z.string()).default([]),
  memoryNotes: z.array(z.string()).default([]),
  summary: z.string().max(300).default(''),
});

const feedbackAnalysisSchema = z.object({
  learnedNotes: z.array(z.string().max(200)).default([]),
  encouragement: z.string().max(300).default('Thanks for sharing feedback!'),
  addDislikes: z.array(z.string().max(60)).default([]),
  addFavorites: z.array(z.string().max(60)).default([]),
});

const app = express();
app.use(express.json({ limit: '18mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, model: MODEL });
});

// 1. Kitchen Scanner (Multimodal Vision)
app.post('/api/ai/scan-kitchen', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const bodySchema = z.object({
      images: z
        .array(
          z.object({
            mimeType: z.string().min(1),
            data: z.string().min(10),
          })
        )
        .min(1)
        .max(4),
      area: z.enum(['Fridge', 'Freezer', 'Cupboard', 'Pantry']).default('Fridge'),
      existingNames: z.array(z.string().max(120)).max(100).optional(),
    });
    const { images, area, existingNames } = bodySchema.parse(req.body);

    const contentBlocks: Array<
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'text'; text: string }
    > = images.map((img) => ({
      type: 'image' as const,
      mime_type: img.mimeType,
      data: img.data,
    }));

    const existingHint = existingNames?.length
      ? `\nExisting inventory names (reuse exact naming when you see the same item so duplicates can be merged cleanly): ${existingNames.slice(0, 60).join(', ')}.`
      : '';

    contentBlocks.push({
      type: 'text',
      text: `Identify all clearly visible food ingredients and prepared dishes in these ${images.length} ${area} photo(s).${existingHint}
Return ONLY valid JSON matching this exact structure:
{
  "ingredients": [
    {
      "name": "Tomatoes",
      "category": "Vegetables",
      "estimated_quantity": "5",
      "unit": "pieces",
      "confidence": 0.96,
      "is_prepared_dish": false,
      "estimated_expiry_days": 5
    }
  ],
  "uncertain_items": [
    {
      "name": "Covered container",
      "reason": "Lid or angle obscures contents",
      "suggested_category": "Other",
      "estimated_quantity": "1",
      "unit": "container"
    }
  ],
  "notes": []
}
Valid categories: ${VALID_CATEGORIES.join(', ')}.
Never invent unseen items. Put blurry or unlabeled containers in uncertain_items. Be concise.`,
    });

    let scanTimer: ReturnType<typeof setTimeout> | undefined;
    const interaction = await Promise.race([
      ai.interactions.create({
        model: FAST_MODEL,
        input: contentBlocks,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          'Fast, honest kitchen inventory vision scanner. Return strictly valid JSON with concise item names. Flag unclear containers in uncertain_items.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
      }),
      new Promise<never>((_, reject) => {
        scanTimer = setTimeout(
          () => reject(new Error('Kitchen scan timed out. Please try again with a single clear photo.')),
          55000
        );
      }),
    ]).finally(() => {
      if (scanTimer) clearTimeout(scanTimer);
    });

    const validated = parseJsonSafely(interaction.output_text, scanResponseSchema, 'kitchen scan');
    res.json(validated);
  } catch (err) {
    handleApiError(res, err, 'scan-kitchen');
  }
});

// 2. Dynamic Recipe Generator
app.post('/api/ai/generate-recipes', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const bodySchema = z.object({
      inventory: z.array(z.any()).default([]),
      profile: z.any().default({}),
      filters: z.array(z.string()).default([]),
      cuisine: z.string().optional(),
      maxTime: z.number().optional(),
      difficulty: z.string().optional(),
      surpriseMe: z.boolean().optional(),
      feedback: z.array(z.any()).default([]),
      count: z.number().min(1).max(6).default(3),
      existingTitles: z.array(z.string()).default([]),
    });
    const payload = bodySchema.parse(req.body);

    const invList = payload.inventory
      .map((i: { name?: string; quantity?: string; unit?: string; expiryDate?: string; uncertain?: boolean }) =>
        `${i.name} (${i.quantity || ''} ${i.unit || ''}${i.expiryDate ? `, expires ${i.expiryDate}` : ''}${i.uncertain ? ', unconfirmed' : ''})`
      )
      .join('; ');

    const feedbackList = payload.feedback
      .slice(0, 6)
      .map((f: { recipeTitle?: string; rating?: number; comment?: string }) =>
        `${f.recipeTitle} (${f.rating}/5): ${f.comment || ''}`
      )
      .join(' | ');

    const prompt = `Generate ${payload.surpriseMe ? 2 : payload.count} personalized family recipe(s).
Available Kitchen Inventory: ${invList || 'None listed yet'}
Household Size: ${payload.profile?.householdSize || 4} servings
Dietary Preferences: ${(payload.profile?.dietary || []).join(', ') || 'None'}
ALLERGIES (STRICTLY AVOID): ${(payload.profile?.allergies || []).join(', ') || 'None'}
Dislikes (Avoid): ${(payload.profile?.dislikes || []).join(', ') || 'None'}
Favorite Cuisines: ${(payload.profile?.favoriteCuisines || []).join(', ') || 'Any'}
Available Equipment: ${(payload.profile?.equipment || []).join(', ') || 'Standard kitchen'}
Skill Level: ${payload.profile?.skillLevel || 'Intermediate'}
Nutrition Goals: ${formatNutritionGoals(payload.profile, 1)}
Persistent Assistant Memory: ${(payload.profile?.memoryNotes || []).join('; ') || 'None'}
Recent Meal Feedback: ${feedbackList || 'None yet'}
Requested Filters: ${payload.filters.join(', ') || 'None'}
Cuisine Override: ${payload.cuisine || 'Any'}
Max Total Time: ${payload.maxTime || payload.profile?.typicalCookTime || 45} minutes
Difficulty Override: ${payload.difficulty || 'Any'}
Surprise Me Mode: ${payload.surpriseMe ? 'YES - pick something delightfully varied and creative using what they have!' : 'No'}
Do NOT repeat these existing recipe titles: ${payload.existingTitles.join(', ') || 'None'}

Prioritize recipes that use ingredients ALREADY in the inventory and especially ingredients expiring soon, AND actively tailor ingredients to hit the Nutrition Goals (protein, fibre, calories). Do NOT claim the user has an ingredient if it is not in Available Kitchen Inventory; label every ingredient accurately as "available", "partial", or "missing". Include realistic step-by-step instructions and reasonable nutritional estimates per serving including fiber in grams.`;

    const interaction = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      store: false,
      system_instruction:
        'You are Pantrywise, a warm, practical family culinary chef. Always strictly honor allergies and dietary restrictions. Prioritize zero-waste cooking with available inventory. Return strictly valid JSON matching the schema.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            recipes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  description: { type: 'string' },
                  cuisine: { type: 'string' },
                  prepTime: { type: 'number' },
                  cookTime: { type: 'number' },
                  totalTime: { type: 'number' },
                  difficulty: { type: 'string', enum: ['Easy', 'Medium', 'Hard'] },
                  servings: { type: 'number' },
                  dietaryLabels: { type: 'array', items: { type: 'string' } },
                  equipment: { type: 'array', items: { type: 'string' } },
                  ingredients: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        quantity: { type: 'string' },
                        unit: { type: 'string' },
                        status: { type: 'string', enum: ['available', 'partial', 'missing'] },
                      },
                      required: ['name', 'quantity', 'unit', 'status'],
                    },
                  },
                  steps: { type: 'array', items: { type: 'string' } },
                  nutrition: {
                    type: 'object',
                    properties: {
                      calories: { type: 'number' },
                      protein: { type: 'number' },
                      carbs: { type: 'number' },
                      fat: { type: 'number' },
                      fiber: { type: 'number' },
                    },
                    required: ['calories', 'protein', 'carbs', 'fat', 'fiber'],
                  },
                  usageNote: { type: 'string' },
                },
                required: [
                  'title',
                  'description',
                  'cuisine',
                  'prepTime',
                  'cookTime',
                  'totalTime',
                  'difficulty',
                  'servings',
                  'dietaryLabels',
                  'equipment',
                  'ingredients',
                  'steps',
                  'nutrition',
                ],
              },
            },
          },
          required: ['recipes'],
        },
      },
    });

    const validated = parseJsonSafely(interaction.output_text, recipesResponseSchema, 'recipe generation');
    res.json(validated);
  } catch (err) {
    handleApiError(res, err, 'generate-recipes');
  }
});

// 3. Recipe Adaptation
app.post('/api/ai/adapt-recipe', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const bodySchema = z.object({
      recipe: z.any(),
      instruction: z.string().min(2).max(400),
      inventory: z.array(z.any()).default([]),
      profile: z.any().default({}),
    });
    const { recipe, instruction, inventory, profile } = bodySchema.parse(req.body);

    const invNames = inventory.map((i: { name?: string }) => i.name).filter(Boolean).slice(0, 60).join(', ');
    const prompt = `Adapt the following recipe according to this request: "${instruction}"

Original Recipe:
${JSON.stringify({
  title: recipe.title,
  description: recipe.description,
  cuisine: recipe.cuisine,
  prepTime: recipe.prepTime,
  cookTime: recipe.cookTime,
  servings: recipe.servings,
  ingredients: recipe.ingredients,
  steps: recipe.steps,
  dietaryLabels: recipe.dietaryLabels,
})}

Household Allergies (STRICTLY AVOID): ${(profile?.allergies || []).join(', ') || 'None'}
Nutrition Goals: ${formatNutritionGoals(profile, 1)}
Available Kitchen Inventory: ${invNames || 'None'}

Preserve the heart and balance of the original dish while making practical substitutions and updating timing, equipment, dietary labels, ingredient statuses ("available", "partial", or "missing"), and nutrition estimates (including fiber in grams) accurately.
Return ONLY valid JSON matching this exact structure:
{
  "recipes": [
    {
      "title": "Adapted Recipe Name",
      "description": "Short 1-2 sentence description",
      "cuisine": "Italian",
      "prepTime": 10,
      "cookTime": 15,
      "totalTime": 25,
      "difficulty": "Easy",
      "servings": 4,
      "dietaryLabels": ["Dairy-Free"],
      "equipment": ["Large pot", "Skillet"],
      "ingredients": [
        { "name": "Pasta", "quantity": "400", "unit": "g", "status": "available" }
      ],
      "steps": ["Step 1...", "Step 2..."],
      "nutrition": { "calories": 450, "protein": 22, "carbs": 58, "fat": 14, "fiber": 8 },
      "usageNote": "Brief note explaining the key adaptation"
    }
  ]
}
Keep steps clear and concise.`;

    const interaction = await withTimeout(
      ai.interactions.create({
        model: FAST_MODEL,
        input: prompt,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          'You are an experienced culinary editor adapting family recipes smoothly. Strictly honor allergies and dietary requests. Return strictly valid JSON with no markdown.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
      }),
      25000,
      'Recipe adaptation timed out. Please try again.'
    );

    const validated = parseJsonSafely(interaction.output_text, recipesResponseSchema, 'recipe adaptation');
    res.json({ recipe: validated.recipes[0] });
  } catch (err) {
    handleApiError(res, err, 'adapt-recipe');
  }
});

// 4. Intelligent Weekly Meal Plan Generator
app.post('/api/ai/generate-week-plan', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const bodySchema = z.object({
      inventory: z.array(z.any()).default([]),
      profile: z.any().default({}),
      mealTypes: z.array(z.enum(['Breakfast', 'Lunch', 'Dinner', 'Snack'])).default(['Dinner']),
      targetDay: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']).optional(),
      customNote: z.string().max(300).optional(),
      balanceForFamily: z.boolean().optional(),
      prioritizeInventory: z.boolean().default(true),
      mustUseItems: z.array(z.string().max(100)).max(15).default([]),
    });
    const {
      inventory,
      profile,
      mealTypes,
      targetDay,
      customNote,
      balanceForFamily,
      prioritizeInventory,
      mustUseItems,
    } = bodySchema.parse(req.body);

    const todayMs = new Date().setHours(0, 0, 0, 0);
    const getDaysLeft = (expiryDate?: string): number | null => {
      if (!expiryDate) return null;
      const d = new Date(expiryDate);
      if (Number.isNaN(d.getTime())) return null;
      return Math.round((d.setHours(0, 0, 0, 0) - todayMs) / (1000 * 60 * 60 * 24));
    };

    type InvEntry = {
      name?: string;
      quantity?: string;
      unit?: string;
      area?: string;
      expiryDate?: string;
      daysLeft: number | null;
    };

    const enrichedInv: InvEntry[] = (inventory as Array<{ name?: string; quantity?: string; unit?: string; area?: string; expiryDate?: string }>)
      .filter((i) => i && i.name)
      .slice(0, 80)
      .map((i) => ({ ...i, daysLeft: getDaysLeft(i.expiryDate) }))
      .sort((a, b) => {
        if (a.daysLeft !== null && b.daysLeft !== null) return a.daysLeft - b.daysLeft;
        if (a.daysLeft !== null) return -1;
        if (b.daysLeft !== null) return 1;
        return 0;
      });

    const formatInv = (arr: InvEntry[]) =>
      arr
        .map((i) => `${i.name} (${i.quantity || ''} ${i.unit || ''}${i.daysLeft !== null ? `, ${i.daysLeft <= 0 ? 'EXPIRES TODAY' : `${i.daysLeft}d left`}` : ''})`.trim())
        .join('; ');

    const mustUseLower = new Set(mustUseItems.map((m) => m.toLowerCase()));
    const mustUseEntries = enrichedInv.filter((i) => i.name && mustUseLower.has(i.name.toLowerCase()));
    const urgentEntries = enrichedInv.filter((i) => i.daysLeft !== null && i.daysLeft <= 3 && !mustUseEntries.includes(i));
    const useSoonEntries = enrichedInv.filter((i) => i.daysLeft !== null && i.daysLeft > 3 && i.daysLeft <= 7 && !mustUseEntries.includes(i));
    const fridgeEntries = enrichedInv.filter(
      (i) => (i.area === 'Fridge' || i.area === 'Freezer') && !mustUseEntries.includes(i) && !urgentEntries.includes(i) && !useSoonEntries.includes(i)
    );
    const pantryEntries = enrichedInv.filter(
      (i) => !mustUseEntries.includes(i) && !urgentEntries.includes(i) && !useSoonEntries.includes(i) && !fridgeEntries.includes(i)
    );

    const inventorySection = [
      mustUseItems.length ? `MUST-USE FIRST (user explicitly selected these): ${mustUseItems.join(', ')}` : null,
      urgentEntries.length ? `URGENT FRIDGE/EXPIRING <=3 DAYS (schedule Mon–Wed): ${formatInv(urgentEntries)}` : null,
      useSoonEntries.length ? `USE SOON 4–7 DAYS (schedule Wed–Fri): ${formatInv(useSoonEntries)}` : null,
      fridgeEntries.length ? `OTHER FRIDGE & FREEZER ON HAND: ${formatInv(fridgeEntries)}` : null,
      pantryEntries.length ? `PANTRY & CUPBOARD STAPLES ON HAND: ${formatInv(pantryEntries)}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const pantryPriorityRules = prioritizeInventory
      ? `\n\nPANTRY & FRIDGE FIRST (HIGHEST PRIORITY):
1. Build at least 75% of every recipe's ingredients directly from the inventory lists above so the household uses what it already bought and minimizes grocery spend.
2. Put MUST-USE and URGENT expiring items into Monday–Wednesday meals first, and USE SOON items into Wednesday–Friday meals.
3. Combine leftover fridge/pantry ingredients creatively across multiple days (e.g., spinach, peppers, broccoli, tofu, rice, chickpeas) instead of inventing lots of new store-bought ingredients.
4. Set each ingredient's "status" honestly to "available", "partial", or "missing" against the inventory above.
5. In "usageNote", explicitly name the key fridge/pantry items that meal uses up.`
      : '';

    const scopeDesc = targetDay
      ? `Generate ONLY ${mealTypes.join(', ')} for ${targetDay}.`
      : `Generate a smart weekly plan covering ALL 7 days (Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday) for: ${mealTypes.join(', ')}. Include one entry per day per meal type.`;

    const membersList: MemberPromptInput[] = Array.isArray(profile?.householdMembers)
      ? profile.householdMembers
      : [];
    const shouldBalance = Boolean(balanceForFamily && membersList.length > 0);
    const familyBalanceInstructions = shouldBalance
      ? `\n\nSHARED FAMILY BALANCING (IMPORTANT):
Design each recipe as ONE core dish everyone can eat together (strictly avoiding everyone's allergies), AND include "memberTweaks" containing ONE concise, practical serving-time tweak for EVERY household member below (using their exact id and name). Tweaks should add/adjust small things at plating (extra protein, chickpeas/veg for fibre, mild seasoning before adding spice, keeping disliked ingredients on the side, smaller child portions) so each member's individual goals and preferences are balanced without cooking separate meals.
Household Members:
${formatHouseholdMembers(membersList)}`
      : '';

    const memberTweaksExample = shouldBalance
      ? `,
        "memberTweaks": [
          {
            "memberId": "${membersList[0]?.id || 'mem-1'}",
            "memberName": "${membersList[0]?.name || 'Member'}",
            "tweak": "Concise 1-sentence plating adjustment using fridge/pantry items",
            "extraIngredients": [{ "name": "Egg", "quantity": "2", "unit": "pieces" }],
            "nutritionDelta": { "calories": 140, "protein": 12, "carbs": 1, "fat": 9, "fiber": 0 }
          }
        ]`
      : '';

    const prompt = `${scopeDesc}
${inventorySection || 'Available Inventory: Standard pantry'}
Household Size: ${profile?.householdSize || 4}
Dietary Preferences: ${(profile?.dietary || []).join(', ') || 'Balanced'}
ALLERGIES (STRICTLY AVOID): ${(profile?.allergies || []).join(', ') || 'None'}
Dislikes: ${(profile?.dislikes || []).join(', ') || 'None'}
Favorite Cuisines: ${(profile?.favoriteCuisines || []).join(', ') || 'Varied'}
Typical Weeknight Time: ${profile?.typicalCookTime || 30} minutes
Nutrition Goals (SPECIALIZE EVERY MEAL TO SUPPORT THESE): ${formatNutritionGoals(profile, mealTypes.length)}
Memory Notes: ${(profile?.memoryNotes || []).join('; ') || 'None'}
Extra Request: ${customNote || 'Minimize food waste and grocery spend by using fridge and pantry items first.'}${pantryPriorityRules}${familyBalanceInstructions}

Include concise notes in wasteSavingTips explaining which expiring fridge/pantry items were prioritized first. Provide practical, concise recipes for each planned slot including realistic fiber grams.
Return ONLY valid JSON matching this exact structure:
{
  "summary": "Short 1-2 sentence overview highlighting how the plan uses up fridge/pantry items and meets goals",
  "wasteSavingTips": ["Tip 1", "Tip 2"],
  "meals": [
    {
      "day": "${targetDay || 'Monday'}",
      "mealType": "${mealTypes[0] || 'Dinner'}",
      "recipe": {
        "title": "Recipe Title",
        "description": "Short description",
        "cuisine": "Italian",
        "prepTime": 10,
        "cookTime": 20,
        "totalTime": 30,
        "difficulty": "Easy",
        "servings": ${profile?.householdSize || 4},
        "dietaryLabels": [],
        "equipment": ["Skillet"],
        "ingredients": [{ "name": "Ingredient", "quantity": "200", "unit": "g", "status": "available" }],
        "steps": ["Step 1...", "Step 2..."],
        "nutrition": { "calories": 480, "protein": 32, "carbs": 48, "fat": 15, "fiber": 10 },
        "usageNote": "Uses expiring salmon & baby spinach from fridge"${memberTweaksExample}
      }
    }
  ]
}
Valid days: Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday.
Valid mealTypes: Breakfast, Lunch, Dinner, Snack. Valid difficulty: Easy, Medium, Hard.`;

    const interaction = await withTimeout(
      ai.interactions.create({
        model: FAST_MODEL,
        input: prompt,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          'You are Pantrywise, a master pantry-first meal planner. Always prioritize using existing fridge, freezer, and pantry items—especially items expiring soon—before suggesting new ingredients to buy. Respect all allergies strictly. Return strictly valid JSON with no markdown.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
      }),
      50000,
      'Meal plan generation timed out. Please try again.'
    );

    const validated = parseJsonSafely(interaction.output_text, weekPlanResponseSchema, 'weekly meal plan');
    res.json(validated);
  } catch (err) {
    handleApiError(res, err, 'generate-week-plan');
  }
});

// 4b. Balance a single shared recipe for all household members
app.post('/api/ai/balance-family-meal', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const bodySchema = z.object({
      recipe: z.any(),
      members: z.array(z.any()).min(1).max(12),
      inventory: z.array(z.any()).default([]),
    });
    const { recipe, members, inventory } = bodySchema.parse(req.body);
    const invNames = inventory
      .map((i: { name?: string }) => i.name)
      .filter(Boolean)
      .slice(0, 50)
      .join(', ');

    const prompt = `Create small, realistic serving-time tweaks for ONE shared family meal so every household member's individual goals, dislikes, and dietary needs are balanced without cooking separate meals.

Recipe: ${JSON.stringify({
      title: recipe.title,
      cuisine: recipe.cuisine,
      ingredients: (recipe.ingredients || []).map((i: { name?: string; quantity?: string; unit?: string }) =>
        `${i.name} (${i.quantity || ''} ${i.unit || ''})`
      ),
      nutrition: recipe.nutrition,
    })}

Household Members:
${formatHouseholdMembers(members)}

Available Kitchen Inventory (prefer these for tweaks): ${invNames || 'Standard pantry'}

Rules:
- Keep each tweak to 1 short practical sentence done at plating/serving (e.g. extra eggs/tofu/protein, extra chickpeas/veg for fibre, sauce on the side, mild before chilli, skipping olives/mushrooms, kid-sized portion).
- Strictly respect every member's allergies.
- Include realistic integer nutritionDelta relative to the base serving (use 0 or negative numbers when reducing portions).
- Only include extraIngredients when adding a specific side/topping item (keep it to 0-2 items).
- Return one entry per household member using their exact memberId and memberName.

Return ONLY valid JSON:
{
  "balanceSummary": "Short 1-sentence summary of how this shared meal balances everyone",
  "memberTweaks": [
    {
      "memberId": "${members[0]?.id || 'mem-1'}",
      "memberName": "${members[0]?.name || 'Member'}",
      "tweak": "Practical 1-sentence adjustment",
      "extraIngredients": [{ "name": "Free-Range Eggs", "quantity": "2", "unit": "pieces" }],
      "nutritionDelta": { "calories": 150, "protein": 13, "carbs": 1, "fat": 10, "fiber": 0 }
    }
  ]
}`;

    const balanceMealSchema = z.object({
      balanceSummary: z.string().max(300).default(''),
      memberTweaks: z.array(memberRecipeTweakSchema).min(1).max(12),
    });

    const interaction = await withTimeout(
      ai.interactions.create({
        model: FAST_MODEL,
        input: prompt,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          'You are Pantrywise, a practical family dietitian and home cook who balances shared meals with tiny serving-time tweaks. Strictly honor allergies. Return strictly valid JSON with no markdown.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
      }),
      25000,
      'Family balancing timed out. Please try again.'
    );

    const validated = parseJsonSafely(interaction.output_text, balanceMealSchema, 'balance family meal');
    res.json(validated);
  } catch (err) {
    handleApiError(res, err, 'balance-family-meal');
  }
});

// 4c. Balance all meals on the Shared Family plan in one fast batch
app.post('/api/ai/balance-family-plan', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const bodySchema = z.object({
      meals: z
        .array(
          z.object({
            recipeId: z.string().min(1).max(128),
            title: z.string().min(1).max(160),
            ingredients: z.array(z.string()).default([]),
            nutrition: z.any().optional(),
          })
        )
        .min(1)
        .max(21),
      members: z.array(z.any()).min(1).max(12),
      inventory: z.array(z.any()).default([]),
    });
    const { meals, members, inventory } = bodySchema.parse(req.body);
    const invNames = inventory
      .map((i: { name?: string }) => i.name)
      .filter(Boolean)
      .slice(0, 45)
      .join(', ');

    const prompt = `Balance EVERY meal below for this household using tiny serving-time tweaks (no separate cooking). For each meal, produce one concise tweak for every member using their exact memberId and memberName.

Meals:
${meals.map((m) => `- recipeId="${m.recipeId}", title="${m.title}", ingredients=[${m.ingredients.slice(0, 12).join(', ')}], base=${JSON.stringify(m.nutrition || {})}`).join('\n')}

Household Members:
${formatHouseholdMembers(members)}

Available Kitchen Inventory (prefer these for tweaks): ${invNames || 'Standard pantry'}

Rules:
- Keep each tweak to 1 short crisp sentence (under 140 chars) at plating/serving.
- Strictly honor allergies and dislikes.
- Include realistic integer nutritionDelta relative to the base serving.
- Include 0-2 extraIngredients only when adding an extra item.

Return ONLY valid JSON:
{
  "summary": "Short 1-sentence overview of how the shared week balances everyone",
  "updates": [
    {
      "recipeId": "${meals[0]?.recipeId || 'rec-1'}",
      "memberTweaks": [
        {
          "memberId": "${members[0]?.id || 'mem-1'}",
          "memberName": "${members[0]?.name || 'Member'}",
          "tweak": "Concise 1-sentence adjustment",
          "extraIngredients": [{ "name": "Free-Range Eggs", "quantity": "2", "unit": "pieces" }],
          "nutritionDelta": { "calories": 150, "protein": 13, "carbs": 1, "fat": 10, "fiber": 0 }
        }
      ]
    }
  ]
}`;

    const balancePlanSchema = z.object({
      summary: z.string().max(320).default(''),
      updates: z
        .array(
          z.object({
            recipeId: z.string().min(1).max(128),
            memberTweaks: z.array(memberRecipeTweakSchema).min(1).max(12),
          })
        )
        .min(1),
    });

    const interaction = await withTimeout(
      ai.interactions.create({
        model: FAST_MODEL,
        input: prompt,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          'You are Pantrywise, a fast family meal-balancing expert. Add concise, realistic per-person serving adjustments so one dinner fits everyone. Return strictly valid JSON with no markdown.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
      }),
      35000,
      'Batch family balancing timed out. Please try again.'
    );

    const validated = parseJsonSafely(interaction.output_text, balancePlanSchema, 'balance family plan');
    res.json(validated);
  } catch (err) {
    handleApiError(res, err, 'balance-family-plan');
  }
});

// 5. Shopping List Consolidation & Optimization
app.post('/api/ai/optimize-shopping', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const bodySchema = z.object({
      inventory: z.array(z.any()).default([]),
      plannedMeals: z.array(z.any()).default([]),
      currency: z.enum(['GBP', 'USD', 'EUR']).default('GBP'),
      weeklyBudget: z.number().min(0).max(50000).optional(),
    });
    const { inventory, plannedMeals, currency, weeklyBudget } = bodySchema.parse(req.body);
    const symbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '£';

    const prompt = `Build a consolidated, waste-minimizing grocery shopping list for these planned meals, subtracting everything already available in the kitchen inventory. Estimate a realistic everyday supermarket price in ${currency} (${symbol}) for each item.

Planned Meals and Ingredients:
${JSON.stringify(plannedMeals)}

Current Kitchen Inventory (subtract these when quantities suffice):
${JSON.stringify(inventory.map((i: { name: string; quantity: string; unit: string }) => `${i.name}: ${i.quantity} ${i.unit}`))}
${weeklyBudget ? `Target weekly grocery budget: ${symbol}${weeklyBudget.toFixed(2)}` : ''}

Rules:
1. Combine duplicate ingredients across multiple meals (sum quantities cleanly).
2. Subtract ingredients already on hand. If user has plenty on hand, omit from the shopping list.
3. Group into exact categories: "Fruit and vegetables", "Meat and fish", "Dairy", "Bakery", "Dry goods", "Frozen", "Other".
4. Include a helpful short note stating which meal(s) need the item.
5. Set estimatedCost to a realistic retail supermarket price (number, 2 decimal places) in ${currency} for the requested quantity.
6. In notes, include 1 short money-saving tip if helpful.

Return ONLY valid JSON:
{
  "items": [
    {
      "name": "Avocado",
      "category": "Fruit and vegetables",
      "quantity": "1",
      "unit": "piece",
      "note": "For Monday salmon bowls",
      "estimatedCost": 1.25
    }
  ],
  "notes": ["Short budget/consolidation note"]
}`;

    const interaction = await withTimeout(
      ai.interactions.create({
        model: FAST_MODEL,
        input: prompt,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          'You are a meticulous grocery shopping optimizer. Consolidate duplicates accurately, subtract available inventory, estimate realistic everyday supermarket prices, and categorize items cleanly. Return strictly valid JSON with no markdown.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
      }),
      30000,
      'Shopping list optimization timed out. Please try again.'
    );

    const validated = parseJsonSafely(interaction.output_text, shoppingResponseSchema, 'shopping optimization');
    res.json(validated);
  } catch (err) {
    handleApiError(res, err, 'optimize-shopping');
  }
});

// 6. Personal AI Kitchen Assistant (with persistent memory extraction)
app.post('/api/ai/assistant', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const bodySchema = z.object({
      messages: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']),
            text: z.string(),
          })
        )
        .min(1),
      inventory: z.array(z.any()).default([]),
      profile: z.any().default({}),
      mealPlan: z.array(z.any()).default([]),
      feedback: z.array(z.any()).default([]),
    });
    const { messages, inventory, profile, mealPlan, feedback } = bodySchema.parse(req.body);

    const invText = inventory
      .slice(0, 60)
      .map((i: { name?: string; quantity?: string; unit?: string; expiryDate?: string }) =>
        `${i.name} (${i.quantity} ${i.unit}${i.expiryDate ? `, exp ${i.expiryDate}` : ''})`
      )
      .join(', ');

    const planText = mealPlan
      .map((s: { day: string; mealType: string; recipeTitle: string }) => `${s.day} ${s.mealType}: ${s.recipeTitle}`)
      .join('; ');

    const fbText = feedback
      .slice(0, 6)
      .map((f: { recipeTitle: string; rating: number; comment: string }) => `${f.recipeTitle} (${f.rating}/5): ${f.comment}`)
      .join('; ');

    const transcript = messages
      .slice(-10)
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
      .join('\n\n');

    const prompt = `Here is the household's live kitchen context:
- Household: ${profile?.displayName || 'Family'} (${profile?.householdSize || 4} people, skill: ${profile?.skillLevel || 'Intermediate'}, typical cook time: ${profile?.typicalCookTime || 30} min)
- Dietary preferences: ${(profile?.dietary || []).join(', ') || 'None'}
- Allergies (NEVER suggest): ${(profile?.allergies || []).join(', ') || 'None'}
- Dislikes: ${(profile?.dislikes || []).join(', ') || 'None'}
- Favorite cuisines: ${(profile?.favoriteCuisines || []).join(', ') || 'Any'}
- Nutrition Goals: ${formatNutritionGoals(profile, 3)}
- Saved Memory Notes: ${(profile?.memoryNotes || []).join(' | ') || 'None'}
- Current Kitchen Inventory: ${invText || 'Empty'}
- Current Meal Plan: ${planText || 'Empty'}
- Past Feedback: ${fbText || 'None yet'}

Conversation so far:
${transcript}

Respond warmly, practically, and concisely as their kitchen-savvy companion. Remember their context naturally without repeating questions they already answered. If the user reveals ANY new lasting preference, dislike, time constraint, allergy, or feedback about a meal, capture it as a crisp short sentence in memoryUpdates so the app can persist it forever. Suggest 2–3 helpful short follow-up prompts in suggestedFollowUps.
Return ONLY valid JSON matching this exact structure:
{
  "reply": "Your concise helpful response",
  "memoryUpdates": [],
  "suggestedFollowUps": ["Short follow-up 1", "Short follow-up 2"]
}`;

    const interaction = await withTimeout(
      ai.interactions.create({
        model: FAST_MODEL,
        input: prompt,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          'You are Pantrywise Assistant, a warm, resourceful, practical family kitchen companion. Never sound robotic or generic. Always honor allergies and use actual inventory facts—never invent items not in the inventory list. Return strictly valid JSON with no markdown.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
      }),
      25000,
      'Assistant response timed out. Please try again.'
    );

    const validated = parseJsonSafely(interaction.output_text, assistantResponseSchema, 'kitchen assistant');
    res.json(validated);
  } catch (err) {
    handleApiError(res, err, 'assistant');
  }
});

// 7. Interpret Natural-Language Preferences
app.post('/api/ai/interpret-preferences', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const { text } = z.object({ text: z.string().min(3).max(800) }).parse(req.body);
    const interaction = await ai.interactions.create({
      model: MODEL,
      input: `Extract structured household food preferences from this note: "${text}". Place anything that doesn't fit neatly into dietary/allergies/dislikes/cuisines/ingredients into memoryNotes. Write a warm 1-sentence confirmation summary.`,
      store: false,
      generation_config: { thinking_level: 'low' },
      system_instruction:
        'You parse natural-language household dietary notes into clean structured preferences. Return strictly valid JSON.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            dietary: { type: 'array', items: { type: 'string' } },
            allergies: { type: 'array', items: { type: 'string' } },
            dislikes: { type: 'array', items: { type: 'string' } },
            favoriteCuisines: { type: 'array', items: { type: 'string' } },
            favoriteIngredients: { type: 'array', items: { type: 'string' } },
            memoryNotes: { type: 'array', items: { type: 'string' } },
            summary: { type: 'string' },
          },
          required: ['dietary', 'allergies', 'dislikes', 'favoriteCuisines', 'favoriteIngredients', 'memoryNotes', 'summary'],
        },
      },
    });

    const validated = parseJsonSafely(interaction.output_text, interpretPrefsSchema, 'preference interpretation');
    res.json(validated);
  } catch (err) {
    handleApiError(res, err, 'interpret-preferences');
  }
});

// 8. Analyze Cooking Feedback
app.post('/api/ai/analyze-feedback', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const { recipeTitle, rating, comment } = z
      .object({
        recipeTitle: z.string().min(1).max(160),
        rating: z.number().min(1).max(5),
        comment: z.string().max(500).default(''),
      })
      .parse(req.body);

    const interaction = await ai.interactions.create({
      model: MODEL,
      input: `Analyze this home cooking feedback for "${recipeTitle}". Rating: ${rating}/5. Comment: "${comment || 'No extra note'}". Extract concise actionable preference learnings (1-3 short items), any ingredients to add to dislikes or favorites, and a brief encouraging response.`,
      store: false,
      generation_config: { thinking_level: 'low' },
      system_instruction:
        'You analyze post-meal family feedback to improve future recipe recommendations. Return strictly valid JSON.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            learnedNotes: { type: 'array', items: { type: 'string' } },
            encouragement: { type: 'string' },
            addDislikes: { type: 'array', items: { type: 'string' } },
            addFavorites: { type: 'array', items: { type: 'string' } },
          },
          required: ['learnedNotes', 'encouragement', 'addDislikes', 'addFavorites'],
        },
      },
    });

    const validated = parseJsonSafely(interaction.output_text, feedbackAnalysisSchema, 'feedback analysis');
    res.json(validated);
  } catch (err) {
    handleApiError(res, err, 'analyze-feedback');
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, '../dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pantrywise server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
