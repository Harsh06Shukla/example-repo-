"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Sprout, Plus, CheckCircle2, MessageSquare, IndianRupee, CalendarClock, Ruler } from "lucide-react";
import { apiFetch, formatDateTime, formatINR, SERVICE_META } from "@/lib/api";
import { authHeaders, getUser } from "@/lib/auth";

export default function CustomerPortalPage() {
  const [user, setUser] = useState<any>(null);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Add field state
  const [afLabel, setAfLabel] = useState("");
  const [afVal, setAfVal] = useState("12");
  const [afUnit, setAfUnit] = useState("bigha");

  // Book machine state
  const [fieldId, setFieldId] = useState("");
  const [serviceType, setServiceType] = useState("rotavator");
  const [crop, setCrop] = useState("Soybean");
  const [reqStart, setReqStart] = useState("");

  const load = async () => {
    const u = getUser();
    setUser(u);
    if (!u || u.role !== "customer") {
      setLoading(false);
      return;
    }
    try {
      const res = await apiFetch("/api/customer/overview", { headers: authHeaders() });
      setData(res);
      if (!fieldId && res.fields?.[0]) setFieldId(String(res.fields[0].id));
      setErr(null);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (!loading && (!user || user.role !== "customer")) {
    return (
      <div className="max-w-lg mx-auto mt-12 bg-white p-8 rounded-2xl border border-earth-200 text-center space-y-4 shadow-sm">
        <Sprout className="w-10 h-10 text-teal-700 mx-auto" />
        <h1 className="text-xl font-bold text-earth-900">Customer Sign In Required</h1>
        <p className="text-xs text-earth-800/70">
          Please sign in with your Customer (Farmer) account to manage your saved fields, bookings, and 0% GST bills.
        </p>
        <Link href="/auth/customer" className="inline-block px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-bold hover:bg-teal-800">
          Go to Customer Sign In / Sign Up
        </Link>
      </div>
    );
  }

  const handleAddField = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch("/api/customer/fields", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ label: afLabel, area_value: Number(afVal), unit: afUnit }),
    });
    setAfLabel("");
    setToast(`Field saved permanently as ${res.area_acres} Acres!`);
    await load();
    setFieldId(String(res.id));
  };

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fieldId) {
      alert("Please save/select a field first.");
      return;
    }
    const res = await apiFetch("/api/customer/bookings", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        field_id: Number(fieldId),
        service_type: serviceType,
        crop,
        requested_start: reqStart || undefined,
      }),
    });
    setToast(`Booking ${res.created?.[0]?.booking_code} confirmed! Check your Hindi message below.`);
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-100 text-teal-900 text-xs font-semibold mb-2">
          <Sprout className="w-3.5 h-3.5" />
          Customer (Farmer) Portal
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-earth-900">
          Welcome, {data?.farmer?.name || user?.name}
        </h1>
        <p className="text-sm text-earth-800/70 mt-1">
          {data?.farmer?.village_name || "Indore District"} • {data?.farmer?.phone}
          {data?.farmer?.group_discount_pct > 0 ? ` • ${data.farmer.group_discount_pct}% Group Rate Active` : ""}
        </p>
      </div>

      {err && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{err}</div>}
      {toast && (
        <div className="p-3.5 rounded-xl bg-teal-800 text-white text-sm font-medium flex items-center justify-between">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="text-xs underline">OK</button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-xl border border-earth-200">
          <div className="text-xs text-earth-800/65 flex items-center gap-1"><Ruler className="w-3.5 h-3.5" /> Saved Fields</div>
          <div className="text-2xl font-bold tabular-nums mt-1">{data?.fields?.length ?? 0}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-earth-200">
          <div className="text-xs text-earth-800/65 flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" /> My Bookings</div>
          <div className="text-2xl font-bold tabular-nums mt-1">{data?.bookings?.length ?? 0}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-amber-200 bg-amber-50/40">
          <div className="text-xs text-amber-800 font-semibold flex items-center gap-1"><IndianRupee className="w-3.5 h-3.5" /> Balance Due (0% GST)</div>
          <div className="text-2xl font-bold tabular-nums text-amber-800 mt-1">{formatINR(data?.total_due ?? 0)}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Saved Fields */}
        <div className="bg-white p-5 rounded-2xl border border-earth-200 shadow-sm space-y-4">
          <h2 className="font-semibold text-earth-900">My Saved Fields (Stored Once in Acres)</h2>
          <div className="space-y-2">
            {(data?.fields || []).length === 0 ? (
              <div className="text-xs text-earth-800/60 p-3 rounded-xl bg-earth-50">No saved fields yet — add your field once below.</div>
            ) : (data.fields || []).map((fl: any) => (
              <div key={fl.id} className="p-3 rounded-xl bg-earth-50 border border-earth-200 flex items-center justify-between text-xs">
                <span className="font-semibold text-earth-900">{fl.label}</span>
                <span className="font-bold text-teal-800 tabular-nums">
                  {fl.area_acres} Acres <span className="text-earth-800/55 font-normal">({fl.original_value} {fl.original_unit})</span>
                </span>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddField} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs pt-2 border-t border-earth-100">
            <input required value={afLabel} onChange={(e) => setAfLabel(e.target.value)} placeholder="Field name" className="sm:col-span-2 px-3 py-2 border border-earth-200 rounded-xl" />
            <input required type="number" step="0.1" value={afVal} onChange={(e) => setAfVal(e.target.value)} placeholder="Size" className="px-3 py-2 border border-earth-200 rounded-xl" />
            <select value={afUnit} onChange={(e) => setAfUnit(e.target.value)} className="px-2 py-2 border border-earth-200 rounded-xl">
              <option value="bigha">MP Bigha</option>
              <option value="acre">Acres</option>
              <option value="hectare">Hectares</option>
            </select>
            <button type="submit" className="sm:col-span-4 py-2 rounded-xl bg-teal-700 text-white font-bold inline-flex items-center justify-center gap-1 hover:bg-teal-800">
              <Plus className="w-3.5 h-3.5" /> Save Field
            </button>
          </form>
        </div>

        {/* Book a Machine */}
        <form onSubmit={handleBook} className="bg-white p-5 rounded-2xl border border-earth-200 shadow-sm space-y-3.5 text-sm">
          <h2 className="font-semibold text-earth-900">Book Equipment (0% GST)</h2>
          <select value={fieldId} onChange={(e) => setFieldId(e.target.value)} className="w-full px-3 py-2 border border-earth-200 rounded-xl">
            <option value="">Select saved field</option>
            {(data?.fields || []).map((fl: any) => (
              <option key={fl.id} value={fl.id}>{fl.label} — {fl.area_acres} Acres</option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <select value={serviceType} onChange={(e) => setServiceType(e.target.value)} className="px-3 py-2 border border-earth-200 rounded-xl">
              {Object.entries(SERVICE_META).map(([k, m]) => (
                <option key={k} value={k}>{m.label} ({m.rateLabel})</option>
              ))}
            </select>
            <select value={crop} onChange={(e) => setCrop(e.target.value)} className="px-3 py-2 border border-earth-200 rounded-xl">
              <option value="Soybean">Soybean</option>
              <option value="Wheat">Wheat</option>
            </select>
          </div>
          <input type="datetime-local" value={reqStart} onChange={(e) => setReqStart(e.target.value)} className="w-full px-3 py-2 border border-earth-200 rounded-xl" />
          <button disabled={!fieldId} type="submit" className="w-full py-2.5 rounded-xl bg-teal-700 text-white font-bold text-sm hover:bg-teal-800 disabled:opacity-50">
            Request Booking
          </button>
        </form>
      </div>

      {/* Bookings & Invoices */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-earth-100 font-semibold text-sm">My Bookings</div>
          <div className="divide-y divide-earth-100">
            {(data?.bookings || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-earth-800/60">No bookings yet.</div>
            ) : (data.bookings || []).map((b: any) => (
              <div key={b.id} className="p-3.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-earth-900">{b.booking_code} — {SERVICE_META[b.service_type]?.label || b.service_type}</div>
                  <div className="text-[11px] text-earth-800/65">{b.field_label} ({b.estimated_acres} ac) • {formatDateTime(b.requested_start)}</div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold uppercase text-[10px]">{b.status}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-earth-100 font-semibold text-sm">My Bills (0% GST)</div>
          <div className="divide-y divide-earth-100">
            {(data?.invoices || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-earth-800/60">No bills issued yet.</div>
            ) : (data.invoices || []).map((inv: any) => (
              <div key={inv.id} className="p-3.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-earth-900">{inv.invoice_number} — {formatINR(inv.total_amount)}</div>
                  <div className="text-[11px] text-earth-800/65">{inv.service_description}</div>
                </div>
                <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${inv.due_amount > 0 ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-800"}`}>
                  {inv.due_amount > 0 ? `Due ${formatINR(inv.due_amount)}` : <><CheckCircle2 className="w-3 h-3 inline mr-0.5" />Paid</>}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Hindi Confirmations */}
      <div className="bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-earth-100 font-semibold text-sm flex items-center gap-1.5">
          <MessageSquare className="w-4 h-4 text-teal-700" /> My Hindi Confirmations &amp; Updates
        </div>
        <div className="divide-y divide-earth-100">
          {(data?.notifications || []).length === 0 ? (
            <div className="p-6 text-center text-xs text-earth-800/60">No messages yet.</div>
          ) : (data.notifications || []).map((n: any) => (
            <div key={n.id} className="p-3.5 text-xs space-y-1">
              <div className="text-[10px] text-earth-800/55">{formatDateTime(n.created_at)}</div>
              <pre className="whitespace-pre-wrap font-sans text-forest-900 leading-relaxed">{n.message_hindi}</pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
