"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Wrench, AlertOctagon, Package, Smartphone, SprayCan, ArrowRight } from "lucide-react";
import { apiFetch, formatDateTime, SERVICE_META } from "@/lib/api";
import { authHeaders, getUser } from "@/lib/auth";

export default function VendorPortalPage() {
  const [user, setUser] = useState<any>(null);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const u = getUser();
    setUser(u);
    if (!u || (u.role !== "vendor" && u.role !== "owner")) {
      setLoading(false);
      return;
    }
    apiFetch("/api/vendor/overview", { headers: authHeaders() })
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (!loading && (!user || (user.role !== "vendor" && user.role !== "owner"))) {
    return (
      <div className="max-w-lg mx-auto mt-12 bg-white p-8 rounded-2xl border border-earth-200 text-center space-y-4 shadow-sm">
        <Wrench className="w-10 h-10 text-harvest-600 mx-auto" />
        <h1 className="text-xl font-bold text-earth-900">Vendor Sign In Required</h1>
        <p className="text-xs text-earth-800/70">
          Please sign in with your Vendor / Partner account to access assigned jobs, breakdown alerts, and spare parts.
        </p>
        <Link href="/auth/vendor" className="inline-block px-5 py-2.5 rounded-xl bg-harvest-600 text-white text-sm font-bold hover:bg-harvest-700">
          Go to Vendor Sign In / Sign Up
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-semibold mb-2">
          <Wrench className="w-3.5 h-3.5" />
          Vendor &amp; Partner Workspace
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-earth-900">
          Welcome, {user?.name}
        </h1>
        <p className="text-sm text-earth-800/70 mt-1 capitalize">
          {user?.vendor_type ? user.vendor_type.replace("_", " ") : "Partner"} {user?.business_name ? `• ${user.business_name}` : ""} • {user?.phone}
        </p>
      </div>

      {/* Quick Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link href="/operator" className="bg-white p-5 rounded-2xl border border-earth-200 hover:border-forest-700 transition shadow-sm space-y-2">
          <Smartphone className="w-6 h-6 text-forest-800" />
          <div className="font-bold text-earth-900">Operator Field App</div>
          <p className="text-xs text-earth-800/70">Log start/end hour-meters, stuck deductions, diesel fills, photos &amp; farmer sign-offs.</p>
          <div className="text-xs font-semibold text-forest-800 inline-flex items-center gap-1">Open <ArrowRight className="w-3 h-3" /></div>
        </Link>
        <Link href="/maintenance" className="bg-white p-5 rounded-2xl border border-earth-200 hover:border-red-400 transition shadow-sm space-y-2">
          <AlertOctagon className="w-6 h-6 text-red-700" />
          <div className="font-bold text-earth-900">Breakdowns &amp; Spares</div>
          <p className="text-xs text-earth-800/70">Respond to mid-field breakdowns, log service intervals, and update spare-part stock.</p>
          <div className="text-xs font-semibold text-red-700 inline-flex items-center gap-1">Open <ArrowRight className="w-3 h-3" /></div>
        </Link>
        <Link href="/tools" className="bg-white p-5 rounded-2xl border border-earth-200 hover:border-amber-400 transition shadow-sm space-y-2">
          <SprayCan className="w-6 h-6 text-amber-700" />
          <div className="font-bold text-earth-900">Small Tools Repairs</div>
          <p className="text-xs text-earth-800/70">Inspect returned sprayers &amp; water pumps and return repaired equipment to stock.</p>
          <div className="text-xs font-semibold text-amber-800 inline-flex items-center gap-1">Open <ArrowRight className="w-3 h-3" /></div>
        </Link>
      </div>

      {/* Live Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-earth-100 font-semibold text-sm flex items-center gap-1.5">
            <AlertOctagon className="w-4 h-4 text-red-700" /> Open Breakdowns ({data?.open_breakdowns?.length ?? 0})
          </div>
          <div className="divide-y divide-earth-100">
            {(data?.open_breakdowns || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-earth-800/60">No open breakdowns right now.</div>
            ) : (data.open_breakdowns || []).map((b: any) => (
              <div key={b.id} className="p-3.5 text-xs">
                <div className="font-bold text-red-800">{b.machine_code}: {b.issue_title}</div>
                <div className="text-[11px] text-earth-800/60">{formatDateTime(b.reported_at)}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-earth-100 font-semibold text-sm flex items-center gap-1.5">
            <Package className="w-4 h-4 text-harvest-600" /> Low-Stock Spare Parts ({data?.low_parts?.length ?? 0})
          </div>
          <div className="divide-y divide-earth-100">
            {(data?.low_parts || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-earth-800/60">All spare parts are stocked above reorder level.</div>
            ) : (data.low_parts || []).map((p: any) => (
              <div key={p.id} className="p-3.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-earth-900">{p.name} ({p.sku})</span>
                <span className="font-bold text-red-700">{p.quantity_in_stock} left</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-earth-100 font-semibold text-sm">Upcoming Scheduled Jobs ({data?.active_jobs?.length ?? 0})</div>
        <div className="divide-y divide-earth-100">
          {(data?.active_jobs || []).length === 0 ? (
            <div className="p-6 text-center text-xs text-earth-800/60">No jobs currently scheduled.</div>
          ) : (data.active_jobs || []).map((j: any) => (
            <div key={j.id} className="p-3.5 flex items-center justify-between text-xs">
              <div>
                <div className="font-bold text-earth-900">{j.booking_code} • {j.machine_code} — {SERVICE_META[j.service_type]?.label || j.service_type}</div>
                <div className="text-[11px] text-earth-800/65">{j.farmer_name} • {j.village_name}</div>
              </div>
              <span className="text-[11px] font-semibold text-forest-800">{formatDateTime(j.start_time)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
