import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  limit,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AppStateData,
  ChatMessage,
  FeedbackEntry,
  KitchenItem,
  MealPlanSlot,
  Recipe,
  ShoppingItem,
  UserProfile,
} from '../types';

const app = initializeApp(firebaseConfig);
// Pass explicit firestoreDatabaseId per provisioned Enterprise database
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

function cleanId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 100);
  return cleaned || `item-${Date.now()}`;
}

function sanitizeForFirestore<T>(val: T): T {
  if (Array.isArray(val)) {
    return val.map((v) => sanitizeForFirestore(v)) as unknown as T;
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestore(v);
      }
    }
    return out as T;
  }
  return val;
}

export async function loadUserCloudState(uid: string): Promise<Partial<AppStateData> | null> {
  const rootPath = `users/${uid}`;
  try {
    const profileSnap = await getDoc(doc(db, 'users', uid));
    if (!profileSnap.exists()) {
      return null;
    }

    const [invSnap, recSnap, planSnap, shopSnap, msgSnap, fbSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'inventory'), where('ownerId', '==', uid), limit(150))),
      getDocs(query(collection(db, 'users', uid, 'recipes'), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, 'users', uid, 'mealPlan'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'shopping'), where('ownerId', '==', uid), limit(150))),
      getDocs(query(collection(db, 'users', uid, 'messages'), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, 'users', uid, 'feedback'), where('ownerId', '==', uid), limit(100))),
    ]);

    const profileData = profileSnap.data() as Record<string, unknown>;
    const { ownerId: _o, ...profileRest } = profileData;

    const stripOwner = <T>(d: Record<string, unknown>, id: string): T => {
      const { ownerId: _owner, ...rest } = d;
      return { ...rest, id } as T;
    };

    const messages = msgSnap.docs
      .map((d) => stripOwner<ChatMessage>(d.data(), d.id))
      .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));

    const feedback = fbSnap.docs
      .map((d) => stripOwner<FeedbackEntry>(d.data(), d.id))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    return {
      profile: profileRest as unknown as UserProfile,
      inventory: invSnap.docs.map((d) => stripOwner<KitchenItem>(d.data(), d.id)),
      recipes: recSnap.docs.map((d) => stripOwner<Recipe>(d.data(), d.id)),
      mealPlan: planSnap.docs.map((d) => stripOwner<MealPlanSlot>(d.data(), d.id)),
      shopping: shopSnap.docs.map((d) => stripOwner<ShoppingItem>(d.data(), d.id)),
      messages,
      feedback,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, rootPath);
  }
}

export async function saveProfileToCloud(uid: string, profile: UserProfile) {
  const path = `users/${uid}`;
  try {
    const payload = sanitizeForFirestore({
      ownerId: uid,
      email: auth.currentUser?.email || profile.email || '',
      displayName: (profile.displayName || 'Household').slice(0, 100),
      householdSize: Math.min(20, Math.max(1, Number(profile.householdSize) || 1)),
      skillLevel: profile.skillLevel,
      typicalCookTime: Math.min(240, Math.max(5, Number(profile.typicalCookTime) || 30)),
      ...(profile.spiceTolerance ? { spiceTolerance: profile.spiceTolerance } : {}),
      ...(profile.budgetPreference ? { budgetPreference: profile.budgetPreference } : {}),
      ...(typeof profile.weeklyBudget === 'number' && profile.weeklyBudget >= 0 ? { weeklyBudget: profile.weeklyBudget } : {}),
      ...(profile.budgetCurrency ? { budgetCurrency: profile.budgetCurrency } : {}),
      goals: (profile.goals || []).slice(0, 15),
      ...(profile.nutritionGoals ? { nutritionGoals: profile.nutritionGoals } : {}),
      onboardingCompleted: Boolean(profile.onboardingCompleted),
      dietary: (profile.dietary || []).slice(0, 20),
      allergies: (profile.allergies || []).slice(0, 25),
      dislikes: (profile.dislikes || []).slice(0, 40),
      favoriteCuisines: (profile.favoriteCuisines || []).slice(0, 25),
      favoriteIngredients: (profile.favoriteIngredients || []).slice(0, 40),
      equipment: (profile.equipment || []).slice(0, 30),
      memoryNotes: (profile.memoryNotes || []).slice(0, 60),
      householdMembers: (profile.householdMembers || []).slice(0, 12),
      xp: Math.max(0, Math.min(1000000, Number(profile.xp) || 0)),
      dailyStreak: Math.max(0, Number(profile.dailyStreak) || 0),
      weeklyStreak: Math.max(0, Number(profile.weeklyStreak) || 0),
      lastCookedDate: profile.lastCookedDate || '',
      cookedCount: Math.max(0, Number(profile.cookedCount) || 0),
      wasteSavedCount: Math.max(0, Number(profile.wasteSavedCount) || 0),
      pantryOnlyCount: Math.max(0, Number(profile.pantryOnlyCount) || 0),
      cuisinesTried: (profile.cuisinesTried || []).slice(0, 50),
      unlockedAchievements: (profile.unlockedAchievements || []).slice(0, 40),
      updatedAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveKitchenItemToCloud(uid: string, item: KitchenItem) {
  const id = cleanId(item.id);
  const path = `users/${uid}/inventory/${id}`;
  try {
    const { id: _id, ...rest } = item;
    await setDoc(
      doc(db, 'users', uid, 'inventory', id),
      sanitizeForFirestore({
        ownerId: uid,
        name: rest.name.slice(0, 120),
        category: rest.category,
        area: rest.area,
        quantity: String(rest.quantity || '1').slice(0, 40),
        unit: String(rest.unit || 'piece').slice(0, 40),
        confidence: Math.min(1, Math.max(0, Number(rest.confidence) || 0.8)),
        uncertain: Boolean(rest.uncertain),
        expiryDate: rest.expiryDate || '',
        notes: (rest.notes || '').slice(0, 240),
        updatedAt: new Date().toISOString(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteKitchenItemFromCloud(uid: string, itemId: string) {
  const id = cleanId(itemId);
  const path = `users/${uid}/inventory/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'inventory', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveRecipeToCloud(uid: string, recipe: Recipe) {
  const id = cleanId(recipe.id);
  const path = `users/${uid}/recipes/${id}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'recipes', id),
      sanitizeForFirestore({
        ownerId: uid,
        title: recipe.title.slice(0, 140),
        description: recipe.description.slice(0, 600),
        cuisine: recipe.cuisine.slice(0, 60),
        prepTime: Math.min(1440, Math.max(0, Number(recipe.prepTime) || 0)),
        cookTime: Math.min(1440, Math.max(0, Number(recipe.cookTime) || 0)),
        totalTime: Math.min(2880, Math.max(0, Number(recipe.totalTime) || 0)),
        difficulty: recipe.difficulty,
        servings: Math.min(30, Math.max(1, Number(recipe.servings) || 4)),
        imageUrl: (recipe.imageUrl || '').slice(0, 300),
        dietaryLabels: (recipe.dietaryLabels || []).slice(0, 15),
        equipment: (recipe.equipment || []).slice(0, 20),
        ingredients: (recipe.ingredients || []).slice(0, 50),
        steps: (recipe.steps || []).slice(0, 30),
        nutrition: recipe.nutrition || { calories: 0, protein: 0, carbs: 0, fat: 0 },
        ...(recipe.usageNote ? { usageNote: recipe.usageNote.slice(0, 240) } : {}),
        ...(recipe.memberTweaks?.length ? { memberTweaks: recipe.memberTweaks.slice(0, 12) } : {}),
        isFavorite: Boolean(recipe.isFavorite),
        timesCooked: Math.max(0, Number(recipe.timesCooked) || 0),
        createdAt: recipe.createdAt || new Date().toISOString(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveMealPlanSlotToCloud(uid: string, slot: MealPlanSlot) {
  const id = cleanId(slot.id);
  const path = `users/${uid}/mealPlan/${id}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'mealPlan', id),
      sanitizeForFirestore({
        ownerId: uid,
        day: slot.day,
        mealType: slot.mealType,
        ...(slot.memberId ? { memberId: slot.memberId.slice(0, 80) } : {}),
        recipeId: cleanId(slot.recipeId),
        recipeTitle: slot.recipeTitle.slice(0, 140),
        servings: Math.min(30, Math.max(1, Number(slot.servings) || 4)),
        cooked: Boolean(slot.cooked),
        ...(slot.recipeData ? { recipeData: slot.recipeData } : {}),
        ...(slot.feedbackRating ? { feedbackRating: slot.feedbackRating } : {}),
        ...(slot.feedbackComment ? { feedbackComment: slot.feedbackComment.slice(0, 400) } : {}),
        updatedAt: new Date().toISOString(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteMealPlanSlotFromCloud(uid: string, slotId: string) {
  const id = cleanId(slotId);
  const path = `users/${uid}/mealPlan/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'mealPlan', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveShoppingItemToCloud(uid: string, item: ShoppingItem) {
  const id = cleanId(item.id);
  const path = `users/${uid}/shopping/${id}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'shopping', id),
      sanitizeForFirestore({
        ownerId: uid,
        name: item.name.slice(0, 140),
        category: item.category,
        quantity: String(item.quantity || '1').slice(0, 60),
        unit: (item.unit || '').slice(0, 40),
        checked: Boolean(item.checked),
        source: item.source,
        note: (item.note || '').slice(0, 200),
        ...(typeof item.estimatedCost === 'number' && Number.isFinite(item.estimatedCost) && item.estimatedCost >= 0
          ? { estimatedCost: Math.min(5000, Number(item.estimatedCost.toFixed(2))) }
          : {}),
        createdAt: item.createdAt || new Date().toISOString(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleShoppingItemInCloud(uid: string, itemId: string, checked: boolean) {
  const id = cleanId(itemId);
  const path = `users/${uid}/shopping/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'shopping', id), { checked });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateShoppingItemCostInCloud(uid: string, itemId: string, estimatedCost: number | null) {
  const id = cleanId(itemId);
  const path = `users/${uid}/shopping/${id}`;
  try {
    if (estimatedCost === null) {
      await updateDoc(doc(db, 'users', uid, 'shopping', id), { estimatedCost: 0 });
    } else {
      const safe = Math.min(5000, Math.max(0, Number(estimatedCost.toFixed(2))));
      await updateDoc(doc(db, 'users', uid, 'shopping', id), { estimatedCost: safe });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteShoppingItemFromCloud(uid: string, itemId: string) {
  const id = cleanId(itemId);
  const path = `users/${uid}/shopping/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'shopping', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveMessageToCloud(uid: string, message: ChatMessage) {
  const id = cleanId(message.id);
  const path = `users/${uid}/messages/${id}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'messages', id),
      sanitizeForFirestore({
        ownerId: uid,
        role: message.role,
        text: message.text.slice(0, 6000),
        ...(message.memoryUpdates?.length ? { memoryUpdates: message.memoryUpdates.slice(0, 20) } : {}),
        createdAt: message.createdAt || new Date().toISOString(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveFeedbackToCloud(uid: string, entry: FeedbackEntry) {
  const id = cleanId(entry.id);
  const path = `users/${uid}/feedback/${id}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'feedback', id),
      sanitizeForFirestore({
        ownerId: uid,
        recipeId: cleanId(entry.recipeId || entry.id),
        recipeTitle: entry.recipeTitle.slice(0, 140),
        rating: Math.min(5, Math.max(1, Number(entry.rating) || 3)),
        comment: (entry.comment || '').slice(0, 500),
        learnedNotes: (entry.learnedNotes || []).slice(0, 15),
        createdAt: entry.createdAt || new Date().toISOString(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function seedCloudWorkspace(uid: string, state: AppStateData) {
  await saveProfileToCloud(uid, state.profile);
  const batch = writeBatch(db);
  for (const item of state.inventory.slice(0, 25)) {
    batch.set(
      doc(db, 'users', uid, 'inventory', cleanId(item.id)),
      sanitizeForFirestore({
        ownerId: uid,
        name: item.name,
        category: item.category,
        area: item.area,
        quantity: item.quantity,
        unit: item.unit,
        confidence: item.confidence,
        uncertain: item.uncertain,
        expiryDate: item.expiryDate || '',
        notes: item.notes || '',
        updatedAt: new Date().toISOString(),
      })
    );
  }
  for (const rec of state.recipes.slice(0, 10)) {
    batch.set(
      doc(db, 'users', uid, 'recipes', cleanId(rec.id)),
      sanitizeForFirestore({
        ownerId: uid,
        title: rec.title,
        description: rec.description,
        cuisine: rec.cuisine,
        prepTime: rec.prepTime,
        cookTime: rec.cookTime,
        totalTime: rec.totalTime,
        difficulty: rec.difficulty,
        servings: rec.servings,
        imageUrl: rec.imageUrl || '',
        dietaryLabels: rec.dietaryLabels,
        equipment: rec.equipment,
        ingredients: rec.ingredients,
        steps: rec.steps,
        nutrition: rec.nutrition || { calories: 0, protein: 0, carbs: 0, fat: 0 },
        isFavorite: rec.isFavorite,
        timesCooked: rec.timesCooked || 0,
        createdAt: new Date().toISOString(),
      })
    );
  }
  for (const slot of state.mealPlan.slice(0, 12)) {
    batch.set(
      doc(db, 'users', uid, 'mealPlan', cleanId(slot.id)),
      sanitizeForFirestore({
        ownerId: uid,
        day: slot.day,
        mealType: slot.mealType,
        recipeId: cleanId(slot.recipeId),
        recipeTitle: slot.recipeTitle,
        servings: slot.servings,
        cooked: slot.cooked,
        updatedAt: new Date().toISOString(),
      })
    );
  }
  for (const s of state.shopping.slice(0, 20)) {
    batch.set(
      doc(db, 'users', uid, 'shopping', cleanId(s.id)),
      sanitizeForFirestore({
        ownerId: uid,
        name: s.name,
        category: s.category,
        quantity: s.quantity,
        unit: s.unit || '',
        checked: s.checked,
        source: s.source,
        note: s.note || '',
        createdAt: new Date().toISOString(),
      })
    );
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}
