// components/layout/AppShell.tsx
// Light sidebar (white) + cream/gray main — matching the AI Career Coach reference UI.

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import {
  LayoutDashboard,
  Sparkles,
  Map,
  FileText,
  Briefcase,
  MessageCircle,
  GraduationCap,
  Clock,
  User,
  Upload,
  LogOut,
  Menu,
  X,
} from 'lucide-react';

const NAV_ITEMS = [
  { label: 'Workspace',  href: '/dashboard',        icon: LayoutDashboard, badge: undefined },
  { label: 'AI Tools',   href: '/quiz',              icon: Sparkles,        badge: '6' as string | undefined },
  { label: 'Roadmap',    href: '/roadmap',           icon: Map,             badge: undefined },
  { label: 'Resume',     href: '/resume-generator',  icon: FileText,        badge: undefined },
  { label: 'Jobs',       href: '/jobs',              icon: Briefcase,       badge: undefined },
  { label: 'Chat',       href: '/chat',              icon: MessageCircle,   badge: undefined },
  { label: 'Colleges',   href: '/colleges',          icon: GraduationCap,  badge: undefined },
  { label: 'My History', href: '/history',           icon: Clock,           badge: undefined },
  { label: 'Profile',    href: '/profile',           icon: User,            badge: undefined },
];

function SidebarContent({ onClose }: { onClose?: () => void }) {
  const { user, signOut } = useAuth();
  const pathname = usePathname();
  const displayName =
    user?.user_metadata?.full_name ?? user?.email?.split('@')[0] ?? 'you';
  const initials = displayName.slice(0, 2).toUpperCase();

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Logo */}
      <div className="px-5 py-5 flex items-center justify-between border-b border-zinc-200">
        <Link href="/dashboard" className="flex items-center gap-2.5" onClick={onClose}>
          <div className="w-8 h-8 rounded-lg bg-violet-600 flex items-center justify-center shadow-md shadow-violet-200">
            <span className="text-white font-bold text-sm">S</span>
          </div>
          <div>
            <span className="font-semibold text-zinc-900 text-lg leading-none tracking-tight">
              Sensei.AI
            </span>
            <p className="text-xs text-zinc-400 leading-none mt-0.5 font-normal">
              Career Companion
            </p>
          </div>
        </Link>
        {onClose && (
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-700 md:hidden">
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.map(({ label, href, icon: Icon, badge }) => {
          const active =
            href === '/dashboard'
              ? pathname === '/dashboard'
              : pathname === href || pathname.startsWith(href + '/');
          return (
            <Link
              key={href}
              href={href}
              onClick={onClose}
              className={`
                flex items-center gap-3 px-3 py-3 rounded-lg text-base font-medium transition-all
                ${active
                  ? 'bg-violet-50 text-violet-700'
                  : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100'
                }
              `}
            >
              <Icon
                className={`w-5 h-5 flex-shrink-0 ${
                  active ? 'text-violet-600' : 'text-zinc-400'
                }`}
              />
              <span className="flex-1">{label}</span>
              {badge && (
                <span className="text-xs font-semibold bg-zinc-100 text-zinc-500 px-2 py-0.5 rounded-full">
                  {badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* User + actions */}
      <div className="border-t border-zinc-200 p-3 space-y-1">
        {/* User chip */}
        <div className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-zinc-50 mb-2">
          <div className="w-7 h-7 rounded-full bg-violet-100 flex items-center justify-center text-violet-700 font-bold text-xs flex-shrink-0">
            {initials}
          </div>
          <p className="text-sm text-zinc-700 font-medium truncate">{displayName}</p>
        </div>

        <Link
          href="/onboarding"
          onClick={onClose}
          className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-base text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-all"
        >
          <Upload className="w-5 h-5 text-zinc-400" />
          Re-upload resume
        </Link>
        <button
          onClick={() => { onClose?.(); signOut(); }}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-base text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-all"
        >
          <LogOut className="w-5 h-5 text-zinc-400" />
          Sign out
        </button>
      </div>
    </div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-[#F4F4F5]">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex flex-col w-64 flex-shrink-0 bg-white border-r border-zinc-200 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/30 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile drawer */}
      <aside
        className={`
          fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-zinc-200
          transform transition-transform duration-300 ease-out md:hidden
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}
        `}
      >
        <SidebarContent onClose={() => setMobileOpen(false)} />
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile topbar */}
        <header className="md:hidden flex items-center justify-between px-4 py-3 bg-white border-b border-zinc-200 sticky top-0 z-30">
          <button
            onClick={() => setMobileOpen(true)}
            className="text-zinc-500 hover:text-zinc-900 p-1"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-violet-600 flex items-center justify-center">
              <span className="text-white font-bold text-xs">S</span>
            </div>
            <span className="font-semibold text-zinc-900 text-sm">Sensei.AI</span>
          </div>
          <div className="w-7" />
        </header>

        <main className="flex-1 overflow-y-auto bg-[#F4F4F5]">
          {children}
        </main>
      </div>
    </div>
  );
}
