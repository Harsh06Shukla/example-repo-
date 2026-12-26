"use client";

import React, { useEffect, useState } from "react";
import { Wrench, AlertOctagon, Package, CheckCircle2, Sprout, Plus } from "lucide-react";
import { apiFetch, formatDateTime, formatINR, toWaUrl } from "@/lib/api";

const BREAKDOWN_ISSUE_OPTIONS = [
  { group: "Drive & Belts", items: [
    "Snapped Main Drive Belt (B-82)",
    "Broken Alternator / Fan Belt",
    "Snapped Straw Reaper V-Belt (B-64)",
    "Feeder Chain Break / Slip",
  ]},
  { group: "Engine & Fuel", items: [
    "Engine Overheating / Radiator Leak",
    "Engine Will Not Start / Low Compression",
    "Diesel Injector / Fuel Line Blockage",
    "Oil Pressure Drop / Oil Seal Leak",
  ]},
  { group: "Transmission & Hydraulics", items: [
    "Clutch Plate Slipping / Failure",
    "Hydraulic Hose Burst / Pressure Loss",
    "Gearbox Noise / Stuck Gear",
    "PTO Shaft Shear / Joint Damage",
  ]},
  { group: "Harvesting & Tillage", items: [
    "Harvester Drum Bearing Failure (6208)",
    "Damaged Concave Sieve Mesh",
    "Broken Cutter Bar / Knife Section",
    "Broken Rotavator L-Blades",
    "Seed Drill Tube / Furrow Tyne Blockage",
  ]},
  { group: "Electrical & Field Mobility", items: [
    "Flat Tyre / Rim Damage",
    "Battery / Starter Motor Failure",
    "Wiring / Alternator Short Circuit",
    "Brake Failure / Wheel Jam",
    "Stuck in Wet Black Soil (Recovery Needed)",
  ]},
];

export default function MaintenancePage() {
  const [data, setData] = useState<any>(null);
  const [bdMachineId, setBdMachineId] = useState("");
  const [bdIssue, setBdIssue] = useState("Snapped Main Drive Belt (B-82)");
  const [bdSeverity, setBdSeverity] = useState("critical");
  const [repairCost, setRepairCost] = useState(6500);
  const [serviceCost, setServiceCost] = useState(7200);
  const [showAddPart, setShowAddPart] = useState(false);
  const [npSku, setNpSku] = useState("");
  const [npName, setNpName] = useState("");
  const [npType, setNpType] = useState("tractor");
  const [npQty, setNpQty] = useState(5);
  const [npReorder, setNpReorder] = useState(2);
  const [npCost, setNpCost] = useState(1200);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await apiFetch("/api/maintenance");
      setData(res);
      const ch1 = res.machines.find((m: any) => m.code === "CH-01") || res.machines[0];
      if (!bdMachineId && ch1) setBdMachineId(String(ch1.id));
    } catch (e: any) {
      notify(e.message || "Failed to load maintenance data.", "err");
    }
  };

  useEffect(() => {
    load();
  }, []);

  const notify = (text: string, type: "ok" | "err" = "ok") => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 6500);
  };

  const handleBreakdown = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bdMachineId) return;
    setBusy("breakdown");
    try {
      const res = await apiFetch("/api/maintenance/breakdowns", {
        method: "POST",
        body: JSON.stringify({
          machine_id: Number(bdMachineId),
          issue_title: bdIssue,
          description: "Mid-field stop — mechanic alerted immediately and waiting farmers elevated to emergency priority.",
          severity: bdSeverity,
          auto_redispatch: true,
        }),
      });
      const assigned = res.redispatch?.metrics?.assigned_count ?? 0;
      const waiting = res.redispatch?.metrics?.waiting_count ?? 0;
      notify(
        res.farmers_notified > 0
          ? `Breakdown logged for ${res.machine_code}. Mechanic alerted & ${res.farmers_notified} farmer(s) notified (${assigned} re-assigned, ${waiting} waiting).`
          : `Breakdown logged for ${res.machine_code}. Mechanic alerted (0 waiting bookings affected).`
      );
      await load();
    } catch (err: any) {
      notify(err.message || "Failed to log breakdown.", "err");
    } finally {
      setBusy(null);
    }
  };

  const handleResolve = async (id: number) => {
    setBusy(`resolve-${id}`);
    try {
      const res = await apiFetch(`/api/maintenance/breakdowns/${id}/resolve`, {
        method: "POST",
        body: JSON.stringify({ repair_cost: Math.max(0, Number(repairCost || 0)) }),
      });
      notify(`Breakdown resolved (${formatINR(Math.max(0, Number(repairCost || 0)))} logged). ${res.machine_code} status: ${res.machine_status}.`);
      await load();
    } catch (err: any) {
      notify(err.message || "Failed to resolve breakdown.", "err");
    } finally {
      setBusy(null);
    }
  };

  const handleService = async (m: any) => {
    setBusy(`svc-${m.id}`);
    try {
      const cost = Math.max(0, Number(serviceCost || 0));
      const res = await apiFetch("/api/maintenance/service", {
        method: "POST",
        body: JSON.stringify({
          machine_id: m.id,
          service_type: `${m.service_interval_hours || 250}-hr Scheduled Service`,
          cost,
        }),
      });
      notify(`${m.code} serviced (${formatINR(cost)}). Next due at ${res.next_service_due_hours}h.`);
      await load();
    } catch (err: any) {
      notify(err.message || "Failed to log service.", "err");
    } finally {
      setBusy(null);
    }
  };

  const handlePartAdjust = async (partId: number, delta: number) => {
    setBusy(`part-${partId}`);
    try {
      await apiFetch(`/api/maintenance/parts/${partId}`, {
        method: "PATCH",
        body: JSON.stringify({ delta_qty: delta }),
      });
      await load();
    } catch (err: any) {
      notify(err.message || "Failed to update spare part stock.", "err");
    } finally {
      setBusy(null);
    }
  };

  const handleAddPart = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("add-part");
    try {
      const res = await apiFetch("/api/maintenance/parts", {
        method: "POST",
        body: JSON.stringify({
          sku: npSku,
          name: npName,
          compatible_type: npType,
          quantity_in_stock: Number(npQty),
          min_reorder_level: Number(npReorder),
          unit_cost: Number(npCost),
        }),
      });
      notify(`Added spare part ${res.sku} — ${res.name} to inventory.`);
      setNpSku("");
      setNpName("");
      setShowAddPart(false);
      await load();
    } catch (err: any) {
      notify(err.message || "Failed to add spare part.", "err");
    } finally {
      setBusy(null);
    }
  };

  const handleBookStrawReaper = async (harvestId: number) => {
    setBusy(`sr-${harvestId}`);
    try {
      const res = await apiFetch(`/api/maintenance/straw-reaper/${harvestId}`, { method: "POST" });
      notify(
        res.already_exists
          ? `Straw Reaper booking ${res.booking_code} already exists for this harvest.`
          : `Straw Reaper ${res.booking_code} booked (${formatINR(res.estimated_total)} est.) & Hindi confirmation logged!`
      );
      await load();
    } catch (err: any) {
      notify(err.message || "Failed to book straw reaper.", "err");
    } finally {
      setBusy(null);
    }
  };

  const selectedMachine = (data?.machines || []).find((m: any) => String(m.id) === bdMachineId);
  const lowPartsForSelected = (data?.spare_parts || []).filter(
    (p: any) => selectedMachine && p.compatible_type === selectedMachine.machine_type && p.low_stock
  );

  // 4-Pillar Maintenance Report Metrics
  const allMachines = data?.machines || [];
  const overdueServiceCount = allMachines.filter((m: any) => m.needs_service).length;
  const dueSoonCount = allMachines.filter(
    (m: any) => !m.needs_service && m.engine_hours / Math.max(1, m.next_service_due_hours) >= 0.8
  ).length;
  const allParts = data?.spare_parts || [];
  const outOfStockParts = allParts.filter((p: any) => p.quantity_in_stock === 0).length;
  const lowStockParts = allParts.filter((p: any) => p.low_stock && p.quantity_in_stock > 0).length;
  const openBreakdownsCount = (data?.breakdowns || []).filter((b: any) => b.status !== "resolved").length;
  const alertsLog = data?.alerts_log || [];
  const srFollowups = data?.straw_reaper_followups || [];
  const srCovered = srFollowups.filter((s: any) => s.has_straw_reaper).length;
  const srCompliancePct = srFollowups.length ? Math.round((srCovered / srFollowups.length) * 100) : 100;

  const openWhatsApp = (phone: string, text: string) => {
    try {
      window.open(toWaUrl(phone, text), "_blank", "noopener,noreferrer");
    } catch (err: any) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-100 text-red-800 text-xs font-semibold mb-2">
          <Wrench className="w-3.5 h-3.5" />
          Fleet Maintenance &amp; Reliability
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-earth-900">
          Maintenance, Breakdowns &amp; Spare Parts
        </h1>
        <p className="text-sm text-earth-800/70 mt-1">
          Engine-hour service alerts • Pre-season spare parts • Instant mechanic alert &amp; waiting-farmer notice • Harvest → Straw Reaper compliance
        </p>
      </div>

      {toast && (
        <div
          className={`p-3.5 rounded-xl text-white text-sm font-medium flex items-center justify-between gap-4 ${
            toast.type === "err" ? "bg-red-800" : "bg-forest-900"
          }`}
        >
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)} className="text-xs underline text-harvest-500 shrink-0">Dismiss</button>
        </div>
      )}

      {/* 4-Pillar Maintenance Report Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className={`p-4 rounded-xl border bg-white ${overdueServiceCount > 0 ? "border-red-200 bg-red-50/40" : "border-earth-200"}`}>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-earth-800/65">Engine-Hour Service Alerts</div>
          <div className={`text-2xl font-bold tabular-nums mt-1 ${overdueServiceCount > 0 ? "text-red-700" : "text-emerald-700"}`}>
            {overdueServiceCount} Overdue
          </div>
          <div className="text-[11px] text-earth-800/65 mt-0.5">{dueSoonCount} due soon (≥80%) • {allMachines.length} machines</div>
        </div>

        <div className={`p-4 rounded-xl border bg-white ${outOfStockParts > 0 ? "border-red-200 bg-red-50/40" : lowStockParts > 0 ? "border-amber-200 bg-amber-50/40" : "border-earth-200"}`}>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-earth-800/65">Pre-Season Spare Parts</div>
          <div className={`text-2xl font-bold tabular-nums mt-1 ${outOfStockParts > 0 ? "text-red-700" : lowStockParts > 0 ? "text-amber-800" : "text-emerald-700"}`}>
            {outOfStockParts} Out • {lowStockParts} Low
          </div>
          <div className="text-[11px] text-earth-800/65 mt-0.5">{allParts.length} SKUs tracked before season</div>
        </div>

        <div className={`p-4 rounded-xl border bg-white ${openBreakdownsCount > 0 ? "border-red-200 bg-red-50/40" : "border-earth-200"}`}>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-earth-800/65">Mechanic &amp; Farmer Alerts</div>
          <div className={`text-2xl font-bold tabular-nums mt-1 ${openBreakdownsCount > 0 ? "text-red-700" : "text-earth-900"}`}>
            {openBreakdownsCount} Open
          </div>
          <div className="text-[11px] text-earth-800/65 mt-0.5">{alertsLog.length} alert / notice message(s) sent</div>
        </div>

        <div className="p-4 rounded-xl border border-earth-200 bg-white">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-earth-800/65">Straw Reaper Compliance</div>
          <div className={`text-2xl font-bold tabular-nums mt-1 ${srCompliancePct < 100 ? "text-amber-800" : "text-emerald-700"}`}>
            {srCompliancePct}%
          </div>
          <div className="text-[11px] text-earth-800/65 mt-0.5">
            {srCovered} / {srFollowups.length} harvest booking(s) covered
          </div>
        </div>
      </div>

      {/* Breakdown Reporter */}
      <form onSubmit={handleBreakdown} className="bg-red-50/70 p-5 rounded-2xl border border-red-200 shadow-sm space-y-3">
        <h2 className="font-bold text-sm text-red-900 flex items-center gap-2">
          <AlertOctagon className="w-4 h-4" />
          Report Mid-Field Breakdown (Alerts Mechanic + Waiting Farmers + Auto Re-Dispatch)
        </h2>
        <div className="flex flex-wrap gap-3 text-sm">
          <select value={bdMachineId} onChange={(e) => setBdMachineId(e.target.value)} className="px-3 py-2 bg-white border border-red-200 rounded-xl">
            {(data?.machines || []).map((m: any) => (
              <option key={m.id} value={m.id}>{m.code} — {m.name} ({m.status})</option>
            ))}
          </select>
          <select
            required
            value={bdIssue}
            onChange={(e) => setBdIssue(e.target.value)}
            className="flex-1 min-w-[260px] px-3 py-2 bg-white border border-red-200 rounded-xl"
          >
            {BREAKDOWN_ISSUE_OPTIONS.map((grp) => (
              <optgroup key={grp.group} label={grp.group}>
                {grp.items.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <select
            value={bdSeverity}
            onChange={(e) => setBdSeverity(e.target.value)}
            className="px-3 py-2 bg-white border border-red-200 rounded-xl"
          >
            <option value="critical">Critical — Stopped</option>
            <option value="high">High — Degraded</option>
            <option value="medium">Medium — Check Soon</option>
          </select>
          <button
            type="submit"
            disabled={!!busy || selectedMachine?.status === "breakdown"}
            className="px-4 py-2 bg-red-700 text-white rounded-xl font-bold text-xs hover:bg-red-800 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {selectedMachine?.status === "breakdown"
              ? "Already Reported Down"
              : busy === "breakdown"
              ? "Reporting…"
              : "Report Breakdown & Re-Dispatch"}
          </button>
        </div>
        {lowPartsForSelected.length > 0 && (
          <div className="text-xs font-semibold text-red-800 bg-white/80 px-3 py-2 rounded-lg border border-red-200">
            ⚠ Low / Out-of-Stock Parts for {selectedMachine?.code}:{" "}
            {lowPartsForSelected.map((p: any) => `${p.name} (${p.quantity_in_stock} left)`).join(", ")}
          </div>
        )}
      </form>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Engine Hour Alerts */}
        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-earth-100 flex items-center justify-between gap-2">
            <h2 className="font-semibold text-earth-900">Engine-Hour Service Schedule</h2>
            <label className="text-[11px] text-earth-800/70 flex items-center gap-1.5">
              Service Cost ₹
              <input
                type="number"
                min="0"
                value={serviceCost}
                onChange={(e) => setServiceCost(Number(e.target.value))}
                className="w-20 px-2 py-1 border border-earth-200 rounded-lg font-mono text-xs"
              />
            </label>
          </div>
          <div className="divide-y divide-earth-100 max-h-[390px] overflow-y-auto">
            {(data?.machines || []).map((m: any) => {
              const pct = Math.min(100, Math.round((m.engine_hours / Math.max(1, m.next_service_due_hours)) * 100));
              return (
                <div key={m.id} className={`p-3.5 flex items-center justify-between gap-3 ${m.needs_service ? "bg-red-50/60" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-xs text-earth-900 flex flex-wrap items-center gap-2">
                      <span>{m.code} — {m.name}</span>
                      {m.status === "breakdown" && <span className="px-1.5 py-0.5 bg-red-600 text-white rounded text-[10px]">DOWN</span>}
                      {m.needs_service && <span className="px-1.5 py-0.5 bg-amber-100 text-amber-900 rounded text-[10px]">DUE {m.hours_overdue}h AGO</span>}
                    </div>
                    <div className="text-[11px] text-earth-800/65 mt-0.5">
                      Current: <strong>{m.engine_hours}h</strong> • Next Service Due: <strong>{m.next_service_due_hours}h</strong>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full max-w-[240px] rounded-full bg-earth-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${m.needs_service ? "bg-red-600" : pct >= 80 ? "bg-amber-500" : "bg-emerald-600"}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <button
                    disabled={!!busy}
                    onClick={() => handleService(m)}
                    className="px-2.5 py-1.5 rounded-lg border border-forest-700 text-forest-800 text-xs font-semibold hover:bg-forest-50 shrink-0 disabled:opacity-50"
                  >
                    {busy === `svc-${m.id}` ? "Saving…" : "Log Service"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Spare Parts */}
        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-earth-100 flex items-center justify-between gap-2">
            <h2 className="font-semibold text-earth-900 flex items-center gap-1.5">
              <Package className="w-4 h-4 text-harvest-600" />
              Pre-Season Spare Parts Inventory ({data?.spare_parts?.length || 0})
            </h2>
            <button
              type="button"
              onClick={() => setShowAddPart(!showAddPart)}
              className="px-2.5 py-1 rounded-lg bg-forest-800 text-white text-[11px] font-bold hover:bg-forest-700"
            >
              {showAddPart ? "Cancel" : "+ Add Part"}
            </button>
          </div>
          {showAddPart && (
            <form onSubmit={handleAddPart} className="p-4 bg-earth-50 border-b border-earth-200 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <input required value={npSku} onChange={(e) => setNpSku(e.target.value)} placeholder="SKU (e.g. SP-TR-HUB)" className="px-2.5 py-1.5 bg-white border border-earth-200 rounded-lg" />
              <input required value={npName} onChange={(e) => setNpName(e.target.value)} placeholder="Part Name" className="px-2.5 py-1.5 bg-white border border-earth-200 rounded-lg" />
              <select value={npType} onChange={(e) => setNpType(e.target.value)} className="px-2.5 py-1.5 bg-white border border-earth-200 rounded-lg">
                <option value="tractor">Tractor</option>
                <option value="harvester">Combine Harvester</option>
                <option value="seed_drill">Seed Drill</option>
                <option value="straw_reaper">Straw Reaper</option>
                <option value="battery_sprayer">Battery Sprayer</option>
                <option value="water_pump">Water Pump</option>
              </select>
              <div className="flex gap-1.5">
                <input type="number" min="0" value={npQty} onChange={(e) => setNpQty(Number(e.target.value))} placeholder="Qty" className="w-1/3 px-2 py-1.5 bg-white border border-earth-200 rounded-lg" />
                <input type="number" min="0" value={npReorder} onChange={(e) => setNpReorder(Number(e.target.value))} placeholder="Min" className="w-1/3 px-2 py-1.5 bg-white border border-earth-200 rounded-lg" />
                <input type="number" min="0" value={npCost} onChange={(e) => setNpCost(Number(e.target.value))} placeholder="₹" className="w-1/3 px-2 py-1.5 bg-white border border-earth-200 rounded-lg" />
              </div>
              <button type="submit" className="sm:col-span-2 py-2 bg-forest-800 text-white rounded-lg font-bold">Save Spare Part</button>
            </form>
          )}
          <div className="divide-y divide-earth-100 max-h-[390px] overflow-y-auto">
            {(data?.spare_parts || []).map((p: any) => (
              <div key={p.id} className={`p-3.5 flex items-center justify-between gap-3 ${p.quantity_in_stock === 0 ? "bg-red-50/70" : ""}`}>
                <div>
                  <div className="font-semibold text-xs text-earth-900 flex flex-wrap items-center gap-2">
                    <span>{p.name}</span>
                    {p.quantity_in_stock === 0 && <span className="px-1.5 py-0.5 bg-red-600 text-white rounded text-[10px]">OUT OF STOCK</span>}
                    {p.low_stock && p.quantity_in_stock > 0 && <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded text-[10px]">LOW</span>}
                  </div>
                  <div className="text-[11px] text-earth-800/65">{p.sku} • Reorder ≤ {p.min_reorder_level} • {formatINR(p.unit_cost)}/unit</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button disabled={!!busy || p.quantity_in_stock === 0} onClick={() => handlePartAdjust(p.id, -1)} className="w-7 h-7 rounded-lg border border-earth-200 bg-earth-50 font-bold text-xs disabled:opacity-40">−</button>
                  <span className="w-7 text-center font-bold tabular-nums text-sm">{p.quantity_in_stock}</span>
                  <button disabled={!!busy} onClick={() => handlePartAdjust(p.id, 1)} className="w-7 h-7 rounded-lg border border-forest-700 bg-forest-50 text-forest-800 font-bold text-xs disabled:opacity-40">+</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Breakdowns Log & Straw Reaper Compliance */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-earth-100 flex items-center justify-between gap-2">
            <h2 className="font-semibold text-earth-900">Breakdown Recovery Log</h2>
            <label className="text-[11px] text-earth-800/70 flex items-center gap-1.5">
              Repair Cost ₹
              <input
                type="number"
                min="0"
                value={repairCost}
                onChange={(e) => setRepairCost(Number(e.target.value))}
                className="w-20 px-2 py-1 border border-earth-200 rounded-lg font-mono text-xs"
              />
            </label>
          </div>
          <div className="divide-y divide-earth-100">
            {(data?.breakdowns || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-earth-800/60">No breakdowns logged. Use the reporter above if a machine stops mid-field.</div>
            ) : (
              data.breakdowns.map((b: any) => (
                <div key={b.id} className="p-4 flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-earth-900">{b.machine_code}: {b.issue_title}</div>
                    <div className="text-[11px] text-earth-800/70 mt-0.5">
                      Mechanic Alerted ✓ • {b.farmers_notified_count} Waiting Farmer(s) Notified in Hindi • {formatDateTime(b.reported_at)}
                    </div>
                  </div>
                  {b.status !== "resolved" ? (
                    <button disabled={!!busy} onClick={() => handleResolve(b.id)} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold shrink-0 disabled:opacity-50">
                      {busy === `resolve-${b.id}` ? "Resolving…" : "Resolve"}
                    </button>
                  ) : (
                    <span className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Resolved ({formatINR(b.repair_cost)})
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-earth-100">
            <h2 className="font-semibold text-earth-900 flex items-center gap-1.5">
              <Sprout className="w-4 h-4 text-emerald-700" />
              Harvest → Straw Reaper Follow-Up Compliance
            </h2>
            <p className="text-[11px] text-earth-800/65">
              Prevents stubble burning so farmers keep their Kisan Samman Nidhi and MSP sales eligibility
            </p>
          </div>
          <div className="divide-y divide-earth-100">
            {(data?.straw_reaper_followups || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-earth-800/60">
                Combine harvester bookings will appear here automatically to ensure every harvest is followed by a straw reaper booking.
              </div>
            ) : (
              data.straw_reaper_followups.map((sr: any) => (
                <div key={sr.harvest_booking_id} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-earth-900">{sr.booking_code} — {sr.farmer_name}</div>
                    <div className="text-[11px] text-earth-800/65">{sr.village_name} • {sr.acres} ac</div>
                  </div>
                  {sr.has_straw_reaper ? (
                    <span className="px-2 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 shrink-0">
                      Straw Reaper Booked ✓
                    </span>
                  ) : (
                    <button
                      onClick={() => handleBookStrawReaper(sr.harvest_booking_id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-forest-800 text-white font-semibold text-[11px] hover:bg-forest-700 shrink-0"
                    >
                      <Plus className="w-3 h-3" /> Book Straw Reaper
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Instant Mechanic Alert & Waiting-Farmer Notice Report */}
      <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-earth-100 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-earth-900">Instant Mechanic Alerts &amp; Waiting-Farmer Notices ({alertsLog.length})</h2>
            <p className="text-[11px] text-earth-800/65">Every breakdown dispatches an immediate workshop alert and Hindi notice to affected waiting farmers.</p>
          </div>
        </div>
        <div className="divide-y divide-earth-100 max-h-[300px] overflow-y-auto">
          {alertsLog.length === 0 ? (
            <div className="p-6 text-center text-xs text-earth-800/60">
              No breakdown alerts dispatched yet. Reporting a breakdown above logs both the mechanic alert and Hindi waiting-farmer notices here.
            </div>
          ) : (
            alertsLog.map((n: any) => (
              <div key={n.id} className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                      n.channel === "mechanic_alert" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900"
                    }`}>
                      {n.channel === "mechanic_alert" ? "Mechanic Alert" : "Waiting Farmer Notice"}
                    </span>
                    <span className="font-semibold text-earth-900">{n.recipient}</span>
                    <span className="text-[10px] text-earth-800/55">{formatDateTime(n.created_at)}</span>
                  </div>
                  <p className="text-[11px] text-earth-800/85 whitespace-pre-wrap leading-relaxed">{n.message_hindi}</p>
                </div>
                {n.channel !== "mechanic_alert" && (
                  <button
                    type="button"
                    onClick={() => openWhatsApp(n.recipient, n.message_hindi)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold hover:bg-emerald-800 shrink-0 self-start"
                  >
                    WhatsApp
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Maintenance Service History */}
      <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-earth-100">
          <h2 className="font-semibold text-earth-900">Service History ({data?.maintenance_logs?.length || 0})</h2>
        </div>
        <div className="divide-y divide-earth-100">
          {(data?.maintenance_logs || []).length === 0 ? (
            <div className="p-6 text-center text-xs text-earth-800/60">No maintenance services logged yet.</div>
          ) : (
            data.maintenance_logs.map((l: any) => (
              <div key={l.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold text-earth-900">{l.machine_code} — {l.service_type}</div>
                  <div className="text-[11px] text-earth-800/65">
                    Logged at {l.engine_hours_at_service}h engine hours • {formatDateTime(l.performed_at)}
                  </div>
                </div>
                <span className="font-bold tabular-nums text-forest-900">{formatINR(l.cost)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
