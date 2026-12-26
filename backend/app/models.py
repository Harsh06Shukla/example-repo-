from datetime import datetime
from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    Boolean,
    DateTime,
    Text,
    ForeignKey,
)
from sqlalchemy.orm import relationship
from .database import Base


class Village(Base):
    __tablename__ = "villages"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), unique=True, nullable=False, index=True)
    tehsil = Column(String(100), nullable=False, default="Indore")
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    bigha_to_acre = Column(Float, nullable=False, default=0.625)
    distance_from_depot_km = Column(Float, nullable=False, default=0.0)


class Farmer(Base):
    __tablename__ = "farmers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(140), nullable=False, index=True)
    phone = Column(String(20), unique=True, nullable=False, index=True)
    village_id = Column(Integer, ForeignKey("villages.id"), nullable=False)
    group_name = Column(String(120), nullable=True)
    is_sarpanch = Column(Boolean, nullable=False, default=False)
    group_discount_pct = Column(Float, nullable=False, default=0.0)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    village = relationship("Village")
    fields = relationship("Field", back_populates="farmer", cascade="all, delete-orphan")


class Field(Base):
    __tablename__ = "fields"

    id = Column(Integer, primary_key=True, index=True)
    farmer_id = Column(Integer, ForeignKey("farmers.id"), nullable=False)
    village_id = Column(Integer, ForeignKey("villages.id"), nullable=False)
    label = Column(String(120), nullable=False)
    area_acres = Column(Float, nullable=False)
    original_unit = Column(String(20), nullable=False, default="bigha")
    original_value = Column(Float, nullable=False)
    soil_type = Column(String(60), nullable=False, default="Black Cotton (Kali Mitti)")
    last_crop = Column(String(60), nullable=True, default="Soybean")

    farmer = relationship("Farmer", back_populates="fields")
    village = relationship("Village")


class Machine(Base):
    __tablename__ = "machines"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(20), unique=True, nullable=False, index=True)
    name = Column(String(120), nullable=False)
    machine_type = Column(String(40), nullable=False, index=True)  # tractor, seed_drill, harvester, straw_reaper
    rate_amount = Column(Float, nullable=False)
    rate_unit = Column(String(16), nullable=False)  # hour, acre
    engine_hours = Column(Float, nullable=False, default=0.0)
    service_interval_hours = Column(Float, nullable=False, default=250.0)
    next_service_due_hours = Column(Float, nullable=False, default=250.0)
    status = Column(String(30), nullable=False, default="active")  # active, breakdown, maintenance
    home_village_id = Column(Integer, ForeignKey("villages.id"), nullable=False)
    current_village_id = Column(Integer, ForeignKey("villages.id"), nullable=False)
    avg_speed_kmh = Column(Float, nullable=False, default=22.0)
    loan_emi_monthly = Column(Float, nullable=False, default=0.0)
    purchase_cost = Column(Float, nullable=False, default=0.0)

    home_village = relationship("Village", foreign_keys=[home_village_id])
    current_village = relationship("Village", foreign_keys=[current_village_id])


class Operator(Base):
    __tablename__ = "operators"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(20), unique=True, nullable=False, index=True)
    name = Column(String(120), nullable=False)
    phone = Column(String(20), nullable=False)
    hourly_wage = Column(Float, nullable=False, default=150.0)
    skills_csv = Column(String(200), nullable=False)  # rotavator,seed_drill,harvester,straw_reaper
    status = Column(String(30), nullable=False, default="available")  # available, on_leave
    leave_reason = Column(String(200), nullable=True)
    current_village_id = Column(Integer, ForeignKey("villages.id"), nullable=False)

    current_village = relationship("Village")


class Booking(Base):
    __tablename__ = "bookings"

    id = Column(Integer, primary_key=True, index=True)
    booking_code = Column(String(30), unique=True, nullable=False, index=True)
    farmer_id = Column(Integer, ForeignKey("farmers.id"), nullable=False)
    field_id = Column(Integer, ForeignKey("fields.id"), nullable=False)
    village_id = Column(Integer, ForeignKey("villages.id"), nullable=False)
    service_type = Column(String(40), nullable=False, index=True)  # rotavator, seed_drill, harvester, straw_reaper
    crop = Column(String(60), nullable=False)
    source_channel = Column(String(30), nullable=False, default="phone")  # phone, missed_call, whatsapp_voice, sarpanch_bulk, web
    voice_note_transcript = Column(Text, nullable=True)
    urgency_tier = Column(Integer, nullable=False, default=2)  # 0=emergency, 1=weather_critical, 2=standard, 3=flexible
    requested_start = Column(DateTime, nullable=False)
    window_end = Column(DateTime, nullable=False)
    estimated_hours = Column(Float, nullable=False)
    estimated_acres = Column(Float, nullable=False)
    quoted_rate = Column(Float, nullable=False)
    group_discount_pct = Column(Float, nullable=False, default=0.0)
    estimated_total = Column(Float, nullable=False)
    status = Column(String(30), nullable=False, default="queued", index=True)  # queued, waiting, assigned, in_progress, completed, cancelled
    waiting_reason = Column(String(240), nullable=True)
    priority_score = Column(Float, nullable=True)
    queue_rank = Column(Integer, nullable=True)
    manual_override_reason = Column(Text, nullable=True)
    parent_harvest_booking_id = Column(Integer, ForeignKey("bookings.id"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    farmer = relationship("Farmer")
    field = relationship("Field")
    village = relationship("Village")


class Assignment(Base):
    __tablename__ = "assignments"

    id = Column(Integer, primary_key=True, index=True)
    booking_id = Column(Integer, ForeignKey("bookings.id"), nullable=False, index=True)
    machine_id = Column(Integer, ForeignKey("machines.id"), nullable=False, index=True)
    implement_id = Column(Integer, ForeignKey("machines.id"), nullable=True)
    operator_id = Column(Integer, ForeignKey("operators.id"), nullable=False, index=True)
    origin_village_id = Column(Integer, ForeignKey("villages.id"), nullable=False)
    target_village_id = Column(Integer, ForeignKey("villages.id"), nullable=False)
    travel_km = Column(Float, nullable=False, default=0.0)
    travel_minutes = Column(Integer, nullable=False, default=0)
    depart_time = Column(DateTime, nullable=False)
    start_time = Column(DateTime, nullable=False)
    end_time = Column(DateTime, nullable=False)
    eft_score = Column(Float, nullable=False, default=0.0)
    status = Column(String(30), nullable=False, default="scheduled")  # scheduled, active, completed, cancelled

    booking = relationship("Booking")
    machine = relationship("Machine", foreign_keys=[machine_id])
    implement = relationship("Machine", foreign_keys=[implement_id])
    operator = relationship("Operator")
    origin_village = relationship("Village", foreign_keys=[origin_village_id])
    target_village = relationship("Village", foreign_keys=[target_village_id])


class Job(Base):
    __tablename__ = "jobs"

    id = Column(Integer, primary_key=True, index=True)
    booking_id = Column(Integer, ForeignKey("bookings.id"), unique=True, nullable=False)
    assignment_id = Column(Integer, ForeignKey("assignments.id"), nullable=False)
    start_meter_hours = Column(Float, nullable=True)
    end_meter_hours = Column(Float, nullable=True)
    stuck_deduction_hours = Column(Float, nullable=False, default=0.0)
    billable_hours = Column(Float, nullable=True)
    actual_acres = Column(Float, nullable=True)
    farmer_confirmed = Column(Boolean, nullable=False, default=False)
    farmer_signature_data = Column(Text, nullable=True)
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    notes = Column(Text, nullable=True)
    synced_from_offline = Column(Boolean, nullable=False, default=False)

    booking = relationship("Booking")
    assignment = relationship("Assignment")
    photos = relationship("JobPhoto", back_populates="job", cascade="all, delete-orphan")


class JobPhoto(Base):
    __tablename__ = "job_photos"

    id = Column(Integer, primary_key=True, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id"), nullable=False)
    photo_type = Column(String(30), nullable=False, default="completion")
    image_data = Column(Text, nullable=False)
    caption = Column(String(200), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    job = relationship("Job", back_populates="photos")


class DieselLog(Base):
    __tablename__ = "diesel_logs"

    id = Column(Integer, primary_key=True, index=True)
    machine_id = Column(Integer, ForeignKey("machines.id"), nullable=False)
    job_id = Column(Integer, ForeignKey("jobs.id"), nullable=True)
    liters = Column(Float, nullable=False)
    cost_per_liter = Column(Float, nullable=False, default=94.5)
    total_cost = Column(Float, nullable=False)
    meter_hours = Column(Float, nullable=True)
    station_note = Column(String(160), nullable=True)
    logged_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    machine = relationship("Machine")


class Invoice(Base):
    __tablename__ = "invoices"

    id = Column(Integer, primary_key=True, index=True)
    invoice_number = Column(String(40), unique=True, nullable=False, index=True)
    farmer_id = Column(Integer, ForeignKey("farmers.id"), nullable=False)
    booking_id = Column(Integer, ForeignKey("bookings.id"), nullable=True)
    job_id = Column(Integer, ForeignKey("jobs.id"), nullable=True)
    service_description = Column(String(240), nullable=False)
    quantity = Column(Float, nullable=False)
    unit = Column(String(20), nullable=False)
    unit_rate = Column(Float, nullable=False)
    discount_amount = Column(Float, nullable=False, default=0.0)
    gst_rate = Column(Float, nullable=False, default=0.0)
    gst_amount = Column(Float, nullable=False, default=0.0)
    total_amount = Column(Float, nullable=False)
    paid_amount = Column(Float, nullable=False, default=0.0)
    due_amount = Column(Float, nullable=False)
    status = Column(String(24), nullable=False, default="unpaid")  # unpaid, partial, paid
    season = Column(String(40), nullable=False, default="Kharif 2026")
    issued_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    farmer = relationship("Farmer")
    payments = relationship("Payment", back_populates="invoice", cascade="all, delete-orphan")


class Payment(Base):
    __tablename__ = "payments"

    id = Column(Integer, primary_key=True, index=True)
    invoice_id = Column(Integer, ForeignKey("invoices.id"), nullable=False)
    amount = Column(Float, nullable=False)
    mode = Column(String(30), nullable=False)  # cash, upi, mandi_credit
    reference_note = Column(String(160), nullable=True)
    paid_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    invoice = relationship("Invoice", back_populates="payments")


class Wage(Base):
    __tablename__ = "wages"

    id = Column(Integer, primary_key=True, index=True)
    operator_id = Column(Integer, ForeignKey("operators.id"), nullable=False)
    job_id = Column(Integer, ForeignKey("jobs.id"), nullable=True)
    hours_worked = Column(Float, nullable=False)
    hourly_rate = Column(Float, nullable=False)
    total_wage = Column(Float, nullable=False)
    paid = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    operator = relationship("Operator")


class Tool(Base):
    __tablename__ = "tools"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(20), unique=True, nullable=False)
    name = Column(String(120), nullable=False)
    tool_type = Column(String(40), nullable=False)  # battery_sprayer, water_pump
    daily_rate = Column(Float, nullable=False, default=300.0)
    deposit_amount = Column(Float, nullable=False, default=1000.0)
    condition = Column(String(40), nullable=False, default="Good")
    status = Column(String(30), nullable=False, default="available")  # available, rented, damaged


class Deposit(Base):
    __tablename__ = "deposits"

    id = Column(Integer, primary_key=True, index=True)
    farmer_id = Column(Integer, ForeignKey("farmers.id"), nullable=False)
    amount_collected = Column(Float, nullable=False)
    damage_deducted = Column(Float, nullable=False, default=0.0)
    late_fee_adjusted = Column(Float, nullable=False, default=0.0)
    amount_refunded = Column(Float, nullable=False, default=0.0)
    status = Column(String(30), nullable=False, default="held")  # held, settled

    farmer = relationship("Farmer")


class ToolTransaction(Base):
    __tablename__ = "tool_transactions"

    id = Column(Integer, primary_key=True, index=True)
    tool_id = Column(Integer, ForeignKey("tools.id"), nullable=False)
    farmer_id = Column(Integer, ForeignKey("farmers.id"), nullable=False)
    deposit_id = Column(Integer, ForeignKey("deposits.id"), nullable=False)
    checkout_date = Column(DateTime, nullable=False, default=datetime.utcnow)
    expected_return_date = Column(DateTime, nullable=False)
    actual_return_date = Column(DateTime, nullable=True)
    checkout_condition = Column(String(80), nullable=False, default="Good")
    return_condition = Column(String(80), nullable=True)
    damage_description = Column(String(240), nullable=True)
    damage_cost = Column(Float, nullable=False, default=0.0)
    rental_days = Column(Integer, nullable=False, default=1)
    late_days = Column(Integer, nullable=False, default=0)
    rental_charge = Column(Float, nullable=False, default=0.0)
    late_fee = Column(Float, nullable=False, default=0.0)
    status = Column(String(30), nullable=False, default="checked_out")  # checked_out, overdue, returned

    tool = relationship("Tool")
    farmer = relationship("Farmer")
    deposit = relationship("Deposit")


class Breakdown(Base):
    __tablename__ = "breakdowns"

    id = Column(Integer, primary_key=True, index=True)
    machine_id = Column(Integer, ForeignKey("machines.id"), nullable=False)
    job_id = Column(Integer, ForeignKey("jobs.id"), nullable=True)
    issue_title = Column(String(160), nullable=False)
    description = Column(Text, nullable=True)
    severity = Column(String(20), nullable=False, default="critical")
    mechanic_notified = Column(Boolean, nullable=False, default=True)
    farmers_notified_count = Column(Integer, nullable=False, default=0)
    repair_cost = Column(Float, nullable=False, default=0.0)
    status = Column(String(24), nullable=False, default="open")  # open, repairing, resolved
    reported_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    resolved_at = Column(DateTime, nullable=True)

    machine = relationship("Machine")


class SparePart(Base):
    __tablename__ = "spare_parts"

    id = Column(Integer, primary_key=True, index=True)
    sku = Column(String(30), unique=True, nullable=False)
    name = Column(String(140), nullable=False)
    compatible_type = Column(String(40), nullable=False)
    quantity_in_stock = Column(Integer, nullable=False, default=0)
    min_reorder_level = Column(Integer, nullable=False, default=2)
    unit_cost = Column(Float, nullable=False, default=0.0)


class Maintenance(Base):
    __tablename__ = "maintenance"

    id = Column(Integer, primary_key=True, index=True)
    machine_id = Column(Integer, ForeignKey("machines.id"), nullable=False)
    service_type = Column(String(100), nullable=False)
    engine_hours_at_service = Column(Float, nullable=False)
    cost = Column(Float, nullable=False)
    notes = Column(String(240), nullable=True)
    performed_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    machine = relationship("Machine")


class Expense(Base):
    __tablename__ = "expenses"

    id = Column(Integer, primary_key=True, index=True)
    machine_id = Column(Integer, ForeignKey("machines.id"), nullable=True)
    category = Column(String(40), nullable=False)  # diesel, maintenance, spare_part, loan_emi, wage, other
    amount = Column(Float, nullable=False)
    description = Column(String(200), nullable=True)
    expense_date = Column(DateTime, nullable=False, default=datetime.utcnow)

    machine = relationship("Machine")


class Subsidy(Base):
    __tablename__ = "subsidies"

    id = Column(Integer, primary_key=True, index=True)
    machine_id = Column(Integer, ForeignKey("machines.id"), nullable=False)
    scheme_name = Column(String(160), nullable=False)
    purchase_cost = Column(Float, nullable=False)
    subsidy_pct = Column(Float, nullable=False, default=40.0)
    claim_amount = Column(Float, nullable=False)
    received_amount = Column(Float, nullable=False, default=0.0)
    status = Column(String(40), nullable=False, default="Applied")  # Applied, Verified, Inspection, Disbursed
    reference_number = Column(String(80), nullable=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    machine = relationship("Machine")


class FairnessAuditLog(Base):
    __tablename__ = "fairness_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    booking_id = Column(Integer, ForeignKey("bookings.id"), nullable=True)
    event_type = Column(String(50), nullable=False)  # queue_jump_blocked, emergency_bump, breakdown_reprioritize, heap_dispatch
    actor = Column(String(120), nullable=False)
    reason = Column(Text, nullable=False)
    old_score = Column(Float, nullable=True)
    new_score = Column(Float, nullable=True)
    blocked = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class NotificationLog(Base):
    __tablename__ = "notification_logs"

    id = Column(Integer, primary_key=True, index=True)
    farmer_id = Column(Integer, ForeignKey("farmers.id"), nullable=True)
    booking_id = Column(Integer, ForeignKey("bookings.id"), nullable=True)
    channel = Column(String(30), nullable=False, default="whatsapp_hindi")  # whatsapp_hindi, sms_hindi, mechanic_alert
    recipient = Column(String(120), nullable=False)
    message_hindi = Column(Text, nullable=False)
    status = Column(String(24), nullable=False, default="sent")
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    role = Column(String(20), nullable=False, index=True)  # owner, vendor, customer
    name = Column(String(140), nullable=False)
    phone = Column(String(20), unique=True, nullable=False, index=True)
    email = Column(String(160), unique=True, nullable=True, index=True)
    password_hash = Column(String(128), nullable=False)
    password_salt = Column(String(64), nullable=False)
    vendor_type = Column(String(60), nullable=True)  # operator, mechanic, parts_supplier, fuel_partner
    business_name = Column(String(160), nullable=True)
    village_id = Column(Integer, ForeignKey("villages.id"), nullable=True)
    farmer_id = Column(Integer, ForeignKey("farmers.id"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    village = relationship("Village")
    farmer = relationship("Farmer")
