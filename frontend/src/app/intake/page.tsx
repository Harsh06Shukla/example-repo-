"use client";

import React, { useEffect, useState } from "react";
import {
  PhoneIncoming,
  Mic,
  PhoneMissed,
  Users,
  CheckCircle2,
  MessageSquare,
  Plus,
  Search,
  Ruler,
  Phone,
  Send,
} from "lucide-react";
import {
  apiFetch,
  CHANNEL_META,
  formatDateTime,
  formatINR,
  isValidIndianPhone,
  normalizeIndianPhone,
  sanitizePhoneInput,
  SERVICE_META,
  toWaUrl,
} from "@/lib/api";

export default function IntakePage() {
  const [villages, setVillages] = useState<any[]>([]);
  const [farmers, setFarmers] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [selectedFarmer, setSelectedFarmer] = useState<any>(null);
  const [selectedFieldId, setSelectedFieldId] = useState<string>("");
  const [channel, setChannel] = useState("whatsapp_voice");
  const [serviceType, setServiceType] = useState("seed_drill");
  const [crop, setCrop] = useState("Soybean");
  const [urgencyTier, setUrgencyTier] = useState(1);
  const [bulkCount, setBulkCount] = useState(20);
  const [requestedStart, setRequestedStart] = useState(() => {
    const d = new Date(Date.now() + 2 * 3600 * 1000);
    d.setMinutes(0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  });
  const [transcript, setTranscript] = useState(
    "भैया, पानी गिर गया है, मेरे 12 बीघा वाले खेत में सोयाबीन की बुवाई के लिए सीड ड्रिल भेज देना।"
  );
  const [hindiPreview, setHindiPreview] = useState<string | null>(null);
  const [lastPhone, setLastPhone] = useState<string>("");
  const [lastBatchInfo, setLastBatchInfo] = useState<{ count: number; total: number } | null>(null);
  const [saving, setSaving] = useState(false);

  // Add field inline for returning farmer
  const [showAddField, setShowAddField] = useState(false);
  const [afLabel, setAfLabel] = useState("");
  const [afVal, setAfVal] = useState("12");
  const [afUnit, setAfUnit] = useState("bigha");

  // Add new farmer modal/drawer state
  const [showNewFarmer, setShowNewFarmer] = useState(false);
  const [nfName, setNfName] = useState("");
  const [nfPhone, setNfPhone] = useState("");
  const [nfVillageId, setNfVillageId] = useState("");
  const [nfGroup, setNfGroup] = useState("");
  const [nfDisc, setNfDisc] = useState(0);
  const [nfFieldLabel, setNfFieldLabel] = useState("Main Road Plot");
  const [nfAreaVal, setNfAreaVal] = useState("12");
  const [nfUnit, setNfUnit] = useState("bigha");

  const load = async () => {
    const [v, f, n] = await Promise.all([
      apiFetch("/api/villages"),
      apiFetch(`/api/farmers${search ? `?q=${encodeURIComponent(search)}` : ""}`),
      apiFetch("/api/notifications?limit=25"),
    ]);
    setVillages(v);
    setFarmers(f);
    setNotifications(n);
    if (!nfVillageId && v.length) setNfVillageId(String(v[0].id));
  };

  useEffect(() => {
    load().catch(console.error);
  }, [search]);

  const handleSelectFarmer = (f: any) => {
    setSelectedFarmer(f);
    setSelectedFieldId(f.fields?.[0] ? String(f.fields[0].id) : "");
    setHindiPreview(null);
    setLastBatchInfo(null);
    setShowAddField(false);
  };

  const handleAddField = async () => {
    if (!selectedFarmer || !afLabel.trim() || Number(afVal) <= 0) return;
    setSaving(true);
    try {
      const created = await apiFetch(`/api/farmers/${selectedFarmer.id}/fields`, {
        method: "POST",
        body: JSON.stringify({
          label: afLabel.trim(),
          area_value: Number(afVal),
          unit: afUnit,
        }),
      });
      setAfLabel("");
      setShowAddField(false);
      await load();
      const updated = (await apiFetch(`/api/farmers?q=${encodeURIComponent(selectedFarmer.phone)}`))?.[0];
      if (updated) {
        setSelectedFarmer(updated);
        setSelectedFieldId(String(created.id));
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };


  const openWhatsApp = (phone: string, text: string) => {
    try {
      window.open(toWaUrl(phone, text), "_blank", "noopener,noreferrer");
    } catch (err: any) {
      alert(err.message);
    }
  };

  const toSmsUrl = (phone: string, text: string) => {
    const local = normalizeIndianPhone(phone);
    const target = local.length === 10 ? `+91${local}` : local;
    return target ? `sms:${target}?body=${encodeURIComponent(text)}` : "#";
  };

  const handleCreateFarmer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedPhone = normalizeIndianPhone(nfPhone);
    if (!isValidIndianPhone(cleanedPhone)) {
      alert("Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.");
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch("/api/farmers", {
        method: "POST",
        body: JSON.stringify({
          name: nfName,
          phone: cleanedPhone,
          village_id: Number(nfVillageId),
          group_name: nfGroup || null,
          group_discount_pct: Number(nfDisc || 0),
          initial_field: {
            label: nfFieldLabel,
            area_value: Number(nfAreaVal),
            unit: nfUnit,
          },
        }),
      });
      setShowNewFarmer(false);
      setNfName("");
      setNfPhone("");
      await load();
      const created = (await apiFetch(`/api/farmers?q=${encodeURIComponent(res.phone)}`))?.[0];
      if (created) handleSelectFarmer(created);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFarmer || !selectedFieldId) {
      alert("Select a farmer and saved field first.");
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch("/api/bookings", {
        method: "POST",
        body: JSON.stringify({
          farmer_id: selectedFarmer.id,
          field_id: Number(selectedFieldId),
          service_type: serviceType,
          crop,
          source_channel: channel,
          voice_note_transcript: channel === "whatsapp_voice" || channel === "missed_call" ? transcript : null,
          urgency_tier: Number(urgencyTier),
          requested_start: requestedStart,
          bulk_count: channel === "sarpanch_bulk" ? Number(bulkCount) : 1,
        }),
      });
      setHindiPreview(res.hindi_confirmation);
      setLastPhone(selectedFarmer.phone);
      const count = (res.created || []).length;
      const total = (res.created || []).reduce((acc: number, c: any) => acc + Number(c.estimated_total || 0), 0);
      setLastBatchInfo({ count, total });
      await load();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const activeField = selectedFarmer?.fields?.find((fl: any) => String(fl.id) === selectedFieldId);
  const villageObj = villages.find((v) => String(v.id) === String(nfVillageId));
  const convertedAcresPreview =
    nfUnit === "acre"
      ? Number(nfAreaVal || 0)
      : nfUnit === "hectare"
        ? Number(nfAreaVal || 0) * 2.471
        : nfUnit === "kachha_bigha"
          ? Number(nfAreaVal || 0) * 0.333
          : Number(nfAreaVal || 0) * (villageObj?.bigha_to_acre || 0.625);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold mb-2">
            <PhoneIncoming className="w-3.5 h-3.5" />
            Booking Desk
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-earth-900">
            Calls, Voice Notes & Hindi Confirmations
          </h1>
          <p className="text-sm text-earth-800/70 mt-1">
            No missed call lost • Bigha converted once to canonical Acres • Returning farmers never repeat their field info
          </p>
        </div>

        <button
          onClick={() => setShowNewFarmer(!showNewFarmer)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-forest-800 text-white rounded-xl hover:bg-forest-700 transition shadow-sm"
        >
          <Plus className="w-4 h-4" />
          New Farmer + Save Field
        </button>
      </div>

      {showNewFarmer && (
        <form onSubmit={handleCreateFarmer} className="bg-white p-5 rounded-2xl border-2 border-forest-700/25 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-earth-900 flex items-center gap-2">
              <Ruler className="w-4 h-4 text-forest-700" />
              Register Farmer & Standardize Field Size (Saved Once in Acres)
            </h2>
            <button type="button" onClick={() => setShowNewFarmer(false)} className="text-xs text-earth-800/60 underline">Cancel</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
            <input required placeholder="Farmer Name" value={nfName} onChange={(e) => setNfName(e.target.value)} className="px-3 py-2 border border-earth-200 rounded-xl" />
            <input
              required
              type="tel"
              inputMode="numeric"
              maxLength={10}
              pattern="[6-9][0-9]{9}"
              title="Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9"
              placeholder="Phone (10 digits)"
              value={nfPhone}
              onChange={(e) => setNfPhone(sanitizePhoneInput(e.target.value))}
              className="px-3 py-2 border border-earth-200 rounded-xl"
            />
            <select value={nfVillageId} onChange={(e) => setNfVillageId(e.target.value)} className="px-3 py-2 border border-earth-200 rounded-xl">
              {villages.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.tehsil})</option>)}
            </select>
            <input placeholder="Farmer Group / FPO (optional)" value={nfGroup} onChange={(e) => setNfGroup(e.target.value)} className="px-3 py-2 border border-earth-200 rounded-xl" />
            <input placeholder="Group Discount % (e.g. 10)" type="number" min="0" max="25" value={nfDisc} onChange={(e) => setNfDisc(Number(e.target.value))} className="px-3 py-2 border border-earth-200 rounded-xl" />
            <input required placeholder="Field Label" value={nfFieldLabel} onChange={(e) => setNfFieldLabel(e.target.value)} className="px-3 py-2 border border-earth-200 rounded-xl" />
            <div className="flex gap-2">
              <input required type="number" step="0.1" placeholder="Size" value={nfAreaVal} onChange={(e) => setNfAreaVal(e.target.value)} className="w-24 px-3 py-2 border border-earth-200 rounded-xl" />
              <select value={nfUnit} onChange={(e) => setNfUnit(e.target.value)} className="flex-1 px-2 py-2 border border-earth-200 rounded-xl">
                <option value="bigha">MP Bigha (0.625 ac)</option>
                <option value="pakka_bigha">Pakka Bigha</option>
                <option value="kachha_bigha">Kachha Bigha</option>
                <option value="acre">Acres</option>
                <option value="hectare">Hectares</option>
              </select>
            </div>
            <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold flex items-center justify-between text-xs">
              <span>Saved as:</span>
              <span className="text-sm font-bold tabular-nums">{convertedAcresPreview.toFixed(2)} Acres</span>
            </div>
          </div>
          <button disabled={saving} type="submit" className="px-5 py-2.5 bg-forest-800 text-white rounded-xl text-xs font-bold hover:bg-forest-700">
            Save Farmer & Field Permanently
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Returning Farmer Search */}
        <div className="xl:col-span-4 bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden flex flex-col max-h-[640px]">
          <div className="p-4 border-b border-earth-100 space-y-2.5">
            <h2 className="font-semibold text-sm text-earth-900">1. Identify Returning Farmer</h2>
            <div className="relative">
              <Search className="w-4 h-4 text-earth-800/40 absolute left-3 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or mobile..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-earth-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-forest-700/20"
              />
            </div>
          </div>
          <div className="overflow-y-auto divide-y divide-earth-100 flex-1">
            {farmers.length === 0 ? (
              <div className="p-6 text-center text-xs text-earth-800/60 space-y-2">
                <p>No farmers registered yet.</p>
                <button
                  type="button"
                  onClick={() => setShowNewFarmer(true)}
                  className="px-3 py-1.5 rounded-lg bg-forest-800 text-white font-semibold"
                >
                  + Register First Farmer
                </button>
              </div>
            ) : farmers.map((f) => {
              const active = selectedFarmer?.id === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => handleSelectFarmer(f)}
                  className={`w-full text-left p-3.5 transition ${active ? "bg-forest-50 border-l-4 border-forest-800" : "hover:bg-earth-50"}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-earth-900">{f.name}</span>
                    {f.group_discount_pct > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                        {f.group_discount_pct}% Group Rate
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-earth-800/65 mt-0.5">
                    {f.village_name} • {f.phone}
                  </div>
                  {f.fields?.[0] && (
                    <div className="text-[11px] text-emerald-700 font-medium mt-1">
                      Saved: {f.fields[0].label} — {f.fields[0].area_acres} ac ({f.fields[0].original_value} {f.fields[0].original_unit})
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Center: Booking Form */}
        <form onSubmit={handleCreateBooking} className="xl:col-span-5 bg-white rounded-2xl border border-earth-200 shadow-sm p-5 space-y-4">
          <h2 className="font-semibold text-earth-900">2. New Booking Request</h2>

          {/* Channel Picker */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { id: "phone", label: "Phone Call", icon: PhoneIncoming },
              { id: "missed_call", label: "Missed Call", icon: PhoneMissed },
              { id: "whatsapp_voice", label: "WA Voice Note", icon: Mic },
              { id: "sarpanch_bulk", label: "Bulk Group", icon: Users },
            ].map((c) => {
              const Icon = c.icon;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setChannel(c.id)}
                  className={`p-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1 transition ${channel === c.id
                    ? "bg-forest-800 text-white border-forest-800"
                    : "bg-earth-50 text-earth-800 border-earth-200 hover:bg-earth-100"
                    }`}
                >
                  <Icon className="w-4 h-4" />
                  {c.label}
                </button>
              );
            })}
          </div>

          {selectedFarmer ? (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs flex items-center justify-between">
              <div>
                <div className="font-bold text-forest-900">{selectedFarmer.name}</div>
                <div className="text-emerald-800">
                  {selectedFarmer.village_name} {selectedFarmer.group_name ? `• ${selectedFarmer.group_name}` : ""}
                </div>
              </div>
              {selectedFarmer.group_discount_pct > 0 && (
                <span className="px-2 py-1 rounded-lg bg-harvest-500 text-forest-900 font-bold">
                  −{selectedFarmer.group_discount_pct}% Agreed
                </span>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              ← Pick a returning farmer from the directory (or register a new one).
            </div>
          )}

          {selectedFarmer && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-earth-800/80">Saved Field (Canonical Acres)</label>
                <button
                  type="button"
                  onClick={() => setShowAddField(!showAddField)}
                  className="text-[11px] font-semibold text-forest-800 hover:underline"
                >
                  {showAddField ? "Cancel" : "+ Add Field"}
                </button>
              </div>
              <select
                value={selectedFieldId}
                onChange={(e) => setSelectedFieldId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-earth-200 rounded-xl"
              >
                {(selectedFarmer.fields || []).map((fl: any) => (
                  <option key={fl.id} value={fl.id}>
                    {fl.label} — {fl.area_acres} Acres (was {fl.original_value} {fl.original_unit})
                  </option>
                ))}
              </select>
              {showAddField && (
                <div className="p-3 rounded-xl bg-earth-50 border border-earth-200 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                  <input placeholder="Field name" value={afLabel} onChange={(e) => setAfLabel(e.target.value)} className="sm:col-span-2 px-2.5 py-1.5 bg-white border border-earth-200 rounded-lg" />
                  <input type="number" step="0.1" placeholder="Size" value={afVal} onChange={(e) => setAfVal(e.target.value)} className="px-2.5 py-1.5 bg-white border border-earth-200 rounded-lg" />
                  <div className="flex gap-1">
                    <select value={afUnit} onChange={(e) => setAfUnit(e.target.value)} className="flex-1 px-1.5 py-1.5 bg-white border border-earth-200 rounded-lg">
                      <option value="bigha">Bigha</option>
                      <option value="acre">Acre</option>
                      <option value="hectare">Ha</option>
                    </select>
                    <button type="button" onClick={handleAddField} className="px-2.5 py-1.5 bg-forest-800 text-white rounded-lg font-bold">
                      Save
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-earth-800/80 mb-1">Equipment Service</label>
              <select value={serviceType} onChange={(e) => setServiceType(e.target.value)} className="w-full px-3 py-2 text-sm border border-earth-200 rounded-xl">
                {Object.entries(SERVICE_META).map(([k, m]) => (
                  <option key={k} value={k}>{m.label} ({m.rateLabel})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-earth-800/80 mb-1">Crop</label>
              <select value={crop} onChange={(e) => setCrop(e.target.value)} className="w-full px-3 py-2 text-sm border border-earth-200 rounded-xl">
                <option value="Soybean">Soybean (Monsoon)</option>
                <option value="Wheat">Wheat (Winter)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-earth-800/80 mb-1">Needed Date &amp; Time</label>
              <input
                type="datetime-local"
                value={requestedStart}
                onChange={(e) => setRequestedStart(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-earth-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-earth-800/80 mb-1">Booking Priority</label>
              <select value={urgencyTier} onChange={(e) => setUrgencyTier(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-earth-200 rounded-xl">
                <option value={1}>Priority — Weather-Critical Window</option>
                <option value={2}>Standard</option>
                <option value={3}>Flexible</option>
              </select>
            </div>
          </div>
          {channel === "sarpanch_bulk" && (
            <div>
              <label className="block text-xs font-semibold text-earth-800/80 mb-1">Group Booking Size (1–20 Families)</label>
              <input type="number" min="1" max="20" value={bulkCount} onChange={(e) => setBulkCount(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-earth-200 rounded-xl" />
            </div>
          )}

          {(channel === "whatsapp_voice" || channel === "missed_call") && (
            <div>
              <label className="block text-xs font-semibold text-earth-800/80 mb-1">
                {channel === "whatsapp_voice" ? "Hindi Voice Note Transcript" : "Callback Note"}
              </label>
              <textarea rows={2} value={transcript} onChange={(e) => setTranscript(e.target.value)} className="w-full px-3 py-2 text-sm border border-earth-200 rounded-xl" />
            </div>
          )}

          {activeField && (
            <div className="text-xs text-earth-800/75 bg-earth-50 p-3 rounded-xl border border-earth-200 flex items-center justify-between">
              <span>Estimated Bill (0% GST Exempt):</span>
              <span className="font-bold text-sm text-forest-900 tabular-nums">
                {formatINR(
                  activeField.area_acres *
                  (serviceType === "rotavator" ? 720 : serviceType === "seed_drill" ? 900 : serviceType === "harvester" ? 2000 : 600) *
                  (1 - (selectedFarmer?.group_discount_pct || 0) / 100)
                )}
              </span>
            </div>
          )}

          <button
            disabled={saving || !selectedFarmer}
            type="submit"
            className="w-full py-3 rounded-xl bg-forest-800 text-white font-bold text-sm hover:bg-forest-700 transition shadow disabled:opacity-50"
          >
            {saving ? "Queueing & Sending Hindi SMS..." : "Create Booking & Send Hindi Confirmation"}
          </button>

          {hindiPreview && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-emerald-900">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  {lastBatchInfo && lastBatchInfo.count > 1
                    ? `${lastBatchInfo.count} Bookings Created (${formatINR(lastBatchInfo.total)} est.) — Hindi Confirmation Ready`
                    : "Hindi Confirmation Ready"}
                </span>
              </div>
              <pre className="text-xs whitespace-pre-wrap text-forest-900 font-sans leading-relaxed">{hindiPreview}</pre>
              {lastPhone && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openWhatsApp(lastPhone, hindiPreview)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                  >
                    <Send className="w-3.5 h-3.5" /> Send via WhatsApp
                  </button>
                  <a
                    href={toSmsUrl(lastPhone, hindiPreview)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-900 text-xs font-semibold hover:bg-emerald-100"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Send SMS
                  </a>
                  <a
                    href={`tel:+91${lastPhone.replace(/\D/g, "").slice(-10)}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-earth-200 text-earth-900 text-xs font-semibold hover:bg-earth-100"
                  >
                    <Phone className="w-3.5 h-3.5" /> Call Farmer
                  </a>
                </div>
              )}
            </div>
          )}
        </form>

        {/* Right: Notification History */}
        <div className="xl:col-span-3 bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden flex flex-col max-h-[640px]">
          <div className="p-4 border-b border-earth-100">
            <h2 className="font-semibold text-sm text-earth-900 flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-emerald-700" />
              Hindi Message Log
            </h2>
          </div>
          <div className="overflow-y-auto divide-y divide-earth-100 flex-1">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-earth-800/60">No messages logged yet.</div>
            ) : notifications.map((n) => (
              <div key={n.id} className="p-3 space-y-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className={`px-1.5 py-0.5 rounded font-semibold ${n.channel === "mechanic_alert" ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"}`}>
                    {n.channel === "mechanic_alert" ? "Mechanic" : "Hindi WA/SMS"}
                  </span>
                  <span className="text-earth-800/55">{formatDateTime(n.created_at)}</span>
                </div>
                <div className="text-[11px] font-semibold text-earth-900">{n.recipient}</div>
                <p className="text-[11px] text-earth-800/80 whitespace-pre-wrap leading-relaxed">{n.message_hindi}</p>
                {n.channel !== "mechanic_alert" && (
                  <div className="flex gap-2 pt-0.5 text-[10px] font-semibold">
                    <button type="button" onClick={() => openWhatsApp(n.recipient, n.message_hindi)} className="text-emerald-700 hover:underline">WhatsApp</button>
                    <a href={toSmsUrl(n.recipient, n.message_hindi)} className="text-indigo-700 hover:underline">SMS</a>
                    <a href={`tel:+91${String(n.recipient).replace(/\D/g, "").slice(-10)}`} className="text-earth-800 hover:underline">Call</a>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
