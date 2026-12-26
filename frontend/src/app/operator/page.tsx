"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Wifi,
  WifiOff,
  RefreshCw,
  Fuel,
  Camera,
  CheckCircle2,
  Play,
  MapPin,
  Smartphone,
} from "lucide-react";
import { apiFetch, formatINR, formatTime, SERVICE_META } from "@/lib/api";
import {
  clearOfflineActions,
  enqueueOfflineAction,
  listOfflineActions,
  OfflineQueueItem,
} from "@/lib/offlineQueue";

export default function OperatorPwaPage() {
  const [operators, setOperators] = useState<any[]>([]);
  const [selectedOpId, setSelectedOpId] = useState<string>("");
  const [jobs, setJobs] = useState<any[]>([]);
  const [offlineMode, setOfflineMode] = useState(false);
  const [queue, setQueue] = useState<OfflineQueueItem[]>([]);
  const [activeJob, setActiveJob] = useState<any>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Field action inputs
  const [startMeter, setStartMeter] = useState("412.5");
  const [endMeter, setEndMeter] = useState("416.0");
  const [stuckDed, setStuckDed] = useState("0");
  const [actualAcres, setActualAcres] = useState("4.0");
  const [dieselLiters, setDieselLiters] = useState("15");
  const [dieselNote, setDieselNote] = useState("Rau Highway Pump");
  const [photoData, setPhotoData] = useState<string | null>(null);
  const [farmerConfirmed, setFarmerConfirmed] = useState(true);
  const [bookStrawReaper, setBookStrawReaper] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const loadQueue = async () => {
    setQueue(await listOfflineActions());
  };

  const loadData = async (opId = selectedOpId) => {
    const fleet = await apiFetch("/api/fleet");
    setOperators(fleet.operators || []);
    const qs = opId ? `?operator_id=${opId}` : "";
    const list = await apiFetch(`/api/operator/jobs${qs}`);
    setJobs(list);
    await loadQueue();
  };

  useEffect(() => {
    loadData().catch(console.error);
  }, [selectedOpId]);

  const openJob = (j: any) => {
    setActiveJob(j);
    const baseMeter = j.job?.start_meter_hours ?? j.machine_engine_hours ?? 400;
    setStartMeter(String(baseMeter));
    setEndMeter(String((Number(baseMeter) + Number(j.estimated_hours || 3)).toFixed(1)));
    setActualAcres(String(j.estimated_acres || 3.5));
    setStuckDed("0");
    setPhotoData(null);
    setFarmerConfirmed(true);
    setBookStrawReaper(j.service_type === "harvester");
    setTimeout(() => {
      const c = canvasRef.current;
      if (c) {
        const ctx = c.getContext("2d");
        if (ctx) {
          ctx.fillStyle = "#FAFBF7";
          ctx.fillRect(0, 0, c.width, c.height);
        }
      }
    }, 50);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPhotoData(String(reader.result));
    reader.readAsDataURL(file);
  };

  const startAction = async (action: "start" | "diesel" | "complete", payload: any, summary: string) => {
    if (!activeJob?.job_id) {
      notify("Job is not linked yet.");
      return;
    }
    if (offlineMode) {
      await enqueueOfflineAction({
        action,
        job_id: activeJob.job_id,
        booking_code: activeJob.booking_code,
        summary,
        payload,
        queued_at: new Date().toISOString(),
      });
      await loadQueue();
      notify(`Saved OFFLINE in IndexedDB (${summary}). Toggle Online to sync!`);
      return;
    }

    if (action === "start") {
      await apiFetch(`/api/operator/jobs/${activeJob.job_id}/start`, { method: "POST", body: JSON.stringify(payload) });
      notify(`Job ${activeJob.booking_code} started @ meter ${payload.start_meter_hours}h`);
    } else if (action === "diesel") {
      const r = await apiFetch(`/api/operator/jobs/${activeJob.job_id}/diesel`, { method: "POST", body: JSON.stringify(payload) });
      notify(`Logged ${r.liters}L diesel (${formatINR(r.total_cost)}) against ${activeJob.machine_code}`);
    } else {
      const r = await apiFetch(`/api/operator/jobs/${activeJob.job_id}/complete`, { method: "POST", body: JSON.stringify(payload) });
      notify(
        `Job completed! Invoice ${r.invoice_number} (${formatINR(r.invoice_total)}, GST ₹0)${
          r.straw_reaper_booked ? ` + Straw Reaper ${r.straw_reaper_booked} auto-queued!` : ""
        }`
      );
      setActiveJob(null);
    }
    await loadData();
  };

  const handleSyncOffline = async () => {
    if (!queue.length) return;
    setSyncing(true);
    try {
      const res = await apiFetch("/api/operator/sync", {
        method: "POST",
        body: JSON.stringify({ items: queue }),
      });
      await clearOfflineActions();
      await loadQueue();
      setOfflineMode(false);
      await loadData();
      notify(`Synced ${res.synced_count} offline field logs to server cleanly!`);
    } catch (e: any) {
      notify(`Sync failed: ${e.message}`);
    } finally {
      setSyncing(false);
    }
  };

  const drawSig = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#14532D";
    ctx.lineTo(clientX - rect.left, clientY - rect.top);
    ctx.stroke();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-800 text-xs font-semibold mb-2">
            <Smartphone className="w-3.5 h-3.5" />
            Operator Field App
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-earth-900">
            Field Execution, Hour-Meter & Diesel Log
          </h1>
          <p className="text-sm text-earth-800/70 mt-1">
            Built for 4G dead zones: logs meter readings, stuck deductions, diesel fills, photos & farmer confirmation offline via IndexedDB.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setOfflineMode(!offlineMode)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              offlineMode
                ? "bg-amber-100 text-amber-900 border-amber-300"
                : "bg-emerald-50 text-emerald-800 border-emerald-200"
            }`}
          >
            {offlineMode ? <WifiOff className="w-4 h-4" /> : <Wifi className="w-4 h-4" />}
            {offlineMode ? "Offline Mode" : "Online"}
          </button>

          {queue.length > 0 && (
            <button
              onClick={handleSyncOffline}
              disabled={syncing || offlineMode}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-forest-800 text-white hover:bg-forest-700 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              Sync {queue.length} Queued
            </button>
          )}
        </div>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-forest-900 text-white text-sm font-medium flex items-center justify-between">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="text-xs underline text-harvest-500">OK</button>
        </div>
      )}

      {queue.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 space-y-1">
          <div className="font-bold">IndexedDB Offline Sync Queue ({queue.length} pending uploads)</div>
          {queue.map((q) => (
            <div key={q.id}>• [{q.action.toUpperCase()}] {q.booking_code} — {q.summary}</div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <label className="text-xs font-semibold text-earth-800/75">Filter Operator:</label>
        <select value={selectedOpId} onChange={(e) => setSelectedOpId(e.target.value)} className="px-3 py-2 text-sm bg-white border border-earth-200 rounded-xl">
          <option value="">All Operators</option>
          {operators.map((op) => (
            <option key={op.id} value={op.id}>{op.code} — {op.name}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Job List */}
        <div className="lg:col-span-5 space-y-3">
          {jobs.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl border border-earth-200 text-center text-sm text-earth-800/65">
              No assigned jobs yet. Assign work from <strong>Dispatch &amp; Schedule</strong> to see operator tasks here.
            </div>
          ) : (
            jobs.map((j) => {
              const meta = SERVICE_META[j.service_type] || SERVICE_META.rotavator;
              const isSelected = activeJob?.assignment_id === j.assignment_id;
              return (
                <button
                  key={j.assignment_id}
                  onClick={() => openJob(j)}
                  className={`w-full text-left bg-white p-4 rounded-2xl border transition shadow-sm ${
                    isSelected ? "border-forest-800 ring-2 ring-forest-800/15" : "border-earth-200 hover:border-forest-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-earth-900">{j.booking_code} • {j.machine_code}{j.implement_code ? ` + ${j.implement_code}` : ""}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      j.booking_status === "completed" ? "bg-emerald-100 text-emerald-800" : j.booking_status === "in_progress" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800"
                    }`}>
                      {j.booking_status.replace("_", " ")}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-forest-900 mt-1">{j.farmer_name}</div>
                  <div className="text-xs text-earth-800/70 flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3.5 h-3.5" /> {j.origin_village} → {j.village_name} ({j.travel_km} km)
                  </div>
                  <div className="flex items-center justify-between mt-2 text-[11px]">
                    <span className={`px-2 py-0.5 rounded border font-semibold ${meta.badge}`}>{meta.label}</span>
                    <span className="text-earth-800/70">{formatTime(j.start_time)} • {j.estimated_acres} ac</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Active Job Execution Card */}
        <div className="lg:col-span-7">
          {!activeJob ? (
            <div className="bg-white p-10 rounded-2xl border border-earth-200 text-center text-sm text-earth-800/60">
              Tap a job on the left to record hour-meter start/end, stuck deduction, diesel fills, field photo & farmer confirmation.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-earth-200 shadow-sm p-5 space-y-5">
              <div className="flex items-start justify-between border-b border-earth-100 pb-3">
                <div>
                  <div className="text-xs font-bold text-forest-800">{activeJob.booking_code} • {activeJob.machine_code}</div>
                  <h2 className="text-lg font-bold text-earth-900">{activeJob.farmer_name} — {activeJob.field_label}</h2>
                  <p className="text-xs text-earth-800/65">{activeJob.village_name} • {activeJob.estimated_acres} Acres • Op: {activeJob.operator_name}</p>
                </div>
                <span className="text-xs font-semibold bg-earth-100 px-2.5 py-1 rounded-lg">
                  Diesel Logged: {activeJob.job?.diesel_liters || 0}L
                </span>
              </div>

              {/* Step 1: Start Meter */}
              <div className="p-4 rounded-xl bg-earth-50 border border-earth-200 space-y-2">
                <div className="text-xs font-bold text-earth-900">Step 1: Start Hour-Meter Reading</div>
                <div className="flex flex-wrap gap-2">
                  <input type="number" step="0.1" value={startMeter} onChange={(e) => setStartMeter(e.target.value)} className="w-32 px-3 py-2 bg-white border border-earth-200 rounded-xl text-sm font-mono" />
                  <button
                    onClick={() => startAction("start", { start_meter_hours: Number(startMeter) }, `Start meter ${startMeter}h`)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-600"
                  >
                    <Play className="w-3.5 h-3.5" /> Start Job
                  </button>
                </div>
              </div>

              {/* Step 2: Diesel Log */}
              <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
                <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                  <Fuel className="w-4 h-4" /> Step 2: Log Diesel Fill (Tied to Machine & Job)
                </div>
                <div className="flex flex-wrap gap-2">
                  <input type="number" step="0.5" placeholder="Liters" value={dieselLiters} onChange={(e) => setDieselLiters(e.target.value)} className="w-24 px-3 py-2 bg-white border border-amber-200 rounded-xl text-sm font-mono" />
                  <input placeholder="Pump / Note" value={dieselNote} onChange={(e) => setDieselNote(e.target.value)} className="flex-1 min-w-[160px] px-3 py-2 bg-white border border-amber-200 rounded-xl text-sm" />
                  <button
                    onClick={() =>
                      startAction(
                        "diesel",
                        { liters: Number(dieselLiters), cost_per_liter: 94.5, meter_hours: Number(startMeter), station_note: dieselNote },
                        `Diesel ${dieselLiters}L`
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-harvest-600 text-white text-xs font-bold hover:bg-harvest-700"
                  >
                    + Log Diesel ({formatINR(Number(dieselLiters || 0) * 94.5)})
                  </button>
                </div>
              </div>

              {/* Step 3: Finish, Stuck Deduction, Photo & Farmer Signature */}
              <div className="p-4 rounded-xl bg-forest-50/70 border border-emerald-200 space-y-3">
                <div className="text-xs font-bold text-forest-900">Step 3: Finish Job, Stuck Deduction & Farmer Confirmation</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold mb-1">End Hour-Meter</label>
                    <input type="number" step="0.1" value={endMeter} onChange={(e) => setEndMeter(e.target.value)} className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-xl font-mono text-sm" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1 text-red-700">Stuck Deduction (hrs)</label>
                    <input type="number" step="0.1" min="0" value={stuckDed} onChange={(e) => setStuckDed(e.target.value)} className="w-full px-3 py-2 bg-white border border-red-200 rounded-xl font-mono text-sm" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Actual Area (Acres)</label>
                    <input type="number" step="0.1" value={actualAcres} onChange={(e) => setActualAcres(e.target.value)} className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-xl font-mono text-sm" />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-emerald-200 rounded-xl cursor-pointer font-semibold text-forest-900">
                    <Camera className="w-4 h-4" />
                    {photoData ? "Change Field Photo ✓" : "Attach Finished Field Photo"}
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoUpload} />
                  </label>
                  <span className="text-forest-900 font-semibold tabular-nums">
                    Raw: {Math.max(0, Number(endMeter) - Number(startMeter)).toFixed(1)}h • Stuck: −{Number(stuckDed || 0).toFixed(1)}h • Billable: {Math.max(0.2, Number(endMeter) - Number(startMeter) - Number(stuckDed || 0)).toFixed(1)}h
                  </span>
                </div>

                {photoData && (
                  <img
                    src={photoData}
                    alt="Finished field proof"
                    className="h-28 w-auto rounded-xl border border-emerald-200 object-cover shadow-sm"
                  />
                )}

                {/* Live Transparent Bill Calculation */}
                {(() => {
                  const isHourly = activeJob.service_type === "rotavator";
                  const rawH = Math.max(0, Number(endMeter) - Number(startMeter));
                  const billH = Math.max(0.2, rawH - Math.max(0, Number(stuckDed || 0)));
                  const qty = isHourly ? billH : Number(actualAcres || 0);
                  const rate = Number(activeJob.quoted_rate || 0);
                  const gross = qty * rate;
                  const discPct = Number(activeJob.group_discount_pct || 0);
                  const discAmt = gross * (discPct / 100);
                  const finalTotal = gross - discAmt;
                  return (
                    <div className="p-3 rounded-xl bg-white border border-emerald-200 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div>
                        <div className="text-earth-800/60">Meter Run</div>
                        <div className="font-bold tabular-nums">{startMeter} → {endMeter}h</div>
                      </div>
                      <div>
                        <div className="text-red-700">Stuck Excluded</div>
                        <div className="font-bold tabular-nums text-red-700">−{Number(stuckDed || 0).toFixed(1)}h (₹0)</div>
                      </div>
                      <div>
                        <div className="text-earth-800/60">Billed Qty × Rate</div>
                        <div className="font-bold tabular-nums">{qty.toFixed(isHourly ? 1 : 2)} {isHourly ? "hr" : "ac"} × {formatINR(rate)}</div>
                      </div>
                      <div>
                        <div className="text-emerald-700">Final Bill (0% GST)</div>
                        <div className="font-bold text-sm tabular-nums text-forest-900">
                          {formatINR(finalTotal)}{discPct > 0 ? ` (−${discPct}%)` : ""}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-semibold text-earth-800/75">Farmer On-Screen Signature</span>
                    <button
                      type="button"
                      onClick={() => {
                        const c = canvasRef.current;
                        const ctx = c?.getContext("2d");
                        if (c && ctx) {
                          ctx.fillStyle = "#FAFBF7";
                          ctx.fillRect(0, 0, c.width, c.height);
                        }
                      }}
                      className="text-[11px] font-semibold text-red-700 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                  <canvas
                    ref={canvasRef}
                    width={460}
                    height={100}
                    onMouseDown={(e) => {
                      drawingRef.current = true;
                      const c = canvasRef.current;
                      if (c) {
                        const rect = c.getBoundingClientRect();
                        const ctx = c.getContext("2d");
                        ctx?.beginPath();
                        ctx?.moveTo(e.clientX - rect.left, e.clientY - rect.top);
                      }
                    }}
                    onMouseMove={drawSig}
                    onMouseUp={() => (drawingRef.current = false)}
                    onMouseLeave={() => (drawingRef.current = false)}
                    onTouchStart={() => (drawingRef.current = true)}
                    onTouchMove={drawSig}
                    onTouchEnd={() => (drawingRef.current = false)}
                    className="w-full h-24 rounded-xl border border-dashed border-forest-700/40 bg-[#FAFBF7] cursor-crosshair"
                  />
                </div>

                <div className="space-y-2 text-xs">
                  <label className="flex items-center gap-2 font-semibold text-forest-900">
                    <input type="checkbox" checked={farmerConfirmed} onChange={(e) => setFarmerConfirmed(e.target.checked)} />
                    Farmer confirms recorded meter reading, stuck deduction & actual acres (0% GST bill follows)
                  </label>
                  {activeJob.service_type === "harvester" && (
                    <label className="flex items-center gap-2 font-semibold text-amber-900">
                      <input type="checkbox" checked={bookStrawReaper} onChange={(e) => setBookStrawReaper(e.target.checked)} />
                      Auto-queue Straw Reaper follow-up booking (prevents stubble burning / protects Kisan Samman Nidhi & MSP!)
                    </label>
                  )}
                </div>

                <button
                  onClick={() => {
                    if (Number(endMeter) < Number(startMeter)) {
                      notify("End hour-meter reading cannot be less than Start meter reading.");
                      return;
                    }
                    startAction(
                      "complete",
                      {
                        end_meter_hours: Number(endMeter),
                        stuck_deduction_hours: Number(stuckDed),
                        actual_acres: Number(actualAcres),
                        farmer_confirmed: farmerConfirmed,
                        farmer_signature_data: canvasRef.current?.toDataURL() || null,
                        photo_data: photoData,
                        schedule_straw_reaper: bookStrawReaper,
                      },
                      `Complete ${actualAcres}ac @ ${endMeter}h`
                    );
                  }}
                  className="w-full py-3 rounded-xl bg-forest-800 text-white font-bold text-sm hover:bg-forest-700 flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Confirm Job & Auto-Generate 0% GST Invoice
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
