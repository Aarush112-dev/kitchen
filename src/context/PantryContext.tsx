import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  auth,
  deleteKitchenItemFromCloud,
  deleteMealPlanSlotFromCloud,
  deleteShoppingItemFromCloud,
  loadUserCloudState,
  saveFeedbackToCloud,
  saveKitchenItemToCloud,
  saveMealPlanSlotToCloud,
  saveMessageToCloud,
  saveProfileToCloud,
  saveRecipeToCloud,
  saveShoppingItemToCloud,
  seedCloudWorkspace,
  signInWithGoogle,
  signOutUser,
  toggleShoppingItemInCloud,
} from '../lib/firebase';
import { INITIAL_STATE } from '../lib/seedData';
import { checkNewAchievements } from '../lib/gamification';
import { computeRecipeMatch, daysUntilExpiry, mapIngredientCategoryToShopping } from '../lib/ingredientMatch';
import { pickRecipeImage } from '../lib/images';
import type {
  AppStateData,
  ChatMessage,
  DayOfWeek,
  FeedbackEntry,
  KitchenItem,
  MealPlanSlot,
  MealType,
  NavPage,
  Recipe,
  ShoppingItem,
  UserProfile,
} from '../types';

const STORAGE_KEY = 'pantrywise_state_v1';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'success' | 'info' | 'achievement' | 'error';
}

interface PantryContextValue {
  state: AppStateData;
  user: User | null;
  authReady: boolean;
  syncing: boolean;
  activePage: NavPage;
  setActivePage: (page: NavPage) => void;
  selectedRecipe: Recipe | null;
  setSelectedRecipe: (recipe: Recipe | null) => void;
  pendingAssistantPrompt: string | null;
  setPendingAssistantPrompt: (prompt: string | null) => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;

  // Auth & Login/Onboarding
  showLoginPage: boolean;
  openLoginPage: () => void;
  closeLoginPage: () => void;
  completeOnboarding: (patch: Partial<UserProfile>, extraMemoryNotes?: string[]) => void;
  handleSignIn: () => Promise<void>;
  handleSignOut: () => Promise<void>;

  // Profile & memory
  updateProfile: (patch: Partial<UserProfile>) => void;
  addMemoryNotes: (notes: string[]) => void;
  awardXp: (amount: number, reason: string, extra?: Partial<UserProfile>) => void;

  // Kitchen inventory
  addKitchenItems: (items: KitchenItem[]) => void;
  updateKitchenItem: (item: KitchenItem) => void;
  removeKitchenItem: (id: string) => void;

  // Recipes
  addRecipes: (recipes: Recipe[]) => void;
  toggleFavoriteRecipe: (id: string) => void;
  markRecipeCooked: (recipe: Recipe, slotId?: string) => void;

  // Meal planner
  assignMealToSlot: (day: DayOfWeek, mealType: MealType, recipe: Recipe, servings?: number) => void;
  moveMealSlot: (slotId: string, toDay: DayOfWeek, toMealType: MealType) => void;
  updateMealSlotServings: (slotId: string, servings: number) => void;
  removeMealSlot: (slotId: string) => void;
  replaceMealPlan: (slots: MealPlanSlot[], newRecipes: Recipe[]) => void;
  getRecipeById: (recipeId: string, fallback?: Recipe) => Recipe | undefined;

  // Shopping
  rebuildShoppingFromPlanLocal: () => void;
  replaceShoppingItems: (items: ShoppingItem[]) => void;
  addShoppingItem: (item: Omit<ShoppingItem, 'id' | 'checked'>) => void;
  toggleShoppingItem: (id: string) => void;
  removeShoppingItem: (id: string) => void;
  clearCheckedShopping: () => void;

  // Assistant & Feedback
  appendChatMessage: (msg: ChatMessage) => void;
  clearChatHistory: () => void;
  addFeedbackEntry: (entry: FeedbackEntry, extraDislikes?: string[], extraFavorites?: string[]) => void;

  // Reset
  resetDemoData: () => void;
}

const PantryContext = createContext<PantryContextValue | null>(null);

function loadLocalState(): AppStateData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STATE;
    const parsed = JSON.parse(raw) as Partial<AppStateData>;
    return {
      profile: { ...INITIAL_STATE.profile, ...(parsed.profile || {}) },
      inventory: Array.isArray(parsed.inventory) ? parsed.inventory : INITIAL_STATE.inventory,
      recipes: Array.isArray(parsed.recipes) ? parsed.recipes : INITIAL_STATE.recipes,
      mealPlan: Array.isArray(parsed.mealPlan) ? parsed.mealPlan : INITIAL_STATE.mealPlan,
      shopping: Array.isArray(parsed.shopping) ? parsed.shopping : INITIAL_STATE.shopping,
      messages: Array.isArray(parsed.messages) && parsed.messages.length ? parsed.messages : INITIAL_STATE.messages,
      feedback: Array.isArray(parsed.feedback) ? parsed.feedback : INITIAL_STATE.feedback,
    };
  } catch {
    return INITIAL_STATE;
  }
}

export function PantryProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppStateData>(() => loadLocalState());
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [showLoginPage, setShowLoginPage] = useState<boolean>(() => {
    try {
      const done = localStorage.getItem('pantrywise_onboarding_done');
      return done !== 'true';
    } catch {
      return false;
    }
  });
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [pendingAssistantPrompt, setPendingAssistantPrompt] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Always save to localStorage so refreshes preserve instant UX
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

  // Listen to Firebase Auth state & sync cloud workspace when signed in
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) return;
      setSyncing(true);
      try {
        const cloud = await loadUserCloudState(nextUser.uid);
        if (cloud && cloud.profile) {
          setState((prev) => ({
            profile: { ...prev.profile, ...cloud.profile, email: nextUser.email || cloud.profile?.email },
            inventory: cloud.inventory ?? prev.inventory,
            recipes: cloud.recipes?.length ? cloud.recipes : prev.recipes,
            mealPlan: cloud.mealPlan ?? prev.mealPlan,
            shopping: cloud.shopping ?? prev.shopping,
            messages: cloud.messages?.length ? cloud.messages : prev.messages,
            feedback: cloud.feedback ?? prev.feedback,
          }));
          pushToast({ title: 'Household synced', description: `Loaded your saved kitchen for ${nextUser.displayName || nextUser.email}.`, tone: 'success' });
        } else {
          // First-time cloud user: seed their current local workspace to Firestore
          const seededProfile = {
            ...state.profile,
            displayName: nextUser.displayName ? `${nextUser.displayName}'s Kitchen` : state.profile.displayName,
            email: nextUser.email || undefined,
          };
          await seedCloudWorkspace(nextUser.uid, { ...state, profile: seededProfile });
          setState((prev) => ({ ...prev, profile: seededProfile }));
          pushToast({ title: 'Cloud backup enabled', description: 'Your kitchen and preferences are now saved to your account.', tone: 'success' });
        }
      } catch (err) {
        console.error(err);
        pushToast({
          title: 'Sync notice',
          description: 'Working locally for now while cloud sync finishes setting up.',
          tone: 'info',
        });
      } finally {
        setSyncing(false);
      }
    });
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncProfile = useCallback(
    (profile: UserProfile) => {
      if (user) {
        saveProfileToCloud(user.uid, profile).catch(console.error);
      }
    },
    [user]
  );

  const handleSignIn = useCallback(async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in could not be completed.';
      if (!msg.includes('popup-closed-by-user')) {
        pushToast({ title: 'Sign-in cancelled', description: msg, tone: 'error' });
      }
    }
  }, [pushToast]);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    pushToast({ title: 'Signed out', description: 'Your local kitchen remains available on this device.', tone: 'info' });
  }, [pushToast]);

  const checkAndGrantAchievements = useCallback(
    (nextProfile: UserProfile, plannedCount: number, feedbackCount: number): UserProfile => {
      const unlocked = checkNewAchievements(nextProfile, plannedCount, feedbackCount);
      if (unlocked.length === 0) return nextProfile;
      let bonusXp = 0;
      const newIds = [...nextProfile.unlockedAchievements];
      for (const a of unlocked) {
        bonusXp += a.xpBonus;
        newIds.push(a.id);
        pushToast({
          title: `Achievement unlocked: ${a.title}`,
          description: `${a.description} (+${a.xpBonus} XP)`,
          tone: 'achievement',
        });
      }
      return {
        ...nextProfile,
        xp: nextProfile.xp + bonusXp,
        unlockedAchievements: newIds,
      };
    },
    [pushToast]
  );

  const updateProfile = useCallback(
    (patch: Partial<UserProfile>) => {
      setState((prev) => {
        const nextProfile = { ...prev.profile, ...patch, updatedAt: new Date().toISOString() };
        syncProfile(nextProfile);
        return { ...prev, profile: nextProfile };
      });
    },
    [syncProfile]
  );

  const addMemoryNotes = useCallback(
    (notes: string[]) => {
      if (!notes.length) return;
      setState((prev) => {
        const existingLower = new Set(prev.profile.memoryNotes.map((n) => n.toLowerCase()));
        const unique = notes.filter((n) => n.trim() && !existingLower.has(n.trim().toLowerCase()));
        if (!unique.length) return prev;
        const nextProfile = {
          ...prev.profile,
          memoryNotes: [...unique, ...prev.profile.memoryNotes].slice(0, 50),
        };
        syncProfile(nextProfile);
        return { ...prev, profile: nextProfile };
      });
    },
    [syncProfile]
  );

  const awardXp = useCallback(
    (amount: number, reason: string, extra?: Partial<UserProfile>) => {
      setState((prev) => {
        const merged: UserProfile = {
          ...prev.profile,
          ...(extra || {}),
          xp: prev.profile.xp + amount,
        };
        const finalProfile = checkAndGrantAchievements(merged, prev.mealPlan.length, prev.feedback.length);
        syncProfile(finalProfile);
        return { ...prev, profile: finalProfile };
      });
      pushToast({ title: `+${amount} XP earned`, description: reason, tone: 'success' });
    },
    [checkAndGrantAchievements, pushToast, syncProfile]
  );

  const addKitchenItems = useCallback(
    (items: KitchenItem[]) => {
      if (!items.length) return;
      setState((prev) => {
        const nextInv = [...items, ...prev.inventory];
        return { ...prev, inventory: nextInv };
      });
      if (user) {
        items.forEach((item) => saveKitchenItemToCloud(user.uid, item).catch(console.error));
      }
    },
    [user]
  );

  const updateKitchenItem = useCallback(
    (item: KitchenItem) => {
      setState((prev) => ({
        ...prev,
        inventory: prev.inventory.map((i) => (i.id === item.id ? item : i)),
      }));
      if (user) saveKitchenItemToCloud(user.uid, item).catch(console.error);
    },
    [user]
  );

  const removeKitchenItem = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        inventory: prev.inventory.filter((i) => i.id !== id),
      }));
      if (user) deleteKitchenItemFromCloud(user.uid, id).catch(console.error);
    },
    [user]
  );

  const addRecipes = useCallback(
    (recipes: Recipe[]) => {
      if (!recipes.length) return;
      const enriched = recipes.map((r) => ({
        ...r,
        imageUrl: r.imageUrl || pickRecipeImage(r.cuisine, r.title),
      }));
      setState((prev) => ({
        ...prev,
        recipes: [...enriched, ...prev.recipes.filter((old) => !enriched.some((n) => n.id === old.id))],
      }));
      if (user) {
        enriched.forEach((r) => saveRecipeToCloud(user.uid, r).catch(console.error));
      }
    },
    [user]
  );

  const toggleFavoriteRecipe = useCallback(
    (id: string) => {
      setState((prev) => {
        let updated: Recipe | undefined;
        const recipes = prev.recipes.map((r) => {
          if (r.id === id) {
            updated = { ...r, isFavorite: !r.isFavorite };
            return updated;
          }
          return r;
        });
        if (updated && user) {
          saveRecipeToCloud(user.uid, updated).catch(console.error);
        }
        return { ...prev, recipes };
      });
    },
    [user]
  );

  const markRecipeCooked = useCallback(
    (recipe: Recipe, slotId?: string) => {
      const today = new Date().toISOString().split('T')[0];
      const match = computeRecipeMatch(recipe, state.inventory);
      const usedExpiring = match.available.some((ing) => {
        const inv = state.inventory.find((i) => i.name.toLowerCase().includes(ing.name.toLowerCase().split(' ')[0]));
        const days = daysUntilExpiry(inv?.expiryDate);
        return days !== null && days <= 3;
      });
      const isPantryOnly = match.missing.length === 0;

      let xpGain = 50;
      const reasons = ['Cooked a meal'];
      if (!recipe.timesCooked) {
        xpGain += 25;
        reasons.push('new recipe');
      }
      if (isPantryOnly) {
        xpGain += 30;
        reasons.push('using pantry items');
      }
      if (usedExpiring) {
        xpGain += 35;
        reasons.push('saved expiring ingredients');
      }

      setState((prev) => {
        const nextCuisines = prev.profile.cuisinesTried.includes(recipe.cuisine)
          ? prev.profile.cuisinesTried
          : [...prev.profile.cuisinesTried, recipe.cuisine];

        const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
        const nextDailyStreak =
          prev.profile.lastCookedDate === today
            ? prev.profile.dailyStreak
            : prev.profile.lastCookedDate === yesterday
              ? prev.profile.dailyStreak + 1
              : Math.max(1, prev.profile.dailyStreak);

        const nextProfile = checkAndGrantAchievements(
          {
            ...prev.profile,
            xp: prev.profile.xp + xpGain,
            dailyStreak: nextDailyStreak,
            lastCookedDate: today,
            cookedCount: prev.profile.cookedCount + 1,
            wasteSavedCount: prev.profile.wasteSavedCount + (usedExpiring ? 1 : 0),
            pantryOnlyCount: prev.profile.pantryOnlyCount + (isPantryOnly ? 1 : 0),
            cuisinesTried: nextCuisines,
          },
          prev.mealPlan.length,
          prev.feedback.length
        );

        const nextRecipes = prev.recipes.map((r) =>
          r.id === recipe.id ? { ...r, timesCooked: (r.timesCooked || 0) + 1 } : r
        );

        const nextPlan = slotId
          ? prev.mealPlan.map((s) => (s.id === slotId ? { ...s, cooked: true } : s))
          : prev.mealPlan;

        syncProfile(nextProfile);
        if (user) {
          const rUpdated = nextRecipes.find((r) => r.id === recipe.id);
          if (rUpdated) saveRecipeToCloud(user.uid, rUpdated).catch(console.error);
          if (slotId) {
            const sUpdated = nextPlan.find((s) => s.id === slotId);
            if (sUpdated) saveMealPlanSlotToCloud(user.uid, sUpdated).catch(console.error);
          }
        }

        return { ...prev, profile: nextProfile, recipes: nextRecipes, mealPlan: nextPlan };
      });

      pushToast({
        title: `Marked cooked (+${xpGain} XP)`,
        description: reasons.join(' · '),
        tone: 'success',
      });
    },
    [checkAndGrantAchievements, pushToast, state.inventory, syncProfile, user]
  );

  const assignMealToSlot = useCallback(
    (day: DayOfWeek, mealType: MealType, recipe: Recipe, servings?: number) => {
      const slotId = `slot-${day.toLowerCase().slice(0, 3)}-${mealType.toLowerCase().slice(0, 2)}`;
      const enrichedRecipe: Recipe = {
        ...recipe,
        imageUrl: recipe.imageUrl || pickRecipeImage(recipe.cuisine, recipe.title),
      };
      const slot: MealPlanSlot = {
        id: slotId,
        day,
        mealType,
        recipeId: enrichedRecipe.id,
        recipeTitle: enrichedRecipe.title,
        servings: servings ?? state.profile.householdSize,
        cooked: false,
        recipeData: enrichedRecipe,
      };
      setState((prev) => {
        const hasRecipe = prev.recipes.some((r) => r.id === enrichedRecipe.id);
        const nextRecipes = hasRecipe ? prev.recipes : [enrichedRecipe, ...prev.recipes];
        const nextPlan = [...prev.mealPlan.filter((s) => s.id !== slotId), slot];
        const nextProfile = checkAndGrantAchievements(prev.profile, nextPlan.length, prev.feedback.length);
        if (nextProfile.xp !== prev.profile.xp) syncProfile(nextProfile);
        if (user) {
          if (!hasRecipe) saveRecipeToCloud(user.uid, enrichedRecipe).catch(console.error);
          saveMealPlanSlotToCloud(user.uid, slot).catch(console.error);
        }
        return { ...prev, recipes: nextRecipes, mealPlan: nextPlan, profile: nextProfile };
      });
      pushToast({
        title: `Scheduled for ${day}`,
        description: `${enrichedRecipe.title} added to ${mealType}.`,
        tone: 'success',
      });
    },
    [checkAndGrantAchievements, pushToast, state.profile.householdSize, syncProfile, user]
  );

  const moveMealSlot = useCallback(
    (slotId: string, toDay: DayOfWeek, toMealType: MealType) => {
      setState((prev) => {
        const moving = prev.mealPlan.find((s) => s.id === slotId);
        if (!moving) return prev;
        const targetId = `slot-${toDay.toLowerCase().slice(0, 3)}-${toMealType.toLowerCase().slice(0, 2)}`;
        if (targetId === slotId) return prev;
        const existingTarget = prev.mealPlan.find((s) => s.id === targetId);
        const rest = prev.mealPlan.filter((s) => s.id !== slotId && s.id !== targetId);
        const moved: MealPlanSlot = { ...moving, id: targetId, day: toDay, mealType: toMealType };
        const nextPlan = [...rest, moved];
        if (existingTarget) {
          nextPlan.push({ ...existingTarget, id: slotId, day: moving.day, mealType: moving.mealType });
        }
        if (user) {
          deleteMealPlanSlotFromCloud(user.uid, slotId).catch(console.error);
          saveMealPlanSlotToCloud(user.uid, moved).catch(console.error);
          if (existingTarget) {
            saveMealPlanSlotToCloud(user.uid, { ...existingTarget, id: slotId, day: moving.day, mealType: moving.mealType }).catch(console.error);
          }
        }
        return { ...prev, mealPlan: nextPlan };
      });
    },
    [user]
  );

  const updateMealSlotServings = useCallback(
    (slotId: string, servings: number) => {
      const safe = Math.min(20, Math.max(1, servings));
      setState((prev) => {
        let updated: MealPlanSlot | undefined;
        const nextPlan = prev.mealPlan.map((s) => {
          if (s.id === slotId) {
            updated = { ...s, servings: safe };
            return updated;
          }
          return s;
        });
        if (updated && user) saveMealPlanSlotToCloud(user.uid, updated).catch(console.error);
        return { ...prev, mealPlan: nextPlan };
      });
    },
    [user]
  );

  const removeMealSlot = useCallback(
    (slotId: string) => {
      setState((prev) => ({
        ...prev,
        mealPlan: prev.mealPlan.filter((s) => s.id !== slotId),
      }));
      if (user) deleteMealPlanSlotFromCloud(user.uid, slotId).catch(console.error);
    },
    [user]
  );

  const replaceMealPlan = useCallback(
    (slots: MealPlanSlot[], newRecipes: Recipe[]) => {
      setState((prev) => {
        const mergedRecipes = [
          ...newRecipes,
          ...prev.recipes.filter((old) => !newRecipes.some((nr) => nr.id === old.id)),
        ];
        const nextProfile = checkAndGrantAchievements(
          { ...prev.profile, xp: prev.profile.xp + 60 },
          slots.length,
          prev.feedback.length
        );
        syncProfile(nextProfile);
        if (user) {
          newRecipes.forEach((r) => saveRecipeToCloud(user.uid, r).catch(console.error));
          slots.forEach((s) => saveMealPlanSlotToCloud(user.uid, s).catch(console.error));
        }
        return { ...prev, recipes: mergedRecipes, mealPlan: slots, profile: nextProfile };
      });
      pushToast({ title: 'Weekly plan ready (+60 XP)', description: 'Meals optimized to share ingredients across the week.', tone: 'success' });
    },
    [checkAndGrantAchievements, pushToast, syncProfile, user]
  );

  const getRecipeById = useCallback(
    (recipeId: string, fallback?: Recipe) => {
      return state.recipes.find((r) => r.id === recipeId) || fallback;
    },
    [state.recipes]
  );

  const rebuildShoppingFromPlanLocal = useCallback(() => {
    setState((prev) => {
      const manualItems = prev.shopping.filter((i) => i.source === 'manual');
      const neededMap = new Map<string, ShoppingItem>();

      for (const slot of prev.mealPlan) {
        const recipe = prev.recipes.find((r) => r.id === slot.recipeId) || slot.recipeData;
        if (!recipe) continue;
        const match = computeRecipeMatch(recipe, prev.inventory);
        for (const ing of [...match.missing, ...match.partial]) {
          const key = ing.name.toLowerCase().trim();
          const existing = neededMap.get(key);
          if (existing) {
            existing.note = existing.note?.includes(slot.day) ? existing.note : `${existing.note}, ${slot.day}`;
          } else {
            neededMap.set(key, {
              id: `shop-${key.replace(/[^a-z0-9]/g, '-')}-${Date.now().toString(36).slice(-4)}`,
              name: ing.name,
              category: mapIngredientCategoryToShopping(
                prev.inventory.find((i) => i.name.toLowerCase().includes(key))?.category || 'Other'
              ),
              quantity: ing.quantity || '1',
              unit: ing.unit || '',
              checked: false,
              source: 'plan',
              note: `For ${slot.day} (${recipe.title})`,
            });
          }
        }
      }
      const next = [...manualItems, ...Array.from(neededMap.values())];
      return { ...prev, shopping: next };
    });
  }, []);

  const replaceShoppingItems = useCallback(
    (items: ShoppingItem[]) => {
      setState((prev) => {
        const manual = prev.shopping.filter((i) => i.source === 'manual');
        const combined = [...manual, ...items];
        if (user) {
          prev.shopping
            .filter((i) => i.source === 'plan')
            .forEach((old) => deleteShoppingItemFromCloud(user.uid, old.id).catch(console.error));
          items.forEach((n) => saveShoppingItemToCloud(user.uid, n).catch(console.error));
        }
        return { ...prev, shopping: combined };
      });
    },
    [user]
  );

  const addShoppingItem = useCallback(
    (item: Omit<ShoppingItem, 'id' | 'checked'>) => {
      const next: ShoppingItem = {
        ...item,
        id: `shop-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        checked: false,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({ ...prev, shopping: [next, ...prev.shopping] }));
      if (user) saveShoppingItemToCloud(user.uid, next).catch(console.error);
    },
    [user]
  );

  const toggleShoppingItem = useCallback(
    (id: string) => {
      setState((prev) => {
        const target = prev.shopping.find((i) => i.id === id);
        if (target && user) {
          toggleShoppingItemInCloud(user.uid, id, !target.checked).catch(console.error);
        }
        return {
          ...prev,
          shopping: prev.shopping.map((i) => (i.id === id ? { ...i, checked: !i.checked } : i)),
        };
      });
    },
    [user]
  );

  const removeShoppingItem = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        shopping: prev.shopping.filter((i) => i.id !== id),
      }));
      if (user) deleteShoppingItemFromCloud(user.uid, id).catch(console.error);
    },
    [user]
  );

  const clearCheckedShopping = useCallback(() => {
    setState((prev) => {
      const checkedIds = prev.shopping.filter((i) => i.checked).map((i) => i.id);
      if (user) checkedIds.forEach((id) => deleteShoppingItemFromCloud(user.uid, id).catch(console.error));
      return { ...prev, shopping: prev.shopping.filter((i) => !i.checked) };
    });
  }, [user]);

  const appendChatMessage = useCallback(
    (msg: ChatMessage) => {
      setState((prev) => ({ ...prev, messages: [...prev.messages, msg] }));
      if (user) saveMessageToCloud(user.uid, msg).catch(console.error);
    },
    [user]
  );

  const clearChatHistory = useCallback(() => {
    setState((prev) => ({ ...prev, messages: INITIAL_STATE.messages }));
  }, []);

  const addFeedbackEntry = useCallback(
    (entry: FeedbackEntry, extraDislikes: string[] = [], extraFavorites: string[] = []) => {
      setState((prev) => {
        const nextFeedback = [entry, ...prev.feedback];
        const nextDislikes = Array.from(new Set([...prev.profile.dislikes, ...extraDislikes]));
        const nextFavs = Array.from(new Set([...prev.profile.favoriteIngredients, ...extraFavorites]));
        const existingMem = new Set(prev.profile.memoryNotes.map((n) => n.toLowerCase()));
        const freshMem = entry.learnedNotes.filter((n) => !existingMem.has(n.toLowerCase()));
        const nextProfile = checkAndGrantAchievements(
          {
            ...prev.profile,
            dislikes: nextDislikes,
            favoriteIngredients: nextFavs,
            memoryNotes: [...freshMem, ...prev.profile.memoryNotes].slice(0, 50),
            xp: prev.profile.xp + 20,
          },
          prev.mealPlan.length,
          nextFeedback.length
        );
        syncProfile(nextProfile);
        if (user) saveFeedbackToCloud(user.uid, entry).catch(console.error);
        return { ...prev, feedback: nextFeedback, profile: nextProfile };
      });
      pushToast({ title: 'Feedback saved (+20 XP)', description: 'Your assistant learned from this meal.', tone: 'success' });
    },
    [checkAndGrantAchievements, pushToast, syncProfile, user]
  );

  const resetDemoData = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setState(INITIAL_STATE);
    pushToast({ title: 'Workspace reset', description: 'Restored starter kitchen items and sample recipes.', tone: 'info' });
  }, [pushToast]);

  return (
    <PantryContext.Provider
      value={{
        state,
        user,
        authReady,
        syncing,
        activePage,
        setActivePage,
        selectedRecipe,
        setSelectedRecipe,
        pendingAssistantPrompt,
        setPendingAssistantPrompt,
        toasts,
        dismissToast,
        pushToast,
        handleSignIn,
        handleSignOut,
        showLoginPage,
        openLoginPage: () => setShowLoginPage(true),
        closeLoginPage: () => {
          try {
            localStorage.setItem('pantrywise_onboarding_done', 'true');
          } catch {
            // ignore
          }
          setShowLoginPage(false);
        },
        completeOnboarding: (patch: Partial<UserProfile>, extraMemoryNotes: string[] = []) => {
          try {
            localStorage.setItem('pantrywise_onboarding_done', 'true');
          } catch {
            // ignore
          }
          setState((prev) => {
            const firstTime = !prev.profile.onboardingCompleted;
            const mergedNotes = Array.from(new Set([...extraMemoryNotes, ...prev.profile.memoryNotes])).slice(0, 50);
            const nextProfile: UserProfile = {
              ...prev.profile,
              ...patch,
              memoryNotes: mergedNotes,
              onboardingCompleted: true,
              xp: prev.profile.xp + (firstTime ? 50 : 0),
              updatedAt: new Date().toISOString(),
            };
            syncProfile(nextProfile);
            return { ...prev, profile: nextProfile };
          });
          setShowLoginPage(false);
          setActivePage('dashboard');
          pushToast({
            title: 'Family kitchen saved',
            description: 'Recipes, meal plans, and your assistant are now tailored to your household.',
            tone: 'success',
          });
        },
        updateProfile,
        addMemoryNotes,
        awardXp,
        addKitchenItems,
        updateKitchenItem,
        removeKitchenItem,
        addRecipes,
        toggleFavoriteRecipe,
        markRecipeCooked,
        assignMealToSlot,
        moveMealSlot,
        updateMealSlotServings,
        removeMealSlot,
        replaceMealPlan,
        getRecipeById,
        rebuildShoppingFromPlanLocal,
        replaceShoppingItems,
        addShoppingItem,
        toggleShoppingItem,
        removeShoppingItem,
        clearCheckedShopping,
        appendChatMessage,
        clearChatHistory,
        addFeedbackEntry,
        resetDemoData,
      }}
    >
      {children}
    </PantryContext.Provider>
  );
}

export function usePantry() {
  const ctx = useContext(PantryContext);
  if (!ctx) throw new Error('usePantry must be used within PantryProvider');
  return ctx;
}
