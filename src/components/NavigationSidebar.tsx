import React from "react";
import { ActiveView } from "../types";
import {
  LayoutDashboard,
  ShoppingBag,
  ShoppingBasket,
  User,
  LogOut,
  Sun,
  Moon,
  X,
} from "lucide-react";

interface NavigationSidebarProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  userName: string;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onLogout: () => void;
}

export default function NavigationSidebar({
  activeView,
  onNavigate,
  isDarkMode,
  onToggleDarkMode,
  userName,
  isOpenMobile,
  onCloseMobile,
  onLogout,
}: NavigationSidebarProps) {
  const menuItems = [
    { id: "dashboard", label: "Günlük Pano", icon: LayoutDashboard },
    { id: "pantry", label: "Akıllı Dolap", icon: ShoppingBag },
    { id: "shopping", label: "Alışveriş Listesi", icon: ShoppingBasket },
    { id: "profile", label: "Profil ve Tercihler", icon: User },
  ] as const;

  const handleItemClick = (view: ActiveView) => {
    onNavigate(view);
    onCloseMobile();
  };

  const renderContent = () => (
    <div className="flex flex-col h-full bg-white dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 p-4">
      <div className="px-2 pb-4 mb-4 border-b border-zinc-200 dark:border-zinc-800">
        <h2 className="font-semibold text-base text-zinc-900 dark:text-zinc-100">
          FitAI Mutfak
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
          {userName}
        </p>
      </div>

      <nav className="flex-1 space-y-1">
        {menuItems.map((item) => {
          const isActive = activeView === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleItemClick(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                  : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-transparent"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="mt-auto pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-1">
        <button
          type="button"
          onClick={onToggleDarkMode}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isDarkMode ? (
            <>
              <Sun className="h-4 w-4 shrink-0" />
              <span>Aydınlık Moda Geç</span>
            </>
          ) : (
            <>
              <Moon className="h-4 w-4 shrink-0" />
              <span>Koyu Moda Geç</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Çıkış Yap</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-60 h-screen shrink-0 sticky top-0">
        {renderContent()}
      </aside>

      {isOpenMobile && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/50"
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[85vw] h-full flex flex-col z-10">
            <button
              type="button"
              onClick={onCloseMobile}
              className="absolute right-3 top-3 p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              aria-label="Menüyü kapat"
            >
              <X className="h-4 w-4" />
            </button>
            {renderContent()}
          </div>
        </div>
      )}
    </>
  );
}
