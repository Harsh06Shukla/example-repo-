"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  TrendingUp,
  IndianRupee,
  Gauge,
  AlertTriangle,
  Download,
  Share2,
  Cpu,
  Tractor,
  ArrowRight,
  CheckCircle2,
  MapPin,
  Sprout,
  SprayCan,
  Wheat,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  Cell,
} from "recharts";
import { apiFetch, formatINR } from "@/lib/api";

export default function OwnerDashboardPage() {
  const [period, setPeriod] = useState<"today" | "week" | "season" | "all">("season");
  const [boot, setBoot] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async (p = period) => {
    setLoading(true);
    try {
      const [b, a] = await Promise.all([
        apiFetch("/api/bootstrap"),
        apiFetch(`/api/analytics?period=${p}`),
      ]);
      setBoot(b);
      setAnalytics(a);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(period);
  }, [period]);

  const handleShare = () => {
    if (!analytics) return;
    const text =
      `Dharti Agri Rentals — ${period.toUpperCase()} Report\n` +
      `Revenue: ${formatINR(analytics.kpis.revenue)} (GST: ₹0 Exempt)\n` +
      `Operating Cost: ${formatINR(analytics.kpis.operating_cost)}\n` +
      `Net Profit: ${formatINR(analytics.kpis.net_profit)}\n` +
      `Pending Khata Dues: ${formatINR(analytics.kpis.pending_dues)}\n` +
      `Avg Utilization: ${analytics.kpis.avg_utilization_pct}%`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setShareMsg(text);
  };

  const kpis = analytics?.kpis || {};
  const fleet = boot?.fleet || {};
  const counts = boot?.counts || {};
  const algo = analytics?.algorithm_impact || {};

  const chartMachines = (analytics?.machine_performance || []).filter(
    (m: any) => m.machine_type === "tractor" || m.machine_type === "harvester"
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-forest-700 mb-1">
            Indore District • {counts.villages || 40} Villages
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-earth-900">
            Operations Overview
          </h1>
          <p className="text-sm text-earth-800/70 mt-1">
            Live revenue, fleet utilization, machine costs, and receivables in one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-white border border-earth-200 rounded-xl p-1 shadow-sm">
            {(["today", "week", "season", "all"] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition ${
                  period === p
                    ? "bg-forest-800 text-white"
                    : "text-earth-800/70 hover:text-earth-900"
                }`}
              >
                {p === "all" ? "All Time" : p === "week" ? "This Week" : p === "today" ? "Today" : "This Season"}
              </button>
            ))}
          </div>

          <a
            href="/api/analytics/export-csv"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-earth-200 rounded-xl hover:bg-earth-100 transition shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </a>

          <button
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-forest-800 text-white rounded-xl hover:bg-forest-700 transition shadow-sm"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share Report
          </button>
        </div>
      </div>

      {shareMsg && (
        <div className="p-4 rounded-xl bg-forest-50 border border-forest-100 flex items-start justify-between gap-4">
          <pre className="text-xs font-mono text-forest-900 whitespace-pre-wrap">{shareMsg}</pre>
          <button onClick={() => setShareMsg(null)} className="text-xs font-semibold text-forest-800 underline shrink-0">
            Copied! Close
          </button>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-earth-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-earth-800/70">
            <span>Rental Revenue (0% GST)</span>
            <IndianRupee className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-bold tabular-nums mt-2 text-earth-900">
            {loading ? "—" : formatINR(kpis.revenue)}
          </div>
          <div className="text-xs text-emerald-700 font-medium mt-1">
            Operating Cost: {formatINR(kpis.operating_cost)}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-earth-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-earth-800/70">
            <span>Net Profit (After Diesel &amp; Costs)</span>
            <TrendingUp className="w-4 h-4 text-forest-700" />
          </div>
          <div
            className={`text-2xl font-bold tabular-nums mt-2 ${
              (kpis.net_profit || 0) >= 0 ? "text-forest-800" : "text-red-700"
            }`}
          >
            {loading ? "—" : formatINR(kpis.net_profit)}
          </div>
          <div className="text-xs text-earth-800/60 mt-1">
            GST Collected: ₹0 (Agri Exempt)
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-earth-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-earth-800/70">
            <span>Pending Khata Dues</span>
            <AlertTriangle className="w-4 h-4 text-harvest-600" />
          </div>
          <div className="text-2xl font-bold tabular-nums mt-2 text-harvest-700">
            {loading ? "—" : formatINR(kpis.pending_dues)}
          </div>
          <Link href="/finance" className="text-xs text-forest-800 font-semibold hover:underline inline-flex items-center gap-1 mt-1">
            Send Hindi Reminders <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-earth-200 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-earth-800/70">
            <span>Fleet Utilization</span>
            <Gauge className="w-4 h-4 text-indigo-700" />
          </div>
          <div className="text-2xl font-bold tabular-nums mt-2 text-earth-900">
            {loading ? "—" : `${kpis.avg_utilization_pct || 0}%`}
          </div>
          <div className="text-xs text-earth-800/60 mt-1">
            {fleet.tractors || 8} Tractors • {fleet.harvesters || 2} Harvesters • {fleet.operators_available || 0}/{fleet.operators_total || 10} Ops Free
          </div>
        </div>
      </div>

      {/* Automated Dispatch Status Bar */}
      <div className="bg-gradient-to-r from-forest-900 via-forest-800 to-[#1E5E36] text-white rounded-2xl p-5 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-harvest-500">
            <Cpu className="w-3.5 h-3.5" />
            Fleet Dispatch &amp; Routing
          </div>
          <h2 className="text-lg font-bold">
            Automated Conflict-Free Scheduling
          </h2>
          <p className="text-xs sm:text-sm text-emerald-100/85 max-w-2xl">
            Assigns tractors, implements, and operators in order of booking priority with optimized village-to-village travel and zero double-booking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="bg-white/10 rounded-xl px-3.5 py-2 text-center border border-white/10 min-w-[82px]">
            <div className="text-lg font-bold tabular-nums text-harvest-500">{counts.bookings_queued || 0}</div>
            <div className="text-[11px] text-emerald-100/80">Pending Jobs</div>
          </div>
          <div className="bg-white/10 rounded-xl px-3.5 py-2 text-center border border-white/10 min-w-[82px]">
            <div className="text-lg font-bold tabular-nums text-emerald-300">{algo.overlap_violations || 0}</div>
            <div className="text-[11px] text-emerald-100/80">Conflicts</div>
          </div>
          <div className="bg-white/10 rounded-xl px-3.5 py-2 text-center border border-white/10 min-w-[88px]">
            <div className="text-lg font-bold tabular-nums text-white">{algo.travel_km_saved || 0} km</div>
            <div className="text-[11px] text-emerald-100/80">Travel Saved</div>
          </div>
          <Link
            href="/dispatch"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-harvest-500 text-forest-900 font-bold text-sm hover:bg-amber-400 transition shadow"
          >
            Open Dispatch
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white p-5 rounded-2xl border border-earth-200 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-semibold text-earth-900">Revenue vs Operating Cost per Machine</h3>
              <p className="text-xs text-earth-800/65">Includes diesel fills, operator wages &amp; maintenance</p>
            </div>
          </div>
          <div className="h-[280px]">
            {chartMachines.some((m: any) => (m.revenue || 0) > 0 || (m.cost || 0) > 0) ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartMachines} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EAD9" />
                  <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(val: any) => formatINR(Number(val))} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="revenue" name="Revenue" fill="#166534" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="cost" name="Operating Cost" fill="#D97706" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full rounded-xl border border-dashed border-earth-200 bg-earth-50/60 flex flex-col items-center justify-center text-center px-6">
                <Tractor className="w-8 h-8 text-earth-800/30 mb-2" />
                <div className="text-sm font-semibold text-earth-900">No machine revenue recorded yet</div>
                <p className="text-xs text-earth-800/60 mt-1 max-w-sm">
                  Create a booking and complete a job to track profit, diesel expense, and operating cost per machine.
                </p>
                <Link href="/intake" className="mt-3 text-xs font-semibold text-forest-800 hover:underline inline-flex items-center gap-1">
                  Create first booking <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-earth-200 shadow-sm">
          <div className="mb-4">
            <h3 className="font-semibold text-earth-900">Pending Khata Dues by Village</h3>
            <p className="text-xs text-earth-800/65">Credit owed after harvest / mandi sale</p>
          </div>
          <div className="h-[280px]">
            {(analytics?.village_dues || []).length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={(analytics?.village_dues || []).slice(0, 7)}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EAD9" />
                  <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                  <YAxis type="category" dataKey="village" width={95} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: any) => formatINR(Number(val))} />
                  <Bar dataKey="amount" name="Dues" radius={[0, 6, 6, 0]}>
                    {(analytics?.village_dues || []).slice(0, 7).map((_: any, i: number) => (
                      <Cell key={i} fill={i === 0 ? "#B91C1C" : i === 1 ? "#D97706" : "#166534"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full rounded-xl border border-dashed border-earth-200 bg-earth-50/60 flex flex-col items-center justify-center text-center px-6">
                <CheckCircle2 className="w-8 h-8 text-emerald-600/50 mb-2" />
                <div className="text-sm font-semibold text-earth-900">All dues settled</div>
                <p className="text-xs text-earth-800/60 mt-1">
                  Outstanding village balances will appear here as invoices are generated.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dharti Rental Catalog & Rates */}
      <div className="bg-white p-5 rounded-2xl border border-earth-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-earth-900">Equipment Rental Catalog (0% GST — Farm Hire Exempt)</h2>
            <p className="text-xs text-earth-800/70">
              Serving ~1,200 small farmers across <strong>{counts.villages || 40} villages</strong> near Indore (Soybean in monsoon • Wheat in winter) • <strong>{fleet.operators_total || 10} operators</strong> ({fleet.operators_available ?? 10} available)
            </p>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-forest-50 text-forest-800 border border-forest-100 self-start sm:self-auto">
            {fleet.tractors || 8} Tractors • {fleet.seed_drills || 5} Drills • {fleet.harvesters || 2} Harvesters • {fleet.straw_reapers || 2} Reapers
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <Link href="/intake" className="group p-4 rounded-xl border border-earth-200 hover:border-emerald-400 hover:bg-emerald-50/30 transition space-y-2">
            <div className="flex items-center justify-between">
              <div className="p-2 rounded-lg bg-emerald-100 text-emerald-800"><Tractor className="w-4 h-4" /></div>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 tabular-nums">₹1,000 / hr</span>
            </div>
            <div className="font-semibold text-sm text-earth-900">Tractor + Rotavator</div>
            <p className="text-xs text-earth-800/70 leading-relaxed">
              Breaks up the soil to get the field ready for sowing. Includes <strong>operator & diesel</strong>.
            </p>
            <div className="text-[11px] font-semibold text-emerald-700">{fleet.tractors || 8} tractors in fleet → Book</div>
          </Link>

          <Link href="/intake" className="group p-4 rounded-xl border border-earth-200 hover:border-amber-400 hover:bg-amber-50/30 transition space-y-2">
            <div className="flex items-center justify-between">
              <div className="p-2 rounded-lg bg-amber-100 text-amber-800"><Sprout className="w-4 h-4" /></div>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 tabular-nums">₹900 / acre</span>
            </div>
            <div className="font-semibold text-sm text-earth-900">Seed Drill</div>
            <p className="text-xs text-earth-800/70 leading-relaxed">
              Sows soybean or wheat in straight rows at the right depth, pulled by our tractor with <strong>operator</strong>.
            </p>
            <div className="text-[11px] font-semibold text-amber-700">{fleet.seed_drills || 5} seed drills in fleet → Book</div>
          </Link>

          <Link href="/intake" className="group p-4 rounded-xl border border-earth-200 hover:border-indigo-400 hover:bg-indigo-50/30 transition space-y-2">
            <div className="flex items-center justify-between">
              <div className="p-2 rounded-lg bg-indigo-100 text-indigo-800"><Wheat className="w-4 h-4" /></div>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 tabular-nums">₹2,000 / acre</span>
            </div>
            <div className="font-semibold text-sm text-earth-900">Combine Harvester</div>
            <p className="text-xs text-earth-800/70 leading-relaxed">
              Cuts, threshes and cleans the crop in one pass, with <strong>operator</strong> (+ optional Straw Reaper ₹600/ac).
            </p>
            <div className="text-[11px] font-semibold text-indigo-700">{fleet.harvesters || 2} harvesters • {fleet.straw_reapers || 2} reapers → Book</div>
          </Link>

          <Link href="/tools" className="group p-4 rounded-xl border border-earth-200 hover:border-teal-400 hover:bg-teal-50/30 transition space-y-2">
            <div className="flex items-center justify-between">
              <div className="p-2 rounded-lg bg-teal-100 text-teal-800"><SprayCan className="w-4 h-4" /></div>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-900 tabular-nums">₹300 / day</span>
            </div>
            <div className="font-semibold text-sm text-earth-900">Small Tools Store</div>
            <p className="text-xs text-earth-800/70 leading-relaxed">
              Battery sprayers and water pumps taken home against a refundable <strong>₹1,000 security deposit</strong>.
            </p>
            <div className="text-[11px] font-semibold text-teal-700">14 sprayers • 6 pumps → Issue Tool</div>
          </Link>
        </div>
      </div>

      {/* Live Operational Alerts Strip + Fleet Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link href="/tools" className="bg-white p-4 rounded-2xl border border-earth-200 hover:border-red-300 transition shadow-sm flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-red-50 text-red-700 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-earth-900">
              {counts.overdue_tools || 0} Overdue Small Tools
            </div>
            <p className="text-xs text-earth-800/70 mt-0.5">
              Battery sprayers &amp; water pumps overdue — auto ₹300/day late fee &amp; ₹1,000 deposit settlement.
            </p>
          </div>
        </Link>

        <Link href="/maintenance" className="bg-white p-4 rounded-2xl border border-earth-200 hover:border-amber-300 transition shadow-sm flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-amber-50 text-amber-700 shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-earth-900">
              {counts.machines_service_due || 0} Machine Service Overdue • {counts.open_breakdowns || 0} Breakdowns
            </div>
            <p className="text-xs text-earth-800/70 mt-0.5">
              Engine-hour monitoring, spare parts stock & mid-field breakdown auto re-dispatch.
            </p>
          </div>
        </Link>

        <Link href="/intake" className="bg-white p-4 rounded-2xl border border-earth-200 hover:border-forest-300 transition shadow-sm flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-earth-900">
              {counts.villages || 40} Villages • {counts.farmers_registered ?? 0} Farmers Registered
            </div>
            <p className="text-xs text-earth-800/70 mt-0.5">
              Calls, missed calls & WhatsApp voice notes with instant Devanagari Hindi confirmations.
            </p>
          </div>
        </Link>
      </div>
    </div>
  );
}
