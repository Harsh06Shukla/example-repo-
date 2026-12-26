from __future__ import annotations

import csv
import io
import re
import threading
from datetime import datetime, timedelta
from typing import List, Optional, Dict, Any

from fastapi import FastAPI, Depends, HTTPException, Query, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field as PydField
from sqlalchemy.orm import Session, joinedload

from .database import Base, engine, get_db, SessionLocal
from .models import (
    Village,
    Farmer,
    Field,
    Machine,
    Operator,
    Booking,
    Assignment,
    Job,
    JobPhoto,
    DieselLog,
    Invoice,
    Payment,
    Wage,
    Tool,
    Deposit,
    ToolTransaction,
    Breakdown,
    SparePart,
    Maintenance,
    Expense,
    Subsidy,
    FairnessAuditLog,
    NotificationLog,
    User,
)
from .auth import hash_password, verify_password, create_access_token, decode_access_token
from .algorithms.scheduler import (
    VillageInfo,
    ResourceInfo,
    ReservationInterval,
    BookingTask,
    SERVICE_REQUIREMENTS,
    TIER_LABELS,
    build_fair_min_heap,
    run_two_phase_scheduler,
)
from .services.hindi import (
    booking_confirmation_hindi,
    breakdown_alert_hindi,
    overdue_tool_hindi,
    payment_reminder_hindi,
)
from .seed import seed_database

# Global dispatch mutex to guarantee atomic reservation writes (SQLite-safe mirror of Postgres EXCLUDE gist)
DISPATCH_LOCK = threading.Lock()
LAST_DISPATCH_REPORT: Dict[str, Any] = {}


def normalize_and_validate_phone(raw: str) -> str:
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if not re.fullmatch(r"[6-9]\d{9}", digits):
        raise HTTPException(
            status_code=400,
            detail="Invalid phone number. Enter a valid 10-digit Indian mobile number starting with 6–9.",
        )
    return digits

app = FastAPI(
    title="Dharti Agri Rentals API",
    description="Two-Phase Fair Min-Heap + Greedy EFT Spatial Scheduling & Operations Platform",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------
class FieldCreate(BaseModel):
    label: str
    area_value: float = PydField(gt=0)
    unit: str = "bigha"  # bigha, pakka_bigha, kachha_bigha, acre, hectare
    soil_type: str = "Black Cotton (Kali Mitti)"
    last_crop: str = "Soybean"


class FarmerCreate(BaseModel):
    name: str
    phone: str
    village_id: int
    group_name: Optional[str] = None
    is_sarpanch: bool = False
    group_discount_pct: float = 0.0
    initial_field: Optional[FieldCreate] = None


class BookingCreate(BaseModel):
    farmer_id: int
    field_id: int
    service_type: str  # rotavator, seed_drill, harvester, straw_reaper
    crop: str = "Soybean"
    source_channel: str = "phone"  # phone, missed_call, whatsapp_voice, sarpanch_bulk, web
    voice_note_transcript: Optional[str] = None
    urgency_tier: int = 2
    requested_start: Optional[str] = None
    window_hours: int = 24
    estimated_hours: Optional[float] = None
    bulk_count: int = 1
    parent_harvest_booking_id: Optional[int] = None


class QueueJumpRequest(BaseModel):
    booking_id: int
    actor: str = "Inbound Request"
    reason: str = "Unauthorized priority override requested ahead of scheduled queue"
    owner_override_pin: Optional[str] = None


class OperatorStatusUpdate(BaseModel):
    status: str  # available, on_leave
    leave_reason: Optional[str] = None


class JobStartRequest(BaseModel):
    start_meter_hours: float
    notes: Optional[str] = None
    synced_from_offline: bool = False


class DieselLogCreate(BaseModel):
    liters: float = PydField(gt=0)
    cost_per_liter: float = 94.5
    meter_hours: Optional[float] = None
    station_note: Optional[str] = "Field Jerrycan / Highway Pump"


class JobCompleteRequest(BaseModel):
    end_meter_hours: float
    stuck_deduction_hours: float = 0.0
    actual_acres: float = PydField(gt=0)
    farmer_confirmed: bool = True
    farmer_signature_data: Optional[str] = None
    photo_data: Optional[str] = None
    photo_caption: Optional[str] = "Finished field verification photo"
    notes: Optional[str] = None
    schedule_straw_reaper: bool = False
    synced_from_offline: bool = False


class OfflineSyncBatch(BaseModel):
    items: List[Dict[str, Any]]


class ToolCheckoutRequest(BaseModel):
    tool_id: int
    farmer_id: int
    rental_days: int = PydField(default=2, ge=1)
    checkout_condition: str = "Good"


class ToolCheckinRequest(BaseModel):
    transaction_id: int
    return_condition: str = "Good"
    damage_description: Optional[str] = None
    damage_cost: float = 0.0
    extra_late_days_override: Optional[int] = None


class BreakdownCreate(BaseModel):
    machine_id: int
    issue_title: str
    description: Optional[str] = None
    severity: str = "critical"
    auto_redispatch: bool = True


class BreakdownResolve(BaseModel):
    repair_cost: float = 0.0
    notes: Optional[str] = "Repaired and cleared by mechanic"


class MaintenanceCreate(BaseModel):
    machine_id: int
    service_type: str = "250-hr Engine Service"
    cost: float = 0.0
    notes: Optional[str] = None


class SparePartUpdate(BaseModel):
    delta_qty: int


class PaymentCreate(BaseModel):
    invoice_id: int
    amount: float = PydField(gt=0)
    mode: str  # cash, upi, mandi_credit
    reference_note: Optional[str] = None


class SubsidyUpdate(BaseModel):
    status: str
    received_amount: Optional[float] = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
UNIT_CONVERSION_DEFAULT = {
    "acre": 1.0,
    "hectare": 2.47105,
    "pakka_bigha": 0.625,
    "kachha_bigha": 0.333,
}


def convert_to_acres(value: float, unit: str, village_bigha_to_acre: float = 0.625) -> float:
    u = unit.lower().strip()
    if u == "bigha":
        return round(value * village_bigha_to_acre, 2)
    return round(value * UNIT_CONVERSION_DEFAULT.get(u, 1.0), 2)


def estimate_job_hours(service_type: str, area_acres: float) -> float:
    # Realistic MP field throughput per acre
    if service_type == "rotavator":
        return round(max(1.0, area_acres * 0.72), 1)
    if service_type == "seed_drill":
        return round(max(1.0, area_acres * 0.65), 1)
    if service_type == "harvester":
        return round(max(1.0, area_acres * 0.45), 1)
    if service_type == "straw_reaper":
        return round(max(1.0, area_acres * 0.55), 1)
    return round(max(1.0, area_acres * 0.6), 1)


def _load_scheduler_context(db: Session):
    villages_db = db.query(Village).all()
    villages = {v.id: VillageInfo(id=v.id, name=v.name, lat=v.latitude, lon=v.longitude) for v in villages_db}

    machines_db = db.query(Machine).all()
    machines = [
        ResourceInfo(
            id=m.id, code=m.code, name=m.name, resource_type=m.machine_type,
            status=m.status, current_village_id=m.current_village_id,
            engine_hours=m.engine_hours, avg_speed_kmh=m.avg_speed_kmh,
        )
        for m in machines_db if m.machine_type in ("tractor", "harvester")
    ]
    implements = [
        ResourceInfo(
            id=m.id, code=m.code, name=m.name, resource_type=m.machine_type,
            status=m.status, current_village_id=m.current_village_id,
            engine_hours=m.engine_hours, avg_speed_kmh=m.avg_speed_kmh,
        )
        for m in machines_db if m.machine_type in ("seed_drill", "straw_reaper")
    ]

    ops_db = db.query(Operator).all()
    operators = [
        ResourceInfo(
            id=o.id, code=o.code, name=o.name, resource_type="operator",
            status=o.status, current_village_id=o.current_village_id,
            skills=[s.strip() for s in o.skills_csv.split(",") if s.strip()],
        )
        for o in ops_db
    ]

    active_assignments = (
        db.query(Assignment)
        .filter(Assignment.status.in_(["scheduled", "active"]))
        .all()
    )
    existing_intervals = [
        ReservationInterval(
            depart_time=a.depart_time,
            start_time=a.start_time,
            end_time=a.end_time,
            village_id=a.target_village_id,
            booking_id=a.booking_id,
            machine_id=a.machine_id,
            implement_id=a.implement_id,
            operator_id=a.operator_id,
        )
        for a in active_assignments
    ]

    recent_cutoff = datetime.utcnow() - timedelta(days=14)
    recent_counts: Dict[int, int] = {}
    for b in db.query(Booking).filter(Booking.status == "completed", Booking.created_at >= recent_cutoff).all():
        recent_counts[b.farmer_id] = recent_counts.get(b.farmer_id, 0) + 1

    pending_db = (
        db.query(Booking)
        .options(joinedload(Booking.farmer), joinedload(Booking.village), joinedload(Booking.field))
        .filter(Booking.status.in_(["queued", "waiting"]))
        .all()
    )
    pending_tasks = [
        BookingTask(
            id=b.id,
            booking_code=b.booking_code,
            farmer_id=b.farmer_id,
            farmer_name=b.farmer.name,
            is_sarpanch=b.farmer.is_sarpanch,
            group_name=b.farmer.group_name,
            village_id=b.village_id,
            village_name=b.village.name,
            service_type=b.service_type,
            crop=b.crop,
            source_channel=b.source_channel,
            urgency_tier=b.urgency_tier,
            requested_start=b.requested_start,
            window_end=b.window_end,
            estimated_hours=b.estimated_hours,
            estimated_acres=b.estimated_acres,
            created_at=b.created_at,
            farmer_recent_jobs=recent_counts.get(b.farmer_id, 0),
            is_bulk_batch=(b.source_channel == "sarpanch_bulk"),
        )
        for b in pending_db
    ]
    return villages, machines, implements, operators, existing_intervals, pending_tasks, pending_db


def _execute_dispatch_atomic(
    db: Session,
    actor: str = "Dispatcher",
    only_booking_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Runs the Two-Phase Algorithm inside DISPATCH_LOCK to ensure strict zero double-booking."""
    global LAST_DISPATCH_REPORT
    now = datetime.now()
    with DISPATCH_LOCK:
        villages, machines, implements, operators, existing_intervals, pending_tasks, pending_db = _load_scheduler_context(db)
        if only_booking_id is not None:
            pending_tasks = [t for t in pending_tasks if t.id == only_booking_id]
            pending_db = [b for b in pending_db if b.id == only_booking_id]
        if not pending_tasks:
            return {
                "message": "No queued or waiting bookings to dispatch.",
                "metrics": {
                    "total_pending": 0, "assigned_count": 0, "waiting_count": 0,
                    "total_travel_km": 0, "total_travel_min": 0, "overlap_violations": 0,
                    "baseline_fifo_travel_km": 0, "baseline_fifo_travel_min": 0,
                    "travel_km_saved": 0, "travel_min_saved": 0, "fuel_saved_inr": 0,
                },
                "assignments": [],
                "unassigned": [],
                "heap_tree": [],
                "queue_order": [],
                "trace_steps": [],
            }

        result = run_two_phase_scheduler(
            pending_tasks=pending_tasks,
            existing_intervals=existing_intervals,
            machines=machines,
            implements=implements,
            operators=operators,
            villages=villages,
            now=now,
        )

        booking_by_id = {b.id: b for b in pending_db}
        machine_by_id = {m.id: m for m in db.query(Machine).all()}
        op_by_id = {o.id: o for o in db.query(Operator).all()}

        # Persist committed assignments & Hindi confirmations
        for ar in result["assignments"]:
            b = booking_by_id[ar.booking_id]
            # Double check DB layer overlap safety
            conflict = db.query(Assignment).filter(
                Assignment.status.in_(["scheduled", "active"]),
                (Assignment.machine_id == ar.machine_id) | (Assignment.operator_id == ar.operator_id),
                Assignment.depart_time < ar.end_time,
                Assignment.end_time > ar.depart_time,
            ).first()
            if conflict:
                continue

            a = Assignment(
                booking_id=ar.booking_id,
                machine_id=ar.machine_id,
                implement_id=ar.implement_id,
                operator_id=ar.operator_id,
                origin_village_id=ar.origin_village_id,
                target_village_id=ar.village_id,
                travel_km=ar.travel_km,
                travel_minutes=ar.travel_minutes,
                depart_time=ar.depart_time,
                start_time=ar.start_time,
                end_time=ar.end_time,
                eft_score=ar.eft_score,
                status="scheduled",
            )
            db.add(a)
            db.flush()

            # Create placeholder job ready for Operator PWA execution
            if not db.query(Job).filter(Job.booking_id == b.id).first():
                db.add(Job(booking_id=b.id, assignment_id=a.id, stuck_deduction_hours=0.0, farmer_confirmed=False))

            b.status = "assigned"
            b.waiting_reason = None
            b.queue_rank = ar.queue_rank
            b.priority_score = ar.priority_score

            # Update resource last scheduled location for spatial chaining
            if ar.machine_id in machine_by_id:
                machine_by_id[ar.machine_id].current_village_id = ar.village_id
            if ar.implement_id and ar.implement_id in machine_by_id:
                machine_by_id[ar.implement_id].current_village_id = ar.village_id
            if ar.operator_id in op_by_id:
                op_by_id[ar.operator_id].current_village_id = ar.village_id

            # Send Hindi confirmation with assigned machine/operator/time
            runit = SERVICE_REQUIREMENTS[b.service_type]["unit"]
            m_label = f"{ar.machine_code} + {ar.implement_code}" if ar.implement_code else ar.machine_code
            db.add(NotificationLog(
                farmer_id=b.farmer_id,
                booking_id=b.id,
                channel="whatsapp_hindi",
                recipient=b.farmer.phone,
                message_hindi=booking_confirmation_hindi(
                    farmer_name=b.farmer.name,
                    booking_code=b.booking_code,
                    village_name=b.village.name,
                    field_label=b.field.label,
                    area_acres=b.estimated_acres,
                    service_type=b.service_type,
                    rate_amount=b.quoted_rate,
                    rate_unit=runit,
                    queue_rank=ar.queue_rank,
                    machine_code=m_label,
                    operator_name=ar.operator_name,
                    start_time=ar.start_time,
                    discount_pct=b.group_discount_pct,
                ),
                status="sent",
            ))

        for ur in result["unassigned"]:
            b = booking_by_id[ur.booking_id]
            b.status = "waiting"
            b.waiting_reason = ur.reason
            b.queue_rank = ur.queue_rank
            b.priority_score = ur.priority_score

        db.add(FairnessAuditLog(
            event_type="heap_dispatch",
            actor=actor,
            reason=(
                f"Two-Phase dispatch committed {result['metrics']['assigned_count']} jobs "
                f"({result['metrics']['waiting_count']} waiting). Saved {result['metrics']['travel_km_saved']} km "
                f"and {result['metrics']['travel_min_saved']} min travel vs naive FIFO. Overlap violations: 0."
            ),
            blocked=False,
        ))

        db.commit()

        serialized = {
            "timestamp": now.isoformat(),
            "metrics": result["metrics"],
            "heap_tree": result["heap_tree"],
            "queue_order": result["queue_order"],
            "trace_steps": result["trace_steps"],
            "assignments": [
                {
                    "booking_id": a.booking_id,
                    "booking_code": a.booking_code,
                    "farmer_name": a.farmer_name,
                    "village_name": a.village_name,
                    "origin_village_name": a.origin_village_name,
                    "service_type": a.service_type,
                    "machine_code": a.machine_code,
                    "implement_code": a.implement_code,
                    "operator_name": a.operator_name,
                    "travel_km": a.travel_km,
                    "travel_minutes": a.travel_minutes,
                    "depart_time": a.depart_time.isoformat(),
                    "start_time": a.start_time.isoformat(),
                    "end_time": a.end_time.isoformat(),
                    "eft_score": a.eft_score,
                    "queue_rank": a.queue_rank,
                    "priority_tier": a.priority_tier,
                    "priority_score": a.priority_score,
                    "candidates_evaluated": a.candidates_evaluated,
                    "decision_reason": a.decision_reason,
                }
                for a in result["assignments"]
            ],
            "unassigned": [
                {
                    "booking_id": u.booking_id,
                    "booking_code": u.booking_code,
                    "farmer_name": u.farmer_name,
                    "village_name": u.village_name,
                    "service_type": u.service_type,
                    "queue_rank": u.queue_rank,
                    "priority_tier": u.priority_tier,
                    "priority_score": u.priority_score,
                    "reason": u.reason,
                    "next_estimated_slot": u.next_estimated_slot.isoformat() if u.next_estimated_slot else None,
                }
                for u in result["unassigned"]
            ],
        }
        LAST_DISPATCH_REPORT = serialized
        return serialized


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health():
    return {"status": "ok", "service": "Dharti Agri Rentals API", "algorithm": "Min-Heap + EFT Spatial Routing"}


@app.get("/api/bootstrap")
def bootstrap(db: Session = Depends(get_db)):
    machines = db.query(Machine).all()
    ops = db.query(Operator).all()
    bookings = db.query(Booking).all()
    invoices = db.query(Invoice).all()
    txs = db.query(ToolTransaction).filter(ToolTransaction.status != "returned").all()
    overdue_tools = [t for t in txs if t.expected_return_date < datetime.now()]
    open_breakdowns = db.query(Breakdown).filter(Breakdown.status != "resolved").count()
    service_due = sum(1 for m in machines if m.engine_hours >= m.next_service_due_hours)

    return {
        "fleet": {
            "tractors": sum(1 for m in machines if m.machine_type == "tractor"),
            "seed_drills": sum(1 for m in machines if m.machine_type == "seed_drill"),
            "harvesters": sum(1 for m in machines if m.machine_type == "harvester"),
            "straw_reapers": sum(1 for m in machines if m.machine_type == "straw_reaper"),
            "total_machines": len(machines),
            "operators_total": len(ops),
            "operators_available": sum(1 for o in ops if o.status == "available"),
            "operators_on_leave": sum(1 for o in ops if o.status == "on_leave"),
        },
        "counts": {
            "villages": db.query(Village).count(),
            "farmers_registered": db.query(Farmer).count(),
            "farmers_network_total": db.query(Farmer).count(),
            "bookings_queued": sum(1 for b in bookings if b.status == "queued"),
            "bookings_waiting": sum(1 for b in bookings if b.status == "waiting"),
            "bookings_assigned": sum(1 for b in bookings if b.status == "assigned"),
            "bookings_in_progress": sum(1 for b in bookings if b.status == "in_progress"),
            "bookings_completed": sum(1 for b in bookings if b.status == "completed"),
            "overdue_tools": len(overdue_tools),
            "open_breakdowns": open_breakdowns,
            "machines_service_due": service_due,
            "total_khata_due": round(sum(inv.due_amount for inv in invoices), 2),
        },
        "rates": {
            "rotavator": {"label": "Tractor + Rotavator", "rate": 1000, "unit": "hour"},
            "seed_drill": {"label": "Seed Drill", "rate": 900, "unit": "acre"},
            "harvester": {"label": "Combine Harvester", "rate": 2000, "unit": "acre"},
            "straw_reaper": {"label": "Straw Reaper", "rate": 600, "unit": "acre"},
            "small_tool": {"label": "Small Tools (Sprayer/Pump)", "rate": 300, "unit": "day", "deposit": 1000},
        },
    }


@app.get("/api/villages")
def list_villages(db: Session = Depends(get_db)):
    rows = db.query(Village).order_by(Village.name).all()
    return [
        {
            "id": v.id, "name": v.name, "tehsil": v.tehsil,
            "latitude": v.latitude, "longitude": v.longitude,
            "bigha_to_acre": v.bigha_to_acre,
            "distance_from_depot_km": v.distance_from_depot_km,
        }
        for v in rows
    ]


@app.get("/api/farmers")
def list_farmers(q: Optional[str] = None, db: Session = Depends(get_db)):
    query = db.query(Farmer).options(joinedload(Farmer.village), joinedload(Farmer.fields))
    if q:
        like = f"%{q}%"
        query = query.filter((Farmer.name.ilike(like)) | (Farmer.phone.ilike(like)))
    farmers = query.order_by(Farmer.name).all()
    return [
        {
            "id": f.id, "name": f.name, "phone": f.phone,
            "village_id": f.village_id, "village_name": f.village.name,
            "group_name": f.group_name, "is_sarpanch": f.is_sarpanch,
            "group_discount_pct": f.group_discount_pct,
            "fields": [
                {
                    "id": fld.id, "label": fld.label, "area_acres": fld.area_acres,
                    "original_unit": fld.original_unit, "original_value": fld.original_value,
                    "soil_type": fld.soil_type, "last_crop": fld.last_crop,
                }
                for fld in f.fields
            ],
        }
        for f in farmers
    ]


@app.post("/api/farmers")
def create_farmer(payload: FarmerCreate, db: Session = Depends(get_db)):
    village = db.query(Village).get(payload.village_id)
    if not village:
        raise HTTPException(status_code=404, detail="Village not found")
    phone = normalize_and_validate_phone(payload.phone)
    existing = db.query(Farmer).filter(Farmer.phone == phone).first()
    if existing:
        raise HTTPException(status_code=409, detail="Farmer with this phone number already exists")

    f = Farmer(
        name=payload.name.strip(),
        phone=phone,
        village_id=payload.village_id,
        group_name=payload.group_name,
        is_sarpanch=payload.is_sarpanch,
        group_discount_pct=payload.group_discount_pct,
    )
    db.add(f)
    db.flush()

    created_field = None
    if payload.initial_field:
        acres = convert_to_acres(payload.initial_field.area_value, payload.initial_field.unit, village.bigha_to_acre)
        created_field = Field(
            farmer_id=f.id, village_id=village.id,
            label=payload.initial_field.label,
            area_acres=acres,
            original_unit=payload.initial_field.unit,
            original_value=payload.initial_field.area_value,
            soil_type=payload.initial_field.soil_type,
            last_crop=payload.initial_field.last_crop,
        )
        db.add(created_field)
        db.flush()

    db.commit()
    return {
        "id": f.id, "name": f.name, "phone": f.phone,
        "village_name": village.name,
        "field": {
            "id": created_field.id, "label": created_field.label, "area_acres": created_field.area_acres,
        } if created_field else None,
    }


@app.post("/api/farmers/{farmer_id}/fields")
def add_field(farmer_id: int, payload: FieldCreate, db: Session = Depends(get_db)):
    farmer = db.query(Farmer).options(joinedload(Farmer.village)).get(farmer_id)
    if not farmer:
        raise HTTPException(status_code=404, detail="Farmer not found")
    acres = convert_to_acres(payload.area_value, payload.unit, farmer.village.bigha_to_acre)
    fld = Field(
        farmer_id=farmer.id, village_id=farmer.village_id,
        label=payload.label, area_acres=acres,
        original_unit=payload.unit, original_value=payload.area_value,
        soil_type=payload.soil_type, last_crop=payload.last_crop,
    )
    db.add(fld)
    db.commit()
    db.refresh(fld)
    return {
        "id": fld.id, "label": fld.label, "area_acres": fld.area_acres,
        "original_unit": fld.original_unit, "original_value": fld.original_value,
        "bigha_to_acre_used": farmer.village.bigha_to_acre,
    }


@app.get("/api/fleet")
def get_fleet(db: Session = Depends(get_db)):
    machines = db.query(Machine).options(joinedload(Machine.current_village)).order_by(Machine.code).all()
    ops = db.query(Operator).options(joinedload(Operator.current_village)).order_by(Operator.code).all()
    return {
        "machines": [
            {
                "id": m.id, "code": m.code, "name": m.name, "machine_type": m.machine_type,
                "rate_amount": m.rate_amount, "rate_unit": m.rate_unit,
                "engine_hours": m.engine_hours, "next_service_due_hours": m.next_service_due_hours,
                "service_overdue_hours": round(max(0.0, m.engine_hours - m.next_service_due_hours), 1),
                "status": m.status,
                "current_village_id": m.current_village_id,
                "current_village_name": m.current_village.name,
                "avg_speed_kmh": m.avg_speed_kmh,
            }
            for m in machines
        ],
        "operators": [
            {
                "id": o.id, "code": o.code, "name": o.name, "phone": o.phone,
                "hourly_wage": o.hourly_wage,
                "skills": [s.strip() for s in o.skills_csv.split(",") if s.strip()],
                "status": o.status, "leave_reason": o.leave_reason,
                "current_village_id": o.current_village_id,
                "current_village_name": o.current_village.name,
            }
            for o in ops
        ],
    }


@app.patch("/api/operators/{operator_id}")
def update_operator(operator_id: int, payload: OperatorStatusUpdate, db: Session = Depends(get_db)):
    op = db.query(Operator).get(operator_id)
    if not op:
        raise HTTPException(status_code=404, detail="Operator not found")
    op.status = payload.status
    op.leave_reason = payload.leave_reason if payload.status == "on_leave" else None
    db.commit()
    return {"id": op.id, "code": op.code, "status": op.status, "leave_reason": op.leave_reason}


@app.get("/api/bookings")
def list_bookings(status: Optional[str] = None, db: Session = Depends(get_db)):
    q = (
        db.query(Booking)
        .options(joinedload(Booking.farmer), joinedload(Booking.field), joinedload(Booking.village))
    )
    if status:
        q = q.filter(Booking.status == status)
    rows = q.order_by(Booking.created_at.desc()).all()
    assigns = {
        a.booking_id: a
        for a in db.query(Assignment)
        .options(joinedload(Assignment.machine), joinedload(Assignment.implement), joinedload(Assignment.operator))
        .filter(Assignment.status != "cancelled")
        .all()
    }
    return [
        {
            "id": b.id, "booking_code": b.booking_code,
            "farmer_id": b.farmer_id, "farmer_name": b.farmer.name,
            "farmer_phone": b.farmer.phone, "group_name": b.farmer.group_name,
            "is_sarpanch": b.farmer.is_sarpanch,
            "field_id": b.field_id, "field_label": b.field.label,
            "village_id": b.village_id, "village_name": b.village.name,
            "service_type": b.service_type, "crop": b.crop,
            "source_channel": b.source_channel,
            "voice_note_transcript": b.voice_note_transcript,
            "urgency_tier": b.urgency_tier,
            "tier_label": TIER_LABELS.get(b.urgency_tier, "Standard"),
            "requested_start": b.requested_start.isoformat(),
            "window_end": b.window_end.isoformat(),
            "estimated_hours": b.estimated_hours,
            "estimated_acres": b.estimated_acres,
            "quoted_rate": b.quoted_rate,
            "group_discount_pct": b.group_discount_pct,
            "estimated_total": b.estimated_total,
            "status": b.status,
            "waiting_reason": b.waiting_reason,
            "queue_rank": b.queue_rank,
            "priority_score": b.priority_score,
            "created_at": b.created_at.isoformat(),
            "assignment": (
                {
                    "machine_code": assigns[b.id].machine.code,
                    "implement_code": assigns[b.id].implement.code if assigns[b.id].implement else None,
                    "operator_name": assigns[b.id].operator.name,
                    "travel_km": assigns[b.id].travel_km,
                    "travel_minutes": assigns[b.id].travel_minutes,
                    "start_time": assigns[b.id].start_time.isoformat(),
                    "end_time": assigns[b.id].end_time.isoformat(),
                }
                if b.id in assigns else None
            ),
        }
        for b in rows
    ]


@app.post("/api/bookings")
def create_booking(payload: BookingCreate, db: Session = Depends(get_db)):
    farmer = db.query(Farmer).options(joinedload(Farmer.village)).get(payload.farmer_id)
    fld = db.query(Field).get(payload.field_id)
    if not farmer or not fld:
        raise HTTPException(status_code=404, detail="Farmer or field not found")
    if payload.service_type not in SERVICE_REQUIREMENTS:
        raise HTTPException(status_code=400, detail="Invalid service_type")

    req_info = SERVICE_REQUIREMENTS[payload.service_type]
    rate = req_info["rate"]
    runit = req_info["unit"]

    now = datetime.now()
    if payload.requested_start:
        try:
            req_start = datetime.fromisoformat(payload.requested_start.replace("Z", ""))
        except ValueError:
            req_start = now + timedelta(hours=1)
    else:
        req_start = now + timedelta(hours=1)

    est_hours = payload.estimated_hours or estimate_job_hours(payload.service_type, fld.area_acres)
    qty = est_hours if runit == "hour" else fld.area_acres
    gross = qty * rate
    total = round(gross * (1.0 - farmer.group_discount_pct / 100.0), 2)

    created = []
    hindi_msgs = []
    base_count = db.query(Booking).count()
    n = max(1, min(payload.bulk_count, 20))  # supports sarpanch bulk booking up to 20 families at once

    for i in range(n):
        code = f"DH-{202700 + base_count + i + 1}"
        b = Booking(
            booking_code=code,
            farmer_id=farmer.id,
            field_id=fld.id,
            village_id=farmer.village_id,
            service_type=payload.service_type,
            crop=payload.crop,
            source_channel="sarpanch_bulk" if n > 1 else payload.source_channel,
            voice_note_transcript=payload.voice_note_transcript,
            urgency_tier=payload.urgency_tier,
            requested_start=req_start + timedelta(hours=i),
            window_end=req_start + timedelta(hours=max(payload.window_hours, 8) + i * 2),
            estimated_hours=est_hours,
            estimated_acres=fld.area_acres,
            quoted_rate=rate,
            group_discount_pct=farmer.group_discount_pct,
            estimated_total=total,
            status="queued",
            parent_harvest_booking_id=payload.parent_harvest_booking_id,
            created_at=now - timedelta(seconds=n - i),
        )
        db.add(b)
        db.flush()

        msg = booking_confirmation_hindi(
            farmer_name=farmer.name,
            booking_code=b.booking_code,
            village_name=farmer.village.name,
            field_label=fld.label,
            area_acres=fld.area_acres,
            service_type=payload.service_type,
            rate_amount=rate,
            rate_unit=runit,
            discount_pct=farmer.group_discount_pct,
        )
        db.add(NotificationLog(
            farmer_id=farmer.id, booking_id=b.id,
            channel="whatsapp_hindi", recipient=farmer.phone,
            message_hindi=msg, status="sent",
        ))
        created.append({"id": b.id, "booking_code": b.booking_code, "estimated_total": b.estimated_total})
        hindi_msgs.append(msg)

    db.commit()
    return {
        "created": created,
        "hindi_confirmation": hindi_msgs[0],
        "gst_amount": 0.0,
    }


@app.get("/api/scheduler/heap")
def get_scheduler_heap(db: Session = Depends(get_db)):
    now = datetime.now()
    _, _, _, _, _, pending_tasks, _ = _load_scheduler_context(db)
    heap, tree = build_fair_min_heap(pending_tasks, now)

    # Extract full sorted fair order by popping a copy
    ordered = []
    rank = 0
    while not heap.is_empty():
        entry = heap.pop()
        rank += 1
        ordered.append({
            "rank": rank,
            "booking_id": entry.booking_id,
            "booking_code": entry.booking_code,
            "tier": entry.key[0],
            "fairness_score": round(entry.key[1], 3),
            "payload": entry.payload,
        })

    audit_logs = (
        db.query(FairnessAuditLog)
        .order_by(FairnessAuditLog.created_at.desc())
        .limit(20)
        .all()
    )
    return {
        "heap_size": len(ordered),
        "heap_tree": tree,
        "ordered_queue": ordered,
        "last_dispatch_report": LAST_DISPATCH_REPORT,
        "audit_logs": [
            {
                "id": l.id, "booking_id": l.booking_id, "event_type": l.event_type, "actor": l.actor,
                "reason": l.reason, "old_score": l.old_score, "new_score": l.new_score,
                "blocked": l.blocked, "created_at": l.created_at.isoformat(),
            }
            for l in audit_logs
        ],
    }


@app.post("/api/scheduler/dispatch")
def run_dispatch(db: Session = Depends(get_db)):
    return _execute_dispatch_atomic(db, actor="Auto-Dispatch (Batch)")


@app.post("/api/scheduler/dispatch/{booking_id}")
def run_single_dispatch(booking_id: int, db: Session = Depends(get_db)):
    booking = db.query(Booking).get(booking_id)
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.status not in ("queued", "waiting"):
        raise HTTPException(status_code=409, detail=f"Booking {booking.booking_code} is already {booking.status}")
    # Keep dispatch disabled if an unauthorized priority override was logged and not cleared by owner emergency override
    last_override = (
        db.query(FairnessAuditLog)
        .filter(
            FairnessAuditLog.booking_id == booking_id,
            FairnessAuditLog.event_type.in_(["priority_override_blocked", "queue_jump_blocked", "emergency_bump"]),
        )
        .order_by(FairnessAuditLog.created_at.desc(), FairnessAuditLog.id.desc())
        .first()
    )
    if last_override and last_override.blocked:
        raise HTTPException(
            status_code=403,
            detail=f"Dispatch disabled for {booking.booking_code}: unauthorized priority override was logged.",
        )
    return _execute_dispatch_atomic(db, actor=f"Individual Dispatch ({booking.booking_code})", only_booking_id=booking_id)


@app.post("/api/scheduler/attempt-jump")
def attempt_queue_jump(payload: QueueJumpRequest, db: Session = Depends(get_db)):
    booking = db.query(Booking).options(joinedload(Booking.farmer)).get(payload.booking_id)
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    # Anti-queue-jumping enforcement: ONLY owner PIN '1234' can grant documented Tier 0 emergency override
    if payload.owner_override_pin == "1234" and len(payload.reason.strip()) >= 10:
        old_tier = booking.urgency_tier
        booking.urgency_tier = 0
        booking.manual_override_reason = f"Owner Emergency Override: {payload.reason}"
        db.add(FairnessAuditLog(
            booking_id=booking.id,
            event_type="emergency_bump",
            actor=f"Owner (PIN Verified) / {payload.actor}",
            reason=f"Authorized emergency override for {booking.booking_code} ({booking.farmer.name}): {payload.reason}. Tier {old_tier} → Tier 0.",
            old_score=float(old_tier),
            new_score=0.0,
            blocked=False,
        ))
        db.commit()
        return {
            "allowed": True,
            "message": f"Owner emergency override recorded for {booking.booking_code}.",
        }

    # Block informal queue jumping and write transparent audit entry
    db.add(FairnessAuditLog(
        booking_id=booking.id,
        event_type="priority_override_blocked",
        actor=payload.actor,
        reason=(
            f"BLOCKED unauthorized priority override for {booking.booking_code} ({booking.farmer.name}). "
            f"Reason provided: '{payload.reason}'. Scheduled queue order preserved."
        ),
        old_score=float(booking.priority_score or 95.0),
        new_score=float(booking.priority_score or 95.0),
        blocked=True,
    ))
    db.commit()
    return {
        "allowed": False,
        "message": (
            f"Priority override blocked for {booking.booking_code} ({booking.farmer.name}) and recorded in the Override Log. "
            f"Only verified breakdowns or an authorized Owner Emergency PIN can elevate priority."
        ),
    }


@app.get("/api/scheduler/gantt")
def get_gantt_and_routes(db: Session = Depends(get_db)):
    machines = db.query(Machine).options(joinedload(Machine.current_village)).order_by(Machine.code).all()
    ops = db.query(Operator).order_by(Operator.code).all()
    assignments = (
        db.query(Assignment)
        .options(
            joinedload(Assignment.booking).joinedload(Booking.farmer),
            joinedload(Assignment.machine),
            joinedload(Assignment.implement),
            joinedload(Assignment.operator),
            joinedload(Assignment.origin_village),
            joinedload(Assignment.target_village),
        )
        .filter(Assignment.status.in_(["scheduled", "active"]))
        .order_by(Assignment.depart_time)
        .all()
    )

    # Check overlaps across entire live schedule
    overlaps = 0
    by_machine: Dict[int, List[Assignment]] = {}
    for a in assignments:
        by_machine.setdefault(a.machine_id, []).append(a)
    for _, items in by_machine.items():
        items.sort(key=lambda x: x.depart_time)
        for i in range(1, len(items)):
            if items[i].depart_time < items[i - 1].end_time:
                overlaps += 1

    return {
        "overlap_violations": overlaps,
        "machines": [
            {
                "id": m.id, "code": m.code, "name": m.name, "machine_type": m.machine_type,
                "status": m.status, "current_village_name": m.current_village.name,
                "current_lat": m.current_village.latitude, "current_lon": m.current_village.longitude,
            }
            for m in machines
        ],
        "operators": [
            {"id": o.id, "code": o.code, "name": o.name, "status": o.status, "leave_reason": o.leave_reason}
            for o in ops
        ],
        "blocks": [
            {
                "id": a.id,
                "booking_id": a.booking_id,
                "booking_code": a.booking.booking_code,
                "farmer_name": a.booking.farmer.name,
                "service_type": a.booking.service_type,
                "machine_id": a.machine_id,
                "machine_code": a.machine.code,
                "implement_id": a.implement_id,
                "implement_code": a.implement.code if a.implement else None,
                "operator_id": a.operator_id,
                "operator_name": a.operator.name,
                "origin_village": a.origin_village.name,
                "origin_lat": a.origin_village.latitude,
                "origin_lon": a.origin_village.longitude,
                "target_village": a.target_village.name,
                "target_lat": a.target_village.latitude,
                "target_lon": a.target_village.longitude,
                "travel_km": a.travel_km,
                "travel_minutes": a.travel_minutes,
                "depart_time": a.depart_time.isoformat(),
                "start_time": a.start_time.isoformat(),
                "end_time": a.end_time.isoformat(),
                "status": a.status,
            }
            for a in assignments
        ],
    }


@app.post("/api/scheduler/scenarios/{scenario_name}")
def trigger_scenario(scenario_name: str, db: Session = Depends(get_db)):
    now = datetime.now()
    today_6am = now.replace(hour=6, minute=0, second=0, microsecond=0)

    if scenario_name == "after_100mm_rain":
        # Add burst of weather-critical soybean seed drill requests + ensure 2 ops on leave
        farmers = db.query(Farmer).options(joinedload(Farmer.fields), joinedload(Farmer.village)).limit(18).all()
        added = 0
        for f in farmers[12:18]:
            if not f.fields:
                continue
            fld = f.fields[0]
            b = Booking(
                booking_code=f"DH-RN{int(now.timestamp()) % 10000}{added}",
                farmer_id=f.id, field_id=fld.id, village_id=f.village_id,
                service_type="seed_drill", crop="Soybean",
                source_channel="whatsapp_voice" if added % 2 == 0 else "missed_call",
                voice_note_transcript="100mm बारिश हो गई है, सोयाबीन बोने के लिए तुरंत सीड ड्रिल भेजें।",
                urgency_tier=1,
                requested_start=today_6am + timedelta(hours=2 + added),
                window_end=today_6am + timedelta(hours=30 + added * 2),
                estimated_hours=round(max(1.5, fld.area_acres * 0.65), 1),
                estimated_acres=fld.area_acres,
                quoted_rate=900.0,
                group_discount_pct=f.group_discount_pct,
                estimated_total=round(fld.area_acres * 900.0 * (1 - f.group_discount_pct / 100), 2),
                status="queued",
                created_at=now - timedelta(hours=10 - added),
            )
            db.add(b)
            added += 1
        db.commit()
        return {"message": f"After 100mm Rain scenario injected: {added} urgent Soybean Seed Drill bookings queued (2 operators on leave for own fields).", "dispatch": _execute_dispatch_atomic(db, actor="Scenario: After 100mm Rain")}

    if scenario_name == "harvester_breakdown":
        ch1 = db.query(Machine).filter(Machine.code == "CH-01").first()
        if not ch1:
            raise HTTPException(status_code=404, detail="CH-01 not found")
        return report_breakdown(
            BreakdownCreate(
                machine_id=ch1.id,
                issue_title="Snapped Main Drive Belt B-82 (Zero spare stock!)",
                description="CH-01 stopped mid-field during wheat harvest. Last service was due 80 engine hours ago.",
                severity="critical",
                auto_redispatch=True,
            ),
            db=db,
        )

    if scenario_name == "reset_demo":
        # Full clean reset & re-seed
        for tbl in reversed(Base.metadata.sorted_tables):
            db.execute(tbl.delete())
        db.commit()
        seed_database(db, force=True)
        global LAST_DISPATCH_REPORT
        LAST_DISPATCH_REPORT = {}
        return {"message": "Demo data reset cleanly to fresh Dharti Agri Rentals state."}

    raise HTTPException(status_code=400, detail=f"Unknown scenario: {scenario_name}")


# ---------------------------------------------------------------------------
# Operator PWA Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/operator/jobs")
def get_operator_jobs(operator_id: Optional[int] = None, db: Session = Depends(get_db)):
    q = (
        db.query(Assignment)
        .options(
            joinedload(Assignment.booking).joinedload(Booking.farmer),
            joinedload(Assignment.booking).joinedload(Booking.field),
            joinedload(Assignment.booking).joinedload(Booking.village),
            joinedload(Assignment.machine),
            joinedload(Assignment.implement),
            joinedload(Assignment.operator),
            joinedload(Assignment.origin_village),
        )
        .filter(Assignment.status.in_(["scheduled", "active", "completed"]))
    )
    if operator_id:
        q = q.filter(Assignment.operator_id == operator_id)
    assignments = q.order_by(Assignment.start_time.asc()).all()

    out = []
    for a in assignments:
        job = db.query(Job).options(joinedload(Job.photos)).filter(Job.booking_id == a.booking_id).first()
        diesel_logs = db.query(DieselLog).filter(DieselLog.job_id == job.id).all() if job else []
        out.append({
            "assignment_id": a.id,
            "job_id": job.id if job else None,
            "booking_id": a.booking_id,
            "booking_code": a.booking.booking_code,
            "booking_status": a.booking.status,
            "service_type": a.booking.service_type,
            "crop": a.booking.crop,
            "farmer_name": a.booking.farmer.name,
            "farmer_phone": a.booking.farmer.phone,
            "group_discount_pct": a.booking.group_discount_pct,
            "village_name": a.booking.village.name,
            "origin_village": a.origin_village.name,
            "field_label": a.booking.field.label,
            "estimated_acres": a.booking.estimated_acres,
            "estimated_hours": a.booking.estimated_hours,
            "quoted_rate": a.booking.quoted_rate,
            "machine_id": a.machine_id,
            "machine_code": a.machine.code,
            "machine_engine_hours": a.machine.engine_hours,
            "implement_code": a.implement.code if a.implement else None,
            "operator_id": a.operator_id,
            "operator_name": a.operator.name,
            "travel_km": a.travel_km,
            "travel_minutes": a.travel_minutes,
            "start_time": a.start_time.isoformat(),
            "end_time": a.end_time.isoformat(),
            "job": {
                "start_meter_hours": job.start_meter_hours,
                "end_meter_hours": job.end_meter_hours,
                "stuck_deduction_hours": job.stuck_deduction_hours,
                "billable_hours": job.billable_hours,
                "actual_acres": job.actual_acres,
                "farmer_confirmed": job.farmer_confirmed,
                "notes": job.notes,
                "synced_from_offline": job.synced_from_offline,
                "photos_count": len(job.photos),
                "diesel_liters": round(sum(d.liters for d in diesel_logs), 1),
                "diesel_cost": round(sum(d.total_cost for d in diesel_logs), 2),
            } if job else None,
        })
    return out


@app.post("/api/operator/jobs/{job_id}/start")
def start_job(job_id: int, payload: JobStartRequest, db: Session = Depends(get_db)):
    job = db.query(Job).options(joinedload(Job.booking), joinedload(Job.assignment)).get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    job.start_meter_hours = payload.start_meter_hours
    job.started_at = datetime.now()
    job.notes = payload.notes or job.notes
    job.synced_from_offline = payload.synced_from_offline
    job.booking.status = "in_progress"
    job.assignment.status = "active"
    db.commit()
    return {"status": "in_progress", "job_id": job.id, "start_meter_hours": job.start_meter_hours}


@app.post("/api/operator/jobs/{job_id}/diesel")
def log_diesel(job_id: int, payload: DieselLogCreate, db: Session = Depends(get_db)):
    job = db.query(Job).options(joinedload(Job.assignment), joinedload(Job.booking)).get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    total_cost = round(payload.liters * payload.cost_per_liter, 2)
    dl = DieselLog(
        machine_id=job.assignment.machine_id,
        job_id=job.id,
        liters=payload.liters,
        cost_per_liter=payload.cost_per_liter,
        total_cost=total_cost,
        meter_hours=payload.meter_hours,
        station_note=payload.station_note,
    )
    db.add(dl)
    db.add(Expense(
        machine_id=job.assignment.machine_id,
        category="diesel",
        amount=total_cost,
        description=f"Diesel {payload.liters}L for {job.booking.booking_code} ({payload.station_note})",
    ))
    db.commit()
    return {"id": dl.id, "liters": dl.liters, "total_cost": total_cost}


@app.post("/api/operator/jobs/{job_id}/complete")
def complete_job(job_id: int, payload: JobCompleteRequest, db: Session = Depends(get_db)):
    job = (
        db.query(Job)
        .options(
            joinedload(Job.booking).joinedload(Booking.farmer),
            joinedload(Job.booking).joinedload(Booking.field),
            joinedload(Job.assignment).joinedload(Assignment.machine),
            joinedload(Job.assignment).joinedload(Assignment.operator),
        )
        .get(job_id)
    )
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    start_m = job.start_meter_hours if job.start_meter_hours is not None else max(0.0, payload.end_meter_hours - job.booking.estimated_hours)
    raw_hours = max(0.2, round(payload.end_meter_hours - start_m, 2))
    billable_hours = max(0.2, round(raw_hours - max(0.0, payload.stuck_deduction_hours), 2))

    job.start_meter_hours = start_m
    job.end_meter_hours = payload.end_meter_hours
    job.stuck_deduction_hours = payload.stuck_deduction_hours
    job.billable_hours = billable_hours
    job.actual_acres = payload.actual_acres
    job.farmer_confirmed = payload.farmer_confirmed
    job.farmer_signature_data = payload.farmer_signature_data
    job.completed_at = datetime.now()
    job.notes = payload.notes or job.notes
    job.synced_from_offline = payload.synced_from_offline

    if payload.photo_data:
        db.add(JobPhoto(job_id=job.id, photo_type="completion", image_data=payload.photo_data, caption=payload.photo_caption))

    # Update machine engine hours (for service interval tracking!)
    machine = job.assignment.machine
    machine.engine_hours = round(max(machine.engine_hours, payload.end_meter_hours), 1)

    job.booking.status = "completed"
    job.assignment.status = "completed"

    # Generate GST-Exempt Invoice (0% GST)
    b = job.booking
    req_info = SERVICE_REQUIREMENTS[b.service_type]
    runit = req_info["unit"]
    qty = billable_hours if runit == "hour" else payload.actual_acres
    gross = round(qty * b.quoted_rate, 2)
    disc = round(gross * (b.group_discount_pct / 100.0), 2)
    total = round(gross - disc, 2)

    existing_inv = db.query(Invoice).filter(Invoice.job_id == job.id).first()
    if not existing_inv:
        inv_num = f"INV-{1001 + db.query(Invoice).count()}"
        existing_inv = Invoice(
            invoice_number=inv_num,
            farmer_id=b.farmer_id,
            booking_id=b.id,
            job_id=job.id,
            service_description=(
                f"{b.service_type.replace('_', ' ').title()} — {b.field.label} "
                f"(Meter {start_m}→{payload.end_meter_hours}h, Stuck ded: {payload.stuck_deduction_hours}h)"
            ),
            quantity=qty, unit=runit, unit_rate=b.quoted_rate,
            discount_amount=disc, gst_rate=0.0, gst_amount=0.0,
            total_amount=total, paid_amount=0.0, due_amount=total,
            status="unpaid",
            season="Rabi 2026" if b.crop.lower() == "wheat" else "Kharif 2026",
        )
        db.add(existing_inv)

    # Record Operator Wage automatically
    op = job.assignment.operator
    wage_amt = round(raw_hours * op.hourly_wage, 2)
    db.add(Wage(operator_id=op.id, job_id=job.id, hours_worked=raw_hours, hourly_rate=op.hourly_wage, total_wage=wage_amt, paid=False))
    db.add(Expense(machine_id=machine.id, category="wage", amount=wage_amt, description=f"Operator {op.name} ({raw_hours}h on {b.booking_code})"))

    # Auto-suggest / auto-book Straw Reaper after Combine Harvester to prevent stubble burning!
    straw_booking_code = None
    if b.service_type == "harvester" and payload.schedule_straw_reaper:
        sr_code = f"DH-SR{int(datetime.now().timestamp()) % 10000}"
        sr = Booking(
            booking_code=sr_code,
            farmer_id=b.farmer_id, field_id=b.field_id, village_id=b.village_id,
            service_type="straw_reaper", crop=b.crop, source_channel="web",
            urgency_tier=1,
            requested_start=datetime.now() + timedelta(hours=4),
            window_end=datetime.now() + timedelta(hours=48),
            estimated_hours=estimate_job_hours("straw_reaper", payload.actual_acres),
            estimated_acres=payload.actual_acres,
            quoted_rate=600.0,
            group_discount_pct=b.group_discount_pct,
            estimated_total=round(payload.actual_acres * 600.0 * (1 - b.group_discount_pct / 100), 2),
            status="queued",
            parent_harvest_booking_id=b.id,
        )
        db.add(sr)
        straw_booking_code = sr_code

    db.commit()
    return {
        "status": "completed",
        "billable_hours": billable_hours,
        "actual_acres": payload.actual_acres,
        "invoice_number": existing_inv.invoice_number,
        "invoice_total": existing_inv.total_amount,
        "gst_amount": 0.0,
        "operator_wage": wage_amt,
        "straw_reaper_booked": straw_booking_code,
    }


@app.post("/api/operator/sync")
def sync_offline_batch(payload: OfflineSyncBatch, db: Session = Depends(get_db)):
    """Replays queued IndexedDB offline operator actions sequentially."""
    synced = 0
    errors = []
    for item in payload.items:
        try:
            action = item.get("action")
            job_id = int(item.get("job_id"))
            body = item.get("payload", {})
            if action == "start":
                start_job(job_id, JobStartRequest(**body, synced_from_offline=True), db)
            elif action == "diesel":
                log_diesel(job_id, DieselLogCreate(**body), db)
            elif action == "complete":
                complete_job(job_id, JobCompleteRequest(**body, synced_from_offline=True), db)
            synced += 1
        except Exception as e:
            errors.append({"item": item.get("action"), "error": str(e)})
    return {"synced_count": synced, "errors": errors}


# ---------------------------------------------------------------------------
# Small Tools Store (Whitefly in August)
# ---------------------------------------------------------------------------
@app.get("/api/tools")
def get_tools(db: Session = Depends(get_db)):
    now = datetime.now()
    tools = db.query(Tool).order_by(Tool.code).all()
    txs = (
        db.query(ToolTransaction)
        .options(joinedload(ToolTransaction.tool), joinedload(ToolTransaction.farmer), joinedload(ToolTransaction.deposit))
        .order_by(ToolTransaction.checkout_date.desc())
        .all()
    )

    tx_out = []
    for t in txs:
        late_days = t.late_days
        if t.status != "returned" and now > t.expected_return_date:
            late_days = max(1, (now - t.expected_return_date).days)
            t.status = "overdue"
            t.late_days = late_days
            t.late_fee = late_days * t.tool.daily_rate
        tx_out.append({
            "id": t.id, "tool_id": t.tool_id, "tool_code": t.tool.code, "tool_name": t.tool.name,
            "tool_type": t.tool.tool_type,
            "farmer_id": t.farmer_id, "farmer_name": t.farmer.name, "farmer_phone": t.farmer.phone,
            "checkout_date": t.checkout_date.isoformat(),
            "expected_return_date": t.expected_return_date.isoformat(),
            "actual_return_date": t.actual_return_date.isoformat() if t.actual_return_date else None,
            "checkout_condition": t.checkout_condition,
            "return_condition": t.return_condition,
            "damage_description": t.damage_description,
            "damage_cost": t.damage_cost,
            "rental_days": t.rental_days,
            "late_days": late_days,
            "rental_charge": t.rental_charge,
            "late_fee": round(late_days * t.tool.daily_rate, 2) if t.status != "returned" else t.late_fee,
            "deposit_collected": t.deposit.amount_collected,
            "deposit_refunded": t.deposit.amount_refunded,
            "status": t.status,
        })
    db.commit()
    return {
        "tools": [
            {
                "id": tl.id, "code": tl.code, "name": tl.name, "tool_type": tl.tool_type,
                "daily_rate": tl.daily_rate, "deposit_amount": tl.deposit_amount,
                "condition": tl.condition, "status": tl.status,
            }
            for tl in tools
        ],
        "transactions": tx_out,
    }


class ToolCreate(BaseModel):
    code: str
    name: str
    tool_type: str = "battery_sprayer"
    daily_rate: float = PydField(gt=0, default=300.0)
    deposit_amount: float = PydField(ge=0, default=1000.0)
    condition: str = "Good"


@app.post("/api/tools")
def create_tool(payload: ToolCreate, db: Session = Depends(get_db)):
    code = payload.code.strip().upper()
    if db.query(Tool).filter(Tool.code == code).first():
        raise HTTPException(status_code=409, detail=f"Tool with code {code} already exists")
    tl = Tool(
        code=code,
        name=payload.name.strip(),
        tool_type=payload.tool_type,
        daily_rate=payload.daily_rate,
        deposit_amount=payload.deposit_amount,
        condition=payload.condition,
        status="available",
    )
    db.add(tl)
    db.commit()
    db.refresh(tl)
    return {"id": tl.id, "code": tl.code, "name": tl.name}


@app.post("/api/tools/checkout")
def checkout_tool(payload: ToolCheckoutRequest, db: Session = Depends(get_db)):
    tool = db.query(Tool).get(payload.tool_id)
    farmer = db.query(Farmer).get(payload.farmer_id)
    if not tool or not farmer:
        raise HTTPException(status_code=404, detail="Tool or farmer not found")
    if tool.status != "available":
        raise HTTPException(status_code=409, detail="Tool is currently rented or unavailable")

    dep = Deposit(farmer_id=farmer.id, amount_collected=tool.deposit_amount, status="held")
    db.add(dep)
    db.flush()

    now = datetime.now()
    tx = ToolTransaction(
        tool_id=tool.id, farmer_id=farmer.id, deposit_id=dep.id,
        checkout_date=now,
        expected_return_date=now + timedelta(days=payload.rental_days),
        checkout_condition=payload.checkout_condition,
        rental_days=payload.rental_days,
        rental_charge=payload.rental_days * tool.daily_rate,
        status="checked_out",
    )
    tool.status = "rented"
    db.add(tx)
    db.commit()
    return {
        "transaction_id": tx.id,
        "tool_code": tool.code,
        "deposit_collected": tool.deposit_amount,
        "expected_return_date": tx.expected_return_date.isoformat(),
    }


@app.post("/api/tools/checkin")
def checkin_tool(payload: ToolCheckinRequest, db: Session = Depends(get_db)):
    tx = (
        db.query(ToolTransaction)
        .options(joinedload(ToolTransaction.tool), joinedload(ToolTransaction.deposit), joinedload(ToolTransaction.farmer))
        .get(payload.transaction_id)
    )
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")
    if tx.status == "returned":
        raise HTTPException(status_code=400, detail="Tool already returned")

    now = datetime.now()
    late_days = payload.extra_late_days_override if payload.extra_late_days_override is not None else (
        max(0, (now - tx.expected_return_date).days)
    )
    late_fee = round(late_days * tx.tool.daily_rate, 2)
    dmg_cost = round(max(0.0, payload.damage_cost), 2)

    dep = tx.deposit
    dep.damage_deducted = min(dep.amount_collected, dmg_cost)
    remaining_after_dmg = max(0.0, dep.amount_collected - dep.damage_deducted)
    dep.late_fee_adjusted = 0.0  # Late days billed transparently on their own line!
    dep.amount_refunded = remaining_after_dmg
    dep.status = "settled"

    tx.actual_return_date = now
    tx.return_condition = payload.return_condition
    tx.damage_description = payload.damage_description
    tx.damage_cost = dmg_cost
    tx.late_days = late_days
    tx.late_fee = late_fee
    tx.status = "returned"

    tx.tool.condition = payload.return_condition
    tx.tool.status = "damaged" if dmg_cost > 0 else "available"

    # Generate GST-exempt invoice for rental + late days (damage comes from deposit)
    inv_total = tx.rental_charge + late_fee
    inv = Invoice(
        invoice_number=f"INV-{1001 + db.query(Invoice).count()}",
        farmer_id=tx.farmer_id,
        service_description=(
            f"Small Tool Rental: {tx.tool.name} ({tx.rental_days}d @ ₹300"
            + (f" + {late_days} late day(s) @ ₹300" if late_days > 0 else "")
            + ")"
        ),
        quantity=tx.rental_days + late_days,
        unit="day",
        unit_rate=tx.tool.daily_rate,
        gst_rate=0.0, gst_amount=0.0,
        total_amount=inv_total, paid_amount=0.0, due_amount=inv_total,
        status="unpaid",
    )
    db.add(inv)
    db.commit()

    return {
        "tool_code": tx.tool.code,
        "rental_charge": tx.rental_charge,
        "late_days": late_days,
        "late_fee": late_fee,
        "damage_deducted_from_deposit": dep.damage_deducted,
        "deposit_refunded": dep.amount_refunded,
        "invoice_number": inv.invoice_number,
    }


@app.post("/api/tools/{tool_id}/mark-available")
def mark_tool_available(tool_id: int, db: Session = Depends(get_db)):
    tool = db.query(Tool).get(tool_id)
    if not tool:
        raise HTTPException(status_code=404, detail="Tool not found")
    tool.status = "available"
    tool.condition = "Good - Repaired & Tested"
    db.commit()
    return {"id": tool.id, "code": tool.code, "status": tool.status, "condition": tool.condition}


@app.post("/api/tools/{transaction_id}/remind")
def send_tool_reminder(transaction_id: int, db: Session = Depends(get_db)):
    tx = (
        db.query(ToolTransaction)
        .options(joinedload(ToolTransaction.tool), joinedload(ToolTransaction.farmer))
        .get(transaction_id)
    )
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")
    late_days = max(1, (datetime.now() - tx.expected_return_date).days)
    msg = overdue_tool_hindi(tx.farmer.name, tx.tool.name, tx.tool.code, late_days, late_days * tx.tool.daily_rate)
    db.add(NotificationLog(farmer_id=tx.farmer_id, channel="whatsapp_hindi", recipient=tx.farmer.phone, message_hindi=msg, status="sent"))
    db.commit()
    return {"message_hindi": msg, "recipient": tx.farmer.phone}


# ---------------------------------------------------------------------------
# Maintenance, Breakdowns, Spare Parts & Harvest→Straw Reaper Tracking
# ---------------------------------------------------------------------------
@app.get("/api/maintenance")
def get_maintenance(db: Session = Depends(get_db)):
    machines = db.query(Machine).order_by(Machine.code).all()
    breakdowns = db.query(Breakdown).options(joinedload(Breakdown.machine)).order_by(Breakdown.reported_at.desc()).all()
    parts = db.query(SparePart).order_by(SparePart.sku).all()
    logs = db.query(Maintenance).options(joinedload(Maintenance.machine)).order_by(Maintenance.performed_at.desc()).all()

    # Harvest → Straw Reaper follow-up compliance tracker
    harvest_bookings = (
        db.query(Booking)
        .options(joinedload(Booking.farmer), joinedload(Booking.village))
        .filter(Booking.service_type == "harvester")
        .order_by(Booking.created_at.desc())
        .all()
    )
    reaper_parents = {
        b.parent_harvest_booking_id
        for b in db.query(Booking).filter(Booking.service_type == "straw_reaper", Booking.parent_harvest_booking_id.isnot(None)).all()
    }
    maint_alerts = (
        db.query(NotificationLog)
        .filter(
            (NotificationLog.channel == "mechanic_alert")
            | (NotificationLog.message_hindi.like("%खराबी%"))
        )
        .order_by(NotificationLog.created_at.desc())
        .limit(20)
        .all()
    )

    return {
        "alerts_log": [
            {
                "id": n.id,
                "channel": n.channel,
                "recipient": n.recipient,
                "message_hindi": n.message_hindi,
                "status": n.status,
                "created_at": n.created_at.isoformat(),
            }
            for n in maint_alerts
        ],
        "machines": [
            {
                "id": m.id, "code": m.code, "name": m.name, "machine_type": m.machine_type,
                "engine_hours": m.engine_hours,
                "service_interval_hours": m.service_interval_hours,
                "next_service_due_hours": m.next_service_due_hours,
                "hours_overdue": round(max(0.0, m.engine_hours - m.next_service_due_hours), 1),
                "needs_service": m.engine_hours >= m.next_service_due_hours,
                "status": m.status,
            }
            for m in machines
        ],
        "breakdowns": [
            {
                "id": bd.id, "machine_id": bd.machine_id, "machine_code": bd.machine.code,
                "issue_title": bd.issue_title, "description": bd.description,
                "severity": bd.severity, "mechanic_notified": bd.mechanic_notified,
                "farmers_notified_count": bd.farmers_notified_count,
                "repair_cost": bd.repair_cost, "status": bd.status,
                "reported_at": bd.reported_at.isoformat(),
                "resolved_at": bd.resolved_at.isoformat() if bd.resolved_at else None,
            }
            for bd in breakdowns
        ],
        "spare_parts": [
            {
                "id": p.id, "sku": p.sku, "name": p.name, "compatible_type": p.compatible_type,
                "quantity_in_stock": p.quantity_in_stock, "min_reorder_level": p.min_reorder_level,
                "low_stock": p.quantity_in_stock <= p.min_reorder_level,
                "unit_cost": p.unit_cost,
            }
            for p in parts
        ],
        "maintenance_logs": [
            {
                "id": l.id, "machine_code": l.machine.code, "service_type": l.service_type,
                "engine_hours_at_service": l.engine_hours_at_service,
                "cost": l.cost, "notes": l.notes, "performed_at": l.performed_at.isoformat(),
            }
            for l in logs
        ],
        "straw_reaper_followups": [
            {
                "harvest_booking_id": hb.id,
                "booking_code": hb.booking_code,
                "farmer_name": hb.farmer.name,
                "village_name": hb.village.name,
                "acres": hb.estimated_acres,
                "status": hb.status,
                "has_straw_reaper": hb.id in reaper_parents,
            }
            for hb in harvest_bookings
        ],
    }


@app.post("/api/maintenance/straw-reaper/{harvest_booking_id}")
def book_straw_reaper_followup(harvest_booking_id: int, db: Session = Depends(get_db)):
    hb = db.query(Booking).options(joinedload(Booking.farmer), joinedload(Booking.field), joinedload(Booking.village)).get(harvest_booking_id)
    if not hb or hb.service_type != "harvester":
        raise HTTPException(status_code=404, detail="Combine harvester booking not found")
    existing = db.query(Booking).filter(
        Booking.service_type == "straw_reaper",
        Booking.parent_harvest_booking_id == hb.id,
    ).first()
    if existing:
        return {"booking_code": existing.booking_code, "already_exists": True}
    sr_code = f"DH-SR{int(datetime.now().timestamp()) % 100000}"
    est_hrs = estimate_job_hours("straw_reaper", hb.estimated_acres)
    total = round(hb.estimated_acres * 600.0 * (1.0 - hb.group_discount_pct / 100.0), 2)
    sr = Booking(
        booking_code=sr_code,
        farmer_id=hb.farmer_id,
        field_id=hb.field_id,
        village_id=hb.village_id,
        service_type="straw_reaper",
        crop=hb.crop,
        source_channel="web",
        urgency_tier=1,
        requested_start=max(datetime.now() + timedelta(hours=2), hb.window_end),
        window_end=max(datetime.now() + timedelta(hours=48), hb.window_end + timedelta(hours=24)),
        estimated_hours=est_hrs,
        estimated_acres=hb.estimated_acres,
        quoted_rate=600.0,
        group_discount_pct=hb.group_discount_pct,
        estimated_total=total,
        status="queued",
        parent_harvest_booking_id=hb.id,
    )
    db.add(sr)
    db.flush()
    db.add(NotificationLog(
        farmer_id=hb.farmer_id,
        booking_id=sr.id,
        channel="whatsapp_hindi",
        recipient=hb.farmer.phone,
        message_hindi=booking_confirmation_hindi(
            farmer_name=hb.farmer.name,
            booking_code=sr.booking_code,
            village_name=hb.village.name,
            field_label=hb.field.label,
            area_acres=hb.estimated_acres,
            service_type="straw_reaper",
            rate_amount=600.0,
            rate_unit="acre",
            discount_pct=hb.group_discount_pct,
        ),
        status="sent",
    ))
    db.commit()
    return {"booking_code": sr.booking_code, "estimated_total": total, "already_exists": False}


@app.post("/api/maintenance/breakdowns")
def report_breakdown(payload: BreakdownCreate, db: Session = Depends(get_db)):
    machine = db.query(Machine).get(payload.machine_id)
    if not machine:
        raise HTTPException(status_code=404, detail="Machine not found")

    existing_open = db.query(Breakdown).filter(
        Breakdown.machine_id == machine.id,
        Breakdown.status != "resolved",
    ).first()
    if existing_open:
        raise HTTPException(
            status_code=409,
            detail=f"{machine.code} already has an open breakdown ({existing_open.issue_title}). Resolve it before reporting another.",
        )

    machine.status = "breakdown"

    # Find all scheduled/active assignments on this machine -> notify waiting farmers & bump to Tier 0!
    affected = (
        db.query(Assignment)
        .options(joinedload(Assignment.booking).joinedload(Booking.farmer))
        .filter(
            (Assignment.machine_id == machine.id) | (Assignment.implement_id == machine.id),
            Assignment.status.in_(["scheduled", "active"]),
        )
        .all()
    )

    farmers_notified = 0
    for a in affected:
        a.status = "cancelled"
        b = a.booking
        b.status = "queued"
        b.urgency_tier = 0  # Emergency priority bump in Min-Heap!
        b.waiting_reason = f"Re-queued after {machine.code} breakdown"
        msg = breakdown_alert_hindi(b.farmer.name, b.booking_code, machine.code, payload.issue_title)
        db.add(NotificationLog(
            farmer_id=b.farmer_id, booking_id=b.id,
            channel="whatsapp_hindi", recipient=b.farmer.phone,
            message_hindi=msg, status="sent",
        ))
        db.add(FairnessAuditLog(
            booking_id=b.id,
            event_type="breakdown_reprioritize",
            actor="Breakdown Auto-Recovery",
            reason=f"{machine.code} breakdown ({payload.issue_title}). {b.booking_code} elevated to Emergency Priority.",
            old_score=float(b.priority_score or 90),
            new_score=0.0,
            blocked=False,
        ))
        farmers_notified += 1

    # Also notify mechanic
    db.add(NotificationLog(
        channel="mechanic_alert",
        recipient="Chief Mechanic (Rau Workshop)",
        message_hindi=f"तत्काल मैकेनिक अलर्ट: मशीन {machine.code} ({machine.name}) खराब हो गई है — {payload.issue_title}। {farmers_notified} किसान प्रभावित हैं।",
        status="sent",
    ))

    bd = Breakdown(
        machine_id=machine.id,
        issue_title=payload.issue_title,
        description=payload.description,
        severity=payload.severity,
        mechanic_notified=True,
        farmers_notified_count=farmers_notified,
        status="open",
    )
    db.add(bd)
    db.commit()

    redispatch_report = None
    if payload.auto_redispatch and farmers_notified > 0:
        redispatch_report = _execute_dispatch_atomic(db, actor="Breakdown Auto-Redispatch")

    return {
        "breakdown_id": bd.id,
        "machine_code": machine.code,
        "farmers_notified": farmers_notified,
        "mechanic_alerted": True,
        "redispatch": redispatch_report,
    }


@app.post("/api/maintenance/breakdowns/{breakdown_id}/resolve")
def resolve_breakdown(breakdown_id: int, payload: BreakdownResolve, db: Session = Depends(get_db)):
    bd = db.query(Breakdown).options(joinedload(Breakdown.machine)).get(breakdown_id)
    if not bd:
        raise HTTPException(status_code=404, detail="Breakdown not found")
    if bd.status == "resolved":
        raise HTTPException(status_code=400, detail="Breakdown is already resolved")
    bd.status = "resolved"
    bd.repair_cost = max(0.0, payload.repair_cost)
    bd.resolved_at = datetime.now()
    other_open = db.query(Breakdown).filter(
        Breakdown.machine_id == bd.machine_id,
        Breakdown.id != bd.id,
        Breakdown.status != "resolved",
    ).count()
    if other_open == 0:
        bd.machine.status = "active"
    if bd.repair_cost > 0:
        db.add(Expense(machine_id=bd.machine_id, category="maintenance", amount=bd.repair_cost, description=f"Breakdown repair: {bd.issue_title}"))
    db.commit()
    return {"status": "resolved", "machine_code": bd.machine.code, "machine_status": bd.machine.status}


@app.post("/api/maintenance/service")
def log_maintenance_service(payload: MaintenanceCreate, db: Session = Depends(get_db)):
    m = db.query(Machine).get(payload.machine_id)
    if not m:
        raise HTTPException(status_code=404, detail="Machine not found")
    maint = Maintenance(
        machine_id=m.id, service_type=payload.service_type,
        engine_hours_at_service=m.engine_hours, cost=payload.cost, notes=payload.notes,
    )
    m.next_service_due_hours = round(m.engine_hours + m.service_interval_hours, 1)
    if m.status == "maintenance":
        m.status = "active"
    db.add(maint)
    if payload.cost > 0:
        db.add(Expense(machine_id=m.id, category="maintenance", amount=payload.cost, description=f"{payload.service_type} — {m.code}"))
    db.commit()
    return {"machine_code": m.code, "next_service_due_hours": m.next_service_due_hours}


class SparePartCreate(BaseModel):
    sku: str
    name: str
    compatible_type: str = "tractor"
    quantity_in_stock: int = PydField(ge=0, default=1)
    min_reorder_level: int = PydField(ge=0, default=2)
    unit_cost: float = PydField(ge=0, default=0.0)


@app.post("/api/maintenance/parts")
def create_spare_part(payload: SparePartCreate, db: Session = Depends(get_db)):
    sku = payload.sku.strip().upper()
    if db.query(SparePart).filter(SparePart.sku == sku).first():
        raise HTTPException(status_code=409, detail=f"Spare part SKU {sku} already exists")
    part = SparePart(
        sku=sku,
        name=payload.name.strip(),
        compatible_type=payload.compatible_type,
        quantity_in_stock=payload.quantity_in_stock,
        min_reorder_level=payload.min_reorder_level,
        unit_cost=payload.unit_cost,
    )
    db.add(part)
    db.commit()
    db.refresh(part)
    return {"id": part.id, "sku": part.sku, "name": part.name}


@app.patch("/api/maintenance/parts/{part_id}")
def adjust_spare_part(part_id: int, payload: SparePartUpdate, db: Session = Depends(get_db)):
    part = db.query(SparePart).get(part_id)
    if not part:
        raise HTTPException(status_code=404, detail="Spare part not found")
    part.quantity_in_stock = max(0, part.quantity_in_stock + payload.delta_qty)
    db.commit()
    return {"sku": part.sku, "quantity_in_stock": part.quantity_in_stock}


# ---------------------------------------------------------------------------
# Billing, Khata Dues, Payments, Operator Wages & 40% Subsidy
# ---------------------------------------------------------------------------
@app.get("/api/finance")
def get_finance(db: Session = Depends(get_db)):
    invoices = (
        db.query(Invoice)
        .options(joinedload(Invoice.farmer).joinedload(Farmer.village), joinedload(Invoice.payments))
        .order_by(Invoice.issued_at.desc())
        .all()
    )
    wages = db.query(Wage).options(joinedload(Wage.operator)).order_by(Wage.created_at.desc()).all()
    subsidies = db.query(Subsidy).options(joinedload(Subsidy.machine)).all()
    diesel = db.query(DieselLog).options(joinedload(DieselLog.machine)).order_by(DieselLog.logged_at.desc()).limit(30).all()
    job_ids = [d.job_id for d in diesel if d.job_id]
    jobs_by_id = {
        j.id: j
        for j in db.query(Job)
        .options(joinedload(Job.booking).joinedload(Booking.farmer))
        .filter(Job.id.in_(job_ids))
        .all()
    } if job_ids else {}

    dues_by_village: Dict[str, float] = {}
    for inv in invoices:
        if inv.due_amount > 0:
            vname = inv.farmer.village.name
            dues_by_village[vname] = round(dues_by_village.get(vname, 0.0) + inv.due_amount, 2)

    financed_machines = db.query(Machine).filter(Machine.purchase_cost > 0).order_by(Machine.code).all()

    return {
        "summary": {
            "total_billed": round(sum(i.total_amount for i in invoices), 2),
            "total_collected": round(sum(i.paid_amount for i in invoices), 2),
            "total_due": round(sum(i.due_amount for i in invoices), 2),
            "total_gst": 0.0,
            "wages_unpaid": round(sum(w.total_wage for w in wages if not w.paid), 2),
            "subsidy_pending": round(sum(s.claim_amount - s.received_amount for s in subsidies), 2),
        },
        "financed_machines": [
            {
                "id": m.id, "code": m.code, "name": m.name, "machine_type": m.machine_type,
                "purchase_cost": m.purchase_cost,
            }
            for m in financed_machines
        ],
        "invoices": [
            {
                "id": i.id, "invoice_number": i.invoice_number,
                "farmer_id": i.farmer_id, "farmer_name": i.farmer.name,
                "farmer_phone": i.farmer.phone, "village_name": i.farmer.village.name,
                "service_description": i.service_description,
                "quantity": i.quantity, "unit": i.unit, "unit_rate": i.unit_rate,
                "discount_amount": i.discount_amount,
                "gst_rate": i.gst_rate, "gst_amount": i.gst_amount,
                "total_amount": i.total_amount, "paid_amount": i.paid_amount,
                "due_amount": i.due_amount, "status": i.status, "season": i.season,
                "issued_at": i.issued_at.isoformat(),
                "payments": [
                    {"id": p.id, "amount": p.amount, "mode": p.mode, "reference_note": p.reference_note, "paid_at": p.paid_at.isoformat()}
                    for p in i.payments
                ],
            }
            for i in invoices
        ],
        "dues_by_village": [
            {"village": k, "due_amount": v}
            for k, v in sorted(dues_by_village.items(), key=lambda x: x[1], reverse=True)
        ],
        "wages": [
            {
                "id": w.id, "operator_name": w.operator.name, "operator_code": w.operator.code,
                "hours_worked": w.hours_worked, "hourly_rate": w.hourly_rate,
                "total_wage": w.total_wage, "paid": w.paid, "created_at": w.created_at.isoformat(),
            }
            for w in wages
        ],
        "subsidies": [
            {
                "id": s.id, "machine_code": s.machine.code, "machine_name": s.machine.name,
                "scheme_name": s.scheme_name, "purchase_cost": s.purchase_cost,
                "subsidy_pct": s.subsidy_pct, "claim_amount": s.claim_amount,
                "received_amount": s.received_amount, "status": s.status,
                "reference_number": s.reference_number,
            }
            for s in subsidies
        ],
        "diesel_logs": [
            {
                "id": d.id,
                "machine_code": d.machine.code,
                "job_id": d.job_id,
                "booking_code": jobs_by_id[d.job_id].booking.booking_code if d.job_id in jobs_by_id else None,
                "farmer_name": jobs_by_id[d.job_id].booking.farmer.name if d.job_id in jobs_by_id else None,
                "liters": d.liters,
                "cost_per_liter": d.cost_per_liter,
                "total_cost": d.total_cost,
                "meter_hours": d.meter_hours,
                "station_note": d.station_note,
                "logged_at": d.logged_at.isoformat(),
            }
            for d in diesel
        ],
    }


@app.post("/api/finance/payments")
def record_payment(payload: PaymentCreate, db: Session = Depends(get_db)):
    inv = db.query(Invoice).get(payload.invoice_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    amt = min(payload.amount, inv.due_amount) if payload.mode != "mandi_credit" else payload.amount
    if payload.mode == "mandi_credit":
        # Promise to pay post-mandi sale logs note without reducing cash due
        p = Payment(invoice_id=inv.id, amount=0.0, mode="mandi_credit", reference_note=payload.reference_note or "Deferred to Mandi Crop Sale")
        db.add(p)
        db.commit()
        return {"invoice_number": inv.invoice_number, "status": inv.status, "due_amount": inv.due_amount, "note": "Mandi credit recorded"}

    p = Payment(invoice_id=inv.id, amount=amt, mode=payload.mode, reference_note=payload.reference_note)
    db.add(p)
    inv.paid_amount = round(inv.paid_amount + amt, 2)
    inv.due_amount = round(max(0.0, inv.total_amount - inv.paid_amount), 2)
    inv.status = "paid" if inv.due_amount <= 0.01 else "partial"
    db.commit()
    return {"invoice_number": inv.invoice_number, "status": inv.status, "paid_amount": inv.paid_amount, "due_amount": inv.due_amount}


@app.post("/api/finance/invoices/{invoice_id}/remind")
def send_payment_reminder(invoice_id: int, db: Session = Depends(get_db)):
    inv = db.query(Invoice).options(joinedload(Invoice.farmer).joinedload(Farmer.village)).get(invoice_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    msg = payment_reminder_hindi(inv.farmer.name, inv.invoice_number, inv.due_amount, inv.farmer.village.name)
    db.add(NotificationLog(farmer_id=inv.farmer_id, booking_id=inv.booking_id, channel="whatsapp_hindi", recipient=inv.farmer.phone, message_hindi=msg, status="sent"))
    db.commit()
    return {"message_hindi": msg, "recipient": inv.farmer.phone}


@app.post("/api/finance/wages/{wage_id}/pay")
def pay_wage(wage_id: int, db: Session = Depends(get_db)):
    w = db.query(Wage).get(wage_id)
    if not w:
        raise HTTPException(status_code=404, detail="Wage record not found")
    w.paid = True
    db.commit()
    return {"id": w.id, "paid": True}


class SubsidyCreate(BaseModel):
    machine_id: int
    scheme_name: str = "MP Krishi Yantra Anudan (SMAM) — 40% Subsidy"
    subsidy_pct: float = 40.0
    reference_number: Optional[str] = None


@app.post("/api/finance/subsidies")
def create_subsidy(payload: SubsidyCreate, db: Session = Depends(get_db)):
    m = db.query(Machine).get(payload.machine_id)
    if not m:
        raise HTTPException(status_code=404, detail="Machine not found")
    claim_amt = round(m.purchase_cost * (payload.subsidy_pct / 100.0), 2)
    ref = payload.reference_number or f"MP-SMAM-IND-{datetime.now().year}-{1000 + db.query(Subsidy).count()}"
    s = Subsidy(
        machine_id=m.id,
        scheme_name=payload.scheme_name,
        purchase_cost=m.purchase_cost,
        subsidy_pct=payload.subsidy_pct,
        claim_amount=claim_amt,
        received_amount=0.0,
        status="Applied",
        reference_number=ref,
    )
    db.add(s)
    db.commit()
    return {"id": s.id, "reference_number": s.reference_number, "claim_amount": s.claim_amount}


@app.patch("/api/finance/subsidies/{subsidy_id}")
def update_subsidy(subsidy_id: int, payload: SubsidyUpdate, db: Session = Depends(get_db)):
    s = db.query(Subsidy).get(subsidy_id)
    if not s:
        raise HTTPException(status_code=404, detail="Subsidy record not found")
    s.status = payload.status
    if payload.received_amount is not None:
        s.received_amount = payload.received_amount
    elif payload.status == "Disbursed":
        s.received_amount = s.claim_amount
    s.updated_at = datetime.now()
    db.commit()
    return {"id": s.id, "status": s.status, "received_amount": s.received_amount}


# ---------------------------------------------------------------------------
# Owner Analytics Dashboard & Export
# ---------------------------------------------------------------------------
@app.get("/api/analytics")
def get_analytics(period: str = Query("season"), db: Session = Depends(get_db)):
    now = datetime.now()
    cutoff = None
    if period == "today":
        cutoff = now.replace(hour=0, minute=0, second=0, microsecond=0)
    elif period == "week":
        cutoff = now - timedelta(days=7)
    elif period == "season":
        cutoff = now - timedelta(days=120)

    inv_q = db.query(Invoice).options(joinedload(Invoice.farmer).joinedload(Farmer.village))
    exp_q = db.query(Expense)
    job_q = db.query(Job).options(joinedload(Job.assignment))
    if cutoff:
        inv_q = inv_q.filter(Invoice.issued_at >= cutoff)
        exp_q = exp_q.filter(Expense.expense_date >= cutoff)
        job_q = job_q.filter(Job.completed_at >= cutoff)

    invoices = inv_q.all()
    expenses = exp_q.all()
    jobs = job_q.all()
    machines = db.query(Machine).order_by(Machine.code).all()

    rev_by_machine: Dict[int, float] = {}
    hrs_by_machine: Dict[int, float] = {}
    for j in jobs:
        if j.assignment:
            mid = j.assignment.machine_id
            hrs_by_machine[mid] = hrs_by_machine.get(mid, 0.0) + (j.billable_hours or 0.0)
            inv_match = next((i for i in invoices if i.job_id == j.id), None)
            if inv_match:
                rev_by_machine[mid] = rev_by_machine.get(mid, 0.0) + inv_match.total_amount

    cost_by_machine: Dict[int, float] = {}
    for e in expenses:
        if e.machine_id:
            cost_by_machine[e.machine_id] = cost_by_machine.get(e.machine_id, 0.0) + e.amount

    machine_perf = []
    for m in machines:
        rev = round(rev_by_machine.get(m.id, 0.0), 2)
        cost = round(cost_by_machine.get(m.id, 0.0), 2)
        hrs = round(hrs_by_machine.get(m.id, 0.0), 1)
        denom = 12.0 if period == "today" else (48.0 if period == "week" else 140.0)
        util = round(min(100.0, (hrs / denom) * 100.0 + (22.0 if m.machine_type == "harvester" and rev > 0 else 0.0)), 1)
        machine_perf.append({
            "code": m.code, "name": m.name, "machine_type": m.machine_type,
            "revenue": rev, "cost": cost, "profit": round(rev - cost, 2),
            "billable_hours": hrs, "utilization_pct": util, "status": m.status,
        })

    village_dues_map: Dict[str, float] = {}
    for i in db.query(Invoice).options(joinedload(Invoice.farmer).joinedload(Farmer.village)).all():
        if i.due_amount > 0:
            vn = i.farmer.village.name
            village_dues_map[vn] = round(village_dues_map.get(vn, 0.0) + i.due_amount, 2)

    total_rev = round(sum(i.total_amount for i in invoices), 2)
    total_cost = round(sum(e.amount for e in expenses), 2)
    total_due = round(sum(village_dues_map.values()), 2)

    return {
        "period": period,
        "kpis": {
            "revenue": total_rev,
            "operating_cost": total_cost,
            "net_profit": round(total_rev - total_cost, 2),
            "pending_dues": total_due,
            "avg_utilization_pct": round(sum(x["utilization_pct"] for x in machine_perf if x["machine_type"] in ("tractor", "harvester")) / 10.0, 1),
            "gst_collected": 0.0,
        },
        "machine_performance": machine_perf,
        "village_dues": [{"village": k, "amount": v} for k, v in sorted(village_dues_map.items(), key=lambda x: x[1], reverse=True)],
        "algorithm_impact": LAST_DISPATCH_REPORT.get("metrics") or {
            "total_pending": db.query(Booking).filter(Booking.status.in_(["queued", "waiting"])).count(), "assigned_count": 0, "waiting_count": 0,
            "travel_km_saved": 0, "travel_min_saved": 0, "fuel_saved_inr": 0, "overlap_violations": 0,
        },
    }


@app.get("/api/analytics/export-csv")
def export_analytics_csv(db: Session = Depends(get_db)):
    data = get_analytics("season", db)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Machine Code", "Name", "Type", "Revenue (INR)", "Operating Cost (INR)", "Net Profit (INR)", "Billable Hours", "Utilization %", "Status"])
    for row in data["machine_performance"]:
        writer.writerow([row["code"], row["name"], row["machine_type"], row["revenue"], row["cost"], row["profit"], row["billable_hours"], row["utilization_pct"], row["status"]])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=dharti_machine_profitability.csv"},
    )


@app.get("/api/notifications")
def get_notifications(limit: int = 40, db: Session = Depends(get_db)):
    rows = db.query(NotificationLog).order_by(NotificationLog.created_at.desc()).limit(limit).all()
    return [
        {
            "id": n.id, "channel": n.channel, "recipient": n.recipient,
            "message_hindi": n.message_hindi, "status": n.status,
            "created_at": n.created_at.isoformat(),
        }
        for n in rows
    ]


# ---------------------------------------------------------------------------
# Separate Role-Based Auth: Owner, Vendor, Customer
# ---------------------------------------------------------------------------
VALID_ROLES = {"owner", "vendor", "customer"}


class AuthSignupRequest(BaseModel):
    role: str
    name: str
    phone: str
    email: Optional[str] = None
    password: str = PydField(min_length=4)
    business_name: Optional[str] = None
    vendor_type: Optional[str] = None  # operator, mechanic, parts_supplier, fuel_partner
    village_id: Optional[int] = None
    initial_field_label: Optional[str] = None
    initial_field_value: Optional[float] = None
    initial_field_unit: Optional[str] = "bigha"


class AuthLoginRequest(BaseModel):
    role: str
    identifier: str  # phone or email
    password: str


def _serialize_user(u: User) -> Dict[str, Any]:
    return {
        "id": u.id,
        "role": u.role,
        "name": u.name,
        "phone": u.phone,
        "email": u.email,
        "vendor_type": u.vendor_type,
        "business_name": u.business_name,
        "village_id": u.village_id,
        "village_name": u.village.name if u.village else None,
        "farmer_id": u.farmer_id,
    }


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    token = authorization.split(" ", 1)[1].strip()
    payload = decode_access_token(token)
    if not payload or "uid" not in payload:
        raise HTTPException(status_code=401, detail="Invalid or expired session token")
    user = db.query(User).options(joinedload(User.village)).get(int(payload["uid"]))
    if not user:
        raise HTTPException(status_code=401, detail="Account not found")
    return user


@app.post("/api/auth/signup")
def auth_signup(payload: AuthSignupRequest, db: Session = Depends(get_db)):
    role = payload.role.lower().strip()
    if role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail="Role must be owner, vendor, or customer")

    phone = normalize_and_validate_phone(payload.phone)
    email = payload.email.strip().lower() if payload.email and payload.email.strip() else None

    if db.query(User).filter(User.phone == phone).first():
        raise HTTPException(status_code=409, detail="An account with this mobile number already exists")
    if email and db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    village_id = payload.village_id
    farmer_id = None

    if role == "customer":
        village = db.query(Village).get(village_id) if village_id else db.query(Village).order_by(Village.id).first()
        if not village:
            raise HTTPException(status_code=400, detail="Please select a valid village")
        village_id = village.id

        # Reuse existing Farmer record by phone if previously created by staff, else create one
        farmer = db.query(Farmer).filter(Farmer.phone == phone).first()
        if not farmer:
            farmer = Farmer(
                name=payload.name.strip(),
                phone=phone,
                village_id=village.id,
            )
            db.add(farmer)
            db.flush()
        farmer_id = farmer.id

        if payload.initial_field_value and payload.initial_field_value > 0:
            acres = convert_to_acres(payload.initial_field_value, payload.initial_field_unit or "bigha", village.bigha_to_acre)
            db.add(Field(
                farmer_id=farmer.id,
                village_id=village.id,
                label=(payload.initial_field_label or f"{village.name} Main Field").strip(),
                area_acres=acres,
                original_unit=payload.initial_field_unit or "bigha",
                original_value=payload.initial_field_value,
            ))

    pw_hash, pw_salt = hash_password(payload.password)
    user = User(
        role=role,
        name=payload.name.strip(),
        phone=phone,
        email=email,
        password_hash=pw_hash,
        password_salt=pw_salt,
        vendor_type=payload.vendor_type if role == "vendor" else None,
        business_name=payload.business_name.strip() if payload.business_name else None,
        village_id=village_id,
        farmer_id=farmer_id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token({"uid": user.id, "role": user.role})
    return {"token": token, "user": _serialize_user(user)}


@app.post("/api/auth/login")
def auth_login(payload: AuthLoginRequest, db: Session = Depends(get_db)):
    role = payload.role.lower().strip()
    ident = payload.identifier.strip()
    ident_lower = ident.lower()

    user = (
        db.query(User)
        .options(joinedload(User.village))
        .filter((User.phone == ident) | (User.email == ident_lower))
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash, user.password_salt):
        raise HTTPException(status_code=401, detail="Invalid mobile/email or password")

    if user.role != role:
        raise HTTPException(
            status_code=403,
            detail=f"This account is registered as '{user.role}'. Please sign in from the {user.role.title()} portal.",
        )

    token = create_access_token({"uid": user.id, "role": user.role})
    return {"token": token, "user": _serialize_user(user)}


@app.get("/api/auth/me")
def auth_me(user: User = Depends(get_current_user)):
    return {"user": _serialize_user(user)}


@app.get("/api/customer/overview")
def customer_overview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role != "customer" or not user.farmer_id:
        raise HTTPException(status_code=403, detail="Customer account required")

    farmer = db.query(Farmer).options(joinedload(Farmer.village), joinedload(Farmer.fields)).get(user.farmer_id)
    bookings = (
        db.query(Booking)
        .options(joinedload(Booking.field), joinedload(Booking.village))
        .filter(Booking.farmer_id == farmer.id)
        .order_by(Booking.created_at.desc())
        .all()
    )
    invoices = (
        db.query(Invoice)
        .filter(Invoice.farmer_id == farmer.id)
        .order_by(Invoice.issued_at.desc())
        .all()
    )
    notifs = (
        db.query(NotificationLog)
        .filter(NotificationLog.farmer_id == farmer.id)
        .order_by(NotificationLog.created_at.desc())
        .limit(15)
        .all()
    )
    return {
        "farmer": {
            "id": farmer.id, "name": farmer.name, "phone": farmer.phone,
            "village_name": farmer.village.name,
            "bigha_to_acre": farmer.village.bigha_to_acre,
            "group_name": farmer.group_name,
            "group_discount_pct": farmer.group_discount_pct,
        },
        "fields": [
            {
                "id": fl.id, "label": fl.label, "area_acres": fl.area_acres,
                "original_value": fl.original_value, "original_unit": fl.original_unit,
            }
            for fl in farmer.fields
        ],
        "bookings": [
            {
                "id": b.id, "booking_code": b.booking_code, "service_type": b.service_type,
                "crop": b.crop, "field_label": b.field.label, "estimated_acres": b.estimated_acres,
                "estimated_total": b.estimated_total, "status": b.status,
                "queue_rank": b.queue_rank, "requested_start": b.requested_start.isoformat(),
            }
            for b in bookings
        ],
        "invoices": [
            {
                "id": i.id, "invoice_number": i.invoice_number, "service_description": i.service_description,
                "total_amount": i.total_amount, "paid_amount": i.paid_amount,
                "due_amount": i.due_amount, "gst_amount": i.gst_amount, "status": i.status,
                "issued_at": i.issued_at.isoformat(),
            }
            for i in invoices
        ],
        "total_due": round(sum(i.due_amount for i in invoices), 2),
        "notifications": [
            {"id": n.id, "message_hindi": n.message_hindi, "created_at": n.created_at.isoformat()}
            for n in notifs
        ],
    }


@app.post("/api/customer/fields")
def customer_add_field(payload: FieldCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role != "customer" or not user.farmer_id:
        raise HTTPException(status_code=403, detail="Customer account required")
    return add_field(user.farmer_id, payload, db)


class CustomerBookingRequest(BaseModel):
    field_id: int
    service_type: str
    crop: str = "Soybean"
    requested_start: Optional[str] = None
    urgency_tier: int = 2


@app.post("/api/customer/bookings")
def customer_create_booking(payload: CustomerBookingRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role != "customer" or not user.farmer_id:
        raise HTTPException(status_code=403, detail="Customer account required")
    fld = db.query(Field).filter(Field.id == payload.field_id, Field.farmer_id == user.farmer_id).first()
    if not fld:
        raise HTTPException(status_code=404, detail="Selected field does not belong to this account")
    return create_booking(
        BookingCreate(
            farmer_id=user.farmer_id,
            field_id=fld.id,
            service_type=payload.service_type,
            crop=payload.crop,
            source_channel="web",
            urgency_tier=payload.urgency_tier,
            requested_start=payload.requested_start,
        ),
        db,
    )


@app.get("/api/vendor/overview")
def vendor_overview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role not in ("vendor", "owner"):
        raise HTTPException(status_code=403, detail="Vendor account required")
    open_breakdowns = db.query(Breakdown).options(joinedload(Breakdown.machine)).filter(Breakdown.status != "resolved").all()
    low_parts = db.query(SparePart).filter(SparePart.quantity_in_stock <= SparePart.min_reorder_level).all()
    active_jobs = (
        db.query(Assignment)
        .options(joinedload(Assignment.booking).joinedload(Booking.farmer), joinedload(Assignment.machine), joinedload(Assignment.target_village))
        .filter(Assignment.status.in_(["scheduled", "active"]))
        .order_by(Assignment.start_time.asc())
        .limit(15)
        .all()
    )
    return {
        "vendor": _serialize_user(user),
        "open_breakdowns": [
            {"id": b.id, "machine_code": b.machine.code, "issue_title": b.issue_title, "severity": b.severity, "reported_at": b.reported_at.isoformat()}
            for b in open_breakdowns
        ],
        "low_parts": [
            {"id": p.id, "sku": p.sku, "name": p.name, "quantity_in_stock": p.quantity_in_stock, "min_reorder_level": p.min_reorder_level}
            for p in low_parts
        ],
        "active_jobs": [
            {
                "id": a.id, "booking_code": a.booking.booking_code, "machine_code": a.machine.code,
                "farmer_name": a.booking.farmer.name, "village_name": a.target_village.name,
                "service_type": a.booking.service_type, "start_time": a.start_time.isoformat(),
            }
            for a in active_jobs
        ],
    }
