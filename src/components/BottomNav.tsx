import { useEffect, useRef, useState, type ElementType } from "react";
import { BarChart3, ChevronDown, Dumbbell, Home, Plus, Target, Wallet } from "lucide-react";

export type BottomNavScreen = "home" | "fitness" | "calendar" | "goals" | "budget";

interface BottomNavProps {
  screen: BottomNavScreen;
  onChange: (screen: BottomNavScreen) => void;
  onAccountClick: () => void;
  onAddClick: () => void;
  username: string;
}

export function BottomNav({ screen, onChange, onAccountClick, onAddClick, username }: BottomNavProps) {
  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const items: { id: BottomNavScreen; icon: ElementType; label: string }[] = [
    { id: "home", icon: Home, label: "Home" },
    { id: "calendar", icon: BarChart3, label: "Calendar" },
    { id: "fitness", icon: Dumbbell, label: "Fitness" },
    { id: "goals", icon: Target, label: "Goals" },
    { id: "budget", icon: Wallet, label: "Budget" },
  ];
  const current = items.find(item => item.id === screen) ?? items[0];
  const initials = username.slice(0, 2).toUpperCase();

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setPageMenuOpen(false);
    };
    if (pageMenuOpen) document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [pageMenuOpen]);

  return (
    <div className="md:hidden fixed bottom-6 left-1/2 -translate-x-1/2 z-30 w-auto max-w-md px-4">
      <div className="relative flex items-center justify-between gap-4 px-4 py-2.5 rounded-full bg-white/95 dark:bg-[#17211D]/95 backdrop-blur-xl border border-slate-200 dark:border-[rgba(74,222,128,0.2)] shadow-2xl">
        <button onClick={() => { setPageMenuOpen(false); onAccountClick(); }} className="w-10 h-10 rounded-full flex items-center justify-center bg-[#E4EAE6] dark:bg-[#2D5A27]/40 text-[#2D5A27] dark:text-[#4ADE80] border border-[#C8D2CE] dark:border-[#4ADE80]/40" style={{ fontSize: 11, fontWeight: 700 }}>{initials}</button>
        <div className="relative" ref={menuRef}>
          <button onClick={() => setPageMenuOpen(!pageMenuOpen)} className="flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-slate-100 dark:bg-[#1E2A25]/80 text-slate-900 dark:text-[#F0F4F2]">
            <current.icon size={16} className="text-[#2D5A27] dark:text-[#4ADE80]" />
            <span className="text-xs font-semibold">{current.label}</span>
            <ChevronDown size={12} className="text-slate-500 dark:text-[#6E8C7D]" />
          </button>
          {pageMenuOpen && (
            <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 z-40 flex flex-col gap-1 p-2 rounded-2xl bg-white/95 dark:bg-[#17211D]/95 border border-slate-200 dark:border-[rgba(74,222,128,0.15)] shadow-lg">
              {items.map(item => {
                const active = screen === item.id;
                return (
                  <button key={item.id} onClick={() => { onChange(item.id); setPageMenuOpen(false); }} className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-left" style={{ backgroundColor: active ? "rgba(45,90,39,.15)" : "transparent" }}>
                    <item.icon size={16} className={active ? "text-[#2D5A27] dark:text-[#4ADE80]" : "text-slate-600 dark:text-slate-300"} />
                    <span className={`text-xs font-semibold ${active ? "text-[#2D5A27] dark:text-[#4ADE80]" : "text-slate-700 dark:text-slate-200"}`}>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <button onClick={() => { setPageMenuOpen(false); onAddClick(); }} className="w-10 h-10 rounded-full flex items-center justify-center bg-[#2D5A27] text-white shadow-lg">
          <Plus size={18} />
        </button>
      </div>
    </div>
  );
}
