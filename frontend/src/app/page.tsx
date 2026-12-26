"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Tractor,
  Sprout,
  Wrench,
  SprayCan,
  Wheat,
  ArrowRight,
  ShieldCheck,
  MapPin,
  Clock,
  IndianRupee,
  Menu,
  X,
} from "lucide-react";

const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/auth/customer", label: "Customer Login" },
  { href: "/auth/vendor", label: "Vendor Login" },
  { href: "/auth/owner", label: "Owner Login" },
];

const RENTALS = [
  {
    name: "Tractor + Rotavator",
    rate: "₹1,000 / hour",
    desc: "Breaks up the soil to prepare fields for sowing. Includes operator and diesel.",
    fleet: "8 Tractors in fleet",
    icon: Tractor,
    badge: "bg-emerald-100 text-emerald-900",
    iconBox: "bg-emerald-100 text-emerald-800",
  },
  {
    name: "Seed Drill",
    rate: "₹900 / acre",
    desc: "Sows soybean or wheat in straight rows at the right depth, pulled by our tractor with operator.",
    fleet: "5 Seed Drills in fleet",
    icon: Sprout,
    badge: "bg-amber-100 text-amber-900",
    iconBox: "bg-amber-100 text-amber-800",
  },
  {
    name: "Combine Harvester",
    rate: "₹2,000 / acre",
    desc: "Cuts, threshes, and cleans the crop in one pass with an experienced operator (+ optional Straw Reaper).",
    fleet: "2 Harvesters • 2 Reapers",
    icon: Wheat,
    badge: "bg-indigo-100 text-indigo-900",
    iconBox: "bg-indigo-100 text-indigo-800",
  },
  {
    name: "Small Tools",
    rate: "₹300 / day",
    desc: "Battery sprayers and water pumps taken home against a refundable ₹1,000 security deposit.",
    fleet: "14 Sprayers • 6 Pumps",
    icon: SprayCan,
    badge: "bg-teal-100 text-teal-900",
    iconBox: "bg-teal-100 text-teal-800",
  },
];

const PORTALS = [
  {
    href: "/auth/customer",
    label: "Customer Login",
    subtitle: "For Farmers",
    desc: "Book equipment, save your fields once in acres, track bookings, and view 0% GST bills & Hindi confirmations.",
    cta: "Enter Customer Portal",
    icon: Sprout,
    border: "hover:border-teal-700",
    iconBg: "bg-teal-700 text-white",
    btn: "bg-teal-700 hover:bg-teal-800 text-white",
  },
  {
    href: "/auth/vendor",
    label: "Vendor Login",
    subtitle: "Operators, Mechanics & Suppliers",
    desc: "Log field meter readings, diesel fills, and photos; respond to breakdown alerts; manage spare parts and repairs.",
    cta: "Enter Vendor Portal",
    icon: Wrench,
    border: "hover:border-harvest-600",
    iconBg: "bg-harvest-600 text-white",
    btn: "bg-harvest-600 hover:bg-harvest-700 text-white",
  },
  {
    href: "/auth/owner",
    label: "Owner Login",
    subtitle: "Management & Finance",
    desc: "Oversee fleet dispatch, village route schedules, revenue & operating cost per machine, khata dues, and subsidies.",
    cta: "Enter Owner Portal",
    icon: Tractor,
    border: "hover:border-forest-800",
    iconBg: "bg-forest-900 text-harvest-500",
    btn: "bg-forest-800 hover:bg-forest-700 text-white",
  },
];

export default function HomePage() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-earth-50 text-earth-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 bg-forest-900/95 backdrop-blur border-b border-white/10 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-harvest-500 text-forest-900 flex items-center justify-center shadow-sm">
              <Tractor className="w-5 h-5" />
            </div>
            <div className="leading-tight">
              <div className="font-bold text-sm sm:text-base tracking-tight">Dharti Agri Rentals</div>
              <div className="text-[10px] text-emerald-200/80 hidden sm:block">Indore District • Farm Machinery Hire</div>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1.5">
            <Link
              href="/"
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-white/15 transition"
            >
              Home
            </Link>
            <Link
              href="/auth/customer"
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-emerald-100 hover:bg-white/10 hover:text-white transition"
            >
              Customer Login
            </Link>
            <Link
              href="/auth/vendor"
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-emerald-100 hover:bg-white/10 hover:text-white transition"
            >
              Vendor Login
            </Link>
            <Link
              href="/auth/owner"
              className="ml-1 px-4 py-2 rounded-xl text-xs font-bold bg-harvest-500 text-forest-900 hover:bg-amber-400 transition shadow-sm"
            >
              Owner Login
            </Link>
          </nav>

          {/* Mobile Menu Button */}
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="md:hidden p-2 rounded-lg bg-white/10 hover:bg-white/20"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Dropdown */}
        {mobileOpen && (
          <div className="md:hidden bg-forest-900 border-t border-white/10 px-4 py-3 space-y-1">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`block px-3.5 py-2.5 rounded-xl text-sm font-semibold ${
                  item.href === "/auth/owner"
                    ? "bg-harvest-500 text-forest-900 mt-1"
                    : "text-emerald-100 hover:bg-white/10"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section className="bg-gradient-to-br from-forest-900 via-forest-800 to-[#1E5E36] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-22 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-harvest-500">
              <MapPin className="w-3.5 h-3.5" />
              40 Villages Across Indore District • Soybean &amp; Wheat
            </div>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight">
              Reliable Farm Machinery Rentals, <span className="text-harvest-500">Zero Delays.</span>
            </h1>
            <p className="text-sm sm:text-base text-emerald-100/85 max-w-2xl leading-relaxed">
              Dharti Agri Rentals connects around 1,200 small farmers with modern tractors, seed drills, combine harvesters, straw reapers, and small tools — backed by transparent scheduling, fair billing with 0% GST, and instant Hindi confirmations.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href="/auth/customer"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-harvest-500 text-forest-900 font-bold text-sm hover:bg-amber-400 transition shadow-md"
              >
                Customer Login <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/auth/vendor"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/15 text-white border border-white/20 font-semibold text-sm hover:bg-white/25 transition"
              >
                Vendor Login
              </Link>
              <Link
                href="/auth/owner"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white text-forest-900 font-semibold text-sm hover:bg-earth-100 transition shadow-sm"
              >
                Owner Login
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-3.5">
            {[
              { label: "Small Farmers", value: "1,200+", sub: "Indore district" },
              { label: "Villages Served", value: "40", sub: "GPS-routed dispatch" },
              { label: "Fleet Machines", value: "17", sub: "8 tractors • 5 drills • 2 harvesters" },
              { label: "Skilled Operators", value: "10", sub: "Trained crew on duty" },
            ].map((stat) => (
              <div
                key={stat.label}
                className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-2xl p-5 space-y-1"
              >
                <div className="text-2xl sm:text-3xl font-bold tabular-nums text-harvest-500">{stat.value}</div>
                <div className="text-sm font-semibold text-white">{stat.label}</div>
                <div className="text-[11px] text-emerald-100/75">{stat.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Portal Cards */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 w-full space-y-6">
        <div className="text-center max-w-2xl mx-auto space-y-1.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-forest-700">Role-Based Access</div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-earth-900">Sign In to Your Portal</h2>
          <p className="text-sm text-earth-800/70">
            Dedicated Sign In &amp; Sign Up portals built for farmers, vendors, and business owners.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {PORTALS.map((p) => {
            const Icon = p.icon;
            return (
              <div
                key={p.href}
                className={`bg-white rounded-2xl border border-earth-200 ${p.border} p-6 shadow-sm hover:shadow-md transition flex flex-col justify-between gap-6`}
              >
                <div className="space-y-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${p.iconBg}`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-earth-800/55">{p.subtitle}</div>
                    <h3 className="text-xl font-bold text-earth-900 mt-0.5">{p.label}</h3>
                    <p className="text-xs text-earth-800/75 leading-relaxed mt-2">{p.desc}</p>
                  </div>
                </div>
                <Link
                  href={p.href}
                  className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-between transition ${p.btn}`}
                >
                  <span>{p.cta}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      {/* Equipment Rental Rates */}
      <section className="bg-white border-y border-earth-200 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-forest-700">Transparent Pricing</div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-earth-900">Equipment Rental Rates</h2>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-auto">
              <IndianRupee className="w-3.5 h-3.5" /> 0% GST — Farm Hire Exempt
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {RENTALS.map((r) => {
              const Icon = r.icon;
              return (
                <div key={r.name} className="p-5 rounded-2xl border border-earth-200 bg-earth-50/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className={`p-2.5 rounded-xl ${r.iconBox}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className={`text-xs font-bold px-2.5 py-1 rounded-full tabular-nums ${r.badge}`}>
                      {r.rate}
                    </span>
                  </div>
                  <div className="font-bold text-base text-earth-900">{r.name}</div>
                  <p className="text-xs text-earth-800/75 leading-relaxed">{r.desc}</p>
                  <div className="text-[11px] font-semibold text-forest-800 pt-1">{r.fleet}</div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Highlights Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 w-full">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          {[
            {
              icon: ShieldCheck,
              title: "Zero Double-Booking",
              desc: "Automated scheduling checks machine, implement, operator, and travel time before confirming any slot.",
            },
            {
              icon: Clock,
              title: "Proof-Based Billing",
              desc: "Start/end hour-meter readings, stuck-time deductions, field photos, and farmer confirmation eliminate disputes.",
            },
            {
              icon: MapPin,
              title: "Hindi Confirmations & Khata",
              desc: "Simple Hindi updates for bookings, breakdowns, and reminders — with Cash, UPI, and Mandi Credit tracking.",
            },
          ].map((h) => {
            const Icon = h.icon;
            return (
              <div key={h.title} className="bg-white p-5 rounded-2xl border border-earth-200 shadow-sm flex items-start gap-3.5">
                <div className="p-2.5 rounded-xl bg-forest-50 text-forest-800 shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-bold text-sm text-earth-900">{h.title}</div>
                  <p className="text-xs text-earth-800/70 mt-1 leading-relaxed">{h.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto bg-forest-900 text-emerald-100/80 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div>
            <strong className="text-white">Dharti Agri Rentals</strong> • Rau Depot, Indore District, MP
          </div>
          <div className="flex flex-wrap items-center gap-4 font-semibold">
            {NAV_LINKS.map((item) => (
              <Link key={item.href} href={item.href} className="hover:text-white transition">
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
