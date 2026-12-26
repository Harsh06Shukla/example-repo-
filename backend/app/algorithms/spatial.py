import math
from typing import Tuple

# Indore Rural Road Tortuosity Factor (converts straight-line Haversine distance to rural MP road km)
ROAD_FACTOR = 1.32

# Default average road speeds by equipment type (km/h)
MACHINE_SPEED_KMH = {
    "tractor": 22.0,
    "seed_drill": 18.0,
    "straw_reaper": 18.0,
    "harvester": 15.0,
}

# Dharti Depot coordinates (near Rau / Indore South-West highway hub)
DEPOT_COORDS = (22.6340, 75.8020)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance between two GPS coordinates in kilometers."""
    if abs(lat1 - lat2) < 1e-6 and abs(lon1 - lon2) < 1e-6:
        return 0.0
    r = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return r * c


def compute_road_travel(
    lat1: float,
    lon1: float,
    lat2: float,
    lon2: float,
    avg_speed_kmh: float = 22.0,
) -> Tuple[float, int]:
    """
    Returns (road_km, travel_minutes) between two villages.
    Uses Haversine * rural road tortuosity factor + 10 min mobilization buffer for cross-village moves.
    """
    straight = haversine_km(lat1, lon1, lat2, lon2)
    if straight < 0.05:
        return 0.0, 0
    road_km = round(straight * ROAD_FACTOR, 2)
    speed = max(8.0, float(avg_speed_kmh or 20.0))
    minutes = int(math.ceil((road_km / speed) * 60.0)) + 10
    return road_km, minutes
