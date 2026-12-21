import React, { useEffect, useState } from "react";
import { PublicUserSummary, UserWorkspaceData } from "../types";

interface LoginViewProps {
  onAuthSuccess: (payload: {
    user: PublicUserSummary;
    token: string;
    data: UserWorkspaceData;
  }) => void;
}

export default function LoginView({ onAuthSuccess }: LoginViewProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [registeredUsers, setRegisteredUsers] = useState<PublicUserSummary[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [usersError, setUsersError] = useState("");

  useEffect(() => {
    let active = true;
    const loadUsers = async () => {
      setIsLoadingUsers(true);
      setUsersError("");
      try {
        const res = await fetch("/api/auth/users");
        if (!res.ok) throw new Error("Kayıtlı kullanıcı listesi alınamadı.");
        const json = (await res.json()) as { users: PublicUserSummary[] };
        if (active) setRegisteredUsers(json.users || []);
      } catch (err) {
        if (active) {
          setUsersError(
            err instanceof Error ? err.message : "Sunucuya bağlanılamadı."
          );
        }
      } finally {
        if (active) setIsLoadingUsers(false);
      }
    };
    loadUsers();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    if (!trimmedEmail || !password || (mode === "register" && !trimmedName)) {
      setError("Lütfen tüm gerekli alanları doldurun.");
      return;
    }

    if (password.length < 6) {
      setError("Şifre en az 6 karakter olmalıdır.");
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint =
        mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const body =
        mode === "register"
          ? { name: trimmedName, email: trimmedEmail, password }
          : { email: trimmedEmail, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as {
        user?: PublicUserSummary;
        token?: string;
        data?: UserWorkspaceData;
        error?: string;
      };
      if (!res.ok || !json.user || !json.token || !json.data) {
        throw new Error(json.error || "İşlem tamamlanamadı.");
      }

      onAuthSuccess({
        user: json.user,
        token: json.token,
        data: json.data,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bağlantı hatası oluştu.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSelectAccount = (user: PublicUserSummary) => {
    setMode("login");
    setEmail(user.email);
    setPassword("");
    setError("");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 dark:bg-zinc-950 px-4 py-8">
      <div className="w-full max-w-3xl grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        {/* Login / Register Form */}
        <section className="rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 space-y-5">
          <div>
            <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
              FitAI Mutfak
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Hesabınızla giriş yapın veya yeni bir hesap oluşturun.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`rounded py-1.5 font-medium cursor-pointer ${
                mode === "login"
                  ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700"
                  : "text-zinc-600 dark:text-zinc-400"
              }`}
            >
              Giriş Yap
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`rounded py-1.5 font-medium cursor-pointer ${
                mode === "register"
                  ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700"
                  : "text-zinc-600 dark:text-zinc-400"
              }`}
            >
              Hesap Oluştur
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-md border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            {mode === "register" && (
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Ad Soyad
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                  placeholder="Örn. Ayşe Yılmaz"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                E-Posta Adresi
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                placeholder="ornek@eposta.com"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Şifre (en az 6 karakter)
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-700"
                placeholder="••••••"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-md bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-medium py-2.5 text-sm cursor-pointer"
            >
              {isSubmitting
                ? "İşleniyor..."
                : mode === "register"
                ? "Hesap Oluştur ve Başla"
                : "Giriş Yap"}
            </button>
          </form>

          <p className="pt-4 border-t border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
            Bu uygulama tıbbi diyet reçetesi vaat etmez; her kullanıcının verileri sunucudaki yerel veritabanında kendi hesabına özel saklanır.
          </p>
        </section>

        {/* Registered Accounts Directory */}
        <section className="rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 space-y-4">
          <div className="pb-3 border-b border-zinc-200 dark:border-zinc-800">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Kayıtlı Kullanıcılar ({registeredUsers.length})
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Hızlı seçim için bir hesaba tıklayın; giriş için şifre gereklidir.
            </p>
          </div>

          {isLoadingUsers ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Kullanıcı listesi yükleniyor...
            </p>
          ) : usersError ? (
            <p className="text-xs text-red-700 dark:text-red-400">{usersError}</p>
          ) : registeredUsers.length === 0 ? (
            <div className="rounded-md border border-dashed border-zinc-300 dark:border-zinc-700 p-5 text-center text-xs text-zinc-500 dark:text-zinc-400">
              Henüz kayıtlı hesap bulunmuyor. Soldaki <strong className="text-zinc-700 dark:text-zinc-300">Hesap Oluştur</strong> sekmesinden ilk hesabınızı açabilirsiniz.
            </div>
          ) : (
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800 border-t border-b border-zinc-200 dark:border-zinc-800">
              {registeredUsers.map((u) => {
                const isSelected = email.trim().toLowerCase() === u.email;
                return (
                  <li key={u.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectAccount(u)}
                      className={`w-full py-2.5 px-2 text-left flex items-center justify-between gap-2 cursor-pointer ${
                        isSelected
                          ? "bg-emerald-50 dark:bg-emerald-950/40"
                          : "hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {u.name}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          {u.email}
                        </p>
                      </div>
                      <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium shrink-0">
                        Seç
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
