import express, { NextFunction, Request, Response } from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { generateMealPlan, MEAL_DATABASE } from "./src/mockPlanner";
import {
  adaptMealForAllergies,
  calculateKcalFromMacros,
  checkConditionCompatibility,
  getConditionRule,
  hasAllergenOrDislike,
  isIngredientInPantry,
  REQUIRED_MEAL_TYPES,
  validateAndNormalizeMealPlan,
} from "./src/nutritionUtils";
import {
  Meal,
  MealPlanSchema,
  MealType,
  PantryRecipeSuggestion,
  UserProfile,
  UserWorkspaceData,
} from "./src/types";
import {
  authenticateUser,
  changeUserPassword,
  getPublicUserById,
  getUserIdFromToken,
  getUserWorkspace,
  listPublicUsers,
  registerUser,
  revokeSession,
  saveUserWorkspace,
} from "./serverLocalDb";

dotenv.config();

const app = express();
const PORT = 3000;
const GEMINI_MODEL = "gemini-helium";

app.use(express.json({ limit: "2mb" }));

interface AuthenticatedRequest extends Request {
  authUserId?: string;
  authToken?: string;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token || null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  const userId = getUserIdFromToken(token);
  if (!token || !userId) {
    return res.status(401).json({ error: "Bu işlem için giriş yapmanız gerekiyor." });
  }
  req.authToken = token;
  req.authUserId = userId;
  next();
}

let aiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.trim() === "") {
    return null;
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

// ==========================================
// Local Database & Account Auth Endpoints
// ==========================================

app.get("/api/auth/users", async (_req, res) => {
  try {
    const users = await listPublicUsers();
    res.json({ users });
  } catch (err) {
    console.error("List users error:", err);
    res.status(500).json({ error: "Kayıtlı kullanıcı listesi alınamadı." });
  }
});

app.post("/api/auth/register", async (req, res) => {
  const { name, email, password } = req.body as {
    name?: string;
    email?: string;
    password?: string;
  };
  try {
    const result = await registerUser(name || "", email || "", password || "");
    res.status(201).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Kayıt oluşturulamadı.";
    res.status(400).json({ error: message });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  try {
    const result = await authenticateUser(email || "", password || "");
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Giriş yapılamadı.";
    res.status(401).json({ error: message });
  }
});

app.post("/api/auth/logout", requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.authToken) revokeSession(req.authToken);
  res.json({ ok: true });
});

app.get("/api/auth/me", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const user = await getPublicUserById(req.authUserId!);
    if (!user) return res.status(404).json({ error: "Kullanıcı bulunamadı." });
    res.json({ user });
  } catch (err) {
    console.error("Get me error:", err);
    res.status(500).json({ error: "Kullanıcı bilgisi alınamadı." });
  }
});

app.post("/api/auth/change-password", requireAuth, async (req: AuthenticatedRequest, res) => {
  const { currentPassword, newPassword } = req.body as {
    currentPassword?: string;
    newPassword?: string;
  };
  try {
    await changeUserPassword(req.authUserId!, currentPassword || "", newPassword || "");
    res.json({ ok: true, message: "Şifreniz başarıyla güncellendi." });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Şifre değiştirilemedi.";
    res.status(400).json({ error: message });
  }
});

app.get("/api/user/data", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const data = await getUserWorkspace(req.authUserId!);
    res.json({ data });
  } catch (err) {
    console.error("Load user workspace error:", err);
    res.status(500).json({ error: "Kullanıcı verileri yüklenemedi." });
  }
});

app.put("/api/user/data", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as Partial<UserWorkspaceData>;
    const saved = await saveUserWorkspace(req.authUserId!, body || {});
    res.json({ data: saved });
  } catch (err) {
    console.error("Save user workspace error:", err);
    res.status(400).json({ error: "Kullanıcı verileri kaydedilemedi." });
  }
});

// ==========================================
// Helper Logic & AI Endpoints
// ==========================================

function buildLocalPantryRecipes(
  pantry: string[],
  vibe: string,
  profile?: UserProfile
): { recipes: PantryRecipeSuggestion[]; warnings: string[] } {
  const warnings: string[] = [];
  const candidates = MEAL_DATABASE.map((raw) => {
    const adapted = profile?.allergies?.length
      ? adaptMealForAllergies(raw, profile.allergies).meal
      : raw;
    const total = adapted.ingredients.length;
    const owned = adapted.ingredients.filter((ing) =>
      isIngredientInPantry(ing.name, pantry)
    ).length;
    const percent = total > 0 ? Math.round((owned / total) * 100) : 0;
    const safety = hasAllergenOrDislike(
      adapted,
      profile?.allergies || [],
      profile?.dislikedFoods || []
    );
    const condCheck = checkConditionCompatibility(adapted, profile?.condition);

    return {
      ...adapted,
      matchPercent: percent,
      missingCount: Math.max(0, total - owned),
      _safe: safety.safe && condCheck.ok,
      _allergySafe: safety.safe,
      warnings: [...safety.issues, ...condCheck.warnings],
      conditionNote: condCheck.notes[0],
    };
  });

  let pool = candidates.filter((c) => c._safe);
  if (pool.length === 0) {
    pool = candidates.filter((c) => c._allergySafe);
    if (pool.length > 0) {
      warnings.push(
        "Dolap ve özel durum kurallarına tam uyan tarif sayısı az olduğu için alerji-güvenli en yakın tarifler listelendi."
      );
    } else {
      pool = candidates;
      warnings.push(
        "Tüm kısıtları aynı anda karşılayan tarif bulunamadı; malzeme uyarılarını kontrol ederek ilerleyin."
      );
    }
  }

  if (vibe === "protein") {
    const highProtein = pool.filter((m) => m.macros.protein >= 28);
    if (highProtein.length > 0) pool = highProtein;
    else
      warnings.push(
        "Yüksek protein filtresine uyan sınırlı tarif olduğu için en yakın seçenekler gösterildi."
      );
  } else if (vibe === "fit") {
    const lowCal = pool.filter((m) => m.calories <= 460);
    if (lowCal.length > 0) pool = lowCal;
    else
      warnings.push(
        "Düşük kalori filtresine uyan sınırlı tarif olduğu için en yakın seçenekler gösterildi."
      );
  }

  pool.sort(
    (a, b) => b.matchPercent - a.matchPercent || a.missingCount - b.missingCount
  );

  const recipes: PantryRecipeSuggestion[] = pool
    .slice(0, 4)
    .map(({ _safe, _allergySafe, ...rest }) => rest);
  return { recipes, warnings };
}

function buildFallbackReport(
  profile: UserProfile,
  targetCals: number,
  currentCals: number,
  completedCount: number,
  totalMeals: number,
  customCount: number
): string {
  const diff = currentCals - targetCals;
  const condRule = getConditionRule(profile.condition);
  const diffText =
    Math.abs(diff) <= 150
      ? "günlük enerji hedefinizle dengeli bir çizgide"
      : diff < -150
      ? `hedefinizin yaklaşık ${Math.abs(diff)} kcal altında`
      : `hedefinizin yaklaşık ${diff} kcal üzerinde`;

  const altNote =
    customCount > 0
      ? ` ${customCount} öğünde alternatif tercihlerinizi kaydederek gerçekçi bir takip yaptınız.`
      : "";

  return `${condRule.title} profiliniz için ${totalMeals} öğünden ${completedCount} tanesini tamamladınız ve ${currentCals}/${targetCals} kcal ile ${diffText} ilerlediniz.${altNote} ${condRule.summary} Yarın için su tüketimini ve öğün notlarınızı düzenli takip ederek uyumu koruyabilirsiniz.`;
}

function safeParseJson<T>(raw: string): T {
  const trimmed = raw.trim();
  const unwrapped = trimmed.startsWith("```")
    ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
    : trimmed;
  return JSON.parse(unwrapped) as T;
}

app.get("/api/ai/health", (_req, res) => {
  const client = getGeminiClient();
  res.json({
    status: "ok",
    aiEnabled: client !== null,
    provider: `Google Gemini (${GEMINI_MODEL})`,
  });
});

app.post("/api/ai/generate-meal-plan", requireAuth, async (req, res) => {
  const { profile } = req.body as { profile?: UserProfile };

  if (!profile) {
    return res.status(400).json({ error: "Profil bilgileri gereklidir." });
  }

  const fallbackPlan = generateMealPlan(profile);
  const condRule = getConditionRule(profile.condition);
  const client = getGeminiClient();

  if (!client) {
    return res.json({
      ...fallbackPlan,
      source: "fallback",
      aiGenerated: false,
      warnings: [
        ...(fallbackPlan.warnings || []),
        "GEMINI_API_KEY tanımlı olmadığı için yerel kural motoru kullanıldı.",
      ],
    });
  }

  try {
    const systemInstruction = `Sen Türk mutfağına hakim bir tarif ve beslenme planlama asistanısın. Tıbbi diyet reçetesi veya hastalık tedavisi vaat etmezsin; kullanıcının durumuna, alerjilerine ve tercihlerine uygun dengeli tarifler üretirsin. Tüm metinler doğal Türkçe olmalıdır. 4-4-9 makro kuralına (protein*4 + karbonhidrat*4 + yağ*9 ≈ kalori) sıkı sıkıya uy. Tarif malzemelerinde gerçek pişirme ölçüleri kullan (ör. 1 tatlı kaşığı zeytinyağı, 80g yulaf, 2 dilim ekmek); alışveriş paketine dönüştürme.`;

    const prompt = `Aşağıdaki profil için 1 günlük, tam 4 öğünlü ("Kahvaltı", "Öğle Yemeği", "Akşam Yemeği", "Ara Öğün") Türkçe yemek planı oluştur.

Profil:
- İsim: ${profile.name || "Üye"}
- Boy / Kilo: ${profile.height} cm / ${profile.weight} kg
- Cinsiyet: ${profile.gender || "Belirtilmedi"}
- Hedef: ${profile.goal}
- Aktivite/Rutin: ${profile.training || "Orta"}
- Özel Durum: ${condRule.title} (${condRule.calorieNote}, ${condRule.proteinFactorLabel})
- Özel Durum Kuralı: ${condRule.promptGuidance}
- Alerjiler (KESİNLİKLE YASAK): ${profile.allergies?.join(", ") || "Yok"}
- Sevmediği Besinler (KESİNLİKLE YASAK): ${profile.dislikedFoods?.join(", ") || "Yok"}
- Tercih Ettiği Besinler: ${profile.favoriteIngredients?.join(", ") || "Fark etmez"}
- Dolaptaki Mevcut Malzemeler (Uygun oldukça öncelik ver): ${profile.pantry?.join(", ") || "Belirtilmedi"}
- Sunum Stili: ${
      profile.recommendationStyle === "menu"
        ? "menu (çorba, salata veya uygun içecek gibi uyumlu eşlikçili set menüler oluştur)"
        : "single (tek ana tabak tarifleri)"
    }

Referans Hedefler (4-4-9 uyumlu):
- Günlük Kalori: ${fallbackPlan.calculatedDailyCalories} kcal
- Protein: ${fallbackPlan.calculatedMacros.protein}g
- Karbonhidrat: ${fallbackPlan.calculatedMacros.carbs}g
- Yağ: ${fallbackPlan.calculatedMacros.fat}g

Her öğün için benzersiz kısa id (örn. "kh-1"), type, name, ingredients (name, amount), calories, macros (protein, carbs, fat), instructions alanlarını doldur.`;

    const interaction = await client.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: systemInstruction,
      input: prompt,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            calculatedDailyCalories: { type: "integer" },
            calculatedMacros: {
              type: "object",
              properties: {
                protein: { type: "integer" },
                carbs: { type: "integer" },
                fat: { type: "integer" },
              },
              required: ["protein", "carbs", "fat"],
            },
            meals: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  type: { type: "string", enum: REQUIRED_MEAL_TYPES },
                  name: { type: "string" },
                  ingredients: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        name: { type: "string" },
                        amount: { type: "string" },
                      },
                      required: ["name", "amount"],
                    },
                  },
                  calories: { type: "integer" },
                  macros: {
                    type: "object",
                    properties: {
                      protein: { type: "integer" },
                      carbs: { type: "integer" },
                      fat: { type: "integer" },
                    },
                    required: ["protein", "carbs", "fat"],
                  },
                  instructions: { type: "string" },
                },
                required: [
                  "id",
                  "type",
                  "name",
                  "ingredients",
                  "calories",
                  "macros",
                  "instructions",
                ],
              },
            },
          },
          required: ["calculatedDailyCalories", "calculatedMacros", "meals"],
        },
      },
    });

    const outputText = interaction.output_text;
    if (!outputText) {
      throw new Error("Yapay zeka servisinden boş yanıt döndü.");
    }

    const parsed = safeParseJson<Partial<MealPlanSchema>>(outputText);
    const { plan, warnings } = validateAndNormalizeMealPlan(parsed, profile);

    if (plan.meals.length < 4) {
      return res.json({
        ...fallbackPlan,
        source: "fallback",
        aiGenerated: false,
        warnings: [
          ...warnings,
          ...(fallbackPlan.warnings || []),
          "Yapay zeka eksik öğün sayısı döndürdüğü için yerel plan kullanıldı.",
        ],
      });
    }

    return res.json({
      ...plan,
      source: "ai",
      aiGenerated: true,
      warnings,
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Bilinmeyen yapay zeka hatası";
    console.error("Gemini meal generator error:", errMsg);
    return res.json({
      ...fallbackPlan,
      source: "fallback",
      aiGenerated: false,
      error: errMsg,
      warnings: [
        ...(fallbackPlan.warnings || []),
        "Yapay zeka yanıt veremediği için yerel kural motoru devreye alındı.",
      ],
    });
  }
});

app.post("/api/ai/recipe-from-pantry", requireAuth, async (req, res) => {
  const { pantry, vibe, profile } = req.body as {
    pantry?: string[];
    vibe?: string;
    profile?: UserProfile;
  };

  if (!pantry || !Array.isArray(pantry) || pantry.length === 0) {
    return res.status(400).json({ error: "Dolap malzeme listesi gereklidir." });
  }

  const localResult = buildLocalPantryRecipes(pantry, vibe || "best", profile);
  const condRule = getConditionRule(profile?.condition);
  const client = getGeminiClient();

  if (!client) {
    return res.json({
      recipes: localResult.recipes,
      source: "fallback",
      aiGenerated: false,
      warnings: [
        ...localResult.warnings,
        "GEMINI_API_KEY tanımlı olmadığı için yerel tarif eşleştirici kullanıldı.",
      ],
    });
  }

  try {
    const vibeLabel =
      vibe === "protein"
        ? "Yüksek Protein (porsiyon başına yüksek proteinli)"
        : vibe === "fit"
        ? "Fit & Düşük Kalori (hafif ve düşük kalorili)"
        : "En İyi Eşleşme (dolaptakileri maksimum değerlendiren)";

    const systemInstruction = `Sen pratik Türk mutfağı tarif öneri asistanısın. Tıbbi vaat vermezsin. Kullanıcının dolap malzemeleriyle uyumlu, alerji ve özel durum kurallarına tam uygun, 4-4-9 makro hesabıyla tutarlı tarifler öner. Malzeme miktarlarını gerçek pişirme ölçüsüyle yaz (örn. 150g, 200ml, 1 yemek kaşığı, 2 adet).`;

    const prompt = `Dolabımdaki malzemeler: ${pantry.join(", ")}
Seçili Mod: ${vibeLabel}
Özel Durum: ${condRule.title} — ${condRule.promptGuidance}
Alerjiler (KESİNLİKLE YASAK): ${profile?.allergies?.join(", ") || "Yok"}
Sevmediğim Besinler (KESİNLİKLE YASAK): ${profile?.dislikedFoods?.join(", ") || "Yok"}

Tam 3 adet sağlıklı ve pratik Türk mutfağı tarifi öner. Her tarif için: type, name, ingredients (name, amount), calories, macros (protein, carbs, fat), instructions, matchPercent döndür.`;

    const interaction = await client.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: systemInstruction,
      input: prompt,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            recipes: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  type: { type: "string", enum: REQUIRED_MEAL_TYPES },
                  name: { type: "string" },
                  ingredients: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        name: { type: "string" },
                        amount: { type: "string" },
                      },
                      required: ["name", "amount"],
                    },
                  },
                  calories: { type: "integer" },
                  macros: {
                    type: "object",
                    properties: {
                      protein: { type: "integer" },
                      carbs: { type: "integer" },
                      fat: { type: "integer" },
                    },
                    required: ["protein", "carbs", "fat"],
                  },
                  instructions: { type: "string" },
                  matchPercent: { type: "integer" },
                },
                required: [
                  "type",
                  "name",
                  "ingredients",
                  "calories",
                  "macros",
                  "instructions",
                  "matchPercent",
                ],
              },
            },
          },
          required: ["recipes"],
        },
      },
    });

    const outputText = interaction.output_text;
    if (!outputText) {
      throw new Error("Yapay zeka boş tarif yanıtı döndürdü.");
    }

    const parsed = safeParseJson<{ recipes?: PantryRecipeSuggestion[] }>(outputText);
    const warnings: string[] = [];

    const normalizedRecipes: PantryRecipeSuggestion[] = (parsed.recipes || []).map(
      (r, idx) => {
        const protein = Math.max(0, Math.round(Number(r.macros?.protein) || 0));
        const carbs = Math.max(0, Math.round(Number(r.macros?.carbs) || 0));
        const fat = Math.max(0, Math.round(Number(r.macros?.fat) || 0));
        const formulaCal = calculateKcalFromMacros({ protein, carbs, fat });
        const reportedCal = Math.max(0, Math.round(Number(r.calories) || 0));
        let calories = reportedCal || formulaCal;
        if (
          formulaCal > 0 &&
          reportedCal > 0 &&
          Math.abs(reportedCal - formulaCal) / formulaCal > 0.12
        ) {
          warnings.push(
            `"${r.name}" tarifi 4-4-9 makro hesabına göre ${formulaCal} kcal olarak düzeltildi.`
          );
          calories = formulaCal;
        }

        const ingredients = (r.ingredients || []).map((ing) => ({
          name: String(ing.name || "").trim(),
          amount: String(ing.amount || "1 porsiyon").trim(),
        }));

        const owned = ingredients.filter((ing) =>
          isIngredientInPantry(ing.name, pantry)
        ).length;
        const matchPercent =
          ingredients.length > 0 ? Math.round((owned / ingredients.length) * 100) : 0;

        const safety = hasAllergenOrDislike(
          { name: r.name, ingredients },
          profile?.allergies || [],
          profile?.dislikedFoods || []
        );
        const condCheck = checkConditionCompatibility(
          { name: r.name, ingredients },
          profile?.condition
        );
        const itemWarnings = [...safety.issues, ...condCheck.warnings];
        if (itemWarnings.length > 0) {
          warnings.push(`"${r.name}": ${itemWarnings.join(", ")}`);
        }

        return {
          id: `pantry-ai-${idx + 1}-${Date.now()}`,
          type: (REQUIRED_MEAL_TYPES.includes(r.type as MealType)
            ? r.type
            : "Öğle Yemeği") as MealType,
          name: (r.name || "Tarif Önerisi").trim(),
          ingredients,
          calories,
          macros: { protein, carbs, fat },
          instructions: (r.instructions || "").trim(),
          matchPercent,
          missingCount: Math.max(0, ingredients.length - owned),
          warnings: itemWarnings,
          conditionNote: condCheck.notes[0],
        };
      }
    );

    if (normalizedRecipes.length === 0) {
      throw new Error("Yapay zeka geçerli tarif döndürmedi.");
    }

    return res.json({
      recipes: normalizedRecipes,
      source: "ai",
      aiGenerated: true,
      warnings,
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Bilinmeyen yapay zeka hatası";
    console.error("Gemini pantry recipe error:", errMsg);
    return res.json({
      recipes: localResult.recipes,
      source: "fallback",
      aiGenerated: false,
      error: errMsg,
      warnings: [
        ...localResult.warnings,
        "Yapay zeka tarif servisine ulaşılamadığı için yerel eşleştirici kullanıldı.",
      ],
    });
  }
});

app.post("/api/ai/generate-report", requireAuth, async (req, res) => {
  const {
    profile,
    targetCals,
    currentCals,
    currentMacros,
    mealPlan,
    completedMealIds,
    customEatenMeals,
    mealNotes,
  } = req.body as {
    profile?: UserProfile;
    targetCals?: number;
    currentCals?: number;
    currentMacros?: { protein: number; carbs: number; fat: number };
    mealPlan?: MealPlanSchema;
    completedMealIds?: string[];
    customEatenMeals?: Record<
      string,
      {
        name?: string;
        calories?: number;
        macros?: { protein: number; carbs: number; fat: number };
        confidence?: string;
      }
    >;
    mealNotes?: Record<string, string>;
  };

  if (!profile) {
    return res
      .status(400)
      .json({ error: "Rapor oluşturmak için profil bilgileri gereklidir." });
  }

  const safeTarget = Number(targetCals) || 2000;
  const safeCurrent = Number(currentCals) || 0;
  const totalMeals = mealPlan?.meals?.length || 4;
  const completedCount = Array.isArray(completedMealIds) ? completedMealIds.length : 0;
  const customCount = customEatenMeals ? Object.keys(customEatenMeals).length : 0;
  const fallbackText = buildFallbackReport(
    profile,
    safeTarget,
    safeCurrent,
    completedCount,
    totalMeals,
    customCount
  );

  const client = getGeminiClient();
  if (!client) {
    return res.json({
      evaluation: fallbackText,
      source: "fallback",
      aiGenerated: false,
      warnings: ["GEMINI_API_KEY tanımlı olmadığı için yerel özet raporu üretildi."],
    });
  }

  try {
    const condRule = getConditionRule(profile.condition);
    const systemInstruction = `Sen dengeli beslenme ve tarif planlama konusunda değerlendirme yapan bir asistansın. Tıbbi teşhis, tedavi veya kesin diyet vaadinde bulunma. Sade, maddesiz, 3-4 cümlelik akıcı ve yapıcı bir Türkçe paragraf yaz.`;

    const mealSummary = (mealPlan?.meals || []).map((m: Meal) => ({
      type: m.type,
      name: m.name,
      completed: (completedMealIds || []).includes(m.id),
      customNote: mealNotes?.[m.id] || "",
      alternative: customEatenMeals?.[m.id] || null,
    }));

    const prompt = `Kullanıcının gün sonu özetini değerlendir:
- Özel Durum: ${condRule.title} (${condRule.summary})
- Cinsiyet: ${profile.gender || "Belirtilmedi"}
- Hedef: ${profile.goal}
- Gerçekleşen Kalori / Hedef: ${safeCurrent} / ${safeTarget} kcal
- Gerçekleşen Makrolar: Protein ${currentMacros?.protein ?? 0}g, Karb ${currentMacros?.carbs ?? 0}g, Yağ ${currentMacros?.fat ?? 0}g
- Tamamlanan Öğün: ${completedCount} / ${totalMeals}
- Öğün Detayları ve Notlar: ${JSON.stringify(mealSummary)}

Net ve uygulanabilir bir sonraki gün önerisiyle bitir.`;

    const interaction = await client.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: systemInstruction,
      input: prompt,
      store: false,
    });

    const outputText = interaction.output_text;
    if (!outputText) {
      throw new Error("Boş rapor yanıtı döndü.");
    }

    return res.json({
      evaluation: outputText.trim(),
      source: "ai",
      aiGenerated: true,
      warnings: [],
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Bilinmeyen yapay zeka hatası";
    console.error("Gemini report error:", errMsg);
    return res.json({
      evaluation: fallbackText,
      source: "fallback",
      aiGenerated: false,
      error: errMsg,
      warnings: ["Yapay zeka raporu alınamadığı için yerel özet oluşturuldu."],
    });
  }
});

async function start() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`FitAI Full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error("Failed to bootstrap full-stack server:", err);
});
