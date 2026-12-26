"use client";

import React, { useEffect, useState } from "react";
import { IndianRupee, CheckCircle2, Landmark, Fuel, Users, Send, Printer } from "lucide-react";
import { apiFetch, formatDateTime, formatINR, toWaUrl } from "@/lib/api";

export default function FinancePage() {
  const [data, setData] = useState<any>(null);
  const [payInv, setPayInv] = useState<any>(null);
  const [payAmt, setPayAmt] = useState("");
  const [payMode, setPayMode] = useState("upi");
  const [payNote, setPayNote] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [tab, setTab] = useState<"invoices" | "wages" | "subsidy" | "diesel">("invoices");

  // Subsidy create form
  const [subMachineId, setSubMachineId] = useState("");
  const [subRef, setSubRef] = useState("");
  const [subPct, setSubPct] = useState(40);

  const load = async () => {
    const res = await apiFetch("/api/finance");
    setData(res);
    const ch = (res.financed_machines || []).find((m: any) => m.machine_type === "harvester") || res.financed_machines?.[0];
    if (!subMachineId && ch) setSubMachineId(String(ch.id));
  };

  useEffect(() => {
    load().catch(console.error);
  }, []);

  const notify = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 5500);
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInv) return;
    const res = await apiFetch("/api/finance/payments", {
      method: "POST",
      body: JSON.stringify({
        invoice_id: payInv.id,
        amount: Number(payAmt || payInv.due_amount),
        mode: payMode,
        reference_note: payNote || undefined,
      }),
    });
    notify(`Payment updated for ${res.invoice_number}! Status: ${res.status.toUpperCase()} • Due: ${formatINR(res.due_amount)}`);
    setPayInv(null);
    await load();
  };

  const handleRemind = async (inv: any) => {
    const res = await apiFetch(`/api/finance/invoices/${inv.id}/remind`, { method: "POST" });
    notify(`Hindi payment reminder logged for ${res.recipient} & opened WhatsApp.`);
    try {
      window.open(toWaUrl(res.recipient, res.message_hindi), "_blank", "noopener,noreferrer");
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handlePrintInvoice = (inv: any) => {
    const win = window.open("", "_blank", "width=720,height=640");
    if (!win) return;
    win.document.write(`
      <html><head><title>${inv.invoice_number} — Dharti Agri Rentals</title>
      <style>body{font-family:system-ui,sans-serif;padding:32px;color:#1b2218}h1{margin:0;color:#14532d}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #d5dbc9;padding:10px;text-align:left;font-size:13px}.right{text-align:right}.muted{color:#5a6553;font-size:12px}</style></head>
      <body>
        <h1>Dharti Agri Rentals</h1>
        <div class="muted">Indore District, Madhya Pradesh • Farm Machinery Hire (GST Exempt — 0%)</div>
        <hr style="margin:16px 0;border:none;border-top:1px solid #ccc"/>
        <p><strong>Invoice:</strong> ${inv.invoice_number} &nbsp; | &nbsp; <strong>Date:</strong> ${new Date(inv.issued_at).toLocaleDateString("en-IN")}</p>
        <p><strong>Farmer:</strong> ${inv.farmer_name} (${inv.farmer_phone}) &nbsp; | &nbsp; <strong>Village:</strong> ${inv.village_name}</p>
        <table>
          <thead><tr><th>Service &amp; Meter / Field Details</th><th class="right">Qty</th><th class="right">Rate</th><th class="right">GST</th><th class="right">Amount</th></tr></thead>
          <tbody>
            <tr><td>${inv.service_description}</td><td class="right">${inv.quantity} ${inv.unit}</td><td class="right">₹${inv.unit_rate}</td><td class="right">₹0 (0%)</td><td class="right">₹${inv.total_amount.toLocaleString("en-IN")}</td></tr>
          </tbody>
        </table>
        <p class="right" style="margin-top:16px;font-size:14px">
          ${inv.discount_amount > 0 ? `Group Discount Applied: −₹${inv.discount_amount.toLocaleString("en-IN")}<br/>` : ""}
          <strong>Total: ₹${inv.total_amount.toLocaleString("en-IN")}</strong><br/>
          Paid: ₹${inv.paid_amount.toLocaleString("en-IN")} &nbsp; | &nbsp; <strong>Balance Due: ₹${inv.due_amount.toLocaleString("en-IN")}</strong>
        </p>
        <p class="muted" style="margin-top:28px">Agricultural machinery hire carries 0% GST. Payment accepted via Cash, UPI, or Mandi Sale Credit.</p>
        <script>window.print();</script>
      </body></html>
    `);
    win.document.close();
  };

  const handlePayWage = async (wageId: number) => {
    await apiFetch(`/api/finance/wages/${wageId}/pay`, { method: "POST" });
    notify("Operator wage marked PAID.");
    await load();
  };

  const handleCreateSubsidy = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch("/api/finance/subsidies", {
      method: "POST",
      body: JSON.stringify({
        machine_id: Number(subMachineId),
        subsidy_pct: Number(subPct || 40),
        reference_number: subRef || undefined,
      }),
    });
    notify(`Subsidy claim ${res.reference_number} created (${formatINR(res.claim_amount)} claim amount).`);
    setSubRef("");
    await load();
  };

  const handleSubsidyStatus = async (id: number, status: string) => {
    await apiFetch(`/api/finance/subsidies/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    notify(`Subsidy claim updated to '${status}'.`);
    await load();
  };

  const sum = data?.summary || {};

  return (
    <div className="space-y-6">
      <div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold mb-2">
          <IndianRupee className="w-3.5 h-3.5" />
          GST-Exempt Billing (0%) &amp; Khata Ledger
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-earth-900">
          Invoices, Khata, Wages &amp; Subsidy
        </h1>
        <p className="text-sm text-earth-800/70 mt-1">
          One clear bill per farmer • Cash, UPI &amp; Mandi Credit • Hindi payment reminders • Operator hours &amp; 40% harvester subsidy
        </p>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-forest-900 text-white text-sm font-medium flex items-center justify-between gap-4">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="text-xs underline text-harvest-500 shrink-0">Dismiss</button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white p-4 rounded-xl border border-earth-200"><div className="text-xs text-earth-800/65">Total Billed</div><div className="text-xl font-bold tabular-nums mt-0.5">{formatINR(sum.total_billed)}</div></div>
        <div className="bg-white p-4 rounded-xl border border-earth-200"><div className="text-xs text-emerald-700">Collected</div><div className="text-xl font-bold tabular-nums text-emerald-700 mt-0.5">{formatINR(sum.total_collected)}</div></div>
        <div className="bg-white p-4 rounded-xl border border-amber-200 bg-amber-50/40"><div className="text-xs text-amber-800 font-semibold">Khata Pending</div><div className="text-xl font-bold tabular-nums text-amber-800 mt-0.5">{formatINR(sum.total_due)}</div></div>
        <div className="bg-white p-4 rounded-xl border border-earth-200"><div className="text-xs text-earth-800/65">GST Rate / Tax</div><div className="text-xl font-bold tabular-nums text-forest-800 mt-0.5">0% (₹0)</div></div>
        <div className="bg-white p-4 rounded-xl border border-indigo-200"><div className="text-xs text-indigo-700 font-semibold">Subsidy Pending</div><div className="text-xl font-bold tabular-nums text-indigo-700 mt-0.5">{formatINR(sum.subsidy_pending)}</div></div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "invoices", label: `Invoices & Khata (${data?.invoices?.length || 0})`, icon: IndianRupee },
          { id: "wages", label: `Operator Wages (${formatINR(sum.wages_unpaid)} due)`, icon: Users },
          { id: "subsidy", label: `40% Harvester Subsidy (${data?.subsidies?.length || 0})`, icon: Landmark },
          { id: "diesel", label: `Diesel Audit Log (${data?.diesel_logs?.length || 0})`, icon: Fuel },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition ${
                tab === t.id ? "bg-forest-800 text-white" : "bg-white border border-earth-200 text-earth-800 hover:bg-earth-100"
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* Payment Modal Panel */}
      {payInv && (
        <form onSubmit={handlePay} className="bg-emerald-50 p-5 rounded-2xl border-2 border-forest-700/30 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-earth-900">Record Payment: {payInv.invoice_number} — {payInv.farmer_name}</h3>
            <button type="button" onClick={() => setPayInv(null)} className="text-xs underline">Cancel</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
            <input type="number" required step="1" value={payAmt} onChange={(e) => setPayAmt(e.target.value)} placeholder="Amount ₹" className="px-3 py-2 bg-white border border-emerald-200 rounded-xl font-mono" />
            <select value={payMode} onChange={(e) => setPayMode(e.target.value)} className="px-3 py-2 bg-white border border-emerald-200 rounded-xl">
              <option value="upi">UPI (GPay / PhonePe)</option>
              <option value="cash">Cash in Field</option>
              <option value="mandi_credit">Mandi Credit (Post-Harvest)</option>
            </select>
            <input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="UPI Ref / Mandi date" className="px-3 py-2 bg-white border border-emerald-200 rounded-xl" />
            <button type="submit" className="px-4 py-2 bg-forest-800 text-white rounded-xl font-bold text-xs">Save Payment</button>
          </div>
        </form>
      )}

      {tab === "invoices" && (
        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-earth-50 text-earth-800/75 border-b border-earth-200">
                <tr>
                  <th className="py-3 px-4 text-left">Invoice</th>
                  <th className="py-3 px-3 text-left">Farmer &amp; Village</th>
                  <th className="py-3 px-3 text-left">Service Breakdown</th>
                  <th className="py-3 px-3 text-right">Qty × Rate</th>
                  <th className="py-3 px-3 text-right">GST</th>
                  <th className="py-3 px-3 text-right">Total</th>
                  <th className="py-3 px-3 text-right">Due</th>
                  <th className="py-3 px-3 text-left">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-earth-100">
                {(data?.invoices || []).length === 0 ? (
                  <tr><td colSpan={9} className="py-8 text-center text-earth-800/60">No invoices generated yet. Complete a job in Operator App or return a small tool to create a 0% GST bill.</td></tr>
                ) : (data?.invoices || []).map((inv: any) => (
                  <tr key={inv.id} className="hover:bg-earth-50/60">
                    <td className="py-3 px-4 font-mono font-bold text-earth-900">{inv.invoice_number}</td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-earth-900">{inv.farmer_name}</div>
                      <div className="text-[11px] text-earth-800/65">{inv.village_name}</div>
                    </td>
                    <td className="py-3 px-3 max-w-[240px] text-earth-800/80">{inv.service_description}</td>
                    <td className="py-3 px-3 text-right tabular-nums">{inv.quantity} {inv.unit} × {formatINR(inv.unit_rate)}</td>
                    <td className="py-3 px-3 text-right font-semibold text-emerald-700">₹0 (0%)</td>
                    <td className="py-3 px-3 text-right font-bold tabular-nums">{formatINR(inv.total_amount)}</td>
                    <td className="py-3 px-3 text-right font-bold tabular-nums text-amber-800">{formatINR(inv.due_amount)}</td>
                    <td className="py-3 px-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        inv.status === "paid" ? "bg-emerald-100 text-emerald-800" : inv.status === "partial" ? "bg-amber-100 text-amber-900" : "bg-red-100 text-red-800"
                      }`}>{inv.status}</span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button onClick={() => handlePrintInvoice(inv)} className="px-2 py-1 rounded-lg bg-earth-100 text-earth-900 font-semibold inline-flex items-center gap-1 hover:bg-earth-200">
                        <Printer className="w-3 h-3" /> Bill
                      </button>
                      {inv.due_amount > 0 && (
                        <>
                          <button onClick={() => handleRemind(inv)} className="px-2 py-1 rounded-lg bg-amber-100 text-amber-900 font-semibold inline-flex items-center gap-1 hover:bg-amber-200">
                            <Send className="w-3 h-3" /> Remind
                          </button>
                          <button onClick={() => { setPayInv(inv); setPayAmt(String(inv.due_amount)); }} className="px-2.5 py-1 rounded-lg bg-forest-800 text-white font-semibold hover:bg-forest-700">
                            Pay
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
      )}

      {tab === "wages" && (
        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-earth-50 text-earth-800/75 border-b border-earth-200">
              <tr>
                <th className="py-3 px-4 text-left">Operator</th>
                <th className="py-3 px-3 text-right">Hours Worked</th>
                <th className="py-3 px-3 text-right">Rate/Hr</th>
                <th className="py-3 px-3 text-right">Total Wage</th>
                <th className="py-3 px-3 text-left">Date</th>
                <th className="py-3 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-earth-100">
              {(data?.wages || []).length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-earth-800/60">No operator hours logged yet.</td></tr>
              ) : (data?.wages || []).map((w: any) => (
                <tr key={w.id}>
                  <td className="py-3 px-4 font-semibold">{w.operator_code} — {w.operator_name}</td>
                  <td className="py-3 px-3 text-right tabular-nums">{w.hours_worked}h</td>
                  <td className="py-3 px-3 text-right tabular-nums">{formatINR(w.hourly_rate)}</td>
                  <td className="py-3 px-3 text-right font-bold tabular-nums">{formatINR(w.total_wage)}</td>
                  <td className="py-3 px-3 text-earth-800/65">{formatDateTime(w.created_at)}</td>
                  <td className="py-3 px-4 text-right">
                    {w.paid ? (
                      <span className="text-emerald-700 font-bold inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Paid</span>
                    ) : (
                      <button onClick={() => handlePayWage(w.id)} className="px-3 py-1 rounded-lg bg-forest-800 text-white font-semibold">Mark Paid</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "subsidy" && (
        <div className="space-y-4">
          <form onSubmit={handleCreateSubsidy} className="bg-white p-5 rounded-2xl border border-earth-200 shadow-sm space-y-3">
            <h2 className="font-semibold text-sm text-earth-900">Register 40% Government Subsidy Claim (e.g. New Combine Harvester)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
              <select value={subMachineId} onChange={(e) => setSubMachineId(e.target.value)} className="px-3 py-2 border border-earth-200 rounded-xl">
                {(data?.financed_machines || []).map((m: any) => (
                  <option key={m.id} value={m.id}>{m.code} — {m.name} ({formatINR(m.purchase_cost)})</option>
                ))}
              </select>
              <input type="number" min="1" max="100" value={subPct} onChange={(e) => setSubPct(Number(e.target.value))} placeholder="Subsidy %" className="px-3 py-2 border border-earth-200 rounded-xl" />
              <input value={subRef} onChange={(e) => setSubRef(e.target.value)} placeholder="Reference # (optional)" className="px-3 py-2 border border-earth-200 rounded-xl" />
              <button type="submit" className="px-4 py-2 bg-indigo-700 text-white rounded-xl font-bold text-xs hover:bg-indigo-800">
                + Track Subsidy Claim
              </button>
            </div>
          </form>

          {(data?.subsidies || []).length === 0 ? (
            <div className="bg-white p-8 rounded-2xl border border-earth-200 text-center text-xs text-earth-800/60">
              No subsidy claims tracked yet. Register your new harvester claim above to track Applied → Verified → Inspection → Disbursed.
            </div>
          ) : (data?.subsidies || []).map((s: any) => (
            <div key={s.id} className="bg-white p-6 rounded-2xl border border-earth-200 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-indigo-700">{s.reference_number}</div>
                  <h3 className="text-lg font-bold text-earth-900">{s.scheme_name}</h3>
                  <p className="text-xs text-earth-800/70">Machine: {s.machine_code} — {s.machine_name}</p>
                </div>
                <span className="px-3 py-1 rounded-full bg-indigo-100 text-indigo-900 text-xs font-bold">{s.status}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 bg-earth-50 rounded-xl"><div className="text-earth-800/60">Purchase Price</div><div className="font-bold text-base tabular-nums">{formatINR(s.purchase_cost)}</div></div>
                <div className="p-3 bg-indigo-50 rounded-xl"><div className="text-indigo-700">{s.subsidy_pct}% Claim Amount</div><div className="font-bold text-base tabular-nums text-indigo-900">{formatINR(s.claim_amount)}</div></div>
                <div className="p-3 bg-emerald-50 rounded-xl"><div className="text-emerald-700">Received</div><div className="font-bold text-base tabular-nums text-emerald-900">{formatINR(s.received_amount)}</div></div>
                <div className="p-3 bg-amber-50 rounded-xl"><div className="text-amber-800">Pending</div><div className="font-bold text-base tabular-nums text-amber-900">{formatINR(s.claim_amount - s.received_amount)}</div></div>
              </div>
              <div className="flex flex-wrap gap-2">
                {["Applied", "Verified", "Inspection", "Disbursed"].map((st) => (
                  <button
                    key={st}
                    onClick={() => handleSubsidyStatus(s.id, st)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
                      s.status === st ? "bg-indigo-700 text-white border-indigo-700" : "bg-white border-earth-200 hover:bg-earth-50"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "diesel" && (
        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-earth-50 text-earth-800/75 border-b border-earth-200">
              <tr>
                <th className="py-3 px-4 text-left">Machine</th>
                <th className="py-3 px-3 text-left">Job / Farmer</th>
                <th className="py-3 px-3 text-right">Meter (h)</th>
                <th className="py-3 px-3 text-right">Liters</th>
                <th className="py-3 px-3 text-right">Rate/L</th>
                <th className="py-3 px-3 text-right">Total Cost</th>
                <th className="py-3 px-3 text-left">Station / Note</th>
                <th className="py-3 px-4 text-left">Logged At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-earth-100">
              {(data?.diesel_logs || []).length === 0 ? (
                <tr><td colSpan={8} className="py-8 text-center text-earth-800/60">No diesel fills logged yet.</td></tr>
              ) : (data?.diesel_logs || []).map((d: any) => (
                <tr key={d.id}>
                  <td className="py-3 px-4 font-bold">{d.machine_code}</td>
                  <td className="py-3 px-3">
                    {d.booking_code ? (
                      <>
                        <div className="font-semibold text-earth-900">{d.booking_code}</div>
                        <div className="text-[11px] text-earth-800/65">{d.farmer_name}</div>
                      </>
                    ) : <span className="text-earth-800/50">—</span>}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">{d.meter_hours ?? "—"}</td>
                  <td className="py-3 px-3 text-right tabular-nums">{d.liters} L</td>
                  <td className="py-3 px-3 text-right tabular-nums">₹{d.cost_per_liter}</td>
                  <td className="py-3 px-3 text-right font-bold tabular-nums">{formatINR(d.total_cost)}</td>
                  <td className="py-3 px-3 text-earth-800/75">{d.station_note}</td>
                  <td className="py-3 px-4 text-earth-800/60">{formatDateTime(d.logged_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
