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
    })
    .optional(),
  usageNote: z.string().max(240).optional(),
});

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
Persistent Assistant Memory: ${(payload.profile?.memoryNotes || []).join('; ') || 'None'}
Recent Meal Feedback: ${feedbackList || 'None yet'}
Requested Filters: ${payload.filters.join(', ') || 'None'}
Cuisine Override: ${payload.cuisine || 'Any'}
Max Total Time: ${payload.maxTime || payload.profile?.typicalCookTime || 45} minutes
Difficulty Override: ${payload.difficulty || 'Any'}
Surprise Me Mode: ${payload.surpriseMe ? 'YES - pick something delightfully varied and creative using what they have!' : 'No'}
Do NOT repeat these existing recipe titles: ${payload.existingTitles.join(', ') || 'None'}

Prioritize recipes that use ingredients ALREADY in the inventory and especially ingredients expiring soon. Do NOT claim the user has an ingredient if it is not in Available Kitchen Inventory; label every ingredient accurately as "available", "partial", or "missing". Include realistic step-by-step instructions and reasonable nutritional estimates per serving.`;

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
                    },
                    required: ['calories', 'protein', 'carbs', 'fat'],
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

    const invNames = inventory.map((i: { name?: string }) => i.name).join(', ');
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
Available Kitchen Inventory: ${invNames || 'None'}

Preserve the heart and balance of the original dish while making practical substitutions and updating timing, equipment, dietary labels, and nutrition estimates accurately.`;

    const interaction = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      store: false,
      system_instruction:
        'You are an experienced culinary editor adapting family recipes smoothly. Respect allergies and keep instructions clear and realistic. Return strictly valid JSON matching the schema.',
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
                      required: ['name', 'quantity', 'unit'],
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
                    },
                    required: ['calories', 'protein', 'carbs', 'fat'],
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
    });
    const { inventory, profile, mealTypes, targetDay, customNote } = bodySchema.parse(req.body);

    const invList = inventory
      .map((i: { name?: string; quantity?: string; unit?: string; expiryDate?: string }) =>
        `${i.name} (${i.quantity || ''} ${i.unit || ''}${i.expiryDate ? `, exp ${i.expiryDate}` : ''})`
      )
      .join('; ');

    const scopeDesc = targetDay
      ? `Generate ONLY ${mealTypes.join(', ')} for ${targetDay}.`
      : `Generate a smart weekly plan across Monday through Sunday including: ${mealTypes.join(', ')}.`;

    const prompt = `${scopeDesc}
Available Inventory: ${invList || 'Standard pantry'}
Household Size: ${profile?.householdSize || 4}
Dietary Preferences: ${(profile?.dietary || []).join(', ') || 'Balanced'}
ALLERGIES (STRICTLY AVOID): ${(profile?.allergies || []).join(', ') || 'None'}
Dislikes: ${(profile?.dislikes || []).join(', ') || 'None'}
Favorite Cuisines: ${(profile?.favoriteCuisines || []).join(', ') || 'Varied'}
Typical Weeknight Time: ${profile?.typicalCookTime || 30} minutes
Memory Notes: ${(profile?.memoryNotes || []).join('; ') || 'None'}
Extra Request: ${customNote || 'Minimize food waste by reusing fresh ingredients across multiple meals.'}

Important: Intentionally share perishable ingredients (like spinach, peppers, broccoli, herbs, feta, tofu, rice) across multiple meals so the family buys less and wastes nothing. Include concise waste-saving tips in wasteSavingTips. Provide full practical recipes for each planned slot.`;

    const interaction = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      store: false,
      generation_config: { thinking_level: 'low' },
      system_instruction:
        'You are Pantrywise, a master weekly meal planner focused on reusing ingredients across days to eliminate waste and keep weeknights effortless. Respect all allergies strictly. Return strictly valid JSON.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            wasteSavingTips: { type: 'array', items: { type: 'string' } },
            meals: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  day: { type: 'string', enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] },
                  mealType: { type: 'string', enum: ['Breakfast', 'Lunch', 'Dinner', 'Snack'] },
                  recipe: {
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
                          },
                          required: ['name', 'quantity', 'unit'],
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
                        },
                        required: ['calories', 'protein', 'carbs', 'fat'],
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
                    ],
                  },
                },
                required: ['day', 'mealType', 'recipe'],
              },
            },
          },
          required: ['summary', 'wasteSavingTips', 'meals'],
        },
      },
    });

    const validated = parseJsonSafely(interaction.output_text, weekPlanResponseSchema, 'weekly meal plan');
    res.json(validated);
  } catch (err) {
    handleApiError(res, err, 'generate-week-plan');
  }
});

// 5. Shopping List Consolidation & Optimization
app.post('/api/ai/optimize-shopping', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const bodySchema = z.object({
      inventory: z.array(z.any()).default([]),
      plannedMeals: z.array(z.any()).default([]),
    });
    const { inventory, plannedMeals } = bodySchema.parse(req.body);

    const prompt = `Build a consolidated, waste-minimizing grocery shopping list for these planned meals, subtracting everything already available in the kitchen inventory.

Planned Meals and Ingredients:
${JSON.stringify(plannedMeals)}

Current Kitchen Inventory (subtract these when quantities suffice):
${JSON.stringify(inventory.map((i: { name: string; quantity: string; unit: string }) => `${i.name}: ${i.quantity} ${i.unit}`))}

Rules:
1. Combine duplicate ingredients across multiple meals (sum quantities cleanly).
2. Subtract ingredients already on hand. If user has plenty on hand, omit from the shopping list.
3. Group into exact categories: "Fruit and vegetables", "Meat and fish", "Dairy", "Bakery", "Dry goods", "Frozen", "Other".
4. Include a helpful short note stating which meal(s) need the item.`;

    const interaction = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      store: false,
      generation_config: { thinking_level: 'low' },
      system_instruction:
        'You are a meticulous grocery shopping optimizer. Consolidate duplicates accurately, subtract available inventory, and categorize items cleanly. Return strictly valid JSON.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  category: { type: 'string', enum: [...VALID_SHOPPING_CATEGORIES] },
                  quantity: { type: 'string' },
                  unit: { type: 'string' },
                  note: { type: 'string' },
                },
                required: ['name', 'category', 'quantity'],
              },
            },
            notes: { type: 'array', items: { type: 'string' } },
          },
          required: ['items', 'notes'],
        },
      },
    });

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
- Saved Memory Notes: ${(profile?.memoryNotes || []).join(' | ') || 'None'}
- Current Kitchen Inventory: ${invText || 'Empty'}
- Current Meal Plan: ${planText || 'Empty'}
- Past Feedback: ${fbText || 'None yet'}

Conversation so far:
${transcript}

Respond warmly, practically, and concisely as their kitchen-savvy companion. Remember their context naturally without repeating questions they already answered. If the user reveals ANY new lasting preference, dislike, time constraint, allergy, or feedback about a meal, capture it as a crisp short sentence in memoryUpdates so the app can persist it forever. Suggest 2–3 helpful short follow-up prompts in suggestedFollowUps.`;

    const interaction = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      store: false,
      generation_config: { thinking_level: 'low' },
      system_instruction:
        'You are Pantrywise Assistant, a warm, resourceful, practical family kitchen companion. Never sound robotic or generic. Always honor allergies and use actual inventory facts—never invent items not in the inventory list. Return strictly valid JSON matching the schema.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: { type: 'string' },
            memoryUpdates: { type: 'array', items: { type: 'string' } },
            suggestedFollowUps: { type: 'array', items: { type: 'string' } },
          },
          required: ['reply', 'memoryUpdates', 'suggestedFollowUps'],
        },
      },
    });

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
