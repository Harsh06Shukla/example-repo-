"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Cpu,
  PhoneIncoming,
  Smartphone,
  Wrench,
  SprayCan,
  IndianRupee,
  Tractor,
  Menu,
  X,
  RefreshCw,
  LogIn,
  LogOut,
  Sprout,
  ShieldAlert,
  Home,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { AuthUser, clearSession, getUser, UserRole } from "@/lib/auth";

const OWNER_NAV = [
  { href: "/dashboard", label: "Owner Dashboard", sub: "Revenue & Fleet P&L", icon: LayoutDashboard },
  { href: "/dispatch", label: "Dispatch & Schedule", sub: "Queue, Timeline & Map", icon: Cpu },
  { href: "/intake", label: "Bookings & Intake", sub: "Calls & WhatsApp", icon: PhoneIncoming },
  { href: "/operator", label: "Operator App", sub: "Field Logs & Sync", icon: Smartphone },
  { href: "/tools", label: "Small Tools", sub: "Rentals & Deposits", icon: SprayCan },
  { href: "/maintenance", label: "Maintenance", sub: "Service & Spares", icon: Wrench },
  { href: "/finance", label: "Billing & Khata", sub: "Invoices & Subsidies", icon: IndianRupee },
];

const VENDOR_NAV = [
  { href: "/vendor", label: "Vendor Dashboard", sub: "Jobs & Alerts", icon: Wrench },
  { href: "/operator", label: "Operator App", sub: "Field Logs & Sync", icon: Smartphone },
  { href: "/maintenance", label: "Maintenance", sub: "Service & Spares", icon: Wrench },
  { href: "/tools", label: "Small Tools", sub: "Repairs & Returns", icon: SprayCan },
];

const CUSTOMER_NAV = [
  { href: "/customer", label: "Customer Dashboard", sub: "Fields, Bookings & Bills", icon: Sprout },
];

const ROUTE_ROLES: Record<string, { allowed: UserRole[]; label: string; loginHref: string }> = {
  "/dashboard": { allowed: ["owner"], label: "Owner", loginHref: "/auth/owner" },
  "/dispatch": { allowed: ["owner"], label: "Owner", loginHref: "/auth/owner" },
  "/intake": { allowed: ["owner"], label: "Owner", loginHref: "/auth/owner" },
  "/finance": { allowed: ["owner"], label: "Owner", loginHref: "/auth/owner" },
  "/operator": { allowed: ["owner", "vendor"], label: "Owner or Vendor", loginHref: "/auth/vendor" },
  "/maintenance": { allowed: ["owner", "vendor"], label: "Owner or Vendor", loginHref: "/auth/vendor" },
  "/tools": { allowed: ["owner", "vendor"], label: "Owner or Vendor", loginHref: "/auth/vendor" },
  "/vendor": { allowed: ["vendor", "owner"], label: "Vendor", loginHref: "/auth/vendor" },
  "/customer": { allowed: ["customer"], label: "Customer", loginHref: "/auth/customer" },
};

const HOME_BY_ROLE: Record<UserRole, string> = {
  owner: "/dashboard",
  vendor: "/vendor",
  customer: "/customer",
};

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [badges, setBadges] = useState<Record<string, number>>({});
  const [resetting, setResetting] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const isPublicPage = pathname === "/" || pathname === "/login" || pathname.startsWith("/auth/");

  useEffect(() => {
    const syncUser = () => {
      setUser(getUser());
      setAuthReady(true);
    };
    syncUser();
    window.addEventListener("dharti-auth-change", syncUser);
    window.addEventListener("storage", syncUser);
    return () => {
      window.removeEventListener("dharti-auth-change", syncUser);
      window.removeEventListener("storage", syncUser);
    };
  }, [pathname]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    if (isPublicPage || !user || user.role === "customer") return;
    const loadCounts = async () => {
      try {
        const data = await apiFetch("/api/bootstrap");
        setBadges({
          "/dispatch": (data.counts?.bookings_queued || 0) + (data.counts?.bookings_waiting || 0),
          "/tools": data.counts?.overdue_tools || 0,
          "/maintenance": (data.counts?.open_breakdowns || 0) + (data.counts?.machines_service_due || 0),
        });
      } catch {
        // backend might still be starting
      }
    };
    loadCounts();
    const timer = setInterval(loadCounts, 15000);
    return () => clearInterval(timer);
  }, [pathname, isPublicPage, user?.role]);

  if (isPublicPage) {
    return <>{children}</>;
  }

  const rule = Object.entries(ROUTE_ROLES).find(
    ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )?.[1];
  const isAuthorized = !rule || (!!user && rule.allowed.includes(user.role));

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-earth-50 text-xs font-semibold text-earth-800/60">
        Loading workspace…
      </div>
    );
  }

  if (!isAuthorized && rule) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-earth-50 p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-earth-200 shadow-lg p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 mx-auto flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-earth-900">
            {user ? `${rule.label} Access Only` : `${rule.label} Sign In Required`}
          </h1>
          <p className="text-xs text-earth-800/75 leading-relaxed">
            {user
              ? `You are currently signed in as ${user.name} (${user.role}). This dashboard feature is restricted to ${rule.label} accounts.`
              : `This page belongs to the ${rule.label} Dashboard. Please sign in with a ${rule.label} account to continue.`}
          </p>
          <div className="flex flex-col gap-2 pt-2">
            {user ? (
              <Link
                href={HOME_BY_ROLE[user.role]}
                className="w-full py-2.5 px-4 rounded-xl bg-forest-800 text-white text-xs font-bold hover:bg-forest-700"
              >
                Go to My {user.role.charAt(0).toUpperCase() + user.role.slice(1)} Dashboard
              </Link>
            ) : (
              <Link
                href={rule.loginHref}
                className="w-full py-2.5 px-4 rounded-xl bg-forest-800 text-white text-xs font-bold hover:bg-forest-700"
              >
                Sign In to {rule.label} Portal
              </Link>
            )}
            <Link
              href="/"
              className="w-full py-2.5 px-4 rounded-xl border border-earth-200 text-earth-900 text-xs font-semibold hover:bg-earth-100 inline-flex items-center justify-center gap-1.5"
            >
              <Home className="w-3.5 h-3.5" /> Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const navItems =
    user?.role === "customer" ? CUSTOMER_NAV : user?.role === "vendor" ? VENDOR_NAV : OWNER_NAV;

  const handleReset = async () => {
    if (!confirm("Clear all farmers, bookings, invoices, payments, and logs to start completely fresh? (40 villages, 17 machines, 10 operators, and 20 tools stay ready.)")) return;
    setResetting(true);
    try {
      await apiFetch("/api/scheduler/scenarios/reset_demo", { method: "POST" });
      window.location.reload();
    } finally {
      setResetting(false);
    }
  };

  const handleLogout = () => {
    clearSession();
    router.push("/login");
  };

  return (
    <div className="min-h-screen flex bg-earth-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-forest-900 text-emerald-50 border-r border-forest-800 sticky top-0 h-screen">
        <div className="p-5 border-b border-white/10">
          <Link href={user?.role === "customer" ? "/customer" : user?.role === "vendor" ? "/vendor" : "/dashboard"} className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-harvest-500 text-forest-900 flex items-center justify-center shadow-sm">
              <Tractor className="w-6 h-6" />
            </div>
            <div>
              <div className="font-bold text-base tracking-tight text-white">Dharti Agri Rentals</div>
              <div className="text-[11px] text-emerald-200/80">
                {user ? `${user.role.toUpperCase()} PORTAL` : "Indore • 40 Villages • 17 Machines"}
              </div>
            </div>
          </Link>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            const badge = badges[item.href] || 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl transition ${
                  active
                    ? "bg-white/15 text-white shadow-sm"
                    : "text-emerald-100/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? "text-harvest-500" : "text-emerald-300/80"}`} />
                  <div className="truncate">
                    <div className="text-sm font-medium leading-tight">{item.label}</div>
                    <div className="text-[11px] text-emerald-200/60 leading-tight">{item.sub}</div>
                  </div>
                </div>
                {badge > 0 && (
                  <span
                    className={`ml-2 px-1.5 py-0.5 text-[11px] font-semibold rounded-full tabular-nums ${
                      item.href === "/tools" || item.href === "/maintenance"
                        ? "bg-red-500/90 text-white"
                        : "bg-harvest-500 text-forest-900"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          {user ? (
            <div className="rounded-xl bg-white/10 p-3 text-[11px] space-y-2">
              <div>
                <div className="font-semibold text-white truncate">{user.name}</div>
                <div className="text-emerald-200/75 capitalize">{user.role} • {user.phone}</div>
              </div>
              <div className="flex gap-1.5">
                <Link href="/login" className="flex-1 py-1.5 px-2 rounded-lg bg-white/10 text-center text-emerald-100 hover:bg-white/20 font-semibold">
                  Switch
                </Link>
                <button
                  onClick={handleLogout}
                  className="flex-1 py-1.5 px-2 rounded-lg bg-red-500/25 text-red-100 hover:bg-red-500/40 font-semibold inline-flex items-center justify-center gap-1"
                >
                  <LogOut className="w-3 h-3" /> Sign Out
                </button>
              </div>
            </div>
          ) : (
            <Link
              href="/login"
              className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-harvest-500 text-forest-900 font-bold text-xs hover:bg-amber-400 transition"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In / Sign Up Portals
            </Link>
          )}

          {user?.role === "owner" && (
            <button
              onClick={handleReset}
              disabled={resetting}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-white/15 text-xs text-emerald-100 hover:bg-white/10 transition disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${resetting ? "animate-spin" : ""}`} />
              Reset Records
            </button>
          )}
          <Link
            href="/"
            className="w-full flex items-center justify-center gap-2 py-1.5 px-3 rounded-lg text-[11px] text-emerald-200/80 hover:text-white hover:bg-white/10 transition"
          >
            <Home className="w-3.5 h-3.5" /> Public Home
          </Link>
        </div>
      </aside>

      {/* Mobile Header */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-forest-900 text-white border-b border-forest-800">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-harvest-500 text-forest-900 flex items-center justify-center">
              <Tractor className="w-5 h-5" />
            </div>
            <span className="font-bold text-sm">Dharti Agri Rentals</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/login" className="px-2.5 py-1 rounded-lg bg-harvest-500 text-forest-900 text-[11px] font-bold">
              {user ? user.role.toUpperCase() : "Portals"}
            </Link>
            <button onClick={() => setMobileOpen(!mobileOpen)} className="p-1.5 rounded-lg bg-white/10">
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {mobileOpen && (
          <div className="lg:hidden fixed inset-0 z-40 bg-black/40" onClick={() => setMobileOpen(false)}>
            <div className="w-72 h-full bg-forest-900 text-white p-4 space-y-1 flex flex-col" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/10">
                <span className="font-bold">Navigation</span>
                <button onClick={() => setMobileOpen(false)}>
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm ${
                        active ? "bg-white/15 font-semibold" : "text-emerald-100/80"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
              {user ? (
                <button onClick={handleLogout} className="w-full py-2 rounded-xl bg-red-500/25 text-red-100 text-xs font-bold">
                  Sign Out ({user.name})
                </button>
              ) : (
                <Link href="/login" onClick={() => setMobileOpen(false)} className="w-full py-2.5 text-center rounded-xl bg-harvest-500 text-forest-900 text-xs font-bold">
                  Sign In / Sign Up Portals
                </Link>
              )}
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
