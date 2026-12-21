import React, { useState } from "react";
import { UserCondition, UserProfile } from "../types";
import { getConditionRule } from "../nutritionUtils";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";

interface OnboardingWizardProps {
  initialName?: string;
  onComplete: (profile: UserProfile) => void;
}

const COMMON_ALLERGIES = ["laktoz", "gluten", "fıstık", "yumurta", "balık", "soya"];
const COMMON_DISLIKED = ["brokoli", "kereviz", "bamya", "patlıcan", "soğan", "sarımsak"];
const COMMON_FAVORITES = ["yulaf", "tavuk göğsü", "somon", "avokado", "muz", "badem", "yumurta"];

export default function OnboardingWizard({
  initialName = "",
  onComplete,
}: OnboardingWizardProps) {
  const [step, setStep] = useState(1);

  const [name, setName] = useState(initialName || "");
  const [height, setHeight] = useState<number>(175);
  const [weight, setWeight] = useState<number>(75);
  const [gender, setGender] = useState<"Kadın" | "Erkek" | "Diğer">("Erkek");
  const [condition, setCondition] = useState<UserCondition>("Genel Sağlıklı");
  const [recommendationStyle, setRecommendationStyle] = useState<"single" | "menu">("single");
  const [goal, setGoal] = useState<string>(
    "Eşzamanlı yağ yakımı ve kas kazanımı (recomposition)"
  );
  const [training, setTraining] = useState<string>("Tüm Vücut (Full Body)");

  const [allergies, setAllergies] = useState<string[]>([]);
  const [dislikedFoods, setDislikedFoods] = useState<string[]>([]);
  const [favoriteIngredients, setFavoriteIngredients] = useState<string[]>([]);

  const [allergyInput, setAllergyInput] = useState("");
  const [dislikedInput, setDislikedInput] = useState("");
  const [favoriteInput, setFavoriteInput] = useState("");
  const [stepError, setStepError] = useState("");

  const addTag = (type: "allergy" | "dislike" | "favorite", val: string) => {
    const clean = val.trim().toLocaleLowerCase("tr-TR");
    if (!clean) return;
    if (type === "allergy") {
      if (!allergies.includes(clean)) setAllergies([...allergies, clean]);
      setAllergyInput("");
    } else if (type === "dislike") {
      if (!dislikedFoods.includes(clean)) setDislikedFoods([...dislikedFoods, clean]);
      setDislikedInput("");
    } else {
      if (!favoriteIngredients.includes(clean)) {
        setFavoriteIngredients([...favoriteIngredients, clean]);
      }
      setFavoriteInput("");
    }
  };

  const removeTag = (type: "allergy" | "dislike" | "favorite", val: string) => {
    if (type === "allergy") setAllergies(allergies.filter((a) => a !== val));
    else if (type === "dislike") setDislikedFoods(dislikedFoods.filter((d) => d !== val));
    else setFavoriteIngredients(favoriteIngredients.filter((f) => f !== val));
  };

  const handleNext = () => {
    setStepError("");
    if (step === 1) {
      if (!name.trim()) {
        setStepError("Lütfen adınızı girin.");
        return;
      }
      if (height < 100 || height > 250 || weight < 30 || weight > 220) {
        setStepError("Boy 100-250 cm, kilo 30-220 kg aralığında olmalıdır.");
        return;
      }
    }
    setStep((prev) => Math.min(5, prev + 1));
  };

  const handleFinish = () => {
    onComplete({
      name: name.trim() || "Üye",
      height,
      weight,
      goal,
      training,
      allergies,
      dislikedFoods,
      favoriteIngredients,
      pantry: [], // New accounts always start with empty pantry
      gender,
      condition,
      recommendationStyle,
    });
  };

  const activeRule = getConditionRule(condition);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 dark:bg-zinc-950 px-4 py-8">
      <div className="w-full max-w-xl mb-4">
        <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
          <span>Adım {step} / 5</span>
          <span>%{Math.round((step / 5) * 100)} tamamlandı</span>
        </div>
        <div className="mt-2 h-1.5 w-full rounded-sm bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
          <div
            className="h-full bg-emerald-700"
            style={{ width: `${(step / 5) * 100}%` }}
          />
        </div>
      </div>

      <div className="w-full max-w-xl rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 sm:p-8">
        {stepError && (
          <div className="mb-4 rounded-md border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {stepError}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Temel Bilgiler ve Özel Durum
              </h2>
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                Tarif önerileri fiziksel değerleriniz, cinsiyetiniz ve özel durumunuza göre ayarlanır.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Ad Soyad
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                placeholder="Örn. Deniz Kaya"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Boy (cm)
                </label>
                <input
                  type="number"
                  value={height}
                  onChange={(e) => setHeight(Number(e.target.value))}
                  min={100}
                  max={250}
                  className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm tabular-nums text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Kilo (kg)
                </label>
                <input
                  type="number"
                  value={weight}
                  onChange={(e) => setWeight(Number(e.target.value))}
                  min={30}
                  max={220}
                  className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm tabular-nums text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Cinsiyet
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as "Kadın" | "Erkek" | "Diğer")}
                  className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                >
                  <option value="Erkek">Erkek</option>
                  <option value="Kadın">Kadın</option>
                  <option value="Diğer">Diğer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Özel Durum
                </label>
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as UserCondition)}
                  className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                >
                  <option value="Genel Sağlıklı">Genel Sağlıklı</option>
                  <option value="Genç">Genç</option>
                  <option value="Yeni Anne">Yeni Anne (Emziren)</option>
                  <option value="Hamile">Hamile</option>
                  <option value="Hasta">Hasta (Nekahat)</option>
                  <option value="Sporcu">Sporcu</option>
                </select>
              </div>
            </div>

            <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3 text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
              <p className="font-medium text-zinc-900 dark:text-zinc-100">
                {activeRule.title} · {activeRule.calorieNote}
              </p>
              <p>{activeRule.summary}</p>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Hedef ve Sunum Tercihi
              </h2>
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                Tekli yemek mi yoksa eşlikçili uyumlu menü mü istediğinizi seçin.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Beslenme Hedefi
              </label>
              <select
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              >
                <option value="Eşzamanlı yağ yakımı ve kas kazanımı (recomposition)">
                  Eşzamanlı yağ yakımı ve kas kazanımı (recomposition)
                </option>
                <option value="Kilo Kaybı (Defisit) & Yağ Yakımı">
                  Kilo Kaybı (Defisit) & Yağ Yakımı
                </option>
                <option value="Kütle Artışı (Bulking) & Kas Kazanımı">
                  Kütle Artışı (Bulking) & Kas Kazanımı
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Öneri Stili
              </label>
              <select
                value={recommendationStyle}
                onChange={(e) => setRecommendationStyle(e.target.value as "single" | "menu")}
                className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              >
                <option value="single">Tekli Yemek Önerisi</option>
                <option value="menu">Uyumlu Öğün Menüleri (Çorba, salata veya içecek ile)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Günlük Hareket Düzeyi
              </label>
              <select
                value={training}
                onChange={(e) => setTraining(e.target.value)}
                className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              >
                <option value="Sedanter / Spor Yok">Hareketsiz / Egzersiz Yok</option>
                <option value="Tüm Vücut (Full Body)">Orta Düzey (Haftada 2-3 gün)</option>
                <option value="Bölgesel (split)">Aktif (Haftada 4-5 gün)</option>
                <option value="Yoğun CrossFit / Kardiyo">Yoğun (Haftada 5-6 gün)</option>
              </select>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Alerjiler ve Hassasiyetler
                </h2>
                <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                  Eklediğiniz alerjenler tarif önerilerinde filtrelenir.
                </p>
              </div>
              {allergies.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAllergies([])}
                  className="text-xs text-zinc-500 hover:text-red-600 underline shrink-0 cursor-pointer"
                >
                  Tümünü Temizle
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 min-h-[40px] items-center rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-2.5">
              {allergies.length === 0 ? (
                <span className="text-xs text-zinc-500">Seçili alerji yok.</span>
              ) : (
                allergies.map((alg) => (
                  <span
                    key={alg}
                    className="inline-flex items-center gap-1 rounded-sm border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-0.5 text-xs text-zinc-800 dark:text-zinc-200"
                  >
                    {alg}
                    <button
                      type="button"
                      onClick={() => removeTag("allergy", alg)}
                      className="text-zinc-500 hover:text-red-600 cursor-pointer"
                      aria-label={`${alg} kaldır`}
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={allergyInput}
                onChange={(e) => setAllergyInput(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" && (e.preventDefault(), addTag("allergy", allergyInput))
                }
                placeholder="Örn. gluten, yumurta..."
                className="flex-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              />
              <button
                type="button"
                onClick={() => addTag("allergy", allergyInput)}
                className="px-3 py-2 rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 cursor-pointer"
                aria-label="Alerji ekle"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {COMMON_ALLERGIES.map((item) => {
                const selected = allergies.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() =>
                      selected ? removeTag("allergy", item) : addTag("allergy", item)
                    }
                    className={`rounded-md border px-2.5 py-1 text-xs cursor-pointer ${
                      selected
                        ? "border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-medium"
                        : "border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Sevilmeyen Besinler
                </h2>
                <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                  Planınızda yer almasını istemediğiniz yiyecekleri işaretleyin.
                </p>
              </div>
              {dislikedFoods.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDislikedFoods([])}
                  className="text-xs text-zinc-500 hover:text-red-600 underline shrink-0 cursor-pointer"
                >
                  Tümünü Temizle
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 min-h-[40px] items-center rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-2.5">
              {dislikedFoods.length === 0 ? (
                <span className="text-xs text-zinc-500">Dışlanan besin yok.</span>
              ) : (
                dislikedFoods.map((df) => (
                  <span
                    key={df}
                    className="inline-flex items-center gap-1 rounded-sm border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-0.5 text-xs text-zinc-800 dark:text-zinc-200"
                  >
                    {df}
                    <button
                      type="button"
                      onClick={() => removeTag("dislike", df)}
                      className="text-zinc-500 hover:text-red-600 cursor-pointer"
                      aria-label={`${df} kaldır`}
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={dislikedInput}
                onChange={(e) => setDislikedInput(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" && (e.preventDefault(), addTag("dislike", dislikedInput))
                }
                placeholder="Örn. brokoli, bamya..."
                className="flex-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              />
              <button
                type="button"
                onClick={() => addTag("dislike", dislikedInput)}
                className="px-3 py-2 rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 cursor-pointer"
                aria-label="Sevilmeyen besin ekle"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {COMMON_DISLIKED.map((item) => {
                const selected = dislikedFoods.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() =>
                      selected ? removeTag("dislike", item) : addTag("dislike", item)
                    }
                    className={`rounded-md border px-2.5 py-1 text-xs cursor-pointer ${
                      selected
                        ? "border-red-600 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 font-medium"
                        : "border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Tercih Ettiğiniz Malzemeler
                </h2>
                <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                  Önerilerde öncelik verilmesini istediğiniz malzemeleri ekleyin. Dolabınız ve alışveriş listeniz başlangıçta boş açılacaktır.
                </p>
              </div>
              {favoriteIngredients.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFavoriteIngredients([])}
                  className="text-xs text-zinc-500 hover:text-red-600 underline shrink-0 cursor-pointer"
                >
                  Tümünü Temizle
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 min-h-[40px] items-center rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-2.5">
              {favoriteIngredients.length === 0 ? (
                <span className="text-xs text-zinc-500">Seçili favori malzeme yok.</span>
              ) : (
                favoriteIngredients.map((fav) => (
                  <span
                    key={fav}
                    className="inline-flex items-center gap-1 rounded-sm border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-0.5 text-xs text-zinc-800 dark:text-zinc-200"
                  >
                    {fav}
                    <button
                      type="button"
                      onClick={() => removeTag("favorite", fav)}
                      className="text-zinc-500 hover:text-red-600 cursor-pointer"
                      aria-label={`${fav} kaldır`}
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={favoriteInput}
                onChange={(e) => setFavoriteInput(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" && (e.preventDefault(), addTag("favorite", favoriteInput))
                }
                placeholder="Örn. yulaf, tavuk göğsü..."
                className="flex-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              />
              <button
                type="button"
                onClick={() => addTag("favorite", favoriteInput)}
                className="px-3 py-2 rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 cursor-pointer"
                aria-label="Favori ekle"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {COMMON_FAVORITES.map((item) => {
                const selected = favoriteIngredients.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() =>
                      selected ? removeTag("favorite", item) : addTag("favorite", item)
                    }
                    className={`rounded-md border px-2.5 py-1 text-xs cursor-pointer ${
                      selected
                        ? "border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-medium"
                        : "border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-8 pt-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => {
                setStepError("");
                setStep((prev) => prev - 1);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 px-4 py-2 text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Geri</span>
            </button>
          ) : (
            <span />
          )}

          {step < 5 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-2 text-sm font-medium cursor-pointer"
            >
              <span>Devam Et</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-2 text-sm font-medium cursor-pointer"
            >
              <span>İlk Planı Oluştur</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
