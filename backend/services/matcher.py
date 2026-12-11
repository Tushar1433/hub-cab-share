from __future__ import annotations

import re
from datetime import timedelta
import httpx

from config import Settings, get_settings
from database import DatabaseStore
from models import FindMatchesResponse, MatchCandidate, RideRequest, ensure_utc
from services.fare import compute_distance_weighted_split
from services.geo_osrm import RouteResult, evaluate_shared_detour
from services.private_options import get_private_options_for_request


def _normalize_phone(phone: str) -> str:
    """Normalize phone numbers to last 10 digits (or stripped digits) to prevent self-matching."""
    digits = re.sub(r"\D", "", phone or "")
    return digits[-10:] if len(digits) >= 10 else digits


def _normalize_locality(name: str) -> str:
    """Normalize locality string by stripping punctuation and collapsing whitespace."""
    cleaned = re.sub(r"[/\-,.|]+", " ", (name or "").lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def dedupe_drop_order(stops: list[str]) -> list[str]:
    """Remove consecutive identical or normalized-equivalent locality names."""
    result: list[str] = []
    for stop in stops:
        norm = _normalize_locality(stop)
        if not norm:
            continue
        if result and _normalize_locality(result[-1]) == norm:
            continue
        result.append(stop)
    return result


def is_same_user(req_a: RideRequest, req_b: RideRequest) -> bool:
    """Prevent self-matching by user_id or normalized phone number."""
    if req_a.passenger.user_id and req_a.passenger.user_id == req_b.passenger.user_id:
        return True
    phone_a = _normalize_phone(req_a.passenger.phone)
    phone_b = _normalize_phone(req_b.passenger.phone)
    return bool(phone_a and phone_b and phone_a == phone_b)


def compute_window_overlap_minutes(req_a: RideRequest, req_b: RideRequest) -> int:
    """
    Calculate overlap (in minutes) between two arrival waiting windows:
    [arrival_time, arrival_time + window_minutes].
    Returns -1 if the windows do not overlap.
    """
    start_a = ensure_utc(req_a.arrival_time)
    end_a = start_a + timedelta(minutes=req_a.window_minutes)
    start_b = ensure_utc(req_b.arrival_time)
    end_b = start_b + timedelta(minutes=req_b.window_minutes)

    overlap_start = max(start_a, start_b)
    overlap_end = min(end_a, end_b)
    if overlap_end < overlap_start:
        return -1
    return int((overlap_end - overlap_start).total_seconds() // 60)


def is_women_only_compatible(req_a: RideRequest, req_b: RideRequest) -> bool:
    """Enforce bilateral women-only safety constraint."""
    if req_a.women_only and req_b.passenger.gender != "female":
        return False
    if req_b.women_only and req_a.passenger.gender != "female":
        return False
    return True


def compute_match_score(
    *,
    detour_km: float,
    max_detour_km: float,
    overlap_minutes: int,
    savings_percent: float,
    verified: bool,
) -> float:
    """Compute a 0-100 ranking score favoring minimal detour, strong savings, and time overlap."""
    detour_score = max(0.0, 1.0 - (detour_km / max(max_detour_km, 0.1))) * 45.0
    savings_score = min(max(savings_percent, 0.0), 60.0) / 60.0 * 30.0
    overlap_score = min(max(overlap_minutes, 0), 45) / 45.0 * 15.0
    trust_score = 10.0 if verified else 0.0
    return round(min(100.0, detour_score + savings_score + overlap_score + trust_score), 1)


async def find_matches_for_request(
    request_id: str,
    store: DatabaseStore,
    settings: Settings | None = None,
) -> FindMatchesResponse | None:
    """
    Run the full HubRide co-passenger matching pipeline for a ride request:
    1. Same transit hub & shared ride mode
    2. Geospatial proximity (MongoDB 2dsphere $geoNear / Haversine fallback)
    3. Overlapping arrival waiting window
    4. Bilateral women-only compatibility
    5. Combined luggage capacity <= 4 units
    6. OSRM public API route-detour <= 2.5 km
    7. Distance-weighted fair fare split
    """
    cfg = settings or get_settings()
    target = await store.get_request(request_id)
    if target is None:
        return None

    hub = await store.get_hub(target.hub_id)
    hub_name = hub.name if hub else (target.hub_name or target.hub_id)
    if hub is None:
        return FindMatchesResponse(
            request_id=target.id,
            hub_id=target.hub_id,
            hub_name=hub_name,
            ride_mode=target.ride_mode,
            total_candidates_evaluated=0,
            matches_found=0,
            max_detour_km=cfg.max_detour_km,
            max_luggage_units=cfg.max_cab_luggage_units,
            message=f"Transit hub '{target.hub_id}' not found.",
            matches=[],
        )

    if target.ride_mode == "private":
        private_opts = await get_private_options_for_request(hub=hub, req=target)
        return FindMatchesResponse(
            request_id=target.id,
            hub_id=target.hub_id,
            hub_name=hub_name,
            ride_mode=target.ride_mode,
            total_candidates_evaluated=0,
            matches_found=0,
            max_detour_km=cfg.max_detour_km,
            max_luggage_units=cfg.max_cab_luggage_units,
            message="Private cab mode selected; direct route and solo cab options ready.",
            matches=[],
            private_options=private_opts,
        )

    nearby = await store.find_nearby_shared_requests(
        exclude_request_id=target.id,
        hub_id=target.hub_id,
        center_lat=target.drop_location.lat,
        center_lng=target.drop_location.lng,
        max_distance_km=cfg.geo_proximity_km,
    )

    hub_coords = (hub.lat, hub.lng)
    target_coords = (target.drop_location.lat, target.drop_location.lng)
    route_cache: dict[tuple[tuple[float, float], ...], RouteResult] = {}
    matches: list[MatchCandidate] = []
    evaluated_count = 0

    async with httpx.AsyncClient() as http_client:
        for candidate, geo_dist_km in nearby:
            # 0. Prevent self-matching (same user_id or normalized phone)
            if is_same_user(target, candidate):
                continue

            evaluated_count += 1

            # 1. Arrival window overlap check
            overlap_minutes = compute_window_overlap_minutes(target, candidate)
            if overlap_minutes < 0:
                continue

            # 2. Women-only safety check
            if not is_women_only_compatible(target, candidate):
                continue

            # 3. Combined luggage capacity check (<= 4 units)
            combined_luggage = target.luggage_units + candidate.luggage_units
            if combined_luggage > cfg.max_cab_luggage_units:
                continue

            # 4. OSRM public API route-detour check (<= 2.5 km)
            route_eval = await evaluate_shared_detour(
                hub_coords=hub_coords,
                drop_a_coords=target_coords,
                drop_a_name=target.drop_location.name,
                drop_b_coords=(candidate.drop_location.lat, candidate.drop_location.lng),
                drop_b_name=candidate.drop_location.name,
                client=http_client,
                cache=route_cache,
            )

            detour_km = route_eval["detour_km"]
            if detour_km > cfg.max_detour_km:
                continue

            # 5. Distance-weighted fair fare split
            fare = compute_distance_weighted_split(
                solo_a_km=route_eval["solo_a_km"],
                solo_b_km=route_eval["solo_b_km"],
                shared_route_km=route_eval["shared_distance_km"],
            )

            score = compute_match_score(
                detour_km=detour_km,
                max_detour_km=cfg.max_detour_km,
                overlap_minutes=overlap_minutes,
                savings_percent=fare.savings_percent,
                verified=candidate.passenger.verified,
            )

            matches.append(
                MatchCandidate(
                    group_id=f"grp_{candidate.id}",
                    matched_request_id=candidate.id,
                    passenger=candidate.passenger,
                    drop_location=candidate.drop_location,
                    arrival_time=candidate.arrival_time,
                    window_minutes=candidate.window_minutes,
                    overlap_minutes=overlap_minutes,
                    luggage_units=candidate.luggage_units,
                    combined_luggage_units=combined_luggage,
                    women_only=candidate.women_only,
                    geospatial_distance_km=geo_dist_km,
                    detour_km=detour_km,
                    solo_distance_km=route_eval["solo_a_km"],
                    shared_route_distance_km=route_eval["shared_distance_km"],
                    drop_order=dedupe_drop_order(route_eval["drop_order"]),
                    route_source=route_eval["route_source"],
                    route_geometry=route_eval["route_geometry"],
                    fare=fare,
                    match_score=score,
                )
            )

    matches.sort(key=lambda m: (-m.match_score, m.detour_km, -m.fare.savings_percent))

    msg = (
        f"Found {len(matches)} compatible co-passenger match(es) within {cfg.max_detour_km} km detour."
        if matches
        else "No compatible co-passenger matches found within current constraints."
    )

    return FindMatchesResponse(
        request_id=target.id,
        hub_id=target.hub_id,
        hub_name=hub_name,
        ride_mode=target.ride_mode,
        total_candidates_evaluated=evaluated_count,
        matches_found=len(matches),
        max_detour_km=cfg.max_detour_km,
        max_luggage_units=cfg.max_cab_luggage_units,
        message=msg,
        matches=matches,
    )
