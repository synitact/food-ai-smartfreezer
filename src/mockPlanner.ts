import { UserProfile, Meal, MealPlanSchema, CalculatedMacros, MealType } from "./types";
import {
  adaptMealForAllergies,
  calculateKcalFromMacros,
  checkConditionCompatibility,
  containsTermTr,
  getConditionRule,
  hasAllergenOrDislike,
  normalizeTr,
  toRealisticShoppingAmount,
} from "./nutritionUtils";

// Re-export realistic shopping helper under legacy name for convenience
export { toRealisticShoppingAmount as formatToRealisticAmount };

// DB of Turkish Healthy Meals (realistic COOKING amounts inside recipes;
// shopping conversion runs ONLY when exporting to the shopping list!)
export const MEAL_DATABASE: Omit<Meal, "id">[] = [
  // --- KAHVALTI ---
  {
    type: "Kahvaltı",
    name: "Yüksek Proteinli Yulaf Kasesi",
    ingredients: [
      { name: "Yulaf", amount: "80g" },
      { name: "Süt (veya Laktozsuz/Bitkisel)", amount: "200ml" },
      { name: "Whey Protein", amount: "1 ölçek" },
      { name: "Muz", amount: "Yarım" },
      { name: "Ceviz içi", amount: "15g" },
    ],
    calories: 535,
    macros: { protein: 40, carbs: 60, fat: 15 },
    instructions:
      "Yulafı sütle pişirin, kaseye alıp ılıyınca protein tozunu karıştırın. Üzerine muz dilimleri ve ceviz ekleyerek servis edin.",
  },
  {
    type: "Kahvaltı",
    name: "Zeytinyağlı Sporcu Omleti",
    ingredients: [
      { name: "Yumurta", amount: "3 adet" },
      { name: "Zeytinyağı", amount: "1 tatlı kaşığı" },
      { name: "Lor Peyniri", amount: "50g" },
      { name: "Tam Buğday Ekmeği", amount: "2 dilim" },
      { name: "Roka & Maydanoz", amount: "1 avuç" },
    ],
    calories: 454,
    macros: { protein: 32, carbs: 32, fat: 22 },
    instructions:
      "Yumurtaları lor peyniri ile çırpın. Tavada zeytinyağını ısıtıp karışımı pişirin. Tam buğday ekmeği ve yeşilliklerle sıcak servis yapın.",
  },
  {
    type: "Kahvaltı",
    name: "Fıstık Ezmeli Chia Puding",
    ingredients: [
      { name: "Chia Tohumu", amount: "3 yemek kaşığı" },
      { name: "Laktozsuz Süt", amount: "150ml" },
      { name: "Fıstık Ezmesi", amount: "1 yemek kaşığı" },
      { name: "Bal", amount: "1 tatlı kaşığı" },
      { name: "Yaban Mersini", amount: "30g" },
    ],
    calories: 407,
    macros: { protein: 14, carbs: 36, fat: 23 },
    instructions:
      "Chia tohumunu ve laktozsuz sütü karıştırıp buzdolabında 3 saat bekletin. Jelleşince bal, fıstık ezmesi ve yaban mersiniyle süsleyin.",
  },
  {
    type: "Kahvaltı",
    name: "Avokado ve Haşlanmış Yumurtalı Fit Ekmek",
    ingredients: [
      { name: "Haşlanmış Yumurta", amount: "2 adet" },
      { name: "Avokado", amount: "Yarım" },
      { name: "Limon Suyu", amount: "1 yemek kaşığı" },
      { name: "Tam Tahıllı Ekmek", amount: "2 dilim" },
      { name: "Çeri Domates", amount: "5 adet" },
    ],
    calories: 441,
    macros: { protein: 20, carbs: 34, fat: 25 },
    instructions:
      "Avokadoyu limon suyu ve çok az tuzla püre yapın. Ekmeğin üzerine sürün, dilimlenmiş haşlanmış yumurta ve domateslerle servis edin.",
  },
  {
    type: "Kahvaltı",
    name: "Doğal Muzlu Tarçınlı Yulaf Lapası",
    ingredients: [
      { name: "Yulaf Ezmesi", amount: "70g" },
      { name: "Laktozsuz Süt", amount: "250ml" },
      { name: "Muz", amount: "1 adet" },
      { name: "Tarçın", amount: "1 çay kaşığı" },
      { name: "Kuru Kayısı", amount: "2 adet" },
    ],
    calories: 439,
    macros: { protein: 17, carbs: 74, fat: 8 },
    instructions:
      "Yulafı sütle kısık ateşte kıvam alana dek pişirin. Üzerine dilimlenmiş muz, doğranmış kuru kayısı ve tarçın ekleyerek ılık tüketin.",
  },
  {
    type: "Kahvaltı",
    name: "Sebzeli Zeytinyağlı Mercimek Krep Tabağı",
    ingredients: [
      { name: "Kırmızı Mercimek", amount: "80g" },
      { name: "Zeytinyağı", amount: "1 tatlı kaşığı" },
      { name: "Salatalık", amount: "1 adet" },
      { name: "Çeri Domates", amount: "6 adet" },
      { name: "Maydanoz", amount: "1 avuç" },
    ],
    calories: 386,
    macros: { protein: 21, carbs: 53, fat: 10 },
    instructions:
      "Islatılmış kırmızı mercimeği suyla blenderdan geçirip az yağlı tavada ince krep gibi pişirin. Taze sebzelerle servis edin.",
  },

  // --- ÖĞLE YEMEĞİ ---
  {
    type: "Öğle Yemeği",
    name: "Izgara Tavuklu Kinoa Salatası",
    ingredients: [
      { name: "Tavuk Göğsü", amount: "180g" },
      { name: "Kinoa", amount: "100g" },
      { name: "Akdeniz Yeşillikleri", amount: "150g" },
      { name: "Zeytinyağı", amount: "1 yemek kaşığı" },
      { name: "Limon Suyu", amount: "Yarım limon" },
    ],
    calories: 510,
    macros: { protein: 45, carbs: 42, fat: 18 },
    instructions:
      "Tavuk göğsünü ızgarada veya az yağlı tavada pişirip dilimleyin. Haşlanmış kinoa ve bol yeşillikle harmanlayıp, zeytinyağı-limon sosu ekleyin.",
  },
  {
    type: "Öğle Yemeği",
    name: "Zeytinyağlı Havuçlu Yeşil Mercimek",
    ingredients: [
      { name: "Yeşil Mercimek", amount: "150g" },
      { name: "Havuç", amount: "1 adet" },
      { name: "Soğan", amount: "1 adet" },
      { name: "Kapya Biber", amount: "1 adet" },
      { name: "Zeytinyağı", amount: "1 yemek kaşığı" },
      { name: "Domates Salçası", amount: "1 tatlı kaşığı" },
    ],
    calories: 412,
    macros: { protein: 22, carbs: 54, fat: 12 },
    instructions:
      "Soğan, biber ve havucu zeytinyağında soteleyin. Salçayı ve haşlanmış mercimeği ekleyin. Sıcak su ilave edip 20 dakika kısık ateşte pişirin.",
  },
  {
    type: "Öğle Yemeği",
    name: "Fırında Baharatlı Hindi ve Yasmin Pirinç",
    ingredients: [
      { name: "Hindi Göğsü", amount: "180g" },
      { name: "Yasmin Pirinç", amount: "120g" },
      { name: "Kekik", amount: "1 çay kaşığı" },
      { name: "Brokoli", amount: "80g" },
      { name: "Zeytinyağı", amount: "1 tatlı kaşığı" },
    ],
    calories: 484,
    macros: { protein: 48, carbs: 55, fat: 8 },
    instructions:
      "Hindi göğsünü kekik ve zeytinyağı ile marine edip fırında pişirin. Yanında haşlanmış pirinç ve buharda pişmiş brokoli ile tüketin.",
  },
  {
    type: "Öğle Yemeği",
    name: "Ton Balıklı Pratik Akdeniz Salatası",
    ingredients: [
      { name: "Ton Balığı", amount: "140g" },
      { name: "Göbek Marul", amount: "100g" },
      { name: "Salatalık", amount: "1 adet" },
      { name: "Zeytinyağı", amount: "1 yemek kaşığı" },
      { name: "Mısır", amount: "2 yemek kaşığı" },
      { name: "Siyah Zeytin", amount: "5 adet" },
    ],
    calories: 460,
    macros: { protein: 34, carbs: 18, fat: 28 },
    instructions:
      "Derin bir kasede doğranmış yeşillikleri mısır ve zeytinle karıştırın. Süzülmüş ton balığını ekleyip zeytinyağı gezdirin.",
  },
  {
    type: "Öğle Yemeği",
    name: "Hafif Tavuklu Sebze Çorbası ve Pirinç",
    ingredients: [
      { name: "Tavuk Göğsü", amount: "150g" },
      { name: "Havuç", amount: "1 adet" },
      { name: "Kabak", amount: "100g" },
      { name: "Beyaz Pirinç", amount: "80g" },
      { name: "Zeytinyağı", amount: "1 tatlı kaşığı" },
    ],
    calories: 425,
    macros: { protein: 37, carbs: 49, fat: 9 },
    instructions:
      "Tavuk göğsünü suda haşlayıp didikleyin. Rendelenmiş havuç, küp kabak ve pirinci tavuk suyunda yumuşayana kadar pişirin. Zeytinyağı gezdirip sıcak servis edin.",
  },
  {
    type: "Öğle Yemeği",
    name: "Izgara Köfte ve Bulgur Pilavı Tabağı",
    ingredients: [
      { name: "Dana Kıyma (Az Yağlı)", amount: "150g" },
      { name: "Bulgur", amount: "100g" },
      { name: "Domates", amount: "1 adet" },
      { name: "Salatalık", amount: "1 adet" },
      { name: "Zeytinyağı", amount: "1 tatlı kaşığı" },
    ],
    calories: 503,
    macros: { protein: 35, carbs: 48, fat: 19 },
    instructions:
      "Kıymayı yoğurup ızgarada veya yağsız tavada iyi pişmiş şekilde hazırlayın. Haşlanmış bulgur pilavı ve taze söğüşle servis edin.",
  },

  // --- AKŞAM YEMEĞİ ---
  {
    type: "Akşam Yemeği",
    name: "Fırın Somon Izgara ve Sebze",
    ingredients: [
      { name: "Somon Fileto", amount: "180g" },
      { name: "Bebek Patates", amount: "100g" },
      { name: "Kabak", amount: "100g" },
      { name: "Zeytinyağı", amount: "1 tatlı kaşığı" },
      { name: "Limon", amount: "3 dilim" },
    ],
    calories: 606,
    macros: { protein: 38, carbs: 28, fat: 38 },
    instructions:
      "Somon ve dilimlenmiş patatesleri zeytinyağı sürerek fırın tepsisine dizin. Üzerine limon dilimleri yerleştirip 200 derecede 25 dakika pişirin.",
  },
  {
    type: "Akşam Yemeği",
    name: "Mantarlı Fırın Dana Bonfile ve Bulgur Pilavı",
    ingredients: [
      { name: "Dana Bonfile", amount: "160g" },
      { name: "Kültür Mantarı", amount: "100g" },
      { name: "Bulgur", amount: "120g" },
      { name: "Zeytinyağı", amount: "1 yemek kaşığı" },
      { name: "Kırmızı Soğan", amount: "Yarım" },
    ],
    calories: 549,
    macros: { protein: 42, carbs: 48, fat: 21 },
    instructions:
      "Bonfileyi döküm tavada iyi pişene kadar mühürleyin. Başka bir tavada soğan ve mantarı soteleyin. Yanına az yağlı bulgur pilavı ekleyerek servis yapın.",
  },
  {
    type: "Akşam Yemeği",
    name: "Soya Soslu Mantarlı Tofu ve Esmer Pirinç",
    ingredients: [
      { name: "Sert Tofu", amount: "150g" },
      { name: "Soya Sosu", amount: "2 yemek kaşığı" },
      { name: "Esmer Pirinç", amount: "120g" },
      { name: "Renkli Biberler", amount: "100g" },
      { name: "Susam", amount: "1 tatlı kaşığı" },
    ],
    calories: 471,
    macros: { protein: 22, carbs: 62, fat: 15 },
    instructions:
      "Tofuyu küp doğrayıp suyunu alın. Biberlerle birlikte tavada soya sosuyla soteleyin. Haşlanmış esmer pirinç üzerinde susamla servis edin.",
  },
  {
    type: "Akşam Yemeği",
    name: "Zeytinyağlı Çipura ve Izgara Sebzeler",
    ingredients: [
      { name: "Çipura Fileto", amount: "200g" },
      { name: "Kabak", amount: "100g" },
      { name: "Patlıcan", amount: "100g" },
      { name: "Zeytinyağı", amount: "1 tatlı kaşığı" },
      { name: "Roka", amount: "1 kase" },
    ],
    calories: 514,
    macros: { protein: 40, carbs: 12, fat: 34 },
    instructions:
      "Temizlenmiş balığı zeytinyağı ile marine edip kabak ve patlıcanla birlikte fırında pişirin. Yanında roka ile servis edin.",
  },
  {
    type: "Akşam Yemeği",
    name: "Haşlanmış Patatesli Yumuşak Tavuk Sote",
    ingredients: [
      { name: "Tavuk Göğsü", amount: "160g" },
      { name: "Patates", amount: "180g" },
      { name: "Kabak", amount: "120g" },
      { name: "Zeytinyağı", amount: "1 tatlı kaşığı" },
      { name: "Maydanoz", amount: "1 avuç" },
    ],
    calories: 453,
    macros: { protein: 38, carbs: 46, fat: 13 },
    instructions:
      "Tavukları, küp patatesleri ve kabağı az su ve zeytinyağıyla tencerede yumuşayıncaya kadar pişirin. Üzerine taze maydanoz ekleyip ılık servis edin.",
  },

  // --- ARA ÖĞÜN ---
  {
    type: "Ara Öğün",
    name: "Kırmızı Meyveli Protein Shake",
    ingredients: [
      { name: "Süzme Yoğurt", amount: "150g" },
      { name: "Çilek", amount: "60g" },
      { name: "Whey Protein Tozu", amount: "Yarım ölçek" },
      { name: "Yulaf Ezmesi", amount: "15g" },
    ],
    calories: 236,
    macros: { protein: 26, carbs: 24, fat: 4 },
    instructions:
      "Tüm malzemeleri blenderdan geçirin. İsteğe göre soğuk olarak ara öğünde tüketin.",
  },
  {
    type: "Ara Öğün",
    name: "Fıstık Ezmeli Elma ve Badem",
    ingredients: [
      { name: "Yeşil Elma", amount: "1 adet" },
      { name: "Fıstık Ezmesi", amount: "1 yemek kaşığı" },
      { name: "Çiğ Badem", amount: "10 adet" },
      { name: "Tarçın", amount: "1 çay kaşığı" },
    ],
    calories: 322,
    macros: { protein: 8, carbs: 32, fat: 18 },
    instructions:
      "Elmayı dilimleyin, üzerine tarçın serpin. Fıstık ezmesi sürüp çiğ bademle birlikte tüketin.",
  },
  {
    type: "Ara Öğün",
    name: "Kaju ve Kuru Kayısı Atıştırmalığı",
    ingredients: [
      { name: "Kuru Kayısı", amount: "3 adet" },
      { name: "Çiğ Kaju", amount: "20g" },
      { name: "Ihlamur", amount: "1 fincan" },
    ],
    calories: 194,
    macros: { protein: 4, carbs: 22, fat: 10 },
    instructions:
      "Kuru kayısı ve çiğ kajuyu sıcak ıhlamur eşliğinde dengeli bir ara öğün olarak tüketin.",
  },
  {
    type: "Ara Öğün",
    name: "Ekmek Üstü Lor ve Salatalık Tabağı",
    ingredients: [
      { name: "Lor Peyniri", amount: "60g" },
      { name: "Çörek Otu", amount: "1 çay kaşığı" },
      { name: "Salatalık", amount: "1 adet" },
      { name: "Tam Buğday Ekmeği", amount: "2 dilim" },
    ],
    calories: 199,
    macros: { protein: 14, carbs: 20, fat: 7 },
    instructions:
      "Lor peynirini çörek otu ile ezin. Ekmek dilimlerinin üzerine sürüp taze salatalıkla yiyin.",
  },
  {
    type: "Ara Öğün",
    name: "Tarçınlı Muz ve Laktozsuz Yoğurt Kasesi",
    ingredients: [
      { name: "Laktozsuz Yoğurt", amount: "150g" },
      { name: "Muz", amount: "Yarım" },
      { name: "Yulaf Ezmesi", amount: "20g" },
      { name: "Tarçın", amount: "1 çay kaşığı" },
    ],
    calories: 209,
    macros: { protein: 10, carbs: 31, fat: 5 },
    instructions:
      "Laktozsuz yoğurt içerisine dilimlenmiş muz, yulaf ezmesi ve tarçın ekleyip karıştırarak tüketin.",
  },
  {
    type: "Ara Öğün",
    name: "Haşlanmış Elma Kompostosu ve Yulaf",
    ingredients: [
      { name: "Elma", amount: "1 adet" },
      { name: "Yulaf Ezmesi", amount: "25g" },
      { name: "Tarçın", amount: "1 çay kaşığı" },
    ],
    calories: 197,
    macros: { protein: 4, carbs: 43, fat: 1 },
    instructions:
      "Elmayı kabuğunu soyup küçük doğrayın, az su ve tarçınla yumuşatın. Ilıkken yulaf ekleyerek mideyi yormayan bir ara öğün olarak tüketin.",
  },
];

/**
 * Calculates default metrics based on user height, weight, activity factor, gender, condition, and goal.
 */
export function calculateMetrics(profile: UserProfile): {
  calories: number;
  macros: CalculatedMacros;
} {
  let genderModifier = 5;
  if (profile.gender === "Kadın") {
    genderModifier = -161;
  } else if (profile.gender === "Diğer") {
    genderModifier = -80;
  }

  const baseBMR = 10 * profile.weight + 6.25 * profile.height - 5 * 25 + genderModifier;

  let activityFactor = 1.375;
  const lowerTraining = normalizeTr(profile.training || "");
  if (lowerTraining.includes("split") || lowerTraining.includes("bölgesel")) {
    activityFactor = 1.45;
  } else if (
    lowerTraining.includes("hiç") ||
    lowerTraining.includes("sedanter") ||
    lowerTraining.includes("hareketsiz")
  ) {
    activityFactor = 1.2;
  } else if (lowerTraining.includes("crossfit") || lowerTraining.includes("yoğun")) {
    activityFactor = 1.55;
  }

  if (profile.condition === "Sporcu") {
    activityFactor += 0.15;
  } else if (profile.condition === "Hasta") {
    activityFactor = 1.15;
  }

  const TDEE = baseBMR * activityFactor;
  let calories = Math.round(TDEE);

  const lowerGoal = normalizeTr(profile.goal || "");
  if (
    lowerGoal.includes("kilo kaybı") ||
    lowerGoal.includes("defisit") ||
    (lowerGoal.includes("yağ yakımı") && !lowerGoal.includes("eşzamanlı"))
  ) {
    calories = Math.round(TDEE - 500);
  } else if (
    lowerGoal.includes("bulking") ||
    lowerGoal.includes("kütle artışı") ||
    (lowerGoal.includes("kas kazanımı") && !lowerGoal.includes("eşzamanlı"))
  ) {
    calories = Math.round(TDEE + 400);
  } else {
    calories = Math.round(TDEE);
  }

  // Condition-specific energy adjustments
  if (profile.condition === "Hamile") {
    calories += 300;
  } else if (profile.condition === "Yeni Anne") {
    calories += 500;
  } else if (profile.condition === "Genç") {
    calories += 150;
  }

  // Prevent overly aggressive deficit during sensitive life stages
  const minSafe = profile.condition === "Hamile" ? 1800 : profile.condition === "Yeni Anne" ? 1900 : 1200;
  if (calories < minSafe) calories = minSafe;

  // Protein multiplier by condition
  let proteinFactor = 1.6;
  if (profile.condition === "Sporcu") proteinFactor = 2.0;
  else if (profile.condition === "Hamile" || profile.condition === "Yeni Anne") proteinFactor = 1.5;
  else if (profile.condition === "Hasta") proteinFactor = 1.4;
  else if (profile.condition === "Genç") proteinFactor = 1.6;

  let proteinG = Math.round(profile.weight * proteinFactor);
  if (proteinG < 70) proteinG = 70;

  // Fat: 28% of calories
  let fatG = Math.round((calories * 0.28) / 9);
  if (fatG < 40) fatG = 40;

  // Carbs: remainder
  const remainingCalories = calories - (proteinG * 4 + fatG * 9);
  let carbsG = Math.round(remainingCalories / 4);
  if (carbsG < 50) carbsG = 50;

  calories = calculateKcalFromMacros({ protein: proteinG, carbs: carbsG, fat: fatG });

  return {
    calories,
    macros: { protein: proteinG, carbs: carbsG, fat: fatG },
  };
}

function enrichAsMenu(meal: Meal, profile: UserProfile): Meal {
  if (profile.recommendationStyle !== "menu") return meal;

  const isLaktozFree = (profile.allergies || []).some((a) => normalizeTr(a).includes("laktoz"));
  const isSensitiveCondition =
    profile.condition === "Hamile" ||
    profile.condition === "Yeni Anne" ||
    profile.condition === "Hasta" ||
    profile.condition === "Genç";

  if (meal.type === "Kahvaltı") {
    meal.name = `${meal.name} Menüsü (Söğüş & Ihlamur)`;
    meal.ingredients.push(
      { name: "Roka & Salatalık Söğüş", amount: "100g" },
      { name: "Ihlamur", amount: "1 fincan" }
    );
  } else if (meal.type === "Öğle Yemeği") {
    meal.name = `${meal.name} Menüsü (Mercimek Çorbası & Cacık)`;
    meal.ingredients.push(
      { name: "Süzme Mercimek Çorbası", amount: "1 kase" },
      { name: isLaktozFree ? "Laktozsuz Cacık" : "Cacık", amount: "150ml" }
    );
  } else if (meal.type === "Akşam Yemeği") {
    meal.name = `${meal.name} Menüsü (Bostan Salatası & Maden Suyu)`;
    meal.ingredients.push(
      { name: "Mevsim Bostan Salatası", amount: "150g" },
      { name: "Doğal Maden Suyu", amount: "1 şişe" }
    );
  } else if (meal.type === "Ara Öğün") {
    if (isSensitiveCondition) {
      meal.name = `${meal.name} Menüsü (Ihlamur İle)`;
      meal.ingredients.push({ name: "Ihlamur", amount: "1 fincan" });
    } else {
      meal.name = `${meal.name} Menüsü (Yumuşak Kahve İle)`;
      meal.ingredients.push({ name: "Filtre Kahve", amount: "1 fincan" });
    }
  }
  return meal;
}

function scoreMealCandidate(meal: Omit<Meal, "id">, profile: UserProfile): number {
  const text = meal.name + " " + meal.ingredients.map((i) => i.name).join(" ");
  let score = 0;

  for (const fav of profile.favoriteIngredients || []) {
    if (fav.trim() && containsTermTr(text, fav)) score += 6;
  }

  const rule = getConditionRule(profile.condition);
  for (const pref of rule.preferTerms) {
    if (containsTermTr(text, pref)) score += 2;
  }

  // Slight randomness to keep refreshes varied
  score += Math.random() * 2;
  return score;
}

function scaleMealToTargetCalories(meal: Meal, targetCalories: number): Meal {
  const baseCal = Math.max(100, meal.calories);
  const ratio = Math.max(0.6, Math.min(1.65, targetCalories / baseCal));

  meal.macros = {
    protein: Math.max(1, Math.round(meal.macros.protein * ratio)),
    carbs: Math.max(1, Math.round(meal.macros.carbs * ratio)),
    fat: Math.max(1, Math.round(meal.macros.fat * ratio)),
  };
  // Enforce exact 4-4-9 consistency
  meal.calories = calculateKcalFromMacros(meal.macros);

  meal.ingredients = meal.ingredients.map((ing) => {
    const match = ing.amount.match(/^(\d+(?:[.,]\d+)?)\s*(g|gr|ml)$/i);
    if (!match) return ing;
    const val = parseFloat(match[1].replace(",", "."));
    const unit = match[2].toLocaleLowerCase("tr-TR") === "gr" ? "g" : match[2].toLocaleLowerCase("tr-TR");
    const rounded = unit === "ml" ? Math.round((val * ratio) / 10) * 10 : Math.round((val * ratio) / 5) * 5;
    return { name: ing.name, amount: `${Math.max(10, rounded)}${unit}` };
  });

  return meal;
}

function buildFilteredPool(profile: UserProfile, mealType?: MealType): {
  pool: Omit<Meal, "id">[];
  warnings: string[];
} {
  const warnings: string[] = [];
  const adapted = MEAL_DATABASE.filter((m) => (!mealType || m.type === mealType)).map((m) => {
    const { meal, adaptedNotes } = adaptMealForAllergies(m, profile.allergies);
    if (adaptedNotes.length > 0 && !meal.conditionNote) {
      meal.conditionNote = adaptedNotes[0];
    }
    return meal;
  });

  const fullySafe = adapted.filter((m) => {
    const allergyOk = hasAllergenOrDislike(m, profile.allergies, profile.dislikedFoods).safe;
    const condOk = checkConditionCompatibility(m, profile.condition).ok;
    return allergyOk && condOk;
  });

  if (fullySafe.length > 0) return { pool: fullySafe, warnings };

  // Secondary tier: keep allergy/dislike safe even if condition requires a gentle warning
  const allergySafeOnly = adapted.filter(
    (m) => hasAllergenOrDislike(m, profile.allergies, profile.dislikedFoods).safe
  );
  if (allergySafeOnly.length > 0) {
    warnings.push(
      `${mealType || "Genel"} havuzunda "${profile.condition || "Genel Sağlıklı"}" kuralına tam uyan alternatif az olduğu için alerji-güvenli en yakın tarif seçildi.`
    );
    return { pool: allergySafeOnly, warnings };
  }

  warnings.push(
    `${mealType || "Genel"} için tüm kısıtlarınızı karşılayan tarif bulunamadı; en yakın alternatif sunuldu. Lütfen malzemeleri kontrol edin.`
  );
  return { pool: adapted, warnings };
}

const SLOT_SHARES: Record<MealType, number> = {
  Kahvaltı: 0.25,
  "Öğle Yemeği": 0.30,
  "Akşam Yemeği": 0.32,
  "Ara Öğün": 0.13,
};

/**
 * Generates meal plans matching user preferences.
 * Keeps cooking measurements inside recipes (never converts them to shopping packages here).
 */
export function generateMealPlan(profile: UserProfile): MealPlanSchema {
  const { calories } = calculateMetrics(profile);
  const warnings: string[] = [];

  const types: MealType[] = ["Kahvaltı", "Öğle Yemeği", "Akşam Yemeği", "Ara Öğün"];
  const finalMeals: Meal[] = types.map((t) => {
    const { pool, warnings: poolWarnings } = buildFilteredPool(profile, t);
    warnings.push(...poolWarnings);

    const ranked = pool
      .map((m) => ({ meal: m, score: scoreMealCandidate(m, profile) }))
      .sort((a, b) => b.score - a.score);

    const chosen = JSON.parse(JSON.stringify(ranked[0].meal)) as Omit<Meal, "id">;
    const condCheck = checkConditionCompatibility(chosen, profile.condition);

    const mealObj: Meal = {
      ...chosen,
      id: `${t.slice(0, 2).toLocaleLowerCase("tr-TR")}-${Math.random().toString(36).slice(2, 7)}`,
      conditionNote: chosen.conditionNote || condCheck.notes[0],
    };

    const targetSlotCal = Math.round(calories * SLOT_SHARES[t]);
    scaleMealToTargetCalories(mealObj, targetSlotCal);
    enrichAsMenu(mealObj, profile);
    return mealObj;
  });

  const adjustedCal = finalMeals.reduce((acc, m) => acc + m.calories, 0);
  const adjustedMacros: CalculatedMacros = {
    protein: finalMeals.reduce((acc, m) => acc + m.macros.protein, 0),
    carbs: finalMeals.reduce((acc, m) => acc + m.macros.carbs, 0),
    fat: finalMeals.reduce((acc, m) => acc + m.macros.fat, 0),
  };

  return {
    calculatedDailyCalories: adjustedCal,
    calculatedMacros: adjustedMacros,
    meals: finalMeals,
    source: "fallback",
    aiGenerated: false,
    warnings: Array.from(new Set(warnings)),
  };
}

/**
 * Swap a single meal with a DIFFERENT safe alternative matching the target type
 * and scaled proportionally to the user's calculated daily calories.
 */
export function swapSingleMeal(
  profile: UserProfile,
  mealType: MealType,
  currentMealId: string,
  currentMealName?: string
): Meal {
  const { calories } = calculateMetrics(profile);
  const { pool } = buildFilteredPool(profile, mealType);

  const normalizedCurrentName = normalizeTr(currentMealName || "")
    .replace(/\s*menüsü.*$/i, "")
    .trim();

  const excludingCurrent = pool.filter((m) => {
    const candidateName = normalizeTr(m.name);
    if (normalizedCurrentName && candidateName === normalizedCurrentName) return false;
    return true;
  });

  const candidates = excludingCurrent.length > 0 ? excludingCurrent : pool;
  const ranked = candidates
    .map((m) => ({ meal: m, score: scoreMealCandidate(m, profile) }))
    .sort((a, b) => b.score - a.score);

  // Pick from top candidates (avoiding always returning index 0)
  const topSlice = ranked.slice(0, Math.min(3, ranked.length));
  const picked = topSlice[Math.floor(Math.random() * topSlice.length)].meal;
  const cloned = JSON.parse(JSON.stringify(picked)) as Omit<Meal, "id">;
  const condCheck = checkConditionCompatibility(cloned, profile.condition);

  const meal: Meal = {
    ...cloned,
    id: `${mealType.slice(0, 2).toLocaleLowerCase("tr-TR")}-${Math.random().toString(36).slice(2, 7)}-${currentMealId.slice(-2)}`,
    conditionNote: cloned.conditionNote || condCheck.notes[0],
  };

  const targetSlotCal = Math.round(calories * SLOT_SHARES[mealType]);
  scaleMealToTargetCalories(meal, targetSlotCal);
  enrichAsMenu(meal, profile);

  return meal;
}
