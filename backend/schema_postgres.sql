-- PostgreSQL Production Schema for Dharti Agri Rentals
-- Faithful to the ER Diagram & Recommended Architecture Specification.
-- Uses btree_gist EXCLUDE constraints to guarantee ZERO double-booking at the DB layer.

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE villages (
    id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    tehsil VARCHAR(100) NOT NULL DEFAULT 'Indore',
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    bigha_to_acre DOUBLE PRECISION NOT NULL DEFAULT 0.625,
    distance_from_depot_km DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE TABLE farmers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(140) NOT NULL,
    phone VARCHAR(20) NOT NULL UNIQUE,
    village_id INT NOT NULL REFERENCES villages(id),
    group_name VARCHAR(120),
    is_sarpanch BOOLEAN NOT NULL DEFAULT FALSE,
    group_discount_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE fields (
    id SERIAL PRIMARY KEY,
    farmer_id INT NOT NULL REFERENCES farmers(id),
    village_id INT NOT NULL REFERENCES villages(id),
    label VARCHAR(120) NOT NULL,
    area_acres DOUBLE PRECISION NOT NULL CHECK (area_acres > 0),
    original_unit VARCHAR(20) NOT NULL DEFAULT 'bigha',
    original_value DOUBLE PRECISION NOT NULL,
    soil_type VARCHAR(60) NOT NULL DEFAULT 'Black Cotton (Kali Mitti)',
    last_crop VARCHAR(60) DEFAULT 'Soybean'
);

CREATE TABLE machines (
    id SERIAL PRIMARY KEY,
    code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    machine_type VARCHAR(40) NOT NULL, -- tractor, seed_drill, harvester, straw_reaper
    rate_amount DOUBLE PRECISION NOT NULL,
    rate_unit VARCHAR(16) NOT NULL, -- hour, acre
    engine_hours DOUBLE PRECISION NOT NULL DEFAULT 0,
    service_interval_hours DOUBLE PRECISION NOT NULL DEFAULT 250,
    next_service_due_hours DOUBLE PRECISION NOT NULL DEFAULT 250,
    status VARCHAR(30) NOT NULL DEFAULT 'active', -- active, breakdown, maintenance
    home_village_id INT NOT NULL REFERENCES villages(id),
    current_village_id INT NOT NULL REFERENCES villages(id),
    avg_speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 22,
    loan_emi_monthly DOUBLE PRECISION NOT NULL DEFAULT 0,
    purchase_cost DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE TABLE operators (
    id SERIAL PRIMARY KEY,
    code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    hourly_wage DOUBLE PRECISION NOT NULL DEFAULT 150,
    skills_csv VARCHAR(200) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'available', -- available, on_leave
    leave_reason VARCHAR(200),
    current_village_id INT NOT NULL REFERENCES villages(id)
);

CREATE TABLE bookings (
    id SERIAL PRIMARY KEY,
    booking_code VARCHAR(30) NOT NULL UNIQUE,
    farmer_id INT NOT NULL REFERENCES farmers(id),
    field_id INT NOT NULL REFERENCES fields(id),
    village_id INT NOT NULL REFERENCES villages(id),
    service_type VARCHAR(40) NOT NULL, -- rotavator, seed_drill, harvester, straw_reaper
    crop VARCHAR(60) NOT NULL,
    source_channel VARCHAR(30) NOT NULL, -- phone, missed_call, whatsapp_voice, sarpanch_bulk, web
    voice_note_transcript TEXT,
    urgency_tier INT NOT NULL DEFAULT 2, -- 0=emergency, 1=weather_critical, 2=standard, 3=flexible
    requested_start TIMESTAMP NOT NULL,
    window_end TIMESTAMP NOT NULL,
    estimated_hours DOUBLE PRECISION NOT NULL,
    estimated_acres DOUBLE PRECISION NOT NULL,
    quoted_rate DOUBLE PRECISION NOT NULL,
    group_discount_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
    estimated_total DOUBLE PRECISION NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'queued', -- queued, waiting, assigned, in_progress, completed, cancelled
    priority_score DOUBLE PRECISION,
    manual_override_reason TEXT,
    parent_harvest_booking_id INT REFERENCES bookings(id),
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE assignments (
    id SERIAL PRIMARY KEY,
    booking_id INT NOT NULL REFERENCES bookings(id),
    machine_id INT NOT NULL REFERENCES machines(id),
    implement_id INT REFERENCES machines(id),
    operator_id INT NOT NULL REFERENCES operators(id),
    origin_village_id INT NOT NULL REFERENCES villages(id),
    target_village_id INT NOT NULL REFERENCES villages(id),
    travel_km DOUBLE PRECISION NOT NULL DEFAULT 0,
    travel_minutes INT NOT NULL DEFAULT 0,
    depart_time TIMESTAMP NOT NULL,
    start_time TIMESTAMP NOT NULL,
    end_time TIMESTAMP NOT NULL,
    eft_score DOUBLE PRECISION NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'scheduled', -- scheduled, active, completed, cancelled
    -- PostgreSQL strict zero-overlap guarantee at DB level:
    CONSTRAINT no_machine_overlap EXCLUDE USING gist (
        machine_id WITH =,
        tsrange(depart_time, end_time, '[)') WITH &&
    ) WHERE (status IN ('scheduled', 'active')),
    CONSTRAINT no_operator_overlap EXCLUDE USING gist (
        operator_id WITH =,
        tsrange(depart_time, end_time, '[)') WITH &&
    ) WHERE (status IN ('scheduled', 'active'))
);

CREATE TABLE jobs (
    id SERIAL PRIMARY KEY,
    booking_id INT NOT NULL UNIQUE REFERENCES bookings(id),
    assignment_id INT NOT NULL REFERENCES assignments(id),
    start_meter_hours DOUBLE PRECISION,
    end_meter_hours DOUBLE PRECISION,
    stuck_deduction_hours DOUBLE PRECISION NOT NULL DEFAULT 0,
    billable_hours DOUBLE PRECISION,
    actual_acres DOUBLE PRECISION,
    farmer_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    farmer_signature_data TEXT,
    started_at TIMESTAMP,
    completed_at TIMESTAMP,
    notes TEXT,
    synced_from_offline BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE job_photos (
    id SERIAL PRIMARY KEY,
    job_id INT NOT NULL REFERENCES jobs(id),
    photo_type VARCHAR(30) NOT NULL DEFAULT 'completion',
    image_data TEXT NOT NULL,
    caption VARCHAR(200),
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE diesel_logs (
    id SERIAL PRIMARY KEY,
    machine_id INT NOT NULL REFERENCES machines(id),
    job_id INT REFERENCES jobs(id),
    liters DOUBLE PRECISION NOT NULL,
    cost_per_liter DOUBLE PRECISION NOT NULL DEFAULT 94.5,
    total_cost DOUBLE PRECISION NOT NULL,
    meter_hours DOUBLE PRECISION,
    station_note VARCHAR(160),
    logged_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE invoices (
    id SERIAL PRIMARY KEY,
    invoice_number VARCHAR(40) NOT NULL UNIQUE,
    farmer_id INT NOT NULL REFERENCES farmers(id),
    booking_id INT REFERENCES bookings(id),
    job_id INT REFERENCES jobs(id),
    service_description VARCHAR(240) NOT NULL,
    quantity DOUBLE PRECISION NOT NULL,
    unit VARCHAR(20) NOT NULL,
    unit_rate DOUBLE PRECISION NOT NULL,
    discount_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    gst_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
    gst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    total_amount DOUBLE PRECISION NOT NULL,
    paid_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    due_amount DOUBLE PRECISION NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'unpaid', -- unpaid, partial, paid
    season VARCHAR(40) NOT NULL DEFAULT 'Kharif 2026',
    issued_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE payments (
    id SERIAL PRIMARY KEY,
    invoice_id INT NOT NULL REFERENCES invoices(id),
    amount DOUBLE PRECISION NOT NULL,
    mode VARCHAR(30) NOT NULL, -- cash, upi, mandi_credit
    reference_note VARCHAR(160),
    paid_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE wages (
    id SERIAL PRIMARY KEY,
    operator_id INT NOT NULL REFERENCES operators(id),
    job_id INT REFERENCES jobs(id),
    hours_worked DOUBLE PRECISION NOT NULL,
    hourly_rate DOUBLE PRECISION NOT NULL,
    total_wage DOUBLE PRECISION NOT NULL,
    paid BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE tools (
    id SERIAL PRIMARY KEY,
    code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    tool_type VARCHAR(40) NOT NULL, -- battery_sprayer, water_pump
    daily_rate DOUBLE PRECISION NOT NULL DEFAULT 300,
    deposit_amount DOUBLE PRECISION NOT NULL DEFAULT 1000,
    condition VARCHAR(40) NOT NULL DEFAULT 'Good',
    status VARCHAR(30) NOT NULL DEFAULT 'available' -- available, rented, damaged
);

CREATE TABLE deposits (
    id SERIAL PRIMARY KEY,
    farmer_id INT NOT NULL REFERENCES farmers(id),
    amount_collected DOUBLE PRECISION NOT NULL,
    damage_deducted DOUBLE PRECISION NOT NULL DEFAULT 0,
    late_fee_adjusted DOUBLE PRECISION NOT NULL DEFAULT 0,
    amount_refunded DOUBLE PRECISION NOT NULL DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'held' -- held, settled
);

CREATE TABLE tool_transactions (
    id SERIAL PRIMARY KEY,
    tool_id INT NOT NULL REFERENCES tools(id),
    farmer_id INT NOT NULL REFERENCES farmers(id),
    deposit_id INT NOT NULL REFERENCES deposits(id),
    checkout_date TIMESTAMP NOT NULL,
    expected_return_date TIMESTAMP NOT NULL,
    actual_return_date TIMESTAMP,
    checkout_condition VARCHAR(80) NOT NULL,
    return_condition VARCHAR(80),
    damage_description VARCHAR(240),
    damage_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
    rental_days INT NOT NULL DEFAULT 1,
    late_days INT NOT NULL DEFAULT 0,
    rental_charge DOUBLE PRECISION NOT NULL DEFAULT 0,
    late_fee DOUBLE PRECISION NOT NULL DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'checked_out' -- checked_out, overdue, returned
);

CREATE TABLE breakdowns (
    id SERIAL PRIMARY KEY,
    machine_id INT NOT NULL REFERENCES machines(id),
    job_id INT REFERENCES jobs(id),
    issue_title VARCHAR(160) NOT NULL,
    description TEXT,
    severity VARCHAR(20) NOT NULL DEFAULT 'critical',
    mechanic_notified BOOLEAN NOT NULL DEFAULT TRUE,
    farmers_notified_count INT NOT NULL DEFAULT 0,
    repair_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL DEFAULT 'open', -- open, repairing, resolved
    reported_at TIMESTAMP NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMP
);

CREATE TABLE maintenance (
    id SERIAL PRIMARY KEY,
    machine_id INT NOT NULL REFERENCES machines(id),
    service_type VARCHAR(100) NOT NULL,
    engine_hours_at_service DOUBLE PRECISION NOT NULL,
    cost DOUBLE PRECISION NOT NULL,
    notes VARCHAR(240),
    performed_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE expenses (
    id SERIAL PRIMARY KEY,
    machine_id INT REFERENCES machines(id),
    category VARCHAR(40) NOT NULL, -- diesel, maintenance, spare_part, loan_emi, wage, other
    amount DOUBLE PRECISION NOT NULL,
    description VARCHAR(200),
    expense_date TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE subsidies (
    id SERIAL PRIMARY KEY,
    machine_id INT NOT NULL REFERENCES machines(id),
    scheme_name VARCHAR(160) NOT NULL,
    purchase_cost DOUBLE PRECISION NOT NULL,
    subsidy_pct DOUBLE PRECISION NOT NULL DEFAULT 40,
    claim_amount DOUBLE PRECISION NOT NULL,
    received_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    status VARCHAR(40) NOT NULL DEFAULT 'Applied',
    reference_number VARCHAR(80),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    role VARCHAR(20) NOT NULL CHECK (role IN ('owner', 'vendor', 'customer')),
    name VARCHAR(140) NOT NULL,
    phone VARCHAR(20) NOT NULL UNIQUE,
    email VARCHAR(160) UNIQUE,
    password_hash VARCHAR(128) NOT NULL,
    password_salt VARCHAR(64) NOT NULL,
    vendor_type VARCHAR(60),
    business_name VARCHAR(160),
    village_id INT REFERENCES villages(id),
    farmer_id INT REFERENCES farmers(id),
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
