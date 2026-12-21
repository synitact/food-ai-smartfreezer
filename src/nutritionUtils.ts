import {
  AlternativeMatchResult,
  CalculatedMacros,
  ConditionRule,
  Ingredient,
  Meal,
  MealPlanSchema,
  MealType,
  ShoppingItem,
  UserCondition,
  UserProfile,
} from "./types";

export const REQUIRED_MEAL_TYPES: MealType[] = [
  "Kahvaltı",
  "Öğle Yemeği",
  "Akşam Yemeği",
  "Ara Öğün",
];

/**
 * Turkish-aware lowercase normalization that handles I/ı/İ/i properly
 * and strips parenthetical hints like "(veya Laktozsuz)" when requested.
 */
export function normalizeTr(text: string, stripParens = false): string {
  let clean = (text || "").toLocaleLowerCase("tr-TR").trim();
  if (stripParens) {
    clean = clean.replace(/\([^)]*\)/g, " ");
  }
  return clean.replace(/\s+/g, " ").trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function tokenizeTr(text: string): string[] {
  const normalized = normalizeTr(text, true)
    .replace(/[,;&/|+().:"'!?-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return normalized ? normalized.split(" ") : [];
}

/**
 * Matches a term against text safely for Turkish strings:
 * - Respects word boundaries (so "tuz" does not match "tuzsuz")
 * - Handles common negation adjectives (e.g. "laktozsuz süt" doesn't trigger "süt" allergen or plain dairy ambiguity)
 */
export function containsTermTr(haystack: string, needle: string): boolean {
  const normHay = normalizeTr(haystack, true);
  const normNeedle = normalizeTr(needle, false);
  if (!normHay || !normNeedle) return false;

  // Reject bare "süt" matching "laktozsuz süt" only in caller-specific allergen logic;
  // here enforce strict word-boundary prefix matching so "tuz" != "tuzsuz" and "yağ" != "yağsız".
  const needleTokens = tokenizeTr(normNeedle);
  if (needleTokens.length === 0) return false;

  if (needleTokens.length === 1) {
    const t = needleTokens[0];
    // Allow Turkish inflectional endings (e.g. "sütü", "yumurtalı") except privative negation (-sız/-siz/-suz/-süz)
    const pattern = new RegExp(`(^|[^\\p{L}])${escapeRegex(t)}(?!(sız|siz|suz|süz))(\\p{L}*)($|[^\\p{L}])`, "iu");
    return pattern.test(normHay);
  }

  return normHay.includes(needleTokens.join(" "));
}

/**
 * Matches whether a recipe ingredient is currently available in the user's pantry.
 */
export function isIngredientInPantry(ingredientName: string, pantry: string[]): boolean {
  const cleanIng = normalizeTr(ingredientName, true);
  if (!cleanIng || !pantry || pantry.length === 0) return false;

  const ignoreTokens = new Set([
    "ve",
    "veya",
    "ile",
    "taze",
    "az",
    "doğal",
    "sade",
    "organik",
    "haşlanmış",
    "pişmiş",
    "süzülmüş",
    "buharda",
    "çiğ",
    "fileto",
    "dilim",
    "dilimi",
    "küp",
    "sıcak",
    "soğuk",
    "isteğe",
    "göre",
    "yağlı",
    "sodyumlu",
    "ev",
    "yapımı",
    "mevsim",
  ]);

  const ingTokens = tokenizeTr(cleanIng).filter((t) => t.length >= 3 && !ignoreTokens.has(t));

  return pantry.some((pRaw) => {
    const p = normalizeTr(pRaw, true);
    if (!p) return false;

    // Special guard: plain "süt" should match "laktozsuz süt" only if user wrote it explicitly,
    // while "laktozsuz süt" in pantry should not match unrelated "tuz".
    if (p === cleanIng) return true;
    if (p.length >= 3 && containsTermTr(cleanIng, p)) return true;
    if (cleanIng.length >= 3 && containsTermTr(p, cleanIng)) return true;

    const pTokens = tokenizeTr(p).filter((t) => t.length >= 3 && !ignoreTokens.has(t));
    if (pTokens.length === 0 || ingTokens.length === 0) return false;

    // Require meaningful core word overlap (avoid matching "süzme" alone across unrelated foods)
    const weakTokens = new Set(["süzme", "sos", "sosu", "ezme", "ezmesi", "toz", "tozu", "tuz"]);
    const strongPTokens = pTokens.filter((t) => !weakTokens.has(t));
    const strongIngTokens = ingTokens.filter((t) => !weakTokens.has(t));

    if (strongPTokens.length === 0 || strongIngTokens.length === 0) return false;

    return strongPTokens.every((pt) =>
      strongIngTokens.some((it) => it === pt || (pt.length >= 4 && it.startsWith(pt)) || (it.length >= 4 && pt.startsWith(it)))
    );
  });
}

// --- Allergy & Dislike Rules ---
const ALLERGEN_GROUPS: Record<string, { keywords: string[]; terms: string[]; label: string }> = {
  laktoz: {
    label: "Laktoz / Süt Ürünleri",
    keywords: ["laktoz", "süt", "süt ürünü", "dairy"],
    terms: ["süt", "yoğurt", "peynir", "lor", "ayran", "cacık", "kefir", "krema", "tereyağı", "whey"],
  },
  gluten: {
    label: "Gluten",
    keywords: ["gluten", "çölyak", "buğday"],
    terms: ["buğday", "ekmek", "bulgur", "makarna", "arpa", "çavdar", "un", "etimek", "kuskus", "irmik", "tarhana", "yufka", "lavaș", "lavaş", "börek", "soya sosu"],
  },
  fistik: {
    label: "Fıstık ve Kuruyemiş",
    keywords: ["fıstık", "yer fıstığı", "kuruyemiş", "badem", "ceviz", "kaju", "fındık", "nut"],
    terms: ["fıstık", "yer fıstığı", "fıstık ezmesi", "badem", "ceviz", "kaju", "fındık", "antep fıstığı"],
  },
  yumurta: {
    label: "Yumurta",
    keywords: ["yumurta", "egg"],
    terms: ["yumurta", "omlet", "menemen"],
  },
  balik: {
    label: "Balık ve Deniz Ürünleri",
    keywords: ["balık", "deniz ürünü", "deniz ürünleri", "somon", "ton", "fish", "seafood"],
    terms: ["balık", "somon", "çipura", "levrek", "ton balığı", "ton", "hamsi", "uskumru", "karides", "midye", "kalamar"],
  },
  soya: {
    label: "Soya",
    keywords: ["soya", "soy"],
    terms: ["soya", "tofu", "edamame", "soya sosu"],
  },
};

export function adaptIngredientForLactose(ing: Ingredient): Ingredient {
  const norm = normalizeTr(ing.name, false);
  if (norm.includes("laktozsuz") || norm.includes("bitkisel") || norm.includes("badem sütü") || norm.includes("yulaf sütü")) {
    return ing;
  }
  if (containsTermTr(norm, "süt")) {
    return { ...ing, name: "Laktozsuz Süt" };
  }
  if (containsTermTr(norm, "yoğurt")) {
    return { ...ing, name: "Laktozsuz Yoğurt" };
  }
  if (containsTermTr(norm, "cacık") || containsTermTr(norm, "cacığı")) {
    return { ...ing, name: "Laktozsuz Yoğurtlu Cacık" };
  }
  if (containsTermTr(norm, "ayran")) {
    return { ...ing, name: "Laktozsuz Ayran" };
  }
  if (containsTermTr(norm, "peynir") || containsTermTr(norm, "lor")) {
    return { ...ing, name: "Laktozsuz Süzme Peynir" };
  }
  if (containsTermTr(norm, "whey")) {
    return { ...ing, name: "Bitkisel Protein Tozu (Bezelye/Pirinç)" };
  }
  return ing;
}

export function adaptMealForAllergies(
  meal: Omit<Meal, "id">,
  allergies: string[]
): { meal: Omit<Meal, "id">; adaptedNotes: string[] } {
  const adapted: Omit<Meal, "id"> = {
    ...meal,
    macros: { ...meal.macros },
    ingredients: meal.ingredients.map((i) => ({ ...i })),
  };
  const notes: string[] = [];
  const normAllergies = (allergies || []).map((a) => normalizeTr(a, false)).filter(Boolean);

  if (normAllergies.some((a) => ALLERGEN_GROUPS.laktoz.keywords.some((k) => a.includes(k)))) {
    let changed = false;
    adapted.ingredients = adapted.ingredients.map((ing) => {
      const next = adaptIngredientForLactose(ing);
      if (next.name !== ing.name) changed = true;
      return next;
    });
    if (changed) {
      notes.push("Laktoz hassasiyetine göre süt ürünleri laktozsuz/bitkisel alternatifle değiştirildi.");
    }
  }

  return { meal: adapted, adaptedNotes: notes };
}

export function hasAllergenOrDislike(
  meal: { name: string; ingredients: Ingredient[]; instructions?: string },
  allergies: string[] = [],
  dislikedFoods: string[] = []
): { safe: boolean; issues: string[] } {
  const issues: string[] = [];
  const mealText = [meal.name, ...meal.ingredients.map((i) => i.name)].join(" | ");
  const normAllergies = allergies.map((a) => normalizeTr(a, false)).filter(Boolean);
  const normDislikes = dislikedFoods.map((d) => normalizeTr(d, false)).filter(Boolean);

  // Check dislikes
  for (const dislike of normDislikes) {
    if (containsTermTr(mealText, dislike)) {
      issues.push(`Sevilmeyen besin içeriyor: ${dislike}`);
    }
  }

  // Check known allergen groups
  const hasLaktozAllergy = normAllergies.some((a) => ALLERGEN_GROUPS.laktoz.keywords.some((k) => a.includes(k)));
  if (hasLaktozAllergy) {
    for (const ing of meal.ingredients) {
      const ingNorm = normalizeTr(ing.name, false);
      const isMarkedSafe =
        ingNorm.includes("laktozsuz") ||
        ingNorm.includes("bitkisel") ||
        ingNorm.includes("badem sütü") ||
        ingNorm.includes("yulaf sütü") ||
        ingNorm.includes("soya sütü");
      if (!isMarkedSafe) {
        const hit = ALLERGEN_GROUPS.laktoz.terms.find((t) => containsTermTr(ingNorm, t));
        if (hit) {
          issues.push(`Laktoz/süt ürünü riski: ${ing.name}`);
        }
      }
    }
  }

  for (const [groupKey, group] of Object.entries(ALLERGEN_GROUPS)) {
    if (groupKey === "laktoz") continue;
    const isActive = normAllergies.some((a) => group.keywords.some((k) => a.includes(k)));
    if (!isActive) continue;

    for (const ing of meal.ingredients) {
      const ingNorm = normalizeTr(ing.name, false);
      // Skip explicit gluten-free label for gluten
      if (groupKey === "gluten" && ingNorm.includes("glutensiz")) continue;
      // Skip specific nut-free label if any
      const hit = group.terms.find((t) => containsTermTr(ingNorm, t));
      if (hit) {
        issues.push(`${group.label} riski: ${ing.name}`);
      }
    }
  }

  // Check custom allergy entries not covered by built-in groups
  const allBuiltInKeywords = Object.values(ALLERGEN_GROUPS).flatMap((g) => g.keywords);
  for (const customAllergy of normAllergies) {
    const covered = allBuiltInKeywords.some((k) => customAllergy.includes(k) || k.includes(customAllergy));
    if (!covered && containsTermTr(mealText, customAllergy)) {
      issues.push(`Alerjen riski: ${customAllergy}`);
    }
  }

  return { safe: issues.length === 0, issues };
}

// --- Condition Nutrition Rules ---
export const CONDITION_RULES: Record<UserCondition, ConditionRule> = {
  "Genel Sağlıklı": {
    key: "Genel Sağlıklı",
    title: "Genel Sağlıklı Yetişkin",
    calorieNote: "Günlük hedefe göre dengeli enerji",
    proteinFactorLabel: "1.6 g/kg protein tabanı",
    summary: "Tam gıda, mevsim sebzeleri, yeterli lif ve dengeli makro dağılımına odaklanılır.",
    avoidTerms: [],
    cautionTerms: [],
    preferTerms: ["zeytinyağı", "mercimek", "sebze", "yulaf", "tam buğday", "balık"],
    promptGuidance: "Dengeli Türk mutfağı tam gıda tarifleri sun; rafine şekeri ve aşırı yağı sınırlı tut.",
  },
  Sporcu: {
    key: "Sporcu",
    title: "Sporcu / Aktif Performans",
    calorieNote: "Aktivite katsayısı +0.15",
    proteinFactorLabel: "2.0 g/kg protein hedefi",
    summary: "Kas onarımı için yüksek kaliteli protein ve antrenman enerjisi için kompleks karbonhidrat önceliklendirilir.",
    avoidTerms: [],
    cautionTerms: [],
    preferTerms: ["tavuk", "hindi", "yumurta", "somon", "dana", "kinoa", "pirinç", "bulgur", "yulaf"],
    promptGuidance: "Yüksek protein ve kompleks karbonhidrat dengesini koru; her ana öğünde belirgin protein kaynağı bulunsun.",
  },
  Hamile: {
    key: "Hamile",
    title: "Hamilelik Dönemi",
    calorieNote: "+300 kcal destek (ekstra enerji ihtiyacı)",
    proteinFactorLabel: "1.5 g/kg protein + demir/folat odağı",
    summary: "Yüksek cıvalı balıklar (konserve ton), çiğ/az pişmiş gıdalar ve fazla kafein dışarıda tutulur; iyi pişmiş, folat ve demir açısından zengin öğünler tercih edilir.",
    avoidTerms: ["ton balığı", "çiğ", "suşi", "sashimi", "filtre kahve", "espresso", "yeşil çay", "adaçayı"],
    cautionTerms: ["kahve", "kafein", "pulbiber", "sarımsak"],
    preferTerms: ["mercimek", "yumurta", "yoğurt", "somon", "ceviz", "avokado", "kuru kayısı", "badem", "brokoli"],
    promptGuidance: "HAMİLELİK GÜVENLİĞİ: Ton balığı, çiğ/az pişmiş et-yumurta, adaçayı ve yüksek kafein içeren yiyecek/içecekleri KESİNLİKLE önerme. Folat, demir, kalsiyum ve omega-3 destekli, iyi pişmiş tarifler ver.",
  },
  "Yeni Anne": {
    key: "Yeni Anne",
    title: "Yeni Anne / Emzirme Dönemi",
    calorieNote: "+500 kcal destek (laktasyon enerjisi)",
    proteinFactorLabel: "1.5 g/kg protein + sıvı ve kalsiyum odağı",
    summary: "Süt üretimini destekleyen su/sıvı ağırlıklı, kalsiyum, demir ve kompleks karbonhidratlı öğünler önerilir; aşırı kafein ve gaz yapıcı keskin baharatlardan kaçınılır.",
    avoidTerms: ["filtre kahve", "espresso", "adaçayı"],
    cautionTerms: ["kahve", "yeşil çay", "pulbiber", "ton balığı", "acı"],
    preferTerms: ["yulaf", "mercimek", "çorba", "kuru kayısı", "ceviz", "badem", "yoğurt", "süt", "yumurta", "ihlamur"],
    promptGuidance: "EMZİRME DÖNEMİ: Adaçayı ve yüksek kafeinli kahveyi KESİNLİKLE önerme. Yulaf, mercimek çorbası, su oranı yüksek sebzeler, kalsiyum ve demir kaynaklarına ağırlık ver.",
  },
  Hasta: {
    key: "Hasta",
    title: "Hasta / İyileşme (Nekahat) Dönemi",
    calorieNote: "Dinlenme katsayısı (1.15) ile nazik denge",
    proteinFactorLabel: "1.4 g/kg kolay sindirilebilir protein",
    summary: "Mideyi yormayan, az baharatlı, sıcak ve kolay sindirilebilir (çorba, haşlama, buharda sebze, yumuşak protein) tarifler önceliklendirilir.",
    avoidTerms: ["pulbiber", "acı", "soya sosu", "filtre kahve", "espresso", "kızartma"],
    cautionTerms: ["sarımsak", "kırmızı soğan", "patlıcan", "kereviz"],
    preferTerms: ["çorba", "haşlanmış", "tavuk", "pirinç", "patates", "kabak", "yoğurt", "ihlamur", "yumurta", "muz", "elma"],
    promptGuidance: "İYİLEŞME DÖNEMİ: Ağır baharatlı, acı, kızartma, aşırı tuzlu (soya sosu) veya kafeinli yiyecekleri KESİNLİKLE önerme. Hafif, sıcak, sindirimi kolay ve bağışıklığı destekleyen tarifler sun.",
  },
  "Genç": {
    key: "Genç",
    title: "Genç / Gelişim Çağı",
    calorieNote: "+150 kcal gelişim desteği",
    proteinFactorLabel: "1.6 g/kg doğal gıda kaynaklı protein",
    summary: "Protein tozu/takviye yerine doğal gıdalar (yumurta, süt ürünleri, et, bakliyat, kuruyemiş) ile kalsiyum ve enerji dengesi sağlanır.",
    avoidTerms: ["whey", "protein tozu", "filtre kahve", "espresso"],
    cautionTerms: ["yeşil çay", "kafein"],
    preferTerms: ["yumurta", "süt", "yoğurt", "yulaf", "tavuk", "köfte", "mercimek", "bulgur", "badem", "ceviz", "muz"],
    promptGuidance: "GENÇ / GELİŞİM ÇAĞI: Whey/protein tozu gibi takviye ürünlerini ve koyu kahveyi KESİNLİKLE önerme. Tamamen doğal gıdalardan kalsiyum, demir, kaliteli protein ve sağlıklı enerji sağlayan doyurucu tarifler ver.",
  },
};

export function getConditionRule(condition?: UserCondition): ConditionRule {
  return CONDITION_RULES[condition || "Genel Sağlıklı"] || CONDITION_RULES["Genel Sağlıklı"];
}

export function checkConditionCompatibility(
  meal: { name: string; ingredients: Ingredient[]; instructions?: string },
  condition?: UserCondition
): { ok: boolean; warnings: string[]; notes: string[] } {
  const rule = getConditionRule(condition);
  const mealText = [meal.name, ...meal.ingredients.map((i) => i.name)].join(" | ");
  const warnings: string[] = [];
  const notes: string[] = [];

  for (const term of rule.avoidTerms) {
    if (containsTermTr(mealText, term)) {
      warnings.push(`${rule.title} için uygun olmayan içerik: ${term}`);
    }
  }

  for (const term of rule.cautionTerms) {
    if (containsTermTr(mealText, term)) {
      notes.push(`${rule.title} için dikkat: "${term}" ölçülü kullanılmalıdır.`);
    }
  }

  return { ok: warnings.length === 0, warnings, notes };
}

// --- 4-4-9 Macro Math Validation ---
export function calculateKcalFromMacros(macros: CalculatedMacros): number {
  return Math.round(Math.max(0, macros.protein) * 4 + Math.max(0, macros.carbs) * 4 + Math.max(0, macros.fat) * 9);
}

/**
 * Validates and normalizes a meal plan's 4-4-9 calorie consistency and meal type coverage.
 */
export function validateAndNormalizeMealPlan(
  rawPlan: Partial<MealPlanSchema>,
  profile?: UserProfile
): { plan: MealPlanSchema; warnings: string[] } {
  const warnings: string[] = [];
  const rawMeals = Array.isArray(rawPlan.meals) ? rawPlan.meals : [];

  const normalizedMeals: Meal[] = rawMeals.map((m, idx) => {
    const safeType = REQUIRED_MEAL_TYPES.includes(m.type as MealType)
      ? (m.type as MealType)
      : REQUIRED_MEAL_TYPES[Math.min(idx, REQUIRED_MEAL_TYPES.length - 1)];

    const protein = Math.max(0, Math.round(Number(m.macros?.protein) || 0));
    const carbs = Math.max(0, Math.round(Number(m.macros?.carbs) || 0));
    const fat = Math.max(0, Math.round(Number(m.macros?.fat) || 0));
    const formulaCal = calculateKcalFromMacros({ protein, carbs, fat });
    const reportedCal = Math.max(0, Math.round(Number(m.calories) || 0));

    let finalCalories = reportedCal || formulaCal;
    if (formulaCal > 0 && reportedCal > 0) {
      const diffRatio = Math.abs(reportedCal - formulaCal) / formulaCal;
      if (diffRatio > 0.12) {
        warnings.push(
          `"${m.name}" öğününün kalorisi (${reportedCal} kcal) 4-4-9 makro hesabıyla (${formulaCal} kcal) uyuşmadığı için düzeltildi.`
        );
        finalCalories = formulaCal;
      }
    } else if (formulaCal > 0) {
      finalCalories = formulaCal;
    }

    const mealObj: Meal = {
      id: m.id ? String(m.id) : `meal-${idx + 1}-${Math.random().toString(36).slice(2, 6)}`,
      type: safeType,
      name: (m.name || `${safeType} Önerisi`).trim(),
      ingredients: Array.isArray(m.ingredients)
        ? m.ingredients
            .filter((ing) => ing && ing.name)
            .map((ing) => ({
              name: String(ing.name).trim(),
              amount: String(ing.amount || "1 porsiyon").trim(),
            }))
        : [],
      calories: finalCalories,
      macros: { protein, carbs, fat },
      instructions: (m.instructions || "Malzemeleri hazırlayıp dengeli şekilde pişirin.").trim(),
      conditionNote: m.conditionNote,
    };

    if (profile) {
      const safety = hasAllergenOrDislike(mealObj, profile.allergies, profile.dislikedFoods);
      if (!safety.safe) {
        warnings.push(`"${mealObj.name}": ${safety.issues.join(", ")}`);
      }
      const condCheck = checkConditionCompatibility(mealObj, profile.condition);
      if (!condCheck.ok) {
        warnings.push(`"${mealObj.name}": ${condCheck.warnings.join(", ")}`);
      }
      if (condCheck.notes.length > 0 && !mealObj.conditionNote) {
        mealObj.conditionNote = condCheck.notes[0];
      }
    }

    return mealObj;
  });

  const presentTypes = new Set(normalizedMeals.map((m) => m.type));
  const missingTypes = REQUIRED_MEAL_TYPES.filter((t) => !presentTypes.has(t));
  if (missingTypes.length > 0) {
    warnings.push(`Eksik öğün tipi tespit edildi: ${missingTypes.join(", ")}.`);
  }

  const totalMacros: CalculatedMacros = {
    protein: normalizedMeals.reduce((acc, m) => acc + m.macros.protein, 0),
    carbs: normalizedMeals.reduce((acc, m) => acc + m.macros.carbs, 0),
    fat: normalizedMeals.reduce((acc, m) => acc + m.macros.fat, 0),
  };
  const totalCalories = normalizedMeals.reduce((acc, m) => acc + m.calories, 0);

  return {
    plan: {
      calculatedDailyCalories: totalCalories,
      calculatedMacros: totalMacros,
      meals: normalizedMeals,
    },
    warnings,
  };
}

// --- Realistic Shopping Unit Conversion & Smart Merging ---
export function inferShoppingCategory(name: string): string {
  const n = normalizeTr(name, true);
  if (
    /tavuk|hindi|dana|köfte|et|balık|somon|çipura|levrek|ton|tofu|yumurta/.test(n)
  ) {
    return "Protein";
  }
  if (/süt|yoğurt|peynir|lor|ayran|cacık|kefir/.test(n)) {
    return "Süt Ürünleri";
  }
  if (/yulaf|pirinç|bulgur|kinoa|ekmek|etimek|mercimek|makarna|chia/.test(n)) {
    return "Tahıl & Bakliyat";
  }
  if (
    /yağ|ezme|bal|salça|sos|baharat|tuz|kekik|kimyon|tarçın|pulbiber|çörek|susam|limon suyu|whey|protein tozu/.test(
      n
    )
  ) {
    return "Kiler & Sos";
  }
  if (/çay|kahve|ihlamur|adaçayı|maden suyu|soda/.test(n)) {
    return "İçecek";
  }
  return "Sebze & Meyve";
}

/**
 * Converts a recipe cooking measurement into a realistic grocery shopping unit.
 * Rules: min 100g, min 200ml, min 1 adet, packaged goods for scoops/spoons/slices.
 * Called ONLY when adding items to the shopping list — never overwrites recipe instructions.
 */
export function toRealisticShoppingAmount(itemName: string, amountStr: string): string {
  const normItem = normalizeTr(itemName, true);
  const normAmount = normalizeTr(amountStr, false);

  if (!normAmount || normAmount.includes("isteğe göre")) {
    return "1 paket";
  }

  // Packaged pantry items where small spoons/scoops are used in cooking
  if (
    normAmount.includes("ölçek") ||
    normAmount.includes("kaşık") ||
    normAmount.includes("çay") ||
    normAmount.includes("tatlı") ||
    normAmount.includes("yemek") ||
    normAmount.includes("tutam")
  ) {
    if (normItem.includes("protein") || normItem.includes("whey") || normItem.includes("tozu")) {
      return "1 paket";
    }
    if (normItem.includes("yağ") || normItem.includes("zeytinyağı")) {
      return "500ml";
    }
    if (normItem.includes("ezme") || normItem.includes("bal") || normItem.includes("salça")) {
      return "1 kavanoz (300g)";
    }
    if (normItem.includes("chia") || normItem.includes("mısır") || normItem.includes("susam") || normItem.includes("çörek")) {
      return "1 paket";
    }
    if (normItem.includes("sos")) {
      return "1 şişe (250ml)";
    }
    if (normItem.includes("baharat") || normItem.includes("kekik") || normItem.includes("kimyon") || normItem.includes("tarçın") || normItem.includes("pulbiber") || normItem.includes("tuz")) {
      return "1 paket";
    }
    return "1 paket";
  }

  // Slices
  if (normAmount.includes("dilim")) {
    if (normItem.includes("ekmek") || normItem.includes("etimek")) return "1 paket";
    if (normItem.includes("peynir")) return "1 paket (200g)";
    if (normItem.includes("limon")) return "1 adet";
    return "1 adet";
  }

  // Cups / bowls / glasses / bunches / stalks
  if (normAmount.includes("su bardağı")) {
    if (normItem.includes("mercimek") || normItem.includes("pirinç") || normItem.includes("bulgur") || normItem.includes("yulaf") || normItem.includes("kinoa")) {
      return "500g";
    }
    return "200ml";
  }
  if (normAmount.includes("fincan")) {
    return "1 paket";
  }
  if (normAmount.includes("kase")) {
    if (normItem.includes("roka") || normItem.includes("salata") || normItem.includes("yeşillik") || normItem.includes("marul")) {
      return "1 demet";
    }
    return "250ml";
  }
  if (normAmount.includes("avuç") || normAmount.includes("demet")) {
    return "1 demet";
  }
  if (normAmount.includes("sap")) {
    return "1 demet";
  }
  if (normAmount.includes("baş")) {
    return "1 adet";
  }
  if (normAmount.includes("yarım") || normAmount.includes("buçuk")) {
    return "1 adet";
  }

  // Extract leading numeric value and unit (supports "150 ml", "55 gr", "2,5 adet", "120g (pişmiş)")
  const numMatch = normAmount.match(/^([\d]+(?:[.,]\d+)?)\s*(kg|g|gr|l|lt|ml|adet|paket|kavanoz|şişe|demet)?\b/i);
  if (numMatch) {
    const rawVal = parseFloat(numMatch[1].replace(",", "."));
    const unit = (numMatch[2] || "").toLocaleLowerCase("tr-TR");

    if (unit === "kg") {
      const grams = Math.round(rawVal * 1000);
      return grams >= 1000 ? `${Math.round(grams / 100) / 10}kg` : `${Math.max(100, grams)}g`;
    }
    if (unit === "g" || unit === "gr") {
      if (rawVal <= 100) return "100g";
      const rounded = Math.ceil(rawVal / 50) * 50;
      return `${Math.max(100, rounded)}g`;
    }
    if (unit === "l" || unit === "lt") {
      const ml = Math.round(rawVal * 1000);
      return ml >= 1000 ? `${Math.round(ml / 100) / 10}L` : `${Math.max(200, ml)}ml`;
    }
    if (unit === "ml") {
      if (rawVal <= 200) return "200ml";
      const rounded = Math.ceil(rawVal / 100) * 100;
      return `${Math.max(200, rounded)}ml`;
    }
    if (unit === "adet" || unit === "") {
      return `${Math.max(1, Math.ceil(rawVal))} adet`;
    }
    if (unit === "paket" || unit === "kavanoz" || unit === "şişe" || unit === "demet") {
      return `${Math.max(1, Math.ceil(rawVal))} ${unit}`;
    }
  }

  return "1 adet";
}

function parseQuantity(amountStr: string): { value: number; unit: string; suffix?: string } | null {
  const norm = normalizeTr(amountStr, false);
  const jarMatch = norm.match(/^(\d+(?:[.,]\d+)?)\s*(kavanoz|paket|şişe)\s*(\([^)]*\))?$/i);
  if (jarMatch) {
    return {
      value: parseFloat(jarMatch[1].replace(",", ".")),
      unit: jarMatch[2].toLocaleLowerCase("tr-TR"),
      suffix: jarMatch[3] || "",
    };
  }
  const match = norm.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|gr|l|lt|ml|adet|demet)$/i);
  if (!match) return null;

  let value = parseFloat(match[1].replace(",", "."));
  let unit = match[2].toLocaleLowerCase("tr-TR");

  if (unit === "kg") {
    value *= 1000;
    unit = "g";
  } else if (unit === "gr") {
    unit = "g";
  } else if (unit === "l" || unit === "lt") {
    value *= 1000;
    unit = "ml";
  }

  return { value, unit };
}

/**
 * Merges two realistic shopping quantities cleanly (e.g. 100g + 150g = 250g, 1 adet + 2 adet = 3 adet).
 */
export function mergeShoppingAmounts(a1: string, a2: string): string {
  const p1 = parseQuantity(a1);
  const p2 = parseQuantity(a2);

  if (!p1 || !p2) {
    if (normalizeTr(a1) === normalizeTr(a2)) return a1;
    return `${a1} + ${a2}`;
  }

  if (p1.unit === p2.unit) {
    const sum = p1.value + p2.value;
    if (p1.unit === "g") {
      if (sum >= 1000 && sum % 100 === 0) return `${sum / 1000}kg`;
      return `${Math.round(sum)}g`;
    }
    if (p1.unit === "ml") {
      if (sum >= 1000 && sum % 100 === 0) return `${sum / 1000}L`;
      return `${Math.round(sum)}ml`;
    }
    const suffix = p1.suffix || p2.suffix || "";
    return `${Math.round(sum)} ${p1.unit}${suffix ? " " + suffix : ""}`;
  }

  // Keep packaged/jar count if mixed with small cooking leftover
  if (p1.unit === "paket" || p1.unit === "kavanoz" || p1.unit === "şişe") return a1;
  if (p2.unit === "paket" || p2.unit === "kavanoz" || p2.unit === "şişe") return a2;

  return `${a1} + ${a2}`;
}

/**
 * Normalizes an ingredient display name for deduplication inside shopping lists.
 */
export function normalizeShoppingKey(name: string): string {
  return normalizeTr(name, true)
    .replace(/^(taze|az yağlı|haşlanmış|pişmiş|süzülmüş|çiğ|kültür)\s+/g, "")
    .trim();
}

export function buildMergedShoppingItems(
  existingItems: ShoppingItem[],
  meals: { name: string; ingredients: Ingredient[] }[],
  pantry: string[]
): {
  items: ShoppingItem[];
  addedCount: number;
  mergedCount: number;
  skippedOwnedCount: number;
} {
  const result = existingItems.map((item) => ({ ...item }));
  let addedCount = 0;
  let mergedCount = 0;
  let skippedOwnedCount = 0;

  for (const meal of meals) {
    for (const ing of meal.ingredients) {
      if (isIngredientInPantry(ing.name, pantry)) {
        skippedOwnedCount++;
        continue;
      }

      const key = normalizeShoppingKey(ing.name);
      const realisticAmt = toRealisticShoppingAmount(ing.name, ing.amount);
      const cleanName = ing.name.replace(/\s*\([^)]*\)/g, "").trim() || ing.name;

      const existingIdx = result.findIndex(
        (item) => normalizeShoppingKey(item.name) === key
      );

      if (existingIdx >= 0) {
        result[existingIdx] = {
          ...result[existingIdx],
          amount: mergeShoppingAmounts(result[existingIdx].amount, realisticAmt),
          checked: false,
          sourceMeal: result[existingIdx].sourceMeal
            ? result[existingIdx].sourceMeal!.includes(meal.name)
              ? result[existingIdx].sourceMeal
              : `${result[existingIdx].sourceMeal}, ${meal.name}`
            : meal.name,
        };
        mergedCount++;
      } else {
        result.push({
          id: `shop-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: cleanName,
          amount: realisticAmt,
          checked: false,
          category: inferShoppingCategory(cleanName),
          sourceMeal: meal.name,
        });
        addedCount++;
      }
    }
  }

  return { items: result, addedCount, mergedCount, skippedOwnedCount };
}

// --- Confidence-Based Alternative Meal Matcher ---
export function matchAlternativeMeal(
  userText: string,
  mealType: MealType,
  database: Omit<Meal, "id">[]
): AlternativeMatchResult {
  const cleaned = normalizeTr(userText, false);
  if (!cleaned || cleaned.length < 3) {
    return {
      meal: null,
      confidence: "none",
      score: 0,
      reason: "En az 3 karakterlik bir yemek adı girin.",
    };
  }

  const stopWords = new Set(["ve", "ile", "bir", "az", "bol", "taze", "yedim", "tükettim", "içtim", "porsiyon", "tabak", "kase", "adet"]);
  const userTokens = tokenizeTr(cleaned).filter((t) => t.length >= 3 && !stopWords.has(t));

  if (userTokens.length === 0) {
    return {
      meal: null,
      confidence: "none",
      score: 0,
      reason: "Anlamlı yemek veya malzeme adı tespit edilemedi.",
    };
  }

  let bestMeal: Omit<Meal, "id"> | null = null;
  let bestScore = 0;
  let exactHit = false;

  for (const meal of database) {
    const mealName = normalizeTr(meal.name, true);
    const mealIngs = meal.ingredients.map((i) => normalizeTr(i.name, true)).join(" ");
    let score = 0;

    if (mealName === cleaned || mealName.includes(cleaned) || (cleaned.length >= 5 && cleaned.includes(mealName))) {
      score += 20;
      exactHit = true;
    }

    let nameHits = 0;
    let ingHits = 0;

    for (const token of userTokens) {
      if (containsTermTr(mealName, token)) {
        score += 6;
        nameHits++;
      } else if (containsTermTr(mealIngs, token)) {
        score += 3;
        ingHits++;
      }
    }

    // Only apply meal-type bonus if there is already a real content match
    if (score > 0 && meal.type === mealType) {
      score += 1;
    }

    if (score > bestScore && (nameHits > 0 || ingHits >= 1 || exactHit)) {
      bestScore = score;
      bestMeal = meal;
    }
  }

  if (!bestMeal || bestScore < 4) {
    return {
      meal: null,
      confidence: "none",
      score: bestScore,
      reason: "Veritabanında yeterli eşleşme bulunamadı; hatalı kalori eklenmedi.",
    };
  }

  if (exactHit || bestScore >= 12) {
    return {
      meal: bestMeal,
      confidence: "exact",
      score: bestScore,
      reason: "İsim veya ana içerik doğrudan eşleşti.",
    };
  }

  return {
    meal: bestMeal,
    confidence: "partial",
    score: bestScore,
    reason: "En yakın benzer tarif baz alınarak tahmini hesaplandı.",
  };
}
