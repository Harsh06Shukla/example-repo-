from datetime import datetime, timedelta
from app.algorithms.scheduler import (
    MinHeap,
    HeapEntry,
    VillageInfo,
    ResourceInfo,
    BookingTask,
    ReservationInterval,
    run_two_phase_scheduler,
    build_fair_min_heap,
)
from app.algorithms.spatial import compute_road_travel


def test_min_heap_ordering():
    heap = MinHeap()
    heap.push(HeapEntry(key=(2, 95.0, 100.0, 1), booking_id=1, booking_code="B1"))
    heap.push(HeapEntry(key=(0, 99.0, 200.0, 2), booking_id=2, booking_code="B2"))
    heap.push(HeapEntry(key=(1, 88.0, 150.0, 3), booking_id=3, booking_code="B3"))
    heap.push(HeapEntry(key=(1, 82.0, 180.0, 4), booking_id=4, booking_code="B4"))

    order = [heap.pop().booking_code for _ in range(4)]
    assert order == ["B2", "B4", "B3", "B1"], f"Unexpected Min-Heap pop order: {order}"


def test_anti_queue_jumping_fifo_aging():
    now = datetime(2026, 6, 15, 8, 0, 0)
    early_farmer = BookingTask(
        id=1, booking_code="DH-EARLY", farmer_id=1, farmer_name="Dinesh (Small Farmer)",
        is_sarpanch=False, group_name=None, village_id=1, village_name="Tillor",
        service_type="seed_drill", crop="Soybean", source_channel="phone",
        urgency_tier=1, requested_start=now, window_end=now + timedelta(hours=24),
        estimated_hours=2.0, estimated_acres=2.5, created_at=now - timedelta(hours=12),
    )
    late_cousin = BookingTask(
        id=2, booking_code="DH-COUSIN", farmer_id=2, farmer_name="Sarpanch Cousin",
        is_sarpanch=False, group_name="Tillor", village_id=1, village_name="Tillor",
        service_type="seed_drill", crop="Soybean", source_channel="phone",
        urgency_tier=1, requested_start=now, window_end=now + timedelta(hours=24),
        estimated_hours=2.0, estimated_acres=6.0, created_at=now - timedelta(hours=1),
    )
    heap, _ = build_fair_min_heap([late_cousin, early_farmer], now)
    first = heap.pop()
    assert first.booking_code == "DH-EARLY", "Earlier waiting small farmer must beat later request!"


def test_two_phase_eft_spatial_zero_overlap():
    now = datetime(2026, 6, 15, 6, 0, 0)
    villages = {
        1: VillageInfo(id=1, name="Rau", lat=22.6340, lon=75.8020),
        2: VillageInfo(id=2, name="Pigadambar", lat=22.6204, lon=75.7921),
        3: VillageInfo(id=3, name="Sanwer", lat=22.9769, lon=75.8266),
    }
    machines = [
        ResourceInfo(id=1, code="TR-01", name="T1", resource_type="tractor", status="active", current_village_id=1, avg_speed_kmh=22),
        ResourceInfo(id=2, code="TR-02", name="T2", resource_type="tractor", status="active", current_village_id=3, avg_speed_kmh=22),
    ]
    implements = [
        ResourceInfo(id=10, code="SD-01", name="S1", resource_type="seed_drill", status="active", current_village_id=1, avg_speed_kmh=18),
    ]
    operators = [
        ResourceInfo(id=100, code="OP-01", name="Op1", resource_type="operator", status="available", current_village_id=1, skills=["rotavator", "seed_drill"]),
        ResourceInfo(id=101, code="OP-02", name="Op2", resource_type="operator", status="available", current_village_id=3, skills=["rotavator", "seed_drill"]),
    ]
    tasks = [
        BookingTask(
            id=1, booking_code="B1", farmer_id=1, farmer_name="F1", is_sarpanch=False, group_name=None,
            village_id=2, village_name="Pigadambar", service_type="rotavator", crop="Soybean",
            source_channel="phone", urgency_tier=1, requested_start=now + timedelta(hours=1),
            window_end=now + timedelta(hours=12), estimated_hours=3.0, estimated_acres=4.0,
            created_at=now - timedelta(hours=5),
        ),
        BookingTask(
            id=2, booking_code="B2", farmer_id=2, farmer_name="F2", is_sarpanch=False, group_name=None,
            village_id=3, village_name="Sanwer", service_type="rotavator", crop="Soybean",
            source_channel="phone", urgency_tier=1, requested_start=now + timedelta(hours=1),
            window_end=now + timedelta(hours=12), estimated_hours=3.0, estimated_acres=4.0,
            created_at=now - timedelta(hours=4),
        ),
        BookingTask(
            id=3, booking_code="B3", farmer_id=3, farmer_name="F3", is_sarpanch=False, group_name=None,
            village_id=2, village_name="Pigadambar", service_type="seed_drill", crop="Soybean",
            source_channel="phone", urgency_tier=2, requested_start=now + timedelta(hours=1),
            window_end=now + timedelta(hours=16), estimated_hours=2.0, estimated_acres=3.0,
            created_at=now - timedelta(hours=2),
        ),
    ]
    res = run_two_phase_scheduler(tasks, [], machines, implements, operators, villages, now)
    assert res["metrics"]["overlap_violations"] == 0
    assert res["metrics"]["assigned_count"] == 3
    # B2 at Sanwer should prefer TR-02 (already at Sanwer = 0 km travel!)
    b2 = next(a for a in res["assignments"] if a.booking_code == "B2")
    assert b2.machine_code == "TR-02"
    assert b2.travel_km == 0.0
    # B1 at Pigadambar should prefer TR-01 (close Rau -> Pigadambar)
    b1 = next(a for a in res["assignments"] if a.booking_code == "B1")
    assert b1.machine_code == "TR-01"
    # Verify road travel computation
    km, mins = compute_road_travel(22.6340, 75.8020, 22.9769, 75.8266, 22)
    assert km > 35 and mins > 90
