import React, { useEffect, useMemo, useState } from "react";
import {
  DailyReportResponse,
  DailyTrackingData,
  Meal,
  MealPlanSchema,
  MealType,
  ShoppingItem,
  UserProfile,
} from "../types";
import { MEAL_DATABASE, swapSingleMeal } from "../mockPlanner";
import {
  buildMergedShoppingItems,
  getConditionRule,
  isIngredientInPantry,
  matchAlternativeMeal,
} from "../nutritionUtils";
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Printer,
  RefreshCw,
  Share2,
  ShoppingBasket,
  Star,
} from "lucide-react";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";

interface DashboardViewProps {
  profile: UserProfile;
  mealPlan: MealPlanSchema | null;
  authToken: string;
  shoppingItems: ShoppingItem[];
  tracking: DailyTrackingData;
  onUpdatePlan: (newPlan: MealPlanSchema) => void;
  onUpdateShoppingItems: (items: ShoppingItem[]) => void;
  onUpdateTracking: (
    updater: (prev: DailyTrackingData) => DailyTrackingData,
    immediate?: boolean
  ) => void;
  onGenerateNew: () => void;
  isGenerating: boolean;
  onNavigateShopping: () => void;
}

const FILTER_OPTIONS: Array<"Hepsi" | MealType> = [
  "Hepsi",
  "Kahvaltı",
  "Öğle Yemeği",
  "Akşam Yemeği",
  "Ara Öğün",
];

function exportMealToICS(meal: Meal, timeStr?: string) {
  const [hh, mm] = (timeStr || "12:00")
    .split(":")
    .map((v) => parseInt(v, 10) || 0);
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
  const end = new Date(start.getTime() + 45 * 60 * 1000);
  const fmt = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}Z$/, "Z");
  const desc = [
    ...meal.ingredients.map((i) => `- ${i.name}: ${i.amount}`),
    "",
    meal.instructions,
  ]
    .join("\\n")
    .replace(/,/g, "\\,");

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//FitAI Mutfak//TR",
    "BEGIN:VEVENT",
    `UID:${meal.id}@fitai`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${meal.type} - ${meal.name}`,
    `DESCRIPTION:${desc}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${meal.type.toLocaleLowerCase("tr-TR").replace(/\s+/g, "-")}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatMealShareText(meal: Meal): string {
  return [
    `${meal.type}: ${meal.name}`,
    `${meal.calories} kcal · Protein ${meal.macros.protein}g · Karb ${meal.macros.carbs}g · Yağ ${meal.macros.fat}g`,
    "",
    "Malzemeler:",
    ...meal.ingredients.map((i) => `- ${i.name}: ${i.amount}`),
    "",
    "Hazırlanış:",
    meal.instructions,
  ].join("\n");
}

export default function DashboardView({
  profile,
  mealPlan,
  authToken,
  shoppingItems,
  tracking,
  onUpdatePlan,
  onUpdateShoppingItems,
  onUpdateTracking,
  onGenerateNew,
  isGenerating,
  onNavigateShopping,
}: DashboardViewProps) {
  const [filterType, setFilterType] = useState<"Hepsi" | MealType>("Hepsi");
  const [expandedMealIds, setExpandedMealIds] = useState<string[]>([]);
  const [selectedMealIds, setSelectedMealIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{
    text: string;
    showShoppingLink?: boolean;
  } | null>(null);
  const [openShareMealId, setOpenShareMealId] = useState<string | null>(null);
  const [copiedMealId, setCopiedMealId] = useState<string | null>(null);
  const [isLoadingReport, setIsLoadingReport] = useState(false);

  const {
    completedMealIds,
    mealNotes,
    alternativeToggled,
    alternativeMeals,
    weeklyStreak,
    lastReport: reportData,
  } = tracking;

  useEffect(() => {
    if (!mealPlan) return;
    const validIds = new Set(mealPlan.meals.map((m) => m.id));
    setSelectedMealIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [mealPlan]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ mealType: string }>).detail;
      if (!mealPlan || !detail?.mealType) return;
      const target = mealPlan.meals.find((m) => m.type === detail.mealType);
      if (target && !completedMealIds.includes(target.id)) {
        onUpdateTracking(
          (prev) => ({
            ...prev,
            completedMealIds: prev.completedMealIds.includes(target.id)
              ? prev.completedMealIds
              : [...prev.completedMealIds, target.id],
          }),
          true
        );
      }
    };
    window.addEventListener("complete-meal-reminder", handler);
    return () => window.removeEventListener("complete-meal-reminder", handler);
  }, [mealPlan, completedMealIds, onUpdateTracking]);

  const showTempFeedback = (text: string, showShoppingLink = false) => {
    setFeedback({ text, showShoppingLink });
  };

  const consumedMetrics = useMemo(() => {
    if (!mealPlan) return { calories: 0, protein: 0, carbs: 0, fat: 0 };
    return mealPlan.meals.reduce(
      (acc, meal) => {
        if (!completedMealIds.includes(meal.id)) return acc;
        if (alternativeToggled[meal.id] && alternativeMeals[meal.id]) {
          const alt = alternativeMeals[meal.id];
          if (alt.confidence === "none") return acc;
          return {
            calories: acc.calories + alt.calories,
            protein: acc.protein + alt.macros.protein,
            carbs: acc.carbs + alt.macros.carbs,
            fat: acc.fat + alt.macros.fat,
          };
        }
        return {
          calories: acc.calories + meal.calories,
          protein: acc.protein + meal.macros.protein,
          carbs: acc.carbs + meal.macros.carbs,
          fat: acc.fat + meal.macros.fat,
        };
      },
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }, [mealPlan, completedMealIds, alternativeToggled, alternativeMeals]);

  const dinnerCompleted = useMemo(() => {
    if (!mealPlan) return false;
    const dinner = mealPlan.meals.find((m) => m.type === "Akşam Yemeği");
    return dinner ? completedMealIds.includes(dinner.id) : false;
  }, [mealPlan, completedMealIds]);

  const completedCount = mealPlan
    ? mealPlan.meals.filter((m) => completedMealIds.includes(m.id)).length
    : 0;
  const totalMeals = mealPlan?.meals.length || 0;
  const ratedOrNotedCount = mealPlan
    ? mealPlan.meals.filter(
        (m) =>
          (m.rating && m.rating > 0) || (mealNotes[m.id] || "").trim().length > 0
      ).length
    : 0;

  const generateReport = async () => {
    if (!mealPlan) return;
    setIsLoadingReport(true);
    try {
      const res = await fetch("/api/ai/generate-report", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          profile,
          targetCals: mealPlan.calculatedDailyCalories,
          currentCals: consumedMetrics.calories,
          currentMacros: {
            protein: consumedMetrics.protein,
            carbs: consumedMetrics.carbs,
            fat: consumedMetrics.fat,
          },
          mealPlan,
          completedMealIds,
          customEatenMeals: alternativeMeals,
          mealNotes,
        }),
      });
      if (!res.ok) throw new Error(`Rapor servisi hatası (${res.status})`);
      const data = (await res.json()) as DailyReportResponse;
      onUpdateTracking((prev) => ({ ...prev, lastReport: data }), true);
    } catch (err) {
      const fallbackReport: DailyReportResponse = {
        evaluation: `Bugün ${completedCount}/${totalMeals} öğün tamamlandı ve ${consumedMetrics.calories}/${mealPlan.calculatedDailyCalories} kcal kaydedildi. Öğün notlarınızı ve özel durum tercihlerinizi inceleyerek yarınki planı düzenleyebilirsiniz.`,
        source: "fallback",
        aiGenerated: false,
        error: err instanceof Error ? err.message : "Sunucuya ulaşılamadı",
        warnings: ["Rapor servisine ulaşılamadığı için yerel özet oluşturuldu."],
      };
      onUpdateTracking((prev) => ({ ...prev, lastReport: fallbackReport }), true);
    } finally {
      setIsLoadingReport(false);
    }
  };

  useEffect(() => {
    if (dinnerCompleted && !reportData && !isLoadingReport && mealPlan) {
      void generateReport();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dinnerCompleted, mealPlan]);

  if (!mealPlan) {
    return (
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center space-y-3">
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          Henüz aktif bir günlük plan bulunmuyor.
        </p>
        <button
          type="button"
          onClick={onGenerateNew}
          className="inline-flex items-center gap-2 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-sm font-medium cursor-pointer"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Plan Oluştur</span>
        </button>
      </div>
    );
  }

  const visibleMeals =
    filterType === "Hepsi"
      ? mealPlan.meals
      : mealPlan.meals.filter((m) => m.type === filterType);

  const toggleExpanded = (id: string) => {
    setExpandedMealIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleComplete = (meal: Meal) => {
    onUpdateTracking((prev) => {
      const isNowCompleted = !prev.completedMealIds.includes(meal.id);
      const nextCompleted = isNowCompleted
        ? [...prev.completedMealIds, meal.id]
        : prev.completedMealIds.filter((x) => x !== meal.id);

      let nextStreak = prev.weeklyStreak;
      let nextStreakDay = prev.lastStreakDay;
      if (nextCompleted.length === mealPlan.meals.length && mealPlan.meals.length > 0) {
        const todayKey = new Date().toISOString().slice(0, 10);
        if (prev.lastStreakDay !== todayKey) {
          nextStreak = prev.weeklyStreak + 1;
          nextStreakDay = todayKey;
        }
      }

      return {
        ...prev,
        completedMealIds: nextCompleted,
        weeklyStreak: nextStreak,
        lastStreakDay: nextStreakDay,
      };
    }, true);
  };

  const handleSwapMeal = (meal: Meal) => {
    const replacement = swapSingleMeal(profile, meal.type, meal.id, meal.name);
    const updatedMeals = mealPlan.meals.map((m) =>
      m.id === meal.id ? replacement : m
    );
    const updatedPlan: MealPlanSchema = {
      ...mealPlan,
      meals: updatedMeals,
      calculatedDailyCalories: updatedMeals.reduce((a, m) => a + m.calories, 0),
      calculatedMacros: {
        protein: updatedMeals.reduce((a, m) => a + m.macros.protein, 0),
        carbs: updatedMeals.reduce((a, m) => a + m.macros.carbs, 0),
        fat: updatedMeals.reduce((a, m) => a + m.macros.fat, 0),
      },
    };
    onUpdateTracking(
      (prev) => ({
        ...prev,
        completedMealIds: prev.completedMealIds.filter((id) => id !== meal.id),
      }),
      true
    );
    setSelectedMealIds((prev) => prev.filter((id) => id !== meal.id));
    onUpdatePlan(updatedPlan);
    showTempFeedback(`"${meal.type}" öğünü "${replacement.name}" ile değiştirildi.`);
  };

  const handleRateMeal = (mealId: string, rating: number) => {
    const updatedMeals = mealPlan.meals.map((m) =>
      m.id === mealId ? { ...m, rating } : m
    );
    onUpdatePlan({ ...mealPlan, meals: updatedMeals });
  };

  const handleAlternativeChange = (meal: Meal, text: string) => {
    const result = matchAlternativeMeal(text, meal.type, MEAL_DATABASE);
    onUpdateTracking((prev) => ({
      ...prev,
      alternativeMeals: {
        ...prev.alternativeMeals,
        [meal.id]: {
          text,
          confidence: result.confidence,
          matchedName: result.meal?.name,
          calories: result.meal?.calories || 0,
          macros: result.meal?.macros || { protein: 0, carbs: 0, fat: 0 },
          reason: result.reason,
        },
      },
    }));
  };

  const toggleSelectMeal = (mealId: string) => {
    setSelectedMealIds((prev) =>
      prev.includes(mealId) ? prev.filter((id) => id !== mealId) : [...prev, mealId]
    );
  };

  const allVisibleSelected =
    visibleMeals.length > 0 && visibleMeals.every((m) => selectedMealIds.includes(m.id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleIds = new Set(visibleMeals.map((m) => m.id));
      setSelectedMealIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      const merged = new Set([...selectedMealIds, ...visibleMeals.map((m) => m.id)]);
      setSelectedMealIds(Array.from(merged));
    }
  };

  const addMealsToShoppingList = (mealsToAdd: Meal[]) => {
    if (mealsToAdd.length === 0) return;
    const result = buildMergedShoppingItems(
      shoppingItems,
      mealsToAdd,
      profile.pantry || []
    );
    onUpdateShoppingItems(result.items);
    const parts = [`${result.addedCount} yeni ürün eklendi`];
    if (result.mergedCount > 0) parts.push(`${result.mergedCount} miktar birleştirildi`);
    if (result.skippedOwnedCount > 0)
      parts.push(`${result.skippedOwnedCount} dolapta mevcut atlandı`);
    showTempFeedback(parts.join(", ") + ".", true);
  };

  const handleCopyMeal = async (meal: Meal) => {
    const text = formatMealShareText(meal);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMealId(meal.id);
      setTimeout(() => setCopiedMealId(null), 2000);
      showTempFeedback(`"${meal.name}" tarifi panoya kopyalandı.`);
    } catch {
      showTempFeedback("Panoya kopyalanamadı. Lütfen tarayıcı izinlerini kontrol edin.");
    }
  };

  const target = mealPlan.calculatedDailyCalories || 1;
  const macroRatio = (val: number, max: number) =>
    max > 0 ? Math.min(100, Math.round((val / max) * 100)) : 0;

  const radarData = [
    {
      subject: "Kalori",
      Hedef: 100,
      Tüketilen: macroRatio(consumedMetrics.calories, target),
    },
    {
      subject: "Protein",
      Hedef: 100,
      Tüketilen: macroRatio(consumedMetrics.protein, mealPlan.calculatedMacros.protein),
    },
    {
      subject: "Karbonhidrat",
      Hedef: 100,
      Tüketilen: macroRatio(consumedMetrics.carbs, mealPlan.calculatedMacros.carbs),
    },
    {
      subject: "Yağ",
      Hedef: 100,
      Tüketilen: macroRatio(consumedMetrics.fat, mealPlan.calculatedMacros.fat),
    },
  ];

  const condRule = getConditionRule(profile.condition);
  const selectedMeals = mealPlan.meals.filter((m) => selectedMealIds.includes(m.id));
  const adherencePercent =
    totalMeals > 0 ? Math.round((completedCount / totalMeals) * 100) : 0;

  const sourceLabel =
    mealPlan.source === "ai" || mealPlan.aiGenerated
      ? "Yapay Zeka (gemini-helium)"
      : "Yerel Kural Motoru";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
          Günlük Pano
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          {profile.name} · {profile.gender || "Belirtilmedi"} · {condRule.title} ·{" "}
          {profile.recommendationStyle === "menu" ? "Uyumlu Menüler" : "Tekli Tarifler"}
        </p>
      </div>

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-3 text-xs space-y-1">
        <p className="text-zinc-700 dark:text-zinc-300">
          <span className="font-medium text-zinc-900 dark:text-zinc-100">
            Öneri Kaynağı:
          </span>{" "}
          {sourceLabel}
          {mealPlan.error ? ` · Hata: ${mealPlan.error}` : ""}
        </p>
        {mealPlan.warnings && mealPlan.warnings.length > 0 && (
          <ul className="list-disc pl-4 text-amber-800 dark:text-amber-300 space-y-0.5">
            {mealPlan.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="lg:col-span-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
            <div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Günlük Kalori Takibi
              </p>
              <p className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums mt-0.5">
                {consumedMetrics.calories} / {mealPlan.calculatedDailyCalories} kcal
              </p>
            </div>
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 tabular-nums">
              {completedCount}/{totalMeals} öğün tamamlandı
            </span>
          </div>

          <div className="h-2 w-full rounded-sm bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-emerald-700"
              style={{ width: `${macroRatio(consumedMetrics.calories, target)}%` }}
            />
          </div>

          <div className="grid grid-cols-3 gap-4 pt-1">
            {[
              {
                label: "Protein",
                val: consumedMetrics.protein,
                max: mealPlan.calculatedMacros.protein,
              },
              {
                label: "Karbonhidrat",
                val: consumedMetrics.carbs,
                max: mealPlan.calculatedMacros.carbs,
              },
              {
                label: "Yağ",
                val: consumedMetrics.fat,
                max: mealPlan.calculatedMacros.fat,
              },
            ].map((m) => (
              <div key={m.label} className="space-y-1">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{m.label}</p>
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                  {m.val}g / {m.max}g
                </p>
                <div className="h-1.5 w-full rounded-sm bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-zinc-700 dark:bg-zinc-300"
                    style={{ width: `${macroRatio(m.val, m.max)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
          <h2 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
            Makro Dengesi (%)
          </h2>
          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="#d4d4d8" strokeOpacity={0.5} />
                <PolarAngleAxis
                  dataKey="subject"
                  tick={{ fill: "#71717a", fontSize: 11 }}
                />
                <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                <Radar
                  name="Hedef"
                  dataKey="Hedef"
                  stroke="#a1a1aa"
                  fill="#a1a1aa"
                  fillOpacity={0.1}
                />
                <Radar
                  name="Tüketilen"
                  dataKey="Tüketilen"
                  stroke="#2e7d32"
                  fill="#2e7d32"
                  fillOpacity={0.28}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: "6px",
                    background: "#18181b",
                    color: "#f4f4f5",
                    border: "1px solid #3f3f46",
                    fontSize: "12px",
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
        <h2 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-3">
          Uyum ve Başarımlar
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="space-y-0.5">
            <p className="text-zinc-500 dark:text-zinc-400">Menü Uyumu</p>
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
              %{adherencePercent} ({completedCount}/{totalMeals})
            </p>
            <p className="text-[11px] text-zinc-500">
              {adherencePercent === 100 ? "Kazanıldı" : "Günlük hedef"}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-zinc-500 dark:text-zinc-400">Yorum / Puan</p>
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {ratedOrNotedCount}/{totalMeals} öğün
            </p>
            <p className="text-[11px] text-zinc-500">
              {ratedOrNotedCount >= 2 ? "Kazanıldı" : "En az 2 öğün"}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-zinc-500 dark:text-zinc-400">Haftalık Uyum</p>
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {Math.min(7, weeklyStreak)}/7 gün
            </p>
            <p className="text-[11px] text-zinc-500">
              {weeklyStreak >= 7 ? "Kazanıldı" : "Sürüyor"}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-zinc-500 dark:text-zinc-400">Aylık Uyum</p>
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {Math.min(30, weeklyStreak)}/30 gün
            </p>
            <p className="text-[11px] text-zinc-500">
              {weeklyStreak >= 30 ? "Kazanıldı" : "Sürüyor"}
            </p>
          </div>
        </div>
      </section>

      {feedback && (
        <div className="rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-200">
          <span>{feedback.text}</span>
          <div className="flex items-center gap-3">
            {feedback.showShoppingLink && (
              <button
                type="button"
                onClick={onNavigateShopping}
                className="font-semibold underline cursor-pointer whitespace-nowrap"
              >
                Alışveriş Listesine Git
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer"
            >
              Kapat
            </button>
          </div>
        </div>
      )}

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Günlük Öğün Önerileri
          </h2>
          <button
            type="button"
            onClick={onGenerateNew}
            disabled={isGenerating}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-900 dark:text-zinc-100 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{isGenerating ? "Yenileniyor..." : "Sadece Bu Ekranı Yenile"}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setFilterType(opt)}
              className={`px-2.5 py-1 rounded-md text-xs border whitespace-nowrap cursor-pointer ${
                filterType === opt
                  ? "border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-medium"
                  : "border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              {opt}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
          <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleSelectAllVisible}
              className="h-4 w-4 rounded border-zinc-300 accent-emerald-700"
            />
            <span>Görünen tüm öğünleri seç ({selectedMealIds.length} seçili)</span>
          </label>
          <div className="flex items-center gap-2">
            {selectedMealIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedMealIds([])}
                className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 underline cursor-pointer"
              >
                Seçimi Temizle
              </button>
            )}
            <button
              type="button"
              onClick={() => addMealsToShoppingList(selectedMeals)}
              disabled={selectedMeals.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 hover:bg-emerald-800 disabled:bg-zinc-300 dark:disabled:bg-zinc-700 text-white disabled:text-zinc-500 dark:disabled:text-zinc-400 px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              <ShoppingBasket className="h-3.5 w-3.5" />
              <span>Seçilenlerden Liste Oluştur ({selectedMeals.length})</span>
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {visibleMeals.map((meal) => {
          const isCompleted = completedMealIds.includes(meal.id);
          const isExpanded = expandedMealIds.includes(meal.id);
          const isSelected = selectedMealIds.includes(meal.id);
          const isAltOpen = !!alternativeToggled[meal.id];
          const altEntry = alternativeMeals[meal.id];
          const shareText = encodeURIComponent(formatMealShareText(meal));

          return (
            <article
              key={meal.id}
              className={`rounded-lg border bg-white dark:bg-zinc-900 p-4 sm:p-5 space-y-4 ${
                isSelected
                  ? "border-emerald-600 dark:border-emerald-600"
                  : "border-zinc-200 dark:border-zinc-800"
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelectMeal(meal.id)}
                    aria-label={`${meal.name} alışveriş listesi için seç`}
                    className="mt-1 h-4 w-4 rounded border-zinc-300 accent-emerald-700 shrink-0 cursor-pointer"
                  />
                  <div className="min-w-0">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {meal.type}
                      {profile.mealTimes?.[meal.type]
                        ? ` · ${profile.mealTimes[meal.type]}`
                        : ""}
                      {isCompleted ? " · Tamamlandı" : ""}
                    </p>
                    <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                      {meal.name}
                    </h3>
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 tabular-nums mt-1">
                      {meal.calories} kcal · Protein {meal.macros.protein}g · Karb{" "}
                      {meal.macros.carbs}g · Yağ {meal.macros.fat}g
                    </p>
                    {meal.conditionNote && (
                      <p className="text-xs text-amber-800 dark:text-amber-300 mt-1">
                        Not: {meal.conditionNote}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => toggleComplete(meal)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    isCompleted
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : "border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{isCompleted ? "Tüketildi" : "Tamamla"}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800 relative">
                <button
                  type="button"
                  onClick={() => toggleExpanded(meal.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                >
                  {isExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                  <span>{isExpanded ? "Tarifi Gizle" : "Malzeme ve Tarif"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSwapMeal(meal)}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Değiştir</span>
                </button>

                <button
                  type="button"
                  onClick={() => addMealsToShoppingList([meal])}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBasket className="h-3.5 w-3.5" />
                  <span>Eksikleri Listeye Ekle</span>
                </button>

                <button
                  type="button"
                  onClick={() => exportMealToICS(meal, profile.mealTimes?.[meal.type])}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Takvim (.ics)</span>
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenShareMealId((prev) => (prev === meal.id ? null : meal.id))
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Paylaş</span>
                  </button>

                  {openShareMealId === meal.id && (
                    <div className="absolute left-0 top-full mt-1 z-20 w-44 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 py-1 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          handleCopyMeal(meal);
                          setOpenShareMealId(null);
                        }}
                        className="w-full px-3 py-1.5 text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>
                          {copiedMealId === meal.id ? "Kopyalandı" : "Metni Kopyala"}
                        </span>
                      </button>
                      <a
                        href={`https://wa.me/?text=${shareText}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setOpenShareMealId(null)}
                        className="block px-3 py-1.5 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        WhatsApp ile Paylaş
                      </a>
                      <a
                        href={`https://twitter.com/intent/tweet?text=${shareText}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setOpenShareMealId(null)}
                        className="block px-3 py-1.5 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        X ile Paylaş
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {isExpanded && (
                <div className="instructions-print pt-3 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <h4 className="font-semibold text-zinc-800 dark:text-zinc-200 mb-2">
                      Malzemeler (Pişirme Ölçüsü)
                    </h4>
                    <ul className="space-y-1.5">
                      {meal.ingredients.map((ing, idx) => {
                        const owned = isIngredientInPantry(
                          ing.name,
                          profile.pantry || []
                        );
                        return (
                          <li
                            key={idx}
                            className="flex items-center justify-between gap-2 text-zinc-700 dark:text-zinc-300"
                          >
                            <span>
                              {ing.name} ·{" "}
                              <span
                                className={
                                  owned
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-zinc-500 dark:text-zinc-400"
                                }
                              >
                                {owned ? "Dolapta var" : "Eksik"}
                              </span>
                            </span>
                            <span className="tabular-nums font-medium text-zinc-900 dark:text-zinc-100 shrink-0">
                              {ing.amount}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  <div>
                    <h4 className="font-semibold text-zinc-800 dark:text-zinc-200 mb-2">
                      Hazırlanış
                    </h4>
                    <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed">
                      {meal.instructions}
                    </p>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 mr-1">
                      Puan:
                    </span>
                    {[1, 2, 3, 4, 5].map((starVal) => (
                      <button
                        key={starVal}
                        type="button"
                        onClick={() => handleRateMeal(meal.id, starVal)}
                        className="p-0.5 cursor-pointer"
                        aria-label={`${starVal} yıldız ver`}
                      >
                        <Star
                          className={`h-4 w-4 ${
                            (meal.rating || 0) >= starVal
                              ? "fill-amber-500 text-amber-500"
                              : "text-zinc-300 dark:text-zinc-600"
                          }`}
                        />
                      </button>
                    ))}
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isAltOpen}
                      onChange={(e) =>
                        onUpdateTracking(
                          (prev) => ({
                            ...prev,
                            alternativeToggled: {
                              ...prev.alternativeToggled,
                              [meal.id]: e.target.checked,
                            },
                          }),
                          true
                        )
                      }
                      className="h-3.5 w-3.5 accent-emerald-700"
                    />
                    <span>Öneriyi yemedim, farklı bir şey yedim</span>
                  </label>
                </div>

                {isAltOpen && (
                  <div className="space-y-1.5 text-xs">
                    <input
                      type="text"
                      value={altEntry?.text || ""}
                      onChange={(e) => handleAlternativeChange(meal, e.target.value)}
                      placeholder="Ne yediğinizi yazın (örn. yumurtalı omlet, tavuklu kinoa...)"
                      className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                    />
                    {altEntry && altEntry.text.trim().length > 0 && (
                      <p
                        className={
                          altEntry.confidence === "exact"
                            ? "text-emerald-700 dark:text-emerald-400"
                            : altEntry.confidence === "partial"
                            ? "text-amber-700 dark:text-amber-300"
                            : "text-red-700 dark:text-red-400"
                        }
                      >
                        {altEntry.confidence === "exact" && (
                          <>
                            Tam Eşleşme: <strong>{altEntry.matchedName}</strong> (
                            {altEntry.calories} kcal · P:{altEntry.macros.protein}g K:
                            {altEntry.macros.carbs}g Y:{altEntry.macros.fat}g)
                          </>
                        )}
                        {altEntry.confidence === "partial" && (
                          <>
                            Kısmi Eşleşme (tahmini):{" "}
                            <strong>{altEntry.matchedName}</strong> ({altEntry.calories}{" "}
                            kcal · P:{altEntry.macros.protein}g K:
                            {altEntry.macros.carbs}g Y:{altEntry.macros.fat}g)
                          </>
                        )}
                        {altEntry.confidence === "none" && (
                          <>Eşleşme Yok: {altEntry.reason}</>
                        )}
                      </p>
                    )}
                  </div>
                )}

                <input
                  type="text"
                  value={mealNotes[meal.id] || ""}
                  onChange={(e) =>
                    onUpdateTracking((prev) => ({
                      ...prev,
                      mealNotes: { ...prev.mealNotes, [meal.id]: e.target.value },
                    }))
                  }
                  placeholder="Kişisel not ekle (örn. baharatı az koydum, doyurucuydu)..."
                  className="w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                />
              </div>
            </article>
          );
        })}
      </div>

      {dinnerCompleted && (
        <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Gün Sonu Değerlendirme Raporu
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
                {consumedMetrics.calories} / {mealPlan.calculatedDailyCalories} kcal · P:
                {consumedMetrics.protein}g · K:{consumedMetrics.carbs}g · Y:
                {consumedMetrics.fat}g
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={generateReport}
                disabled={isLoadingReport}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{isLoadingReport ? "Hazırlanıyor..." : "Raporu Yenile"}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Yazdır</span>
              </button>
            </div>
          </div>

          {reportData ? (
            <div className="space-y-2 text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
              <p>{reportData.evaluation}</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Rapor Kaynağı:{" "}
                {reportData.source === "ai" || reportData.aiGenerated
                  ? "Yapay Zeka (gemini-helium)"
                  : "Yerel Özet Motoru"}
                {reportData.error ? ` · Hata: ${reportData.error}` : ""}
              </p>
              {reportData.warnings && reportData.warnings.length > 0 && (
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  {reportData.warnings.join(" ")}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Rapor yükleniyor...
            </p>
          )}
        </section>
      )}

      <footer className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 p-4 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
        <strong className="text-zinc-800 dark:text-zinc-200">Bilgilendirme:</strong>{" "}
        Bu uygulama tıbbi diyet uygulaması değildir ve herhangi bir hastalık tedavisi
        vaat etmez. Hedefimiz, özel durumunuza ve tercihlerinize uygun binlerce pratik
        tarif seçeneği sunmaktır. Hamilelik, emzirme veya hastalık gibi özel durumlarda
        beslenme kararları için hekiminize veya diyetisyeninize danışınız.
      </footer>
    </div>
  );
}
