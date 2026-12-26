import React, { useState } from 'react';
import {
  Home,
  Refrigerator,
  ChefHat,
  CalendarDays,
  ShoppingBasket,
  MessageCircle,
  Trophy,
  Settings,
  Menu,
  X,
  LogIn,
  LogOut,
  CloudCheck,
  Users,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { getLevelInfo } from '../lib/gamification';
import type { NavPage } from '../types';

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'kitchen', label: 'My Kitchen', icon: Refrigerator },
  { id: 'recipes', label: 'Discover Recipes', icon: ChefHat },
  { id: 'planner', label: 'Meal Planner', icon: CalendarDays },
  { id: 'shopping', label: 'Shopping List', icon: ShoppingBasket },
  { id: 'assistant', label: 'AI Assistant', icon: MessageCircle },
  { id: 'progress', label: 'My Progress', icon: Trophy },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activePage,
    setActivePage,
    state,
    user,
    syncing,
    activeMemberId,
    setActiveMemberId,
    openLoginPage,
    handleSignOut,
  } = usePantry();
  const [mobileOpen, setMobileOpen] = useState(false);

  const level = getLevelInfo(state.profile.xp);
  const uncheckedCount = state.shopping.filter((s) => !s.checked).length;

  const navigate = (id: NavPage) => {
    setActivePage(id);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#f2f6ec] text-[#1d1a39] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-[#fcfbf6] border-r border-[#d7e1ce] px-4 py-6">
        <button
          onClick={() => navigate('dashboard')}
          className="text-left px-3 pb-4 border-b border-[#e5ede0]"
        >
          <span className="font-display text-2xl font-semibold tracking-tight text-[#1d1a39] whitespace-nowrap">
            Pantrywise
          </span>
        </button>

        {/* Active Family Profile Switcher */}
        <div className="mt-4 px-2 pb-4 border-b border-[#e5ede0]">
          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#56526d] mb-1.5 px-1">
            <Users className="h-3.5 w-3.5 text-[#2e5e3e]" />
            Active profile
          </label>
          <select
            aria-label="Switch family profile"
            value={activeMemberId}
            onChange={(e) => setActiveMemberId(e.target.value)}
            className="h-9 w-full rounded-lg border border-[#d7e1ce] bg-white px-2.5 text-xs font-medium text-[#1d1a39] focus:border-[#2e5e3e] outline-none"
          >
            <option value="family">Shared Family</option>
            {state.profile.householdMembers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.role})
              </option>
            ))}
          </select>
        </div>

        <nav className="mt-4 flex-1 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activePage === id;
            return (
              <button
                key={id}
                onClick={() => navigate(id)}
                className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#e5ede0] text-[#1d1a39] font-semibold'
                    : 'text-[#56526d] hover:bg-[#f2f6ec] hover:text-[#1d1a39]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-[#2e5e3e]' : 'text-[#78748f]'}`} />
                  <span className="truncate">{label}</span>
                </span>
                {id === 'shopping' && uncheckedCount > 0 && (
                  <span className="text-xs font-semibold text-[#2e5e3e] tabular-nums">
                    {uncheckedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-[#e5ede0] space-y-3">
          <div className="px-3">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-semibold text-[#1d1a39]">Level {level.level}</span>
              <span className="text-[#56526d] tabular-nums">{state.profile.xp} XP</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#e5ede0]">
              <div
                className="h-full rounded-full bg-[#2e5e3e] transition-all duration-300"
                style={{ width: `${level.progressPct}%` }}
              />
            </div>
            <p className="mt-1 text-[11px] text-[#78748f]">{level.title} · {state.profile.dailyStreak}-day streak</p>
          </div>

          {user ? (
            <div className="px-3 pt-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#1d1a39] truncate flex items-center gap-1">
                  <CloudCheck className="h-3.5 w-3.5 text-[#2e5e3e] shrink-0" />
                  {syncing ? 'Syncing...' : user.displayName || 'Synced'}
                </p>
                <p className="text-[11px] text-[#78748f] truncate">{user.email}</p>
              </div>
              <button
                onClick={handleSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="p-2 rounded-lg text-[#56526d] hover:bg-[#e5ede0] hover:text-[#1d1a39] transition-colors shrink-0"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={openLoginPage}
              className="w-full flex items-center justify-center gap-2 rounded-lg border border-[#d7e1ce] bg-white px-3 py-2 text-xs font-medium text-[#1d1a39] hover:bg-[#f2f6ec] transition-colors whitespace-nowrap"
            >
              <LogIn className="h-3.5 w-3.5 text-[#2e5e3e]" />
              Sign in &amp; family setup
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-[#1d1a39]/40 backdrop-blur-[2px]"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="h-full w-72 max-w-[85vw] bg-[#fcfbf6] border-r border-[#d7e1ce] p-5 flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#e5ede0]">
              <span className="font-display text-2xl font-semibold text-[#1d1a39]">Pantrywise</span>
              <button
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="p-2 rounded-lg text-[#56526d] hover:bg-[#e5ede0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 pb-3 border-b border-[#e5ede0]">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#56526d] mb-1">
                <Users className="h-3.5 w-3.5 text-[#2e5e3e]" />
                Active profile
              </label>
              <select
                aria-label="Switch family profile"
                value={activeMemberId}
                onChange={(e) => setActiveMemberId(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-white px-2.5 text-sm font-medium text-[#1d1a39]"
              >
                <option value="family">Shared Family</option>
                {state.profile.householdMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.role})
                  </option>
                ))}
              </select>
            </div>
            <nav className="mt-3 flex-1 space-y-1">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = activePage === id;
                return (
                  <button
                    key={id}
                    onClick={() => navigate(id)}
                    className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-colors ${
                      active ? 'bg-[#e5ede0] text-[#1d1a39] font-semibold' : 'text-[#56526d]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className={`h-5 w-5 ${active ? 'text-[#2e5e3e]' : 'text-[#78748f]'}`} />
                      {label}
                    </span>
                    {id === 'shopping' && uncheckedCount > 0 && (
                      <span className="text-xs font-semibold text-[#2e5e3e] tabular-nums">{uncheckedCount}</span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="pt-4 border-t border-[#e5ede0]">
              {user ? (
                <button
                  onClick={handleSignOut}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-[#d7e1ce] px-3 py-2.5 text-sm font-medium text-[#1d1a39]"
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </button>
              ) : (
                <button
                  onClick={() => {
                    setMobileOpen(false);
                    openLoginPage();
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#2e5e3e] px-3 py-2.5 text-sm font-medium text-white"
                >
                  <LogIn className="h-4 w-4" />
                  Sign in &amp; family setup
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between bg-[#fcfbf6]/95 backdrop-blur-sm border-b border-[#d7e1ce] px-4 h-14">
          <button
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="p-2 -ml-2 rounded-lg text-[#1d1a39] hover:bg-[#e5ede0]"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-display text-xl font-semibold text-[#1d1a39] whitespace-nowrap">
            Pantrywise
          </span>
          <button
            onClick={() => navigate('kitchen')}
            className="text-xs font-semibold text-[#2e5e3e] whitespace-nowrap shrink-0 px-2 py-1"
          >
            Scan
          </button>
        </header>

        <main className="flex-1 w-full max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-9">
          {children}
        </main>
      </div>
    </div>
  );
}
