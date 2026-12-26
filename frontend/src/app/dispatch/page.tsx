"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Play,
  ShieldAlert,
  ShieldCheck,
  CloudRain,
  AlertOctagon,
  RotateCcw,
  CheckCircle2,
  Clock,
  Route,
  GitBranch,
  Fuel,
  UserX,
  UserCheck,
} from "lucide-react";
import SpatialMap from "@/components/SpatialMap";
import { apiFetch, formatDateTime, formatINR, formatTime, SERVICE_META } from "@/lib/api";

export default function DispatchStudioPage() {
  const [heapData, setHeapData] = useState<any>(null);
  const [gantt, setGantt] = useState<any>(null);
  const [villages, setVillages] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "warn" | "err"; text: string } | null>(null);
  const [report, setReport] = useState<any>(null);
  const [tab, setTab] = useState<"queue" | "tree" | "gantt" | "map" | "audit">("queue");

  const loadAll = async () => {
    const [h, g, v] = await Promise.all([
      apiFetch("/api/scheduler/heap"),
      apiFetch("/api/scheduler/gantt"),
      apiFetch("/api/villages"),
    ]);
    setHeapData(h);
    setGantt(g);
    setVillages(v);
    if (h.last_dispatch_report?.metrics && !report) {
      setReport(h.last_dispatch_report);
    }
  };

  useEffect(() => {
    loadAll().catch(console.error);
  }, []);

  const showToast = (type: "ok" | "warn" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 7000);
  };

  const handleDispatch = async () => {
    setBusy("dispatch");
    try {
      const res = await apiFetch("/api/scheduler/dispatch", { method: "POST" });
      setReport(res);
      showToast(
        "ok",
        `Scheduled ${res.metrics.assigned_count} jobs with 0 conflicts. Saved ${res.metrics.travel_km_saved} km & ${res.metrics.travel_min_saved} min vs standard routing.`
      );
      await loadAll();
      setTab("gantt");
    } catch (e: any) {
      showToast("err", e.message);
    } finally {
      setBusy(null);
    }
  };

  const handleDispatchOne = async (bookingId: number, bookingCode: string) => {
    setBusy(`one-${bookingId}`);
    try {
      const res = await apiFetch(`/api/scheduler/dispatch/${bookingId}`, { method: "POST" });
      setReport(res);
      if (res.assignments?.length) {
        const a = res.assignments[0];
        const pair = a.implement_code ? `${a.machine_code} + ${a.implement_code}` : a.machine_code;
        showToast(
          "ok",
          `Dispatched ${bookingCode}: ${pair} with ${a.operator_name} from ${a.origin_village_name} (${a.travel_km} km, ${a.travel_minutes} min).`
        );
      } else if (res.unassigned?.length) {
        showToast("warn", `${bookingCode} moved to Waiting: ${res.unassigned[0].reason}`);
      } else {
        showToast("warn", res.message || `Could not dispatch ${bookingCode}.`);
      }
      await loadAll();
    } catch (e: any) {
      showToast("err", e.message);
    } finally {
      setBusy(null);
    }
  };

  const handleOverrideGuard = async (bookingId?: number) => {
    const target =
      bookingId ||
      heapData?.ordered_queue?.[heapData.ordered_queue.length - 1]?.booking_id;

    if (!target) {
      showToast("warn", "No pending bookings available to verify override controls.");
      return;
    }
    setBusy("jump");
    try {
      const res = await apiFetch("/api/scheduler/attempt-jump", {
        method: "POST",
        body: JSON.stringify({
          booking_id: target,
          actor: "Inbound Priority Request",
          reason: "Unverified priority override requested ahead of scheduled queue",
        }),
      });
      showToast(res.allowed ? "ok" : "warn", res.message);
      await loadAll();
      setTab("audit");
    } catch (e: any) {
      showToast("err", e.message);
    } finally {
      setBusy(null);
    }
  };

  const handleScenario = async (name: string) => {
    setBusy(name);
    try {
      const res = await apiFetch(`/api/scheduler/scenarios/${name}`, { method: "POST" });
      if (res.dispatch) setReport(res.dispatch);
      if (res.redispatch) setReport(res.redispatch);
      showToast("ok", res.message || `Scenario '${name}' completed.`);
      await loadAll();
    } catch (e: any) {
      showToast("err", e.message);
    } finally {
      setBusy(null);
    }
  };

  const toggleOperatorLeave = async (op: any) => {
    try {
      const next = op.status === "available" ? "on_leave" : "available";
      await apiFetch(`/api/operators/${op.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: next,
          leave_reason: next === "on_leave" ? "Gone home to sow own soybean field" : null,
        }),
      });
      await loadAll();
    } catch (e: any) {
      showToast("err", e.message);
    }
  };

  // Compute Gantt horizon dynamically across all scheduled blocks
  const ganttBounds = useMemo(() => {
    const blocks = gantt?.blocks || [];
    if (!blocks.length) {
      const base = new Date();
      base.setHours(6, 0, 0, 0);
      return { start: base.getTime(), end: base.getTime() + 18 * 3600 * 1000 };
    }
    const minT = Math.min(...blocks.map((b: any) => new Date(b.depart_time).getTime()));
    const maxT = Math.max(...blocks.map((b: any) => new Date(b.end_time).getTime()));
    const pad = 30 * 60 * 1000;
    return { start: minT - pad, end: Math.max(maxT + pad, minT + 10 * 3600 * 1000) };
  }, [gantt]);

  const ganttHours = useMemo(() => {
    const ticks: { label: string; pct: number }[] = [];
    const span = ganttBounds.end - ganttBounds.start;
    const step = span > 28 * 3600 * 1000 ? 4 : 2;
    const first = new Date(ganttBounds.start);
    first.setMinutes(0, 0, 0);
    for (let t = first.getTime(); t <= ganttBounds.end; t += step * 3600 * 1000) {
      const pct = ((t - ganttBounds.start) / span) * 100;
      if (pct >= 0 && pct <= 100) {
        ticks.push({
          pct,
          label: new Date(t).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", hour12: true }),
        });
      }
    }
    return ticks;
  }, [ganttBounds]);

  const metrics = report?.metrics;

  // Bookings whose latest override event was blocked have their Dispatch button disabled
  const blockedBookingIds = useMemo(() => {
    const latestByBooking = new Map<number, boolean>();
    const logs = [...(heapData?.audit_logs || [])].reverse(); // oldest -> newest
    for (const log of logs) {
      if (!log.booking_id) continue;
      if (log.event_type === "priority_override_blocked" || log.event_type === "queue_jump_blocked") {
        latestByBooking.set(Number(log.booking_id), Boolean(log.blocked));
      } else if (log.event_type === "emergency_bump") {
        latestByBooking.set(Number(log.booking_id), false);
      }
    }
    const set = new Set<number>();
    latestByBooking.forEach((isBlocked, bid) => {
      if (isBlocked) set.add(bid);
    });
    return set;
  }, [heapData?.audit_logs]);

  const queueItems = heapData?.ordered_queue || [];
  const allQueuedBlocked =
    queueItems.length > 0 && queueItems.every((q: any) => blockedBookingIds.has(Number(q.booking_id)));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-forest-700 mb-1">
            Automated Fleet Operations
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-earth-900">
            Dispatch &amp; Fleet Schedule
          </h1>
          <p className="text-sm text-earth-800/70 mt-1">
            Conflict-free booking allocation with priority ordering and optimized village-to-village travel routing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleScenario("after_100mm_rain")}
            disabled={!!busy}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200 rounded-xl hover:bg-amber-100 transition"
          >
            <CloudRain className="w-3.5 h-3.5" />
            Monsoon Surge Test
          </button>
          <button
            onClick={() => handleScenario("harvester_breakdown")}
            disabled={!!busy}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-red-50 text-red-800 border border-red-200 rounded-xl hover:bg-red-100 transition"
          >
            <AlertOctagon className="w-3.5 h-3.5" />
            Breakdown Recovery Test
          </button>
          <button
            onClick={() => handleOverrideGuard()}
            disabled={!!busy}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white text-earth-900 border border-earth-200 rounded-xl hover:bg-earth-100 transition"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-red-600" />
            Test Override Guard
          </button>
          <button
            onClick={handleDispatch}
            disabled={!!busy || allQueuedBlocked}
            title={allQueuedBlocked ? "Dispatch disabled — override flagged on queued bookings" : undefined}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-bold bg-forest-800 text-white rounded-xl hover:bg-forest-700 transition shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Play className="w-4 h-4 fill-current" />
            {busy === "dispatch" ? "Scheduling..." : "Dispatch All"}
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`p-3.5 rounded-xl border text-sm font-medium flex items-center justify-between gap-4 ${
            toast.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : toast.type === "warn"
              ? "bg-amber-50 border-amber-200 text-amber-900"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)} className="text-xs underline shrink-0">Dismiss</button>
        </div>
      )}

      {/* Algorithm Metrics Banner */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-earth-200 shadow-sm">
          <div className="text-[11px] font-medium text-earth-800/65">Pending Queue</div>
          <div className="text-xl font-bold tabular-nums text-earth-900 mt-0.5">{heapData?.heap_size ?? 0}</div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-earth-200 shadow-sm">
          <div className="text-[11px] font-medium text-earth-800/65">Assigned Jobs</div>
          <div className="text-xl font-bold tabular-nums text-forest-800 mt-0.5">{gantt?.blocks?.length ?? 0}</div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-earth-200 shadow-sm">
          <div className="text-[11px] font-medium text-earth-800/65 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Overlaps
          </div>
          <div className="text-xl font-bold tabular-nums text-emerald-700 mt-0.5">
            {gantt?.overlap_violations ?? 0}
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-earth-200 shadow-sm">
          <div className="text-[11px] font-medium text-earth-800/65 flex items-center gap-1">
            <Route className="w-3.5 h-3.5 text-harvest-600" /> Travel Saved
          </div>
          <div className="text-xl font-bold tabular-nums text-harvest-700 mt-0.5">
            {metrics?.travel_km_saved ?? 0} km
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-earth-200 shadow-sm">
          <div className="text-[11px] font-medium text-earth-800/65 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-indigo-600" /> Time Saved
          </div>
          <div className="text-xl font-bold tabular-nums text-indigo-700 mt-0.5">
            {metrics?.travel_min_saved ?? 0} min
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-earth-200 shadow-sm">
          <div className="text-[11px] font-medium text-earth-800/65 flex items-center gap-1">
            <Fuel className="w-3.5 h-3.5 text-emerald-700" /> Est. Diesel Saved
          </div>
          <div className="text-xl font-bold tabular-nums text-emerald-800 mt-0.5">
            {formatINR(metrics?.fuel_saved_inr ?? 0)}
          </div>
        </div>
      </div>

      {/* Operator Availability Pill Strip */}
      {gantt?.operators && (
        <div className="bg-white p-4 rounded-2xl border border-earth-200 shadow-sm">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-earth-900">
              Operator Crew Availability (Click to toggle Leave / Available)
            </span>
            <span className="text-[11px] text-earth-800/65">
              {gantt.operators.filter((o: any) => o.status === "available").length} Available •{" "}
              {gantt.operators.filter((o: any) => o.status === "on_leave").length} On Leave
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {gantt.operators.map((op: any) => (
              <button
                key={op.id}
                onClick={() => toggleOperatorLeave(op)}
                title={op.leave_reason || "Available for dispatch"}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
                  op.status === "available"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                    : "bg-red-50 border-red-200 text-red-800 hover:bg-red-100"
                }`}
              >
                {op.status === "available" ? <UserCheck className="w-3.5 h-3.5" /> : <UserX className="w-3.5 h-3.5" />}
                {op.code} {op.name.split(" ")[0]}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-earth-200 pb-2">
        {[
          { id: "queue", label: `Dispatch Queue (${heapData?.heap_size ?? 0})` },
          { id: "gantt", label: `Machine Schedule (${gantt?.blocks?.length ?? 0})` },
          { id: "map", label: "Route Map" },
          { id: "audit", label: `Override Log (${heapData?.audit_logs?.length ?? 0})` },
          { id: "tree", label: "Priority Structure" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
              tab === t.id
                ? "bg-forest-800 text-white shadow-sm"
                : "bg-white text-earth-800 border border-earth-200 hover:bg-earth-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: FAIR QUEUE TABLE */}
      {tab === "queue" && (
        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-earth-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-earth-900">Service Dispatch Queue</h2>
              <p className="text-xs text-earth-800/65">
                Orders are sequenced automatically by urgency tier, wait time, and smallholder equity to prevent unauthorized bypassing.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-earth-50 text-earth-800/75 border-b border-earth-200">
                <tr>
                  <th className="py-3 px-4 text-left font-semibold">Rank</th>
                  <th className="py-3 px-3 text-left font-semibold">Booking</th>
                  <th className="py-3 px-3 text-left font-semibold">Farmer & Village</th>
                  <th className="py-3 px-3 text-left font-semibold">Service</th>
                  <th className="py-3 px-3 text-left font-semibold">Tier</th>
                  <th className="py-3 px-3 text-right font-semibold">Wait (h)</th>
                  <th className="py-3 px-3 text-right font-semibold">Aging Bonus</th>
                  <th className="py-3 px-3 text-right font-semibold">Smallholder</th>
                  <th className="py-3 px-3 text-right font-semibold">Priority Score</th>
                  <th className="py-3 px-4 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-earth-100">
                {(heapData?.ordered_queue || []).length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-earth-800/60">
                      <CheckCircle2 className="w-7 h-7 mx-auto mb-2 text-emerald-600" />
                      No pending bookings in the dispatch queue. Create a new booking from <strong>Bookings &amp; Intake</strong>.
                    </td>
                  </tr>
                ) : (
                  heapData.ordered_queue.map((q: any) => {
                    const bd = q.payload?.breakdown || {};
                    const meta = SERVICE_META[q.payload?.service_type] || SERVICE_META.rotavator;
                    const isBlocked = blockedBookingIds.has(Number(q.booking_id));
                    return (
                      <tr key={q.booking_id} className={isBlocked ? "bg-red-50/40" : "hover:bg-earth-50/70"}>
                        <td className="py-3 px-4 font-bold tabular-nums text-forest-900">#{q.rank}</td>
                        <td className="py-3 px-3 font-mono font-semibold text-earth-900">
                          <div>{q.booking_code}</div>
                          {isBlocked && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-red-100 text-red-800 font-sans text-[10px] font-bold">
                              Override Locked
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-earth-900">{q.payload?.farmer_name}</div>
                          <div className="text-[11px] text-earth-800/65">{q.payload?.village_name} • {q.payload?.acres} ac</div>
                        </td>
                        <td className="py-3 px-3">
                          <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${meta.badge}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              q.tier === 0
                                ? "bg-red-100 text-red-800"
                                : q.tier === 1
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            T{q.tier} {q.tier === 0 ? "Emergency" : q.tier === 1 ? "Weather" : "Std"}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">{bd.wait_hours}h</td>
                        <td className="py-3 px-3 text-right tabular-nums text-emerald-700">−{bd.aging_bonus}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-emerald-700">−{bd.small_farmer_bonus}</td>
                        <td className="py-3 px-3 text-right tabular-nums font-bold text-forest-900">{q.fairness_score}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            disabled={!!busy || isBlocked}
                            title={isBlocked ? "Dispatch disabled due to blocked priority override" : "Dispatch this booking"}
                            onClick={() => handleDispatchOne(q.booking_id, q.booking_code)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition ${
                              isBlocked
                                ? "bg-earth-200 text-earth-800/55 cursor-not-allowed"
                                : "bg-forest-800 text-white hover:bg-forest-700 disabled:opacity-50"
                            }`}
                          >
                            <Play className="w-3 h-3 fill-current" />
                            {isBlocked ? "Locked" : busy === `one-${q.booking_id}` ? "Assigning…" : "Dispatch"}
                          </button>
                          <button
                            disabled={!!busy || isBlocked}
                            onClick={() => handleOverrideGuard(q.booking_id)}
                            className="px-2 py-1 rounded-lg border border-red-200 bg-red-50 text-red-700 text-[11px] font-semibold hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {isBlocked ? "Override Logged" : "Request Override"}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: MIN-HEAP BINARY TREE */}
      {tab === "tree" && (
        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm p-5 space-y-4">
          <div>
            <h2 className="font-semibold text-earth-900">Priority Queue Tree (Diagnostics)</h2>
            <p className="text-xs text-earth-800/65">
              Live internal priority structure powering automated dispatch ordering. Position [0] is assigned next.
            </p>
          </div>
          {(heapData?.heap_tree || []).length === 0 ? (
            <div className="text-center py-8 text-sm text-earth-800/60">Heap is currently empty — all jobs are scheduled!</div>
          ) : (
            <div className="space-y-4">
              {[0, 1, 2, 3].map((level) => {
                const start = Math.pow(2, level) - 1;
                const end = Math.pow(2, level + 1) - 1;
                const slice = (heapData.heap_tree || []).slice(start, end);
                if (!slice.length) return null;
                return (
                  <div key={level} className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-earth-800/50 text-center">
                      Heap Depth {level} {level === 0 ? "(ROOT — SERVED NEXT)" : ""}
                    </div>
                    <div className="flex flex-wrap justify-center gap-3">
                      {slice.map((node: any) => (
                        <div
                          key={node.index}
                          className={`min-w-[165px] p-3 rounded-xl border text-center shadow-sm ${
                            node.index === 0
                              ? "bg-forest-900 text-white border-forest-800"
                              : "bg-earth-50 text-earth-900 border-earth-200"
                          }`}
                        >
                          <div className={`text-[10px] font-mono ${node.index === 0 ? "text-harvest-500" : "text-earth-800/60"}`}>
                            idx[{node.index}] {node.parent_index !== null ? `← parent[${node.parent_index}]` : "★ MIN"}
                          </div>
                          <div className="font-bold text-xs mt-0.5">{node.booking_code}</div>
                          <div className={`text-[11px] truncate ${node.index === 0 ? "text-emerald-100" : "text-earth-800/75"}`}>
                            {node.payload?.farmer_name?.split(" ")[0]} • {node.payload?.village_name}
                          </div>
                          <div className={`text-xs font-mono font-bold mt-1 ${node.index === 0 ? "text-harvest-500" : "text-forest-800"}`}>
                            key=(T{node.tier}, {node.fairness_score})
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ZERO-OVERLAP GANTT */}
      {tab === "gantt" && (
        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-earth-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-earth-900">Machine Schedule &amp; Transit Timeline</h2>
              <p className="text-xs text-earth-800/65">
                Striped amber segments = inter-village transit. Solid bars = scheduled field work. <strong>{gantt?.overlap_violations ?? 0} scheduling conflicts</strong>.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded travel-hatch border border-amber-400" /> Travel</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-600" /> Rotavator</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-500" /> Seed Drill</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-indigo-600" /> Harvester</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-teal-600" /> Straw Reaper</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[820px] p-4 space-y-2">
              {/* Time header */}
              <div className="flex items-center">
                <div className="w-36 shrink-0 text-[11px] font-semibold text-earth-800/60">Machine</div>
                <div className="flex-1 relative h-6 border-b border-earth-200">
                  {ganttHours.map((tk, i) => (
                    <div
                      key={i}
                      style={{ left: `${tk.pct}%` }}
                      className="absolute top-0 text-[10px] text-earth-800/60 whitespace-nowrap -translate-x-1/2"
                    >
                      {tk.label}
                    </div>
                  ))}
                </div>
              </div>

              {(gantt?.machines || [])
                .filter((m: any) => m.machine_type === "tractor" || m.machine_type === "harvester")
                .map((m: any) => {
                  const blocks = (gantt?.blocks || []).filter((b: any) => b.machine_id === m.id);
                  const span = ganttBounds.end - ganttBounds.start;
                  return (
                    <div key={m.id} className="flex items-center group">
                      <div className="w-36 shrink-0 pr-2">
                        <div className="flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-full ${m.status === "breakdown" ? "bg-red-600" : "bg-emerald-600"}`} />
                          <span className="text-xs font-bold text-earth-900">{m.code}</span>
                        </div>
                        <div className="text-[10px] text-earth-800/60 truncate">{m.current_village_name}</div>
                      </div>
                      <div className="flex-1 relative h-11 bg-earth-50/70 rounded-lg border border-earth-100 overflow-hidden">
                        {blocks.map((b: any) => {
                          const dLeft = ((new Date(b.depart_time).getTime() - ganttBounds.start) / span) * 100;
                          const sLeft = ((new Date(b.start_time).getTime() - ganttBounds.start) / span) * 100;
                          const eRight = ((new Date(b.end_time).getTime() - ganttBounds.start) / span) * 100;
                          const travelW = Math.max(0, sLeft - dLeft);
                          const workW = Math.max(1.5, eRight - sLeft);
                          const barColor = SERVICE_META[b.service_type]?.bar || "bg-emerald-600";
                          return (
                            <React.Fragment key={b.id}>
                              {travelW > 0.3 && (
                                <div
                                  title={`Travel ${b.origin_village} → ${b.target_village}: ${b.travel_km} km (${b.travel_minutes} min)`}
                                  style={{ left: `${dLeft}%`, width: `${travelW}%` }}
                                  className="absolute top-1.5 bottom-1.5 travel-hatch border border-amber-400/70 rounded-l-md"
                                />
                              )}
                              <div
                                title={`${b.booking_code} • ${b.farmer_name} (${b.target_village})\nOp: ${b.operator_name}${b.implement_code ? ` • Impl: ${b.implement_code}` : ""}\n${formatTime(b.start_time)} – ${formatTime(b.end_time)}\nTravel: ${b.travel_km} km`}
                                style={{ left: `${sLeft}%`, width: `${workW}%` }}
                                className={`absolute top-1.5 bottom-1.5 ${barColor} text-white rounded-md px-2 flex flex-col justify-center overflow-hidden shadow-sm`}
                              >
                                <div className="text-[10px] font-bold leading-tight truncate">
                                  {b.booking_code} {b.implement_code ? `+${b.implement_code}` : ""}
                                </div>
                                <div className="text-[9px] opacity-90 leading-tight truncate">
                                  {b.target_village} • {b.operator_name.split(" ")[0]}
                                </div>
                              </div>
                            </React.Fragment>
                          );
                        })}
                        {blocks.length === 0 && (
                          <div className="h-full flex items-center pl-3 text-[11px] text-earth-800/40">
                            {m.status === "breakdown" ? "⚠ IN BREAKDOWN — Re-dispatched to Tier 0" : "Idle / Available"}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Dispatch Trace / Baseline Comparison */}
          {report?.trace_steps?.length > 0 && (
            <div className="p-5 border-t border-earth-200 bg-earth-50/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-earth-900">
                  Latest Dispatch Allocation &amp; Route Savings
                </h3>
                <span className="text-xs font-semibold text-emerald-800">
                  Optimized Route: {metrics.total_travel_km} km vs Standard Dispatch: {metrics.baseline_fifo_travel_km} km
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {report.trace_steps.slice(0, 9).map((st: any, idx: number) => (
                  <div key={idx} className="bg-white p-3 rounded-xl border border-earth-200 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-forest-900">#{st.rank} {st.booking_code}</span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${st.status === "assigned" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                        {st.status}
                      </span>
                    </div>
                    {st.status === "assigned" ? (
                      <div className="mt-1 text-earth-800/80 space-y-0.5">
                        <div>Pair: <strong>{st.pair}</strong> ({st.evaluated} checked)</div>
                        <div>Route: {st.origin} → {st.target} ({st.travel_km} km, {st.travel_minutes}m)</div>
                        <div>Slot: {formatDateTime(st.start_time)}</div>
                      </div>
                    ) : (
                      <div className="mt-1 text-amber-800">{st.reason}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SPATIAL MAP */}
      {tab === "map" && (
        <SpatialMap
          villages={villages}
          machines={gantt?.machines || []}
          routes={gantt?.blocks || []}
        />
      )}

      {/* TAB 5: PRIORITY OVERRIDE AUDIT */}
      {tab === "audit" && (
        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-earth-100">
            <h2 className="font-semibold text-earth-900">Priority Override &amp; Audit Log</h2>
            <p className="text-xs text-earth-800/65">
              All unauthorized priority bypass attempts are blocked and recorded here for full operational transparency.
            </p>
          </div>
          <div className="divide-y divide-earth-100">
            {(heapData?.audit_logs || []).map((log: any) => (
              <div key={log.id} className="p-4 flex items-start gap-3">
                <div className={`p-2 rounded-lg shrink-0 ${log.blocked ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>
                  {log.blocked ? <ShieldAlert className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-earth-900 uppercase tracking-wide">{log.event_type.replace(/_/g, " ")}</span>
                    <span className="text-[11px] text-earth-800/60">{formatDateTime(log.created_at)}</span>
                  </div>
                  <p className="text-xs text-earth-800/85 mt-0.5">{log.reason}</p>
                  <div className="text-[11px] text-earth-800/55 mt-1">Actor: {log.actor}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
