import React, { useState } from "react";
import {
  PantryMeta,
  PantryRecipeResponse,
  PantryRecipeSuggestion,
  ShoppingItem,
  UserProfile,
} from "../types";
import { buildMergedShoppingItems, isIngredientInPantry } from "../nutritionUtils";
import { Plus, Receipt, ShoppingBasket, Trash2 } from "lucide-react";

interface PantryViewProps {
  profile: UserProfile;
  authToken: string;
  pantryMeta: Record<string, PantryMeta>;
  shoppingItems: ShoppingItem[];
  onUpdatePantry: (newPantry: string[], nextMeta?: Record<string, PantryMeta>) => void;
  onUpdatePantryMeta: (nextMeta: Record<string, PantryMeta>) => void;
  onUpdateShoppingItems: (items: ShoppingItem[]) => void;
  onNavigateShopping: () => void;
}

const QUICK_ITEMS = [
  "Yumurta",
  "Yulaf",
  "Tavuk Göğsü",
  "Laktozsuz Süt",
  "Zeytinyağı",
  "Yeşil Mercimek",
  "Bulgur",
  "Muz",
  "Salatalık",
  "Domates",
  "Kabak",
  "Somon Fileto",
];

export default function PantryView({
  profile,
  authToken,
  pantryMeta,
  shoppingItems,
  onUpdatePantry,
  onUpdatePantryMeta,
  onUpdateShoppingItems,
  onNavigateShopping,
}: PantryViewProps) {
  const [newItem, setNewItem] = useState("");
  const [recipeResponse, setRecipeResponse] = useState<PantryRecipeResponse | null>(
    null
  );
  const [isFinding, setIsFinding] = useState(false);
  const [selectedRecipeKeys, setSelectedRecipeKeys] = useState<string[]>([]);
  const [activeVibe, setActiveVibe] = useState<string>("best");
  const [feedback, setFeedback] = useState<{
    text: string;
    showShoppingLink?: boolean;
  } | null>(null);

  const handleAddItem = (val?: string) => {
    const clean = (val ?? newItem).trim();
    if (!clean) return;
    const exists = profile.pantry.some(
      (p) => p.toLocaleLowerCase("tr-TR") === clean.toLocaleLowerCase("tr-TR")
    );
    if (!exists) {
      onUpdatePantry([...profile.pantry, clean], {
        ...pantryMeta,
        [clean]: { frequency: "Orta", stock: 100 },
      });
    }
    if (val === undefined) setNewItem("");
  };

  const handleRemoveItem = (item: string) => {
    const nextMeta = { ...pantryMeta };
    delete nextMeta[item];
    onUpdatePantry(
      profile.pantry.filter((p) => p !== item),
      nextMeta
    );
  };

  const updateMeta = (item: string, patch: Partial<PantryMeta>) => {
    const current = pantryMeta[item] || { frequency: "Orta", stock: 100 };
    const nextMeta: Record<string, PantryMeta> = {
      ...pantryMeta,
      [item]: {
        ...current,
        ...patch,
        stock: Math.max(0, Math.min(100, patch.stock ?? current.stock)),
      },
    };
    onUpdatePantryMeta(nextMeta);
  };

  const handleReceiptSimulation = () => {
    const sampleItems = ["Tavuk Göğsü", "Yulaf", "Muz", "Zeytinyağı", "Yumurta"];
    const merged = [...profile.pantry];
    const nextMeta = { ...pantryMeta };
    let added = 0;
    for (const s of sampleItems) {
      if (
        !merged.some(
          (p) => p.toLocaleLowerCase("tr-TR") === s.toLocaleLowerCase("tr-TR")
        )
      ) {
        merged.push(s);
        nextMeta[s] = nextMeta[s] || { frequency: "Orta", stock: 100 };
        added++;
      }
    }
    onUpdatePantry(merged, nextMeta);
    setFeedback({
      text:
        added > 0
          ? `Simülasyon tamamlandı: ${added} örnek malzeme dolaba eklendi.`
          : "Simülasyondaki örnek malzemeler zaten dolabınızda mevcut.",
    });
  };

  const handleFindRecipes = async (vibe: "best" | "protein" | "fit") => {
    if (profile.pantry.length === 0) {
      setFeedback({
        text: "Öneri alabilmek için önce dolabınıza en az 1 malzeme ekleyin.",
      });
      return;
    }
    setActiveVibe(vibe);
    setIsFinding(true);
    setSelectedRecipeKeys([]);
    setFeedback(null);

    try {
      const res = await fetch("/api/ai/recipe-from-pantry", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          pantry: profile.pantry,
          vibe,
          profile,
        }),
      });
      if (!res.ok) throw new Error(`Sunucu yanıt hatası (${res.status})`);
      const data = (await res.json()) as PantryRecipeResponse;
      setRecipeResponse(data);
    } catch (err) {
      setRecipeResponse({
        recipes: [],
        source: "fallback",
        aiGenerated: false,
        error: err instanceof Error ? err.message : "Tarif servisine ulaşılamadı",
        warnings: ["Sunucuya bağlanılamadı."],
      });
    } finally {
      setIsFinding(false);
    }
  };

  const getRecipeKey = (r: PantryRecipeSuggestion, idx: number) =>
    r.id || `${r.name}-${idx}`;

  const toggleRecipeSelect = (key: string) => {
    setSelectedRecipeKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const addRecipesToShoppingList = (recipes: PantryRecipeSuggestion[]) => {
    if (recipes.length === 0) return;
    const result = buildMergedShoppingItems(
      shoppingItems,
      recipes,
      profile.pantry
    );
    onUpdateShoppingItems(result.items);
    const parts = [`${result.addedCount} yeni ürün eklendi`];
    if (result.mergedCount > 0) parts.push(`${result.mergedCount} miktar birleştirildi`);
    if (result.skippedOwnedCount > 0)
      parts.push(`${result.skippedOwnedCount} dolapta mevcut atlandı`);
    setFeedback({
      text: parts.join(", ") + ".",
      showShoppingLink: true,
    });
  };

  const runningOutItems = profile.pantry.filter((item) => {
    const meta = pantryMeta[item];
    if (!meta) return false;
    return meta.stock <= 25 || (meta.frequency === "Yüksek" && meta.stock <= 40);
  });

  const recipes = recipeResponse?.recipes || [];
  const allRecipesSelected =
    recipes.length > 0 &&
    recipes.every((r, idx) => selectedRecipeKeys.includes(getRecipeKey(r, idx)));

  const toggleSelectAllRecipes = () => {
    if (allRecipesSelected) {
      setSelectedRecipeKeys([]);
    } else {
      setSelectedRecipeKeys(recipes.map((r, idx) => getRecipeKey(r, idx)));
    }
  };

  const selectedRecipes = recipes.filter((r, idx) =>
    selectedRecipeKeys.includes(getRecipeKey(r, idx))
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
          Akıllı Dolap
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          Elinizdeki malzemeleri yönetin. Tüm değişiklikler hesabınıza özel sunucu veritabanına kaydedilir ve aktif planınızı bozmaz.
        </p>
      </div>

      {runningOutItems.length > 0 && (
        <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          <p className="font-medium">Tükenmek Üzere Olanlar</p>
          <p className="mt-0.5">{runningOutItems.join(", ")}</p>
        </div>
      )}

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
              className="hover:underline cursor-pointer"
            >
              Kapat
            </button>
          </div>
        </div>
      )}

      <section className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Mevcut Malzemeler ({profile.pantry.length})
          </h2>
          <button
            type="button"
            onClick={handleReceiptSimulation}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
          >
            <Receipt className="h-3.5 w-3.5" />
            <span>Fiş Tara (Simülasyon)</span>
          </button>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={newItem}
            onChange={(e) => setNewItem(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAddItem()}
            placeholder="Malzeme ekle (örn. Tavuk Göğsü, Yulaf, Laktozsuz Süt)..."
            className="flex-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
          />
          <button
            type="button"
            onClick={() => handleAddItem()}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-sm font-medium cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Ekle</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_ITEMS.map((item) => {
            const exists = profile.pantry.some(
              (p) => p.toLocaleLowerCase("tr-TR") === item.toLocaleLowerCase("tr-TR")
            );
            return (
              <button
                key={item}
                type="button"
                onClick={() => handleAddItem(item)}
                disabled={exists}
                className={`rounded-md border px-2 py-1 text-xs cursor-pointer ${
                  exists
                    ? "border-zinc-200 dark:border-zinc-800 text-zinc-400 cursor-default"
                    : "border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                }`}
              >
                {exists ? `${item} (Eklendi)` : `+ ${item}`}
              </button>
            );
          })}
        </div>

        {profile.pantry.length === 0 ? (
          <div className="rounded-md border border-dashed border-zinc-300 dark:border-zinc-700 p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
            Dolabınız şu anda boş. Yukarıdan malzeme ekleyin veya alışveriş listenizden alınanları aktarın.
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800">
            {profile.pantry.map((item) => {
              const meta = pantryMeta[item] || { frequency: "Orta", stock: 100 };
              return (
                <div
                  key={item}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {item}
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      value={meta.frequency}
                      onChange={(e) =>
                        updateMeta(item, {
                          frequency: e.target.value as PantryMeta["frequency"],
                        })
                      }
                      aria-label={`${item} kullanım sıklığı`}
                      className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2 py-1 text-xs text-zinc-800 dark:text-zinc-200"
                    >
                      <option value="Düşük">Düşük Kullanım</option>
                      <option value="Orta">Orta Kullanım</option>
                      <option value="Yüksek">Yüksek Kullanım</option>
                    </select>

                    <div className="inline-flex items-center gap-1.5 tabular-nums">
                      <button
                        type="button"
                        onClick={() => updateMeta(item, { stock: meta.stock - 25 })}
                        className="h-6 w-6 rounded border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        aria-label={`${item} stok azalt`}
                      >
                        -
                      </button>
                      <span className="w-10 text-center text-zinc-700 dark:text-zinc-300">
                        %{meta.stock}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateMeta(item, { stock: meta.stock + 25 })}
                        className="h-6 w-6 rounded border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        aria-label={`${item} stok artır`}
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item)}
                      className="p-1 text-zinc-500 hover:text-red-600 cursor-pointer"
                      aria-label={`${item} sil`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Ne Pişirebilirim?
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Dolabınızdaki malzemelere, alerjilerinize ve özel durumunuza uygun anlık tarif önerileri alın.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: "best", label: "En İyi Eşleşme" },
            { id: "protein", label: "Yüksek Protein" },
            { id: "fit", label: "Fit & Düşük Kalori" },
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => handleFindRecipes(btn.id as "best" | "protein" | "fit")}
              disabled={isFinding}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                activeVibe === btn.id && recipeResponse
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {isFinding && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Tarif önerileri hazırlanıyor...
          </p>
        )}

        {recipeResponse && !isFinding && (
          <div className="space-y-4">
            <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs space-y-1">
              <p className="text-zinc-700 dark:text-zinc-300">
                <span className="font-medium text-zinc-900 dark:text-zinc-100">
                  Kaynak:
                </span>{" "}
                {recipeResponse.source === "ai" || recipeResponse.aiGenerated
                  ? "Yapay Zeka (gemini-helium)"
                  : "Yerel Eşleştirici"}
                {recipeResponse.error ? ` · Hata: ${recipeResponse.error}` : ""}
              </p>
              {recipeResponse.warnings && recipeResponse.warnings.length > 0 && (
                <ul className="list-disc pl-4 text-amber-800 dark:text-amber-300 space-y-0.5">
                  {recipeResponse.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>

            {recipes.length > 0 && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={allRecipesSelected}
                      onChange={toggleSelectAllRecipes}
                      className="h-4 w-4 rounded border-zinc-300 accent-emerald-700"
                    />
                    <span>Tüm tarifleri seç ({selectedRecipes.length} seçili)</span>
                  </label>
                  <div className="flex items-center gap-2">
                    {selectedRecipes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedRecipeKeys([])}
                        className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 underline cursor-pointer"
                      >
                        Seçimi Temizle
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => addRecipesToShoppingList(selectedRecipes)}
                      disabled={selectedRecipes.length === 0}
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 hover:bg-emerald-800 disabled:bg-zinc-300 dark:disabled:bg-zinc-700 text-white disabled:text-zinc-500 dark:disabled:text-zinc-400 px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
                    >
                      <ShoppingBasket className="h-3.5 w-3.5" />
                      <span>
                        Seçilen Tariflerden Liste Oluştur ({selectedRecipes.length})
                      </span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {recipes.map((recipe, idx) => {
                    const key = getRecipeKey(recipe, idx);
                    const isSelected = selectedRecipeKeys.includes(key);
                    return (
                      <article
                        key={key}
                        className={`rounded-lg border p-4 space-y-3 ${
                          isSelected
                            ? "border-emerald-600 dark:border-emerald-600"
                            : "border-zinc-200 dark:border-zinc-800"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleRecipeSelect(key)}
                              className="mt-1 h-4 w-4 rounded border-zinc-300 accent-emerald-700 shrink-0 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                                {recipe.type} · %{recipe.matchPercent} eşleşme
                              </p>
                              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                                {recipe.name}
                              </h3>
                            </div>
                          </label>
                        </div>

                        <p className="text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                          {recipe.calories} kcal · P: {recipe.macros.protein}g · K:{" "}
                          {recipe.macros.carbs}g · Y: {recipe.macros.fat}g
                        </p>

                        <ul className="space-y-1 text-xs">
                          {recipe.ingredients.map((ing, iIdx) => {
                            const owned = isIngredientInPantry(ing.name, profile.pantry);
                            return (
                              <li
                                key={iIdx}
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
                                    {owned ? "Var" : "Eksik"}
                                  </span>
                                </span>
                                <span className="tabular-nums text-zinc-900 dark:text-zinc-100 shrink-0">
                                  {ing.amount}
                                </span>
                              </li>
                            );
                          })}
                        </ul>

                        <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                          {recipe.instructions}
                        </p>

                        {recipe.warnings && recipe.warnings.length > 0 && (
                          <p className="text-xs text-amber-800 dark:text-amber-300">
                            Uyarı: {recipe.warnings.join(", ")}
                          </p>
                        )}

                        <button
                          type="button"
                          onClick={() => addRecipesToShoppingList([recipe])}
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <ShoppingBasket className="h-3.5 w-3.5" />
                          <span>Bu Tarifin Eksiklerini Listeye Ekle</span>
                        </button>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
