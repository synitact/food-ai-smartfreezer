import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActiveView,
  DailyTrackingData,
  MealPlanSchema,
  PantryMeta,
  PublicUserSummary,
  ShoppingItem,
  UserProfile,
  UserWorkspaceData,
} from "./types";
import { generateMealPlan } from "./mockPlanner";
import LoginView from "./components/LoginView";
import OnboardingWizard from "./components/OnboardingWizard";
import NavigationSidebar from "./components/NavigationSidebar";
import DashboardView from "./components/DashboardView";
import PantryView from "./components/PantryView";
import ShoppingListView from "./components/ShoppingListView";
import ProfileView from "./components/ProfileView";
import { Menu, X } from "lucide-react";

function createEmptyTracking(): DailyTrackingData {
  return {
    completedMealIds: [],
    mealNotes: {},
    alternativeToggled: {},
    alternativeMeals: {},
    weeklyStreak: 0,
    lastStreakDay: undefined,
    lastReport: null,
  };
}

function createEmptyWorkspace(): UserWorkspaceData {
  return {
    profile: null,
    mealPlan: null,
    pantryMeta: {},
    shoppingItems: [],
    tracking: createEmptyTracking(),
  };
}

export default function App() {
  // Session token & user data live strictly in JS/React memory (never in localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<PublicUserSummary | null>(null);
  const [workspace, setWorkspace] = useState<UserWorkspaceData>(createEmptyWorkspace());
  const [activeView, setActiveView] = useState<ActiveView>("login");

  // Only non-personal UI theme preference is kept in localStorage
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [currentTime, setCurrentTime] = useState("");

  const [lastNotificationKey, setLastNotificationKey] = useState<string>("");
  const [activeReminder, setActiveReminder] = useState<{
    mealName: string;
    timeString: string;
  } | null>(null);

  const authTokenRef = useRef<string | null>(null);
  const workspaceRef = useRef<UserWorkspaceData>(workspace);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  useEffect(() => {
    workspaceRef.current = workspace;
  }, [workspace]);

  useEffect(() => {
    const cachedTheme = localStorage.getItem("fitai_darkmode");
    if (cachedTheme === "true") {
      setIsDarkMode(true);
      document.documentElement.classList.add("dark");
    } else {
      setIsDarkMode(false);
      document.documentElement.classList.remove("dark");
    }
  }, []);

  const profile = workspace.profile;
  const mealPlan = workspace.mealPlan;

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const timeStr = now.toLocaleTimeString("tr-TR", {
        hour: "2-digit",
        minute: "2-digit",
      });
      setCurrentTime(timeStr);

      if (profile && profile.mealTimes) {
        const matches = Object.entries(profile.mealTimes).find(
          ([, timeVal]) => timeVal === timeStr
        );
        if (matches) {
          const [mealName, timeVal] = matches;
          const notificationKey = `${mealName}-${timeVal}`;
          if (lastNotificationKey !== notificationKey) {
            setLastNotificationKey(notificationKey);
            setActiveReminder({ mealName, timeString: timeVal });
          }
        }
      }
    };

    updateTime();
    const interval = setInterval(updateTime, 15000);
    return () => clearInterval(interval);
  }, [profile, lastNotificationKey]);

  const handleToggleDarkMode = () => {
    const nextVal = !isDarkMode;
    setIsDarkMode(nextVal);
    localStorage.setItem("fitai_darkmode", String(nextVal));
    if (nextVal) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  };

  const resetToLogin = useCallback((message?: string) => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    setAuthToken(null);
    authTokenRef.current = null;
    setCurrentUser(null);
    setWorkspace(createEmptyWorkspace());
    setActiveReminder(null);
    setLastNotificationKey("");
    setActiveView("login");
    setSyncError(message || "");
  }, []);

  const pushWorkspaceToServer = useCallback(
    async (dataToSave: UserWorkspaceData, tokenOverride?: string) => {
      const token = tokenOverride || authTokenRef.current;
      if (!token) return;
      try {
        const res = await fetch("/api/user/data", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(dataToSave),
        });
        if (res.status === 401) {
          resetToLogin("Oturumunuz sona erdi, lütfen yeniden giriş yapın.");
          return;
        }
        if (!res.ok) {
          setSyncError("Veriler sunucuya kaydedilemedi.");
          return;
        }
        setSyncError("");
      } catch {
        setSyncError("Sunucuya ulaşılamadığı için son değişiklik kaydedilemedi.");
      }
    },
    [resetToLogin]
  );

  const updateWorkspace = useCallback(
    (
      updater: (prev: UserWorkspaceData) => UserWorkspaceData,
      options?: { immediate?: boolean }
    ) => {
      const next = updater(workspaceRef.current);
      workspaceRef.current = next;
      setWorkspace(next);

      if (options?.immediate) {
        if (saveTimerRef.current) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        void pushWorkspaceToServer(next);
      } else {
        if (saveTimerRef.current) {
          window.clearTimeout(saveTimerRef.current);
        }
        saveTimerRef.current = window.setTimeout(() => {
          void pushWorkspaceToServer(workspaceRef.current);
          saveTimerRef.current = null;
        }, 350);
      }
    },
    [pushWorkspaceToServer]
  );

  const handleAuthSuccess = ({
    user,
    token,
    data,
  }: {
    user: PublicUserSummary;
    token: string;
    data: UserWorkspaceData;
  }) => {
    setAuthToken(token);
    authTokenRef.current = token;
    setCurrentUser(user);
    setSyncError("");
    const safeData: UserWorkspaceData = {
      profile: data.profile || null,
      mealPlan: data.mealPlan || null,
      pantryMeta: data.pantryMeta || {},
      shoppingItems: Array.isArray(data.shoppingItems) ? data.shoppingItems : [],
      tracking: data.tracking || createEmptyTracking(),
      updatedAt: data.updatedAt,
    };
    workspaceRef.current = safeData;
    setWorkspace(safeData);

    if (safeData.profile) {
      setActiveView("dashboard");
    } else {
      setActiveView("onboarding");
    }
  };

  const requestMealPlanServer = async (
    p: UserProfile,
    tokenOverride?: string
  ): Promise<MealPlanSchema> => {
    const token = tokenOverride || authTokenRef.current;
    try {
      const res = await fetch("/api/ai/generate-meal-plan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ profile: p }),
      });
      if (res.status === 401) {
        resetToLogin("Oturumunuz sona erdi, lütfen yeniden giriş yapın.");
        throw new Error("Oturum süresi doldu");
      }
      if (!res.ok) {
        throw new Error(`Sunucu yanıt hatası (${res.status})`);
      }
      return (await res.json()) as MealPlanSchema;
    } catch (err) {
      const localPlan = generateMealPlan(p);
      return {
        ...localPlan,
        source: "fallback",
        aiGenerated: false,
        error: err instanceof Error ? err.message : "Sunucuya ulaşılamadı",
        warnings: [
          ...(localPlan.warnings || []),
          "Sunucuya bağlanılamadığı için yerel kural motoru kullanıldı.",
        ],
      };
    }
  };

  const handleOnboardingComplete = async (newProfile: UserProfile) => {
    setIsGenerating(true);
    const cleanProfile: UserProfile = { ...newProfile, pantry: [] };

    try {
      const plan = await requestMealPlanServer(cleanProfile);
      setCurrentUser((prev) =>
        prev ? { ...prev, name: cleanProfile.name } : prev
      );
      updateWorkspace(
        () => ({
          profile: cleanProfile,
          mealPlan: plan,
          pantryMeta: {},
          shoppingItems: [],
          tracking: createEmptyTracking(),
        }),
        { immediate: true }
      );
    } finally {
      setIsGenerating(false);
      setActiveView("dashboard");
    }
  };

  const handleUpdateProfile = async (updatedProfile: UserProfile) => {
    setIsGenerating(true);
    try {
      const plan = await requestMealPlanServer(updatedProfile);
      setCurrentUser((prev) =>
        prev ? { ...prev, name: updatedProfile.name } : prev
      );
      updateWorkspace(
        (prev) => ({
          ...prev,
          profile: updatedProfile,
          mealPlan: plan,
        }),
        { immediate: true }
      );
    } finally {
      setIsGenerating(false);
      setActiveView("dashboard");
    }
  };

  const handleUpdatePantry = useCallback(
    (newPantry: string[], nextMeta?: Record<string, PantryMeta>) => {
      updateWorkspace(
        (prev) => {
          if (!prev.profile) return prev;
          const reconciledMeta: Record<string, PantryMeta> = {};
          const sourceMeta = nextMeta || prev.pantryMeta || {};
          for (const item of newPantry) {
            reconciledMeta[item] = sourceMeta[item] || {
              frequency: "Orta",
              stock: 100,
            };
          }
          return {
            ...prev,
            profile: { ...prev.profile, pantry: newPantry },
            pantryMeta: reconciledMeta,
          };
        },
        { immediate: true }
      );
    },
    [updateWorkspace]
  );

  const handleUpdatePantryMeta = useCallback(
    (nextMeta: Record<string, PantryMeta>) => {
      updateWorkspace(
        (prev) => ({ ...prev, pantryMeta: nextMeta }),
        { immediate: true }
      );
    },
    [updateWorkspace]
  );

  const handleUpdateShoppingItems = useCallback(
    (nextItems: ShoppingItem[]) => {
      updateWorkspace(
        (prev) => ({ ...prev, shoppingItems: nextItems }),
        { immediate: true }
      );
    },
    [updateWorkspace]
  );

  const handleUpdateTracking = useCallback(
    (
      updater: (prev: DailyTrackingData) => DailyTrackingData,
      immediate = false
    ) => {
      updateWorkspace(
        (prev) => ({ ...prev, tracking: updater(prev.tracking) }),
        { immediate }
      );
    },
    [updateWorkspace]
  );

  const handleUpdateMealPlanLocally = useCallback(
    (newPlan: MealPlanSchema) => {
      updateWorkspace(
        (prev) => ({ ...prev, mealPlan: newPlan }),
        { immediate: true }
      );
    },
    [updateWorkspace]
  );

  const handleForcePlanRecalculate = async () => {
    if (!profile) return;
    setIsGenerating(true);
    try {
      const plan = await requestMealPlanServer(profile);
      updateWorkspace(
        (prev) => ({ ...prev, mealPlan: plan }),
        { immediate: true }
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleLogout = async () => {
    const token = authTokenRef.current;
    if (token) {
      try {
        await fetch("/api/auth/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Ignore network errors during logout
      }
    }
    resetToLogin();
  };

  const renderMainView = () => {
    if (activeView === "login" || !authToken || !currentUser) {
      return <LoginView onAuthSuccess={handleAuthSuccess} />;
    }
    if (activeView === "onboarding" || !profile) {
      return (
        <OnboardingWizard
          initialName={currentUser.name || ""}
          onComplete={handleOnboardingComplete}
        />
      );
    }

    switch (activeView) {
      case "dashboard":
        return (
          <DashboardView
            profile={profile}
            mealPlan={mealPlan}
            authToken={authToken}
            shoppingItems={workspace.shoppingItems}
            tracking={workspace.tracking}
            onUpdatePlan={handleUpdateMealPlanLocally}
            onUpdateShoppingItems={handleUpdateShoppingItems}
            onUpdateTracking={handleUpdateTracking}
            onGenerateNew={handleForcePlanRecalculate}
            isGenerating={isGenerating}
            onNavigateShopping={() => setActiveView("shopping")}
          />
        );
      case "pantry":
        return (
          <PantryView
            profile={profile}
            authToken={authToken}
            pantryMeta={workspace.pantryMeta}
            shoppingItems={workspace.shoppingItems}
            onUpdatePantry={handleUpdatePantry}
            onUpdatePantryMeta={handleUpdatePantryMeta}
            onUpdateShoppingItems={handleUpdateShoppingItems}
            onNavigateShopping={() => setActiveView("shopping")}
          />
        );
      case "shopping":
        return (
          <ShoppingListView
            profile={profile}
            mealPlan={mealPlan}
            shoppingItems={workspace.shoppingItems}
            onUpdateShoppingItems={handleUpdateShoppingItems}
            onUpdatePantry={handleUpdatePantry}
          />
        );
      case "profile":
        return (
          <ProfileView
            profile={profile}
            authToken={authToken}
            userEmail={currentUser.email}
            onUpdateProfile={handleUpdateProfile}
          />
        );
      default:
        return null;
    }
  };

  const titleMap: Record<ActiveView, string> = {
    login: "Giriş",
    onboarding: "Profil Kurulumu",
    dashboard: "Günlük Pano",
    pantry: "Akıllı Dolap",
    shopping: "Alışveriş Listesi",
    profile: "Profil ve Tercihler",
  };

  if (activeView === "login" || activeView === "onboarding" || !authToken || !currentUser) {
    return (
      <div className="min-h-screen w-full bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
        {syncError && activeView === "login" && (
          <div className="max-w-3xl mx-auto pt-4 px-4">
            <div className="rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-2 text-xs text-amber-900 dark:text-amber-200">
              {syncError}
            </div>
          </div>
        )}
        {renderMainView()}
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 overflow-hidden">
      <NavigationSidebar
        activeView={activeView}
        onNavigate={setActiveView}
        isDarkMode={isDarkMode}
        onToggleDarkMode={handleToggleDarkMode}
        userName={currentUser.name}
        isOpenMobile={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        onLogout={handleLogout}
      />

      <div className="flex-1 flex flex-col h-full overflow-hidden">
        <header className="h-14 shrink-0 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ms-1.5 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-md cursor-pointer"
              aria-label="Menüyü aç"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {titleMap[activeView]}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[200px]">
              {currentUser.email}
            </span>
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
              {currentTime || "--:--"}
            </span>
          </div>
        </header>

        {syncError && (
          <div className="shrink-0 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-800 px-4 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs text-red-800 dark:text-red-200">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError("")}
              className="hover:underline cursor-pointer"
            >
              Kapat
            </button>
          </div>
        )}

        {activeReminder && (
          <div className="shrink-0 bg-zinc-100 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="text-zinc-800 dark:text-zinc-200">
              <strong>{activeReminder.mealName}</strong> saati geldi ({activeReminder.timeString}).
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(
                    new CustomEvent("complete-meal-reminder", {
                      detail: { mealType: activeReminder.mealName },
                    })
                  );
                  setActiveReminder(null);
                }}
                className="px-3 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-medium cursor-pointer whitespace-nowrap"
              >
                Tamamlandı İşaretle
              </button>
              <button
                type="button"
                onClick={() => setActiveReminder(null)}
                className="p-1 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                aria-label="Hatırlatmayı kapat"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="max-w-5xl w-full mx-auto pb-12">{renderMainView()}</div>
        </main>
      </div>
    </div>
  );
}
