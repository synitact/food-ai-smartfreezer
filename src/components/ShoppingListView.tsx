import React, { useMemo, useState } from "react";
import { MealPlanSchema, ShoppingItem, UserProfile } from "../types";
import {
  buildMergedShoppingItems,
  inferShoppingCategory,
  toRealisticShoppingAmount,
} from "../nutritionUtils";
import { Plus, Trash2 } from "lucide-react";

interface ShoppingListViewProps {
  profile: UserProfile;
  mealPlan: MealPlanSchema | null;
  shoppingItems: ShoppingItem[];
  onUpdateShoppingItems: (items: ShoppingItem[]) => void;
  onUpdatePantry: (newPantry: string[]) => void;
}

export default function ShoppingListView({
  profile,
  mealPlan,
  shoppingItems,
  onUpdateShoppingItems,
  onUpdatePantry,
}: ShoppingListViewProps) {
  const [customName, setCustomName] = useState("");
  const [customAmount, setCustomAmount] = useState("");
  const [feedback, setFeedback] = useState("");

  const handleGenerateFromPlan = () => {
    if (!mealPlan || mealPlan.meals.length === 0) {
      setFeedback("Önce aktif bir günlük plan oluşturun.");
      return;
    }
    const result = buildMergedShoppingItems(
      shoppingItems,
      mealPlan.meals,
      profile.pantry || []
    );
    onUpdateShoppingItems(result.items);
    const parts = [`${result.addedCount} yeni ürün eklendi`];
    if (result.mergedCount > 0) parts.push(`${result.mergedCount} miktar birleştirildi`);
    if (result.skippedOwnedCount > 0)
      parts.push(`${result.skippedOwnedCount} dolapta mevcut atlandı`);
    setFeedback(parts.join(", ") + ".");
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = customName.trim();
    if (!cleanName) return;
    const rawAmt = customAmount.trim();
    const realistic = rawAmt ? toRealisticShoppingAmount(cleanName, rawAmt) : "1 adet";

    const newItem: ShoppingItem = {
      id: `shop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      amount: realistic,
      checked: false,
      category: inferShoppingCategory(cleanName),
      sourceMeal: "Manuel Ekleme",
    };
    onUpdateShoppingItems([...shoppingItems, newItem]);
    setCustomName("");
    setCustomAmount("");
    setFeedback(`"${cleanName}" (${realistic}) listeye eklendi.`);
  };

  const toggleCheck = (id: string) => {
    onUpdateShoppingItems(
      shoppingItems.map((it) => (it.id === id ? { ...it, checked: !it.checked } : it))
    );
  };

  const removeItem = (id: string) => {
    onUpdateShoppingItems(shoppingItems.filter((it) => it.id !== id));
  };

  const handleMoveCheckedToPantry = () => {
    const checkedItems = shoppingItems.filter((it) => it.checked);
    if (checkedItems.length === 0) {
      setFeedback("Dolaba aktarmak için alınan ürünleri işaretleyin.");
      return;
    }
    const nextPantry = [...profile.pantry];
    let added = 0;
    for (const item of checkedItems) {
      const exists = nextPantry.some(
        (p) => p.toLocaleLowerCase("tr-TR") === item.name.toLocaleLowerCase("tr-TR")
      );
      if (!exists) {
        nextPantry.push(item.name);
        added++;
      }
    }
    onUpdatePantry(nextPantry);
    onUpdateShoppingItems(shoppingItems.filter((it) => !it.checked));
    setFeedback(
      `${checkedItems.length} ürün listeden çıkarıldı, ${added} yeni ürün dolaba eklendi.`
    );
  };

  const handleClearList = () => {
    onUpdateShoppingItems([]);
    setFeedback("Alışveriş listesi temizlendi.");
  };

  const grouped = useMemo(() => {
    const map = new Map<string, ShoppingItem[]>();
    for (const item of shoppingItems) {
      const cat = item.category || "Diğer";
      const list = map.get(cat) || [];
      list.push(item);
      map.set(cat, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], "tr-TR"));
  }, [shoppingItems]);

  const checkedCount = shoppingItems.filter((i) => i.checked).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
          Alışveriş Listesi
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          Ölçüler gerçekçi satın alma birimlerine (en az 100g, 200ml, 1 adet, 1 paket veya 1 kavanoz) göre dönüştürülüp hesabınızda saklanır.
        </p>
      </div>

      {feedback && (
        <div className="rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-200">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback("")}
            className="hover:underline cursor-pointer"
          >
            Kapat
          </button>
        </div>
      )}

      <section className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
          Toplam {shoppingItems.length} ürün · {checkedCount} işaretli
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleGenerateFromPlan}
            className="rounded-md bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            Aktif Plandan Eksikleri Ekle
          </button>
          <button
            type="button"
            onClick={handleMoveCheckedToPantry}
            disabled={checkedCount === 0}
            className="rounded-md border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            Alınanları Dolaba Ekle ({checkedCount})
          </button>
          <button
            type="button"
            onClick={handleClearList}
            disabled={shoppingItems.length === 0}
            className="rounded-md border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            Listeyi Temizle
          </button>
        </div>
      </section>

      <form
        onSubmit={handleAddCustom}
        className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-col sm:flex-row gap-2"
      >
        <input
          type="text"
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
          placeholder="Ürün adı (örn. Zeytinyağı, Yulaf)..."
          className="flex-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
        />
        <input
          type="text"
          value={customAmount}
          onChange={(e) => setCustomAmount(e.target.value)}
          placeholder="Miktar (örn. 55g, 150ml, 1 adet)"
          className="sm:w-52 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 px-4 py-2 text-sm font-medium text-zinc-900 dark:text-zinc-100 cursor-pointer whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>Ekle</span>
        </button>
      </form>

      {shoppingItems.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
          Alışveriş listeniz şu anda boş. Günlük panodan veya Akıllı Dolap tariflerinden birden fazla tarif seçerek liste oluşturabilirsiniz.
        </div>
      ) : (
        <div className="space-y-4">
          {grouped.map(([category, catItems]) => (
            <section
              key={category}
              className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden"
            >
              <h2 className="px-4 py-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800">
                {category} ({catItems.length})
              </h2>
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {catItems.map((item) => (
                  <li
                    key={item.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <label className="flex items-start gap-3 cursor-pointer min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={() => toggleCheck(item.id)}
                        className="mt-1 h-4 w-4 rounded border-zinc-300 accent-emerald-700 shrink-0 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <p
                          className={`text-zinc-900 dark:text-zinc-100 ${
                            item.checked
                              ? "line-through text-zinc-400 dark:text-zinc-500"
                              : ""
                          }`}
                        >
                          {item.name}
                        </p>
                        {item.sourceMeal && (
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                            {item.sourceMeal}
                          </p>
                        )}
                      </div>
                    </label>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 tabular-nums">
                        {item.amount}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        className="p-1 text-zinc-500 hover:text-red-600 cursor-pointer"
                        aria-label={`${item.name} sil`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
