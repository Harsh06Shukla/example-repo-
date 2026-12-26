"""
Clean Day-1 reference catalog seed for Dharti Agri Rentals (Indore District, MP).

Keeps ONLY operational reference catalogs ready to use:
  - 40 Indore-district villages (with real coordinates & bigha-to-acre factors)
  - 17 heavy machines (8 tractors, 5 seed drills, 2 combine harvesters, 2 straw reapers) — all active, 0 engine hours
  - 10 operators — all available
  - 20 small tools (14 battery sprayers + 6 water pumps) — all available, Good condition
  - 6 spare parts catalog items — ready stock tracking

All transactional / demo tables start COMPLETELY EMPTY (0 rows):
  farmers, fields, bookings, assignments, jobs, job_photos, diesel_logs,
  invoices, payments, wages, deposits, tool_transactions, breakdowns,
  maintenance, expenses, subsidies, fairness_audit_logs, notification_logs.
"""

from sqlalchemy.orm import Session

from .models import Village, Machine, Operator, Tool, SparePart
from .algorithms.spatial import haversine_km, ROAD_FACTOR, DEPOT_COORDS


INDORE_VILLAGES = [
    ("Rau Depot (HQ)", "Indore", 22.6340, 75.8020, 0.625),
    ("Pithampur", "Dhar/Indore", 22.6012, 75.6960, 0.625),
    ("Mhow", "Mhow", 22.5524, 75.7565, 0.625),
    ("Sanwer", "Sanwer", 22.9769, 75.8266, 0.625),
    ("Depalpur", "Depalpur", 22.8529, 75.5427, 0.625),
    ("Hatod", "Hatod", 22.8012, 75.7364, 0.625),
    ("Kshipra", "Sanwer", 22.8548, 75.9502, 0.625),
    ("Mangliya", "Indore", 22.8110, 75.9288, 0.625),
    ("Khudel", "Indore", 22.6710, 76.0285, 0.625),
    ("Kampel", "Indore", 22.6188, 76.0122, 0.625),
    ("Tillor Khurd", "Indore", 22.5920, 75.9225, 0.625),
    ("Tillor Buzurg", "Indore", 22.5675, 75.9480, 0.625),
    ("Ralamandal", "Indore", 22.6512, 75.9102, 0.625),
    ("Tejaji Nagar", "Indore", 22.6531, 75.8698, 0.625),
    ("Simrol", "Mhow", 22.5210, 75.9125, 0.625),
    ("Gawli Palasia", "Mhow", 22.5361, 75.7892, 0.625),
    ("Pigadambar", "Indore", 22.6204, 75.7921, 0.625),
    ("Rangwasa", "Indore", 22.6625, 75.7642, 0.625),
    ("Machal", "Indore", 22.6895, 75.7105, 0.625),
    ("Betma", "Depalpur", 22.6940, 75.6122, 0.625),
    ("Gautampura", "Depalpur", 22.9891, 75.5125, 0.625),
    ("Palia", "Hatod", 22.8390, 75.7755, 0.625),
    ("Kajlana", "Sanwer", 22.9210, 75.8021, 0.625),
    ("Panod", "Sanwer", 22.9001, 75.8855, 0.625),
    ("Dharampuri", "Sanwer", 22.9312, 75.9120, 0.625),
    ("Arandiya", "Indore", 22.7712, 75.9495, 0.625),
    ("Bhawrasla", "Indore", 22.7855, 75.8452, 0.625),
    ("Lasudia Parmar", "Sanwer", 22.8780, 75.8410, 0.625),
    ("Barlai Jagir", "Sanwer", 22.8615, 75.9125, 0.625),
    ("Kankariya", "Depalpur", 22.7905, 75.6052, 0.625),
    ("Atawada", "Depalpur", 22.8325, 75.6540, 0.625),
    ("Nehru Nagar Khurd", "Hatod", 22.7652, 75.7010, 0.625),
    ("Bicholi Hapsi", "Indore", 22.7115, 75.9255, 0.625),
    ("Kanadiya", "Indore", 22.7285, 75.9510, 0.625),
    ("Pedmi", "Indore", 22.6485, 76.0480, 0.625),
    ("Mhowgaon", "Mhow", 22.5670, 75.7365, 0.625),
    ("Kodariya", "Mhow", 22.5480, 75.7290, 0.625),
    ("Manpur", "Mhow", 22.4310, 75.6195, 0.625),
    ("Choral", "Mhow", 22.4412, 75.9185, 0.625),
    ("Hatpipliya", "Indore/Dewas", 22.7685, 76.0680, 0.625),
]


def seed_database(db: Session, force: bool = False) -> None:
    """Seeds only the clean reference catalog (villages, fleet, operators, tools, spare parts)."""
    if not force and db.query(Village).count() > 0:
        return

    # 1. Villages (40 Indore-district villages)
    village_objs = {}
    for name, tehsil, lat, lon, b2a in INDORE_VILLAGES:
        dist = round(haversine_km(DEPOT_COORDS[0], DEPOT_COORDS[1], lat, lon) * ROAD_FACTOR, 1)
        v = Village(
            name=name,
            tehsil=tehsil,
            latitude=lat,
            longitude=lon,
            bigha_to_acre=b2a,
            distance_from_depot_km=dist,
        )
        db.add(v)
        village_objs[name] = v
    db.flush()
    depot_id = village_objs["Rau Depot (HQ)"].id

    # 2. Fleet Catalog: 8 Tractors, 5 Seed Drills, 2 Combine Harvesters, 2 Straw Reapers (all clean/active)
    machines_data = [
        ("TR-01", "Mahindra Arjun 555 DI", "tractor", 1000, "hour", 0.0, 250, 250, "active", 22, 16500, 820000),
        ("TR-02", "Swaraj 744 FE", "tractor", 1000, "hour", 0.0, 250, 250, "active", 22, 14800, 740000),
        ("TR-03", "John Deere 5050D", "tractor", 1000, "hour", 0.0, 250, 250, "active", 24, 18200, 890000),
        ("TR-04", "Sonalika DI 745 III", "tractor", 1000, "hour", 0.0, 250, 250, "active", 21, 14200, 710000),
        ("TR-05", "Massey Ferguson 241", "tractor", 1000, "hour", 0.0, 250, 250, "active", 22, 13800, 690000),
        ("TR-06", "Eicher 485 HD", "tractor", 1000, "hour", 0.0, 250, 250, "active", 21, 13200, 660000),
        ("TR-07", "Kubota MU4501", "tractor", 1000, "hour", 0.0, 250, 250, "active", 23, 17500, 840000),
        ("TR-08", "New Holland 3630 TX", "tractor", 1000, "hour", 0.0, 250, 250, "active", 22, 15900, 780000),
        ("SD-01", "Shaktiman 9-Tyne Seed Drill", "seed_drill", 900, "acre", 0.0, 200, 200, "active", 18, 0, 95000),
        ("SD-02", "Khedut Multi-Crop Drill", "seed_drill", 900, "acre", 0.0, 200, 200, "active", 18, 0, 92000),
        ("SD-03", "Fieldking Zero-Till Drill", "seed_drill", 900, "acre", 0.0, 200, 200, "active", 18, 0, 105000),
        ("SD-04", "Dasmesh Soybean Drill", "seed_drill", 900, "acre", 0.0, 200, 200, "active", 18, 0, 98000),
        ("SD-05", "National 11-Row Drill", "seed_drill", 900, "acre", 0.0, 200, 200, "active", 18, 0, 96000),
        ("CH-01", "Kartar 4000 Combine Harvester", "harvester", 2000, "acre", 0.0, 250, 250, "active", 15, 42000, 2850000),
        ("CH-02", "Preet 987 Self-Propelled", "harvester", 2000, "acre", 0.0, 250, 250, "active", 15, 38000, 2650000),
        ("SR-01", "Vishwakarma Straw Reaper 57\"", "straw_reaper", 600, "acre", 0.0, 200, 200, "active", 18, 0, 310000),
        ("SR-02", "Jagatjit Straw Reaper Pro", "straw_reaper", 600, "acre", 0.0, 200, 200, "active", 18, 0, 325000),
    ]
    for code, name, mtype, rate, runit, ehrs, sint, sdue, status, spd, emi, pcost in machines_data:
        db.add(
            Machine(
                code=code,
                name=name,
                machine_type=mtype,
                rate_amount=rate,
                rate_unit=runit,
                engine_hours=ehrs,
                service_interval_hours=sint,
                next_service_due_hours=sdue,
                status=status,
                home_village_id=depot_id,
                current_village_id=depot_id,
                avg_speed_kmh=spd,
                loan_emi_monthly=0.0,
                purchase_cost=pcost,
            )
        )

    # 3. Operators (10 — all available at depot)
    ops_data = [
        ("OP-01", "Raju Yadav", "9755010001", 160, "rotavator,seed_drill,straw_reaper"),
        ("OP-02", "Bheem Singh", "9755010002", 180, "rotavator,seed_drill,harvester,straw_reaper"),
        ("OP-03", "Santosh Patidar", "9755010003", 155, "rotavator,seed_drill,straw_reaper"),
        ("OP-04", "Karan Malviya", "9755010004", 165, "rotavator,seed_drill"),
        ("OP-05", "Deepak Chouhan", "9755010005", 190, "harvester,rotavator,seed_drill"),
        ("OP-06", "Manish Gurjar", "9755010006", 150, "rotavator,seed_drill,straw_reaper"),
        ("OP-07", "Sunil Parmar", "9755010007", 155, "rotavator,seed_drill"),
        ("OP-08", "Gajendra Verma", "9755010008", 160, "rotavator,seed_drill,straw_reaper"),
        ("OP-09", "Harish Thakur", "9755010009", 155, "rotavator,seed_drill"),
        ("OP-10", "Lakhan Jat", "9755010010", 160, "rotavator,seed_drill,straw_reaper"),
    ]
    for code, name, phone, wage, skills in ops_data:
        db.add(
            Operator(
                code=code,
                name=name,
                phone=phone,
                hourly_wage=wage,
                skills_csv=skills,
                status="available",
                leave_reason=None,
                current_village_id=depot_id,
            )
        )

    # 4. Small Tools Catalog (38 farm tools — all available)
    tool_catalog = [
        ("BT", "Aspee 16L Battery Sprayer", "battery_sprayer", 14, 300.0, 1000.0),
        ("WP", "Kirloskar 2HP Water Pump", "water_pump", 6, 300.0, 1000.0),
        ("BC", "Honda Brush Cutter / Weeder", "brush_cutter", 4, 350.0, 1000.0),
        ("PW", "VST Power Weeder / Inter-Row Tiller", "power_weeder", 4, 500.0, 1500.0),
        ("KS", "Neptune Manual Knapsack Sprayer", "knapsack_sprayer", 3, 200.0, 500.0),
        ("CC", "Portable Chaff / Fodder Cutter", "chaff_cutter", 3, 300.0, 1000.0),
        ("MM", "Digital Grain Moisture & Soil Kit", "moisture_meter", 2, 250.0, 1000.0),
        ("TP", "Heavy-Duty Tarpaulin Sheet (24x18 ft)", "tarpaulin", 2, 150.0, 500.0),
    ]
    for prefix, base_name, ttype, count, rate, dep in tool_catalog:
        for i in range(1, count + 1):
            db.add(
                Tool(
                    code=f"{prefix}-{i:02d}",
                    name=f"{base_name} #{i}",
                    tool_type=ttype,
                    daily_rate=rate,
                    deposit_amount=dep,
                    condition="Good",
                    status="available",
                )
            )

    # 5. Spare Parts Store Catalog (18 stocked agricultural spare parts)
    parts = [
        ("SP-CH-BLT", "Kartar Combine Main Drive Belt B-82", "harvester", 4, 2, 4200),
        ("SP-CH-BRG", "Harvester Drum Bearing 6208", "harvester", 6, 3, 1850),
        ("SP-CH-SVE", "Combine Harvester Concave Sieve Mesh", "harvester", 3, 2, 5400),
        ("SP-CH-CHN", "Combine Harvester Feeder Chain Link Set", "harvester", 5, 2, 2600),
        ("SP-RT-BLD", "Rotavator L-Type Blade Set (42 pcs)", "tractor", 14, 6, 3800),
        ("SP-TR-FLT", "Tractor Diesel + Oil Filter Kit", "tractor", 12, 6, 920),
        ("SP-TR-HYD", "High-Pressure Hydraulic Hose Pipe (1.5m)", "tractor", 8, 4, 1450),
        ("SP-TR-CLT", "Tractor 12-inch Clutch Plate Assembly", "tractor", 4, 2, 4800),
        ("SP-TR-BLT", "Tractor Alternator & Fan Belt Set", "tractor", 10, 4, 580),
        ("SP-SD-PIP", "Seed Drill Flexible Tube Set", "seed_drill", 10, 4, 650),
        ("SP-SD-TYN", "Seed Drill Furrow Opener Boot (Tyne)", "seed_drill", 15, 6, 420),
        ("SP-SR-BLD", "Straw Reaper Cutter Knife Section", "straw_reaper", 8, 4, 1100),
        ("SP-SR-BLT", "Straw Reaper V-Belt B-64", "straw_reaper", 6, 3, 780),
        ("SP-TL-BAT", "Battery Sprayer 12V 12Ah Battery", "battery_sprayer", 8, 3, 1650),
        ("SP-TL-NOZ", "Sprayer Brass Lance & Nozzle Kit", "battery_sprayer", 16, 6, 320),
        ("SP-WP-IMP", "Water Pump Mechanical Seal & Impeller Kit", "water_pump", 6, 3, 890),
        ("SP-GN-OIL", "15W-40 Diesel Engine Oil (20L Bucket)", "tractor", 10, 4, 5600),
        ("SP-GN-GRS", "NLGI-3 Multi-Purpose Grease Pack (5 kg)", "tractor", 12, 5, 1150),
    ]
    for sku, name, ctype, qty, reorder, cost in parts:
        db.add(
            SparePart(
                sku=sku,
                name=name,
                compatible_type=ctype,
                quantity_in_stock=qty,
                min_reorder_level=reorder,
                unit_cost=cost,
            )
        )

    db.commit()
