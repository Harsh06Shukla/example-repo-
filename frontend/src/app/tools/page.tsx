"use client";

import React, { useEffect, useState } from "react";
import {
  SprayCan,
  AlertTriangle,
  CheckCircle2,
  ArrowDownLeft,
  ArrowUpRight,
  Phone,
  Send,
  Wrench,
} from "lucide-react";
import { apiFetch, formatDateTime, formatINR, toWaUrl } from "@/lib/api";

export default function ToolsStorePage() {
  const [data, setData] = useState<any>({ tools: [], transactions: [] });
  const [farmers, setFarmers] = useState<any[]>([]);
  const [toolId, setToolId] = useState("");
  const [farmerId, setFarmerId] = useState("");
  const [days, setDays] = useState(2);
  const [cond, setCond] = useState("Good - Tested before issue");
  const [checkinTx, setCheckinTx] = useState<any>(null);
  const [retCond, setRetCond] = useState("Good");
  const [dmgDesc, setDmgDesc] = useState("");
  const [dmgCost, setDmgCost] = useState(0);
  const [lateDaysInput, setLateDaysInput] = useState(0);
  const [txFilter, setTxFilter] = useState<"all" | "active" | "overdue" | "returned">("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [showAddTool, setShowAddTool] = useState(false);
  const [ntCode, setNtCode] = useState("");
  const [ntName, setNtName] = useState("");
  const [ntType, setNtType] = useState("brush_cutter");
  const [ntRate, setNtRate] = useState(350);
  const [ntDep, setNtDep] = useState(1000);
  const [toast, setToast] = useState<string | null>(null);

  const load = async () => {
    const [t, f] = await Promise.all([apiFetch("/api/tools"), apiFetch("/api/farmers")]);
    setData(t);
    setFarmers(f);
    const firstAvail = t.tools.find((x: any) => x.status === "available");
    if (!toolId && firstAvail) setToolId(String(firstAvail.id));
    if (!farmerId && f.length) setFarmerId(String(f[0].id));
  };

  useEffect(() => {
    load().catch(console.error);
  }, []);

  const notify = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 6500);
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch("/api/tools/checkout", {
        method: "POST",
        body: JSON.stringify({
          tool_id: Number(toolId),
          farmer_id: Number(farmerId),
          rental_days: Number(days),
          checkout_condition: cond,
        }),
      });
      notify(`Checked out ${res.tool_code} with ₹${res.deposit_collected} deposit held.`);
      setToolId("");
      await load();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const openCheckin = (tx: any) => {
    setCheckinTx(tx);
    setRetCond("Good");
    setDmgDesc("");
    setDmgCost(0);
    setLateDaysInput(Number(tx.late_days || 0));
  };

  const handleCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkinTx) return;
    try {
      const res = await apiFetch("/api/tools/checkin", {
        method: "POST",
        body: JSON.stringify({
          transaction_id: checkinTx.id,
          return_condition: retCond,
          damage_description: dmgCost > 0 ? dmgDesc || retCond : null,
          damage_cost: Number(dmgCost || 0),
          extra_late_days_override: Number(lateDaysInput || 0),
        }),
      });
      notify(
        `Returned ${res.tool_code}! Rental: ${formatINR(res.rental_charge)} + Late (${res.late_days}d separate): ${formatINR(res.late_fee)}. Deposit deducted: ${formatINR(res.damage_deducted_from_deposit)} • Refunded: ${formatINR(res.deposit_refunded)}.`
      );
      setCheckinTx(null);
      await load();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleRemind = async (tx: any) => {
    const res = await apiFetch(`/api/tools/${tx.id}/remind`, { method: "POST" });
    notify(`Hindi reminder logged for ${res.recipient}. Use WhatsApp or Call buttons to reach the farmer directly.`);
    try {
      window.open(toWaUrl(res.recipient, res.message_hindi), "_blank", "noopener,noreferrer");
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleMarkRepaired = async (id: number) => {
    const res = await apiFetch(`/api/tools/${id}/mark-available`, { method: "POST" });
    notify(`${res.code} marked repaired & returned to available inventory.`);
    await load();
  };

  const handleAddTool = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch("/api/tools", {
        method: "POST",
        body: JSON.stringify({
          code: ntCode,
          name: ntName,
          tool_type: ntType,
          daily_rate: Number(ntRate),
          deposit_amount: Number(ntDep),
          condition: "Good",
        }),
      });
      notify(`Added new tool ${res.code} — ${res.name} to store inventory.`);
      setNtCode("");
      setNtName("");
      setShowAddTool(false);
      await load();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const activeTxs = data.transactions.filter((t: any) => t.status !== "returned");
  const overdueCount = activeTxs.filter((t: any) => t.status === "overdue").length;
  const availTools = data.tools.filter((t: any) => t.status === "available");
  const damagedTools = data.tools.filter((t: any) => t.status === "damaged");
  const selectedToolObj = data.tools.find((t: any) => String(t.id) === toolId);
  const depositsHeldTotal = activeTxs.reduce((acc: number, tx: any) => acc + Number(tx.deposit_collected || 0), 0);
  const visibleTools = data.tools.filter((tl: any) => typeFilter === "all" || tl.tool_type === typeFilter);
  const toolTypes: string[] = Array.from(new Set(data.tools.map((t: any) => String(t.tool_type))));

  const filteredTxs = data.transactions.filter((tx: any) => {
    if (txFilter === "active") return tx.status !== "returned";
    if (txFilter === "overdue") return tx.status === "overdue";
    if (txFilter === "returned") return tx.status === "returned";
    return true;
  });

  const holderByToolId: Record<number, any> = {};
  for (const tx of activeTxs) {
    holderByToolId[tx.tool_id] = tx;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-semibold mb-2">
            <SprayCan className="w-3.5 h-3.5" />
            Small Tools Rental Inventory
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-earth-900">
            Farm Tools, Deposits &amp; Overdue Tracker
          </h1>
          <p className="text-sm text-earth-800/70 mt-1">
            Sprayers, pumps, brush cutters, power weeders, chaff cutters, moisture meters &amp; tarpaulins • Separate late-day billing &amp; deposit refund
          </p>
        </div>
        <button
          onClick={() => setShowAddTool(!showAddTool)}
          className="px-4 py-2 rounded-xl bg-forest-800 text-white text-xs font-bold hover:bg-forest-700 self-start sm:self-auto"
        >
          {showAddTool ? "Cancel" : "+ Add Farm Tool"}
        </button>
      </div>

      {showAddTool && (
        <form onSubmit={handleAddTool} className="bg-white p-5 rounded-2xl border-2 border-forest-700/25 shadow-sm space-y-3">
          <h2 className="font-semibold text-sm text-earth-900">Add New Farm Tool to Store</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-sm">
            <input required value={ntCode} onChange={(e) => setNtCode(e.target.value)} placeholder="Code (e.g. BC-05)" className="px-3 py-2 border border-earth-200 rounded-xl" />
            <input required value={ntName} onChange={(e) => setNtName(e.target.value)} placeholder="Tool Name" className="lg:col-span-2 px-3 py-2 border border-earth-200 rounded-xl" />
            <select value={ntType} onChange={(e) => setNtType(e.target.value)} className="px-3 py-2 border border-earth-200 rounded-xl">
              <option value="battery_sprayer">Battery Sprayer</option>
              <option value="water_pump">Water Pump</option>
              <option value="brush_cutter">Brush Cutter</option>
              <option value="power_weeder">Power Weeder</option>
              <option value="knapsack_sprayer">Knapsack Sprayer</option>
              <option value="chaff_cutter">Chaff Cutter</option>
              <option value="moisture_meter">Moisture / Soil Kit</option>
              <option value="tarpaulin">Tarpaulin Sheet</option>
            </select>
            <div className="flex gap-1.5">
              <input type="number" min="1" value={ntRate} onChange={(e) => setNtRate(Number(e.target.value))} placeholder="₹/day" className="w-1/2 px-2 py-2 border border-earth-200 rounded-xl" />
              <input type="number" min="0" value={ntDep} onChange={(e) => setNtDep(Number(e.target.value))} placeholder="Deposit" className="w-1/2 px-2 py-2 border border-earth-200 rounded-xl" />
            </div>
            <button type="submit" className="px-4 py-2 bg-forest-800 text-white rounded-xl font-bold text-xs hover:bg-forest-700">Save Tool</button>
          </div>
        </form>
      )}

      {toast && (
        <div className="p-3.5 rounded-xl bg-forest-900 text-white text-sm font-medium flex items-center justify-between gap-4">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="text-xs underline text-harvest-500 shrink-0">Dismiss</button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white p-4 rounded-xl border border-earth-200"><div className="text-xs text-earth-800/65">Available</div><div className="text-2xl font-bold text-emerald-700 mt-0.5 tabular-nums">{availTools.length}</div></div>
        <div className="bg-white p-4 rounded-xl border border-earth-200"><div className="text-xs text-earth-800/65">Checked Out</div><div className="text-2xl font-bold text-earth-900 mt-0.5 tabular-nums">{activeTxs.length}</div></div>
        <div className="bg-white p-4 rounded-xl border border-red-200 bg-red-50/40"><div className="text-xs text-red-700 font-semibold">Overdue Now</div><div className="text-2xl font-bold text-red-700 mt-0.5 tabular-nums">{overdueCount}</div></div>
        <div className="bg-white p-4 rounded-xl border border-amber-200 bg-amber-50/40"><div className="text-xs text-amber-800 font-semibold">In Repair</div><div className="text-2xl font-bold text-amber-800 mt-0.5 tabular-nums">{damagedTools.length}</div></div>
        <div className="bg-white p-4 rounded-xl border border-earth-200"><div className="text-xs text-earth-800/65">Deposits Held</div><div className="text-2xl font-bold text-forest-900 mt-0.5 tabular-nums">{formatINR(depositsHeldTotal)}</div></div>
      </div>

      {/* Checkout Form */}
      <form onSubmit={handleCheckout} className="bg-white p-5 rounded-2xl border border-earth-200 shadow-sm space-y-3">
        <h2 className="font-semibold text-sm text-earth-900 flex items-center gap-1.5">
          <ArrowUpRight className="w-4 h-4 text-forest-700" />
          Check Out Farm Tool {selectedToolObj ? `(${formatINR(selectedToolObj.daily_rate)}/day • ${formatINR(selectedToolObj.deposit_amount)} Deposit)` : ""}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-sm">
          <select required value={toolId} onChange={(e) => setToolId(e.target.value)} className="px-3 py-2 border border-earth-200 rounded-xl">
            <option value="">Select Tool</option>
            {availTools.map((t: any) => <option key={t.id} value={t.id}>{t.code} — {t.name} ({formatINR(t.daily_rate)}/d)</option>)}
          </select>
          <select required value={farmerId} onChange={(e) => setFarmerId(e.target.value)} className="px-3 py-2 border border-earth-200 rounded-xl">
            {farmers.length === 0 ? (
              <option value="">Register a farmer in Bookings first</option>
            ) : farmers.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.village_name})</option>)}
          </select>
          <input type="number" min="1" value={days} onChange={(e) => setDays(Number(e.target.value))} placeholder="Days" className="px-3 py-2 border border-earth-200 rounded-xl" />
          <input required value={cond} onChange={(e) => setCond(e.target.value)} placeholder="Condition at checkout" className="px-3 py-2 border border-earth-200 rounded-xl" />
          <button disabled={!farmers.length || !toolId} type="submit" className="px-4 py-2 bg-forest-800 text-white rounded-xl font-bold text-xs hover:bg-forest-700 disabled:opacity-50">
            Issue Tool ({selectedToolObj ? formatINR(selectedToolObj.deposit_amount) : "Deposit"})
          </button>
        </div>
      </form>

      {/* Check-In Settlement Panel */}
      {checkinTx && (
        <form onSubmit={handleCheckin} className="bg-amber-50 p-5 rounded-2xl border-2 border-amber-400 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-earth-900 flex items-center gap-2">
              <ArrowDownLeft className="w-5 h-5 text-amber-700" />
              Check-In Settlement: {checkinTx.tool_code} ({checkinTx.farmer_name})
            </h3>
            <button type="button" onClick={() => setCheckinTx(null)} className="text-xs underline">Cancel</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold mb-1">Return Condition</label>
              <select
                value={retCond}
                onChange={(e) => {
                  const val = e.target.value;
                  setRetCond(val);
                  if (val === "Good") {
                    setDmgCost(0);
                    setDmgDesc("");
                  } else if (val === "Cracked Tank" && dmgCost === 0) {
                    setDmgCost(450);
                    setDmgDesc("Cracked sprayer tank — replacement housing");
                  }
                }}
                className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl"
              >
                <option value="Good">Good (No Damage)</option>
                <option value="Minor Wear">Minor Wear</option>
                <option value="Cracked Tank">Cracked Tank / Damaged</option>
                <option value="Broken Motor">Broken Motor / Pump</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Late Days (₹300/day separate)</label>
              <input type="number" min="0" value={lateDaysInput} onChange={(e) => setLateDaysInput(Math.max(0, Number(e.target.value)))} className="w-full px-3 py-2 bg-white border border-red-300 rounded-xl font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Damage from ₹1,000 Deposit</label>
              <input type="number" min="0" max="1000" value={dmgCost} onChange={(e) => setDmgCost(Math.min(1000, Math.max(0, Number(e.target.value))))} className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Damage Note</label>
              <input value={dmgDesc} onChange={(e) => setDmgDesc(e.target.value)} placeholder="Optional detail" className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl" />
            </div>
          </div>
          <div className="bg-white p-3.5 rounded-xl border border-amber-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div><div className="text-earth-800/60">Rental Charge ({checkinTx.rental_days}d @ ₹300)</div><div className="font-bold text-sm tabular-nums">{formatINR(checkinTx.rental_charge)}</div></div>
            <div><div className="text-red-700">Late Fee ({lateDaysInput}d @ ₹300)</div><div className="font-bold text-sm text-red-700 tabular-nums">{formatINR(lateDaysInput * 300)}</div></div>
            <div><div className="text-earth-800/60">Damage from Deposit</div><div className="font-bold text-sm text-amber-800 tabular-nums">−{formatINR(dmgCost)}</div></div>
            <div><div className="text-emerald-700">Deposit Refunded</div><div className="font-bold text-sm text-emerald-700 tabular-nums">{formatINR(Math.max(0, 1000 - dmgCost))}</div></div>
          </div>
          <div className="text-[11px] text-earth-800/70">
            Checkout condition: <strong>{checkinTx.checkout_condition}</strong> → Return condition: <strong>{retCond}</strong>. Rental + late days go on a 0% GST invoice; damage is deducted transparently from the ₹1,000 deposit and the rest refunded immediately.
          </div>
          <button type="submit" className="px-5 py-2.5 bg-forest-800 text-white rounded-xl text-xs font-bold hover:bg-forest-700">
            Settle Return, Refund Deposit &amp; Generate Bill
          </button>
        </form>
      )}

      {/* Active / Overdue Ledger */}
      <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-earth-100 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-earth-900">Tool Custody &amp; Overdue Ledger</h2>
          <div className="flex gap-1.5 text-xs">
            {(["all", "active", "overdue", "returned"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setTxFilter(f)}
                className={`px-3 py-1 rounded-lg font-semibold capitalize ${
                  txFilter === f ? "bg-forest-800 text-white" : "bg-earth-100 text-earth-800 hover:bg-earth-200"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-earth-50 text-earth-800/75 border-b border-earth-200">
              <tr>
                <th className="py-3 px-4 text-left">Tool</th>
                <th className="py-3 px-3 text-left">Farmer &amp; Phone</th>
                <th className="py-3 px-3 text-left">Issued / Due</th>
                <th className="py-3 px-3 text-left">Condition (Out → In)</th>
                <th className="py-3 px-3 text-right">Late Days</th>
                <th className="py-3 px-3 text-right">Late Fee</th>
                <th className="py-3 px-3 text-right">Deposit Refund</th>
                <th className="py-3 px-3 text-left">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-earth-100">
              {filteredTxs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-earth-800/60">
                    No tool transactions match this filter yet. Issue a sprayer or water pump above to track custody.
                  </td>
                </tr>
              ) : filteredTxs.map((tx: any) => (
                <tr key={tx.id} className={tx.status === "overdue" ? "bg-red-50/50" : ""}>
                  <td className="py-3 px-4">
                    <div className="font-bold text-earth-900">{tx.tool_code}</div>
                    <div className="text-[11px] text-earth-800/65">{tx.tool_name}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-earth-900">{tx.farmer_name}</div>
                    <a href={`tel:+91${String(tx.farmer_phone).replace(/\D/g, "").slice(-10)}`} className="text-[11px] text-forest-800 hover:underline inline-flex items-center gap-0.5">
                      <Phone className="w-3 h-3" /> {tx.farmer_phone}
                    </a>
                  </td>
                  <td className="py-3 px-3 text-[11px]">
                    <div>Out: {formatDateTime(tx.checkout_date)}</div>
                    <div className="font-semibold">Due: {formatDateTime(tx.expected_return_date)}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div>{tx.checkout_condition}</div>
                    {tx.return_condition && (
                      <div className={`text-[11px] font-semibold ${tx.damage_cost > 0 ? "text-red-700" : "text-emerald-700"}`}>
                        → {tx.return_condition}{tx.damage_cost > 0 ? ` (−${formatINR(tx.damage_cost)})` : ""}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-bold tabular-nums text-red-700">{tx.late_days > 0 ? `${tx.late_days}d` : "—"}</td>
                  <td className="py-3 px-3 text-right font-bold tabular-nums text-red-700">{tx.late_fee > 0 ? formatINR(tx.late_fee) : "—"}</td>
                  <td className="py-3 px-3 text-right font-semibold tabular-nums text-emerald-700">
                    {tx.status === "returned" ? formatINR(tx.deposit_refunded) : "Held ₹1,000"}
                  </td>
                  <td className="py-3 px-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      tx.status === "overdue" ? "bg-red-100 text-red-800" : tx.status === "returned" ? "bg-emerald-100 text-emerald-800" : "bg-blue-100 text-blue-800"
                    }`}>
                      {tx.status === "overdue" && <AlertTriangle className="w-3 h-3 inline mr-0.5" />}
                      {tx.status === "returned" && <CheckCircle2 className="w-3 h-3 inline mr-0.5" />}
                      {tx.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                    {tx.status !== "returned" && (
                      <>
                        {tx.status === "overdue" && (
                          <button onClick={() => handleRemind(tx)} className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-semibold hover:bg-amber-200 inline-flex items-center gap-1">
                            <Send className="w-3 h-3" /> WhatsApp
                          </button>
                        )}
                        <button onClick={() => openCheckin(tx)} className="px-2.5 py-1 rounded-lg bg-forest-800 text-white font-semibold hover:bg-forest-700">
                          Check In
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Full Inventory Status Grid */}
      <div className="bg-white rounded-2xl border border-earth-200 shadow-sm p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-sm text-earth-900">All Store Equipment ({visibleTools.length} / {data.tools.length} Tools)</h2>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <button onClick={() => setTypeFilter("all")} className={`px-2.5 py-1 rounded-lg font-semibold ${typeFilter === "all" ? "bg-forest-800 text-white" : "bg-earth-100 text-earth-800"}`}>All</button>
            {toolTypes.map((tp) => (
              <button
                key={tp}
                onClick={() => setTypeFilter(tp)}
                className={`px-2.5 py-1 rounded-lg font-semibold capitalize ${typeFilter === tp ? "bg-forest-800 text-white" : "bg-earth-100 text-earth-800"}`}
              >
                {tp.replace(/_/g, " ")}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          {visibleTools.map((tl: any) => {
            const holder = holderByToolId[tl.id];
            return (
              <div
                key={tl.id}
                className={`p-3 rounded-xl border ${
                  tl.status === "damaged"
                    ? "bg-red-50/70 border-red-200"
                    : holder?.status === "overdue"
                    ? "bg-amber-50/70 border-amber-300"
                    : tl.status === "rented"
                    ? "bg-blue-50/60 border-blue-200"
                    : "bg-earth-50/50 border-earth-200"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-earth-900">{tl.code}</span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                    tl.status === "damaged"
                      ? "bg-red-100 text-red-800"
                      : holder?.status === "overdue"
                      ? "bg-red-600 text-white"
                      : tl.status === "rented"
                      ? "bg-blue-100 text-blue-800"
                      : "bg-emerald-100 text-emerald-800"
                  }`}>
                    {holder?.status === "overdue" ? `Late ${holder.late_days}d` : tl.status}
                  </span>
                </div>
                <div className="text-[11px] text-earth-800/75 mt-0.5 truncate">{tl.name}</div>
                <div className="text-[10px] text-earth-800/60 mt-1">
                  {holder ? `With: ${holder.farmer_name}` : `Cond: ${tl.condition}`}
                </div>
                {tl.status === "damaged" && (
                  <button
                    onClick={() => handleMarkRepaired(tl.id)}
                    className="mt-2 w-full py-1 rounded-lg bg-forest-800 text-white font-semibold text-[11px] inline-flex items-center justify-center gap-1 hover:bg-forest-700"
                  >
                    <Wrench className="w-3 h-3" /> Mark Repaired
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
