# Dharti Agri Rentals — Agri Equipment Rental Management System

Unified full-stack platform for **Dharti Agri Rentals** (Indore, MP — 40 villages, 1,200 farmers, 17 heavy machines, 10 operators, and small tools store) powered by a **Two-Phase Scheduling Algorithm**:

1. **Phase 1 — Fair Priority Queue (Custom Binary Min-Heap)**
   - Eliminates informal queue-jumping with a deterministic, auditable priority key:
     `key = (urgency_tier, fairness_score, created_at_epoch, booking_id)`
   - Balances emergency/breakdown recovery (`Tier 0`), weather-critical sowing/harvest windows (`Tier 1`), FIFO wait aging (anti-starvation), smallholder equity, and bulk group fairness.
   - Blocks unauthorized jump attempts (e.g., Sarpanch's cousin) and records them in a transparent **Fairness Audit Log**.
2. **Phase 2 — Greedy Earliest-Finish-Time (EFT) Interval Scheduling with Spatial Routing**
   - Pops bookings strictly from the Min-Heap in `O(log n)`.
   - Handles both single-machine (`rotavator`, `harvester`) and compound tractor+implement (`seed_drill`, `straw_reaper`) jobs.
   - Computes inter-village travel time via Haversine × Indore rural road factor (`1.32x`) from each machine's previous job village (chaining instead of returning to depot).
   - Scans interval gaps to guarantee **0 overlap violations** and minimizes `(EFT, travel_minutes, engine_hours)`.
   - Compares directly against a **Naive FIFO baseline** to quantify km, minutes, and diesel ₹ saved.

## Architecture (Matching Tech Stack Spec)
- **Backend**: `backend/` — **FastAPI (Python)** + **SQLAlchemy** + SQLite local database (`dharti.db`) + full PostgreSQL `EXCLUDE USING gist` migration script (`backend/schema_postgres.sql`).
- **Frontend**: `frontend/` — **Next.js 15 (App Router, TypeScript, PWA)** + **Tailwind CSS** + **Recharts** + **IndexedDB offline sync queue** + custom SVG **40-Village Indore Spatial Routing Map**.

## Pages Included
- `/` — **Owner Command Center**: Today / Week / Season P&L, Revenue vs Operating Cost per machine, Pending Khata Dues by village, Fleet Utilization, CSV export & Share report.
- `/dispatch` — **Two-Phase Dispatch Studio**: Fair Queue ranking table, live Binary Min-Heap array/tree viewer, Anti-Queue-Jump simulator, Non-Overlapping Gantt Timeline with travel legs, 40-Village Spatial Routing Map, and scenario replay (`After 100mm Rain`, `CH-01 Breakdown`).
- `/intake` — **Zero-App Farmer Intake**: Phone, Missed Call, WhatsApp Voice Note (Hindi transcript), Sarpanch Bulk Group, returning farmer auto-lookup, Bigha → canonical Acres conversion, group discount rate, instant Devanagari Hindi confirmation.
- `/operator` — **Offline-First Operator PWA**: Online/Offline toggle, IndexedDB sync queue, Start/End Hour-Meter, Stuck-in-Black-Soil deduction, Diesel fill log per machine & job, Field photo capture, Farmer digital signature pad, auto 0% GST invoice, auto Straw Reaper follow-up booking.
- `/tools` — **Small Tools Store**: Battery Sprayers & Water Pumps, ₹300/day, ₹1,000 security deposit, automatic late fees & damage deduction settlement, overdue Hindi reminder sender.
- `/maintenance` — **Maintenance, Breakdowns & Spare Parts**: Engine-hour service alerts (`CH-01` overdue demo), low-stock spare parts store, mid-field breakdown alert -> mechanic + waiting farmers Hindi alert + Tier 0 re-dispatch, Harvest → Straw Reaper compliance tracker.
- `/finance` — **Billing & Khata**: 0% GST itemized invoices, Cash / UPI / Mandi Credit payments, Hindi payment reminders, Operator Wage ledger, Diesel audit log, **40% Harvester Subsidy** claim pipeline.

## Quick Start (Windows PowerShell)

```powershell
# One-command launcher (starts FastAPI on :8000 and Next.js on :3000)
.\start_all.ps1
```

Or manually:
```powershell
# 1) Backend
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000

# 2) Frontend (new terminal)
cd frontend
npm run dev
```

## Run Algorithm Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```
