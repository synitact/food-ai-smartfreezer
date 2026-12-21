export interface CalculatedMacros {
  protein: number;
  carbs: number;
  fat: number;
}

export interface Ingredient {
  name: string;
  amount: string;
}

export type MealType = "Kahvaltı" | "Öğle Yemeği" | "Akşam Yemeği" | "Ara Öğün";

export type PlanSource = "ai" | "fallback";

export interface Meal {
  id: string;
  type: MealType;
  name: string;
  ingredients: Ingredient[];
  calories: number;
  macros: CalculatedMacros;
  instructions: string;
  rating?: number;
  conditionNote?: string;
}

export interface MealPlanSchema {
  calculatedDailyCalories: number;
  calculatedMacros: CalculatedMacros;
  meals: Meal[];
  source?: PlanSource;
  aiGenerated?: boolean;
  warnings?: string[];
  error?: string;
}

export interface PantryRecipeSuggestion extends Omit<Meal, "id"> {
  id?: string;
  matchPercent: number;
  missingCount?: number;
  warnings?: string[];
}

export interface PantryRecipeResponse {
  recipes: PantryRecipeSuggestion[];
  source?: PlanSource;
  aiGenerated?: boolean;
  warnings?: string[];
  error?: string;
}

export interface DailyReportResponse {
  evaluation: string;
  source?: PlanSource;
  aiGenerated?: boolean;
  warnings?: string[];
  error?: string;
}

export interface ShoppingItem {
  id: string;
  name: string;
  amount: string;
  checked: boolean;
  category: string;
  sourceMeal?: string;
}

export interface ConditionRule {
  key: UserCondition;
  title: string;
  calorieNote: string;
  proteinFactorLabel: string;
  summary: string;
  avoidTerms: string[];
  cautionTerms: string[];
  preferTerms: string[];
  promptGuidance: string;
}

export type UserCondition =
  | "Genç"
  | "Yeni Anne"
  | "Hamile"
  | "Hasta"
  | "Genel Sağlıklı"
  | "Sporcu";

export interface AlternativeMatchResult {
  meal: Omit<Meal, "id"> | null;
  confidence: "exact" | "partial" | "none";
  score: number;
  reason?: string;
}

export interface WeightLog {
  id: string;
  date: string;
  weight: number;
}

export interface MealTimes {
  Kahvaltı: string;
  "Öğle Yemeği": string;
  "Ara Öğün": string;
  "Akşam Yemeği": string;
}

export interface UserProfile {
  name: string;
  height: number;
  weight: number;
  goal: string;
  training: string;
  allergies: string[];
  dislikedFoods: string[];
  favoriteIngredients: string[];
  pantry: string[];
  weightHistory?: WeightLog[];
  mealTimes?: MealTimes;
  gender?: "Kadın" | "Erkek" | "Diğer";
  condition?: UserCondition;
  recommendationStyle?: "single" | "menu";
}

export interface PantryMeta {
  frequency: "Düşük" | "Orta" | "Yüksek";
  stock: number;
}

export interface AlternativeEntry {
  text: string;
  confidence: "exact" | "partial" | "none";
  matchedName?: string;
  calories: number;
  macros: CalculatedMacros;
  reason?: string;
}

export interface DailyTrackingData {
  completedMealIds: string[];
  mealNotes: Record<string, string>;
  alternativeToggled: Record<string, boolean>;
  alternativeMeals: Record<string, AlternativeEntry>;
  weeklyStreak: number;
  lastStreakDay?: string;
  lastReport?: DailyReportResponse | null;
}

export interface UserWorkspaceData {
  profile: UserProfile | null;
  mealPlan: MealPlanSchema | null;
  pantryMeta: Record<string, PantryMeta>;
  shoppingItems: ShoppingItem[];
  tracking: DailyTrackingData;
  updatedAt?: string;
}

export interface PublicUserSummary {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  lastLoginAt?: string;
}

export type ActiveView =
  | "login"
  | "onboarding"
  | "dashboard"
  | "pantry"
  | "shopping"
  | "profile";
