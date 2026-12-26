"use client";

import React from "react";
import Link from "next/link";
import { Tractor, Wrench, Sprout, ArrowRight } from "lucide-react";

const PORTALS = [
  {
    href: "/auth/owner",
    title: "Owner Portal",
    tag: "Management & Finance",
    desc: "Full access to revenue & machine P&L, fleet dispatch, khata dues, operator wages, and 40% subsidy tracking.",
    icon: Tractor,
    card: "hover:border-forest-700",
    iconBox: "bg-forest-900 text-harvest-500",
    cta: "Owner Sign In / Sign Up",
    ctaColor: "bg-forest-800 text-white group-hover:bg-forest-700",
  },
  {
    href: "/auth/vendor",
    title: "Vendor Portal",
    tag: "Operators, Mechanics & Suppliers",
    desc: "Dedicated workspace for field operators, breakdown mechanics, spare-parts suppliers, and diesel partners.",
    icon: Wrench,
    card: "hover:border-harvest-600",
    iconBox: "bg-harvest-600 text-white",
    cta: "Vendor Sign In / Sign Up",
    ctaColor: "bg-harvest-600 text-white group-hover:bg-harvest-700",
  },
  {
    href: "/auth/customer",
    title: "Customer Portal",
    tag: "Farmers (किसान पोर्टल)",
    desc: "Book rotavators, seed drills & harvesters, save your fields once in acres, check live booking status, and view 0% GST bills.",
    icon: Sprout,
    card: "hover:border-teal-700",
    iconBox: "bg-teal-700 text-white",
    cta: "Customer Sign In / Sign Up",
    ctaColor: "bg-teal-700 text-white group-hover:bg-teal-800",
  },
];

export default function LoginHubPage() {
  return (
    <div className="min-h-screen bg-earth-50 flex flex-col items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl space-y-8">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-forest-100 text-forest-900 text-xs font-bold">
            <Tractor className="w-4 h-4 text-forest-800" />
            Dharti Agri Rentals • Indore District
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-earth-900">
            Choose Your Portal
          </h1>
          <p className="text-sm text-earth-800/70 max-w-xl mx-auto">
            Separate secure Sign In &amp; Sign Up experiences for Owners, Vendors, and Farmer Customers.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {PORTALS.map((p) => {
            const Icon = p.icon;
            return (
              <Link
                key={p.href}
                href={p.href}
                className={`group bg-white rounded-2xl border border-earth-200 ${p.card} p-6 shadow-sm hover:shadow-md transition flex flex-col justify-between gap-6`}
              >
                <div className="space-y-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center shadow-sm ${p.iconBox}`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-earth-800/55">{p.tag}</div>
                    <h2 className="text-xl font-bold text-earth-900 mt-0.5">{p.title}</h2>
                    <p className="text-xs text-earth-800/75 leading-relaxed mt-2">{p.desc}</p>
                  </div>
                </div>

                <div className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-between transition ${p.ctaColor}`}>
                  <span>{p.cta}</span>
                  <ArrowRight className="w-4 h-4" />
                </div>
              </Link>
            );
          })}
        </div>

        <div className="text-center text-xs text-earth-800/60">
          <Link href="/" className="hover:underline font-medium">
            ← Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
