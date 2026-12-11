from __future__ import annotations

from models import FareBreakdown

BASE_FARE_INR = 60.0
PER_KM_RATE_INR = 18.0
MIN_SOLO_FARE_INR = 120.0
MIN_SHARED_CAB_FARE_INR = 140.0


def compute_solo_fare(distance_km: float) -> float:
    """Compute realistic Indian city cab solo fare in INR."""
    return round(max(MIN_SOLO_FARE_INR, BASE_FARE_INR + PER_KM_RATE_INR * max(0.0, distance_km)), 2)


def compute_distance_weighted_split(
    *,
    solo_a_km: float,
    solo_b_km: float,
    shared_route_km: float,
) -> FareBreakdown:
    """
    Split the total shared cab fare proportionally to each passenger's solo distance.
    Ensures shorter-distance riders pay less than longer-distance riders while both save.
    """
    solo_fare_a = compute_solo_fare(solo_a_km)
    solo_fare_b = compute_solo_fare(solo_b_km)

    total_cab_fare = round(
        max(MIN_SHARED_CAB_FARE_INR, BASE_FARE_INR + PER_KM_RATE_INR * max(0.0, shared_route_km)),
        2,
    )

    denom = solo_a_km + solo_b_km
    weight_a = (solo_a_km / denom) if denom > 0 else 0.5
    shared_fare_a = round(total_cab_fare * weight_a, 2)
    shared_fare_b = round(total_cab_fare - shared_fare_a, 2)

    savings_inr = round(solo_fare_a - shared_fare_a, 2)
    savings_percent = round((savings_inr / solo_fare_a) * 100.0, 1) if solo_fare_a > 0 else 0.0

    return FareBreakdown(
        solo_fare_inr=solo_fare_a,
        shared_fare_inr=shared_fare_a,
        co_passenger_solo_fare_inr=solo_fare_b,
        co_passenger_shared_fare_inr=shared_fare_b,
        total_cab_fare_inr=total_cab_fare,
        savings_inr=savings_inr,
        savings_percent=savings_percent,
        distance_weight_ratio=round(weight_a, 4),
    )
