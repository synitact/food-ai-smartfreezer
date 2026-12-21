import React, { useState } from "react";
import { UserCondition, UserProfile, WeightLog } from "../types";
import { getConditionRule } from "../nutritionUtils";
import { KeyRound, Plus, Save } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

interface ProfileViewProps {
  profile: UserProfile;
  authToken: string;
  userEmail: string;
  onUpdateProfile: (updated: UserProfile) => void;
}

export default function ProfileView({
  profile,
  authToken,
  userEmail,
  onUpdateProfile,
}: ProfileViewProps) {
  const [name, setName] = useState(profile.name);
  const [height, setHeight] = useState<number>(profile.height);
  const [weight, setWeight] = useState<number>(profile.weight);
  const [gender, setGender] = useState<"Kadın" | "Erkek" | "Diğer">(
    profile.gender || "Erkek"
  );
  const [condition, setCondition] = useState<UserCondition>(
    profile.condition || "Genel Sağlıklı"
  );
  const [recommendationStyle, setRecommendationStyle] = useState<"single" | "menu">(
    profile.recommendationStyle || "single"
  );
  const [goal, setGoal] = useState<string>(profile.goal);
  const [training, setTraining] = useState<string>(profile.training);

  const [allergies, setAllergies] = useState<string[]>(profile.allergies || []);
  const [dislikedFoods, setDislikedFoods] = useState<string[]>(
    profile.dislikedFoods || []
  );
  const [favoriteIngredients, setFavoriteIngredients] = useState<string[]>(
    profile.favoriteIngredients || []
  );

  const [mealTimes, setMealTimes] = useState(() => ({
    Kahvaltı: profile.mealTimes?.Kahvaltı || "08:30",
    "Öğle Yemeği": profile.mealTimes?.["Öğle Yemeği"] || "13:00",
    "Ara Öğün": profile.mealTimes?.["Ara Öğün"] || "16:30",
    "Akşam Yemeği": profile.mealTimes?.["Akşam Yemeği"] || "19:30",
  }));

  const [allergyInput, setAllergyInput] = useState("");
  const [dislikedInput, setDislikedInput] = useState("");
  const [favoriteInput, setFavoriteInput] = useState("");
  const [savedMessage, setSavedMessage] = useState("");

  // Password change states
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordStatus, setPasswordStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const [weightHistory, setWeightHistory] = useState<WeightLog[]>(() => {
    if (profile.weightHistory && profile.weightHistory.length > 0) {
      return profile.weightHistory;
    }
    return [{ id: "initial-1", date: "Başlangıç", weight: profile.weight }];
  });
  const [newLogWeight, setNewLogWeight] = useState("");
  const [newLogDate, setNewLogDate] = useState("");

  const activeRule = getConditionRule(condition);

  const handleAddWeightLog = () => {
    const val = parseFloat(newLogWeight);
    if (isNaN(val) || !newLogDate.trim()) return;
    const nextHistory = [
      ...weightHistory,
      { id: `weight-${Date.now()}`, date: newLogDate.trim(), weight: val },
    ];
    setWeightHistory(nextHistory);
    setWeight(val);
    setNewLogWeight("");
    setNewLogDate("");
  };

  const handleRemoveWeightLog = (id: string) => {
    const nextHistory = weightHistory.filter((l) => l.id !== id);
    setWeightHistory(nextHistory);
    if (nextHistory.length > 0) {
      setWeight(nextHistory[nextHistory.length - 1].weight);
    }
  };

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

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile({
      name: name.trim() || profile.name,
      height,
      weight,
      goal,
      training,
      allergies,
      dislikedFoods,
      favoriteIngredients,
      pantry: profile.pantry,
      weightHistory,
      mealTimes,
      gender,
      condition,
      recommendationStyle,
    });
    setSavedMessage("Profil güncellendi ve günlük plan yeniden hesaplandı.");
    setTimeout(() => setSavedMessage(""), 3000);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordStatus({ type: "error", text: "Tüm şifre alanlarını doldurun." });
      return;
    }
    if (newPassword.length < 6) {
      setPasswordStatus({
        type: "error",
        text: "Yeni şifre en az 6 karakter olmalıdır.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus({
        type: "error",
        text: "Yeni şifre ve tekrarı birbiriyle eşleşmiyor.",
      });
      return;
    }

    setIsChangingPassword(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Şifre değiştirilemedi.");
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordStatus({
        type: "success",
        text: json.message || "Şifreniz başarıyla güncellendi.",
      });
    } catch (err) {
      setPasswordStatus({
        type: "error",
        text: err instanceof Error ? err.message : "Sunucu hatası oluştu.",
      });
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
          Profil ve Tercihler
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          Fiziksel değerlerinizi, özel durumunuzu ve hesap şifrenizi güncelleyin. Kayıtlar hesabınıza özel saklanır.
        </p>
      </div>

      {savedMessage && (
        <div className="rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-300">
          {savedMessage}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <form
            onSubmit={handleSave}
            className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-5"
          >
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 pb-3 border-b border-zinc-200 dark:border-zinc-800">
              Temel Bilgiler
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Ad Soyad
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                />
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
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Boy (cm)
                </label>
                <input
                  type="number"
                  min={100}
                  max={250}
                  value={height}
                  onChange={(e) => setHeight(Number(e.target.value))}
                  required
                  className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm tabular-nums text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Kilo (kg)
                </label>
                <input
                  type="number"
                  min={30}
                  max={220}
                  step="0.1"
                  value={weight}
                  onChange={(e) => setWeight(Number(e.target.value))}
                  required
                  className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm tabular-nums text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-zinc-200 dark:border-zinc-800">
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
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Öneri Biçimi
                </label>
                <select
                  value={recommendationStyle}
                  onChange={(e) =>
                    setRecommendationStyle(e.target.value as "single" | "menu")
                  }
                  className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                >
                  <option value="single">Tekli Yemek Önerisi</option>
                  <option value="menu">Uyumlu Öğün Menüleri</option>
                </select>
              </div>
            </div>

            <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3 text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
              <p className="font-medium text-zinc-900 dark:text-zinc-100">
                {activeRule.title} · {activeRule.calorieNote} · {activeRule.proteinFactorLabel}
              </p>
              <p>{activeRule.summary}</p>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Hedef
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

            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-3">
                Öğün Hatırlatma Saatleri
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(["Kahvaltı", "Öğle Yemeği", "Ara Öğün", "Akşam Yemeği"] as const).map(
                  (slot) => (
                    <div key={slot}>
                      <label className="block text-xs text-zinc-500 dark:text-zinc-400 mb-1">
                        {slot}
                      </label>
                      <input
                        type="time"
                        value={mealTimes[slot]}
                        onChange={(e) =>
                          setMealTimes({ ...mealTimes, [slot]: e.target.value })
                        }
                        required
                        className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs tabular-nums text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                      />
                    </div>
                  )
                )}
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-2.5 text-sm font-medium cursor-pointer"
              >
                <Save className="h-4 w-4" />
                <span>Kaydet ve Planı Yenile</span>
              </button>
            </div>
          </form>

          {/* Weight Tracker */}
          <section className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Kilo Takibi
              </h2>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                Son: {weightHistory[weightHistory.length - 1]?.weight ?? weight} kg
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="number"
                step="0.1"
                value={newLogWeight}
                onChange={(e) => setNewLogWeight(e.target.value)}
                placeholder="Kilo (örn. 74.5)"
                className="flex-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs tabular-nums text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              />
              <input
                type="text"
                value={newLogDate}
                onChange={(e) => setNewLogDate(e.target.value)}
                placeholder="Tarih (örn. 21.12)"
                className="flex-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              />
              <button
                type="button"
                onClick={handleAddWeightLog}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Kayıt Ekle</span>
              </button>
            </div>

            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={weightHistory}
                  margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#d4d4d8"
                    strokeOpacity={0.5}
                  />
                  <XAxis
                    dataKey="date"
                    stroke="#71717a"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="#71717a"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    domain={["dataMin - 1", "dataMax + 1"]}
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
                  <Line
                    type="monotone"
                    dataKey="weight"
                    stroke="#2e7d32"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {weightHistory.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                {weightHistory.map((log) => (
                  <span
                    key={log.id}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-0.5 text-xs tabular-nums text-zinc-700 dark:text-zinc-300"
                  >
                    <span>
                      {log.date}: {log.weight} kg
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveWeightLog(log.id)}
                      className="text-zinc-500 hover:text-red-600 cursor-pointer"
                      aria-label={`${log.date} kaydını sil`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Constraints + Account Security */}
        <div className="space-y-4">
          <section className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Alerjiler
              </h2>
              {allergies.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAllergies([])}
                  className="text-xs text-zinc-500 hover:text-red-600 underline cursor-pointer"
                >
                  Temizle
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 min-h-[28px]">
              {allergies.length === 0 ? (
                <span className="text-xs text-zinc-500">Belirtilmedi</span>
              ) : (
                allergies.map((alg) => (
                  <span
                    key={alg}
                    className="inline-flex items-center gap-1 rounded-sm border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-0.5 text-xs text-zinc-800 dark:text-zinc-200"
                  >
                    {alg}
                    <button
                      type="button"
                      onClick={() => removeTag("allergy", alg)}
                      className="text-zinc-500 hover:text-red-600 cursor-pointer"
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
                  e.key === "Enter" &&
                  (e.preventDefault(), addTag("allergy", allergyInput))
                }
                placeholder="Örn. gluten"
                className="flex-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              />
              <button
                type="button"
                onClick={() => addTag("allergy", allergyInput)}
                className="px-2.5 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </section>

          <section className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Sevilmeyen Besinler
              </h2>
              {dislikedFoods.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDislikedFoods([])}
                  className="text-xs text-zinc-500 hover:text-red-600 underline cursor-pointer"
                >
                  Temizle
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 min-h-[28px]">
              {dislikedFoods.length === 0 ? (
                <span className="text-xs text-zinc-500">Belirtilmedi</span>
              ) : (
                dislikedFoods.map((df) => (
                  <span
                    key={df}
                    className="inline-flex items-center gap-1 rounded-sm border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-0.5 text-xs text-zinc-800 dark:text-zinc-200"
                  >
                    {df}
                    <button
                      type="button"
                      onClick={() => removeTag("dislike", df)}
                      className="text-zinc-500 hover:text-red-600 cursor-pointer"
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
                  e.key === "Enter" &&
                  (e.preventDefault(), addTag("dislike", dislikedInput))
                }
                placeholder="Örn. brokoli"
                className="flex-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              />
              <button
                type="button"
                onClick={() => addTag("dislike", dislikedInput)}
                className="px-2.5 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </section>

          <section className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Favori Malzemeler
              </h2>
              {favoriteIngredients.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFavoriteIngredients([])}
                  className="text-xs text-zinc-500 hover:text-red-600 underline cursor-pointer"
                >
                  Temizle
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 min-h-[28px]">
              {favoriteIngredients.length === 0 ? (
                <span className="text-xs text-zinc-500">Belirtilmedi</span>
              ) : (
                favoriteIngredients.map((fav) => (
                  <span
                    key={fav}
                    className="inline-flex items-center gap-1 rounded-sm border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-0.5 text-xs text-zinc-800 dark:text-zinc-200"
                  >
                    {fav}
                    <button
                      type="button"
                      onClick={() => removeTag("favorite", fav)}
                      className="text-zinc-500 hover:text-red-600 cursor-pointer"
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
                  e.key === "Enter" &&
                  (e.preventDefault(), addTag("favorite", favoriteInput))
                }
                placeholder="Örn. yulaf"
                className="flex-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              />
              <button
                type="button"
                onClick={() => addTag("favorite", favoriteInput)}
                className="px-2.5 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </section>

          {/* Account Security — Password Change */}
          <form
            onSubmit={handleChangePassword}
            className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
          >
            <div className="flex items-center gap-2 pb-2 border-b border-zinc-200 dark:border-zinc-800">
              <KeyRound className="h-4 w-4 text-zinc-600 dark:text-zinc-400" />
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Hesap Güvenliği
              </h2>
            </div>

            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
              E-posta: {userEmail}
            </p>

            {passwordStatus && (
              <div
                className={`rounded-md border px-2.5 py-1.5 text-xs ${
                  passwordStatus.type === "success"
                    ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300"
                    : "border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300"
                }`}
              >
                {passwordStatus.text}
              </div>
            )}

            <div className="space-y-2">
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="Mevcut şifre"
                className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Yeni şifre (en az 6 karakter)"
                className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              />
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Yeni şifre (tekrar)"
                className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
              />
            </div>

            <button
              type="submit"
              disabled={isChangingPassword}
              className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 py-1.5 text-xs font-medium text-zinc-900 dark:text-zinc-100 disabled:opacity-60 cursor-pointer"
            >
              {isChangingPassword ? "Güncelleniyor..." : "Şifreyi Güncelle"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
