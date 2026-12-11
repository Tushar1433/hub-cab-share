from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal
import httpx

from config import get_settings
from database import haversine_km

ROAD_TORTUOSITY_FACTOR = 1.28


@dataclass
class RouteResult:
    distance_km: float
    duration_min: float
    geometry: dict[str, Any]
    source: Literal["osrm", "haversine_fallback"]


async def fetch_osrm_route(
    waypoints: list[tuple[float, float]],
    client: httpx.AsyncClient,
    cache: dict[tuple[tuple[float, float], ...], RouteResult] | None = None,
) -> RouteResult:
    """
    Query OSRM public driving route API for a sequence of (lat, lng) waypoints.
    Falls back to Haversine * road factor if OSRM is unreachable or times out.
    """
    rounded_key = tuple((round(lat, 5), round(lng, 5)) for lat, lng in waypoints)
    if cache is not None and rounded_key in cache:
        return cache[rounded_key]

    settings = get_settings()
    coords_str = ";".join(f"{lng},{lat}" for lat, lng in waypoints)
    url = f"{settings.osrm_base_url.rstrip('/')}/route/v1/driving/{coords_str}"
    params = {"overview": "simplified", "geometries": "geojson"}

    try:
        resp = await client.get(url, params=params, timeout=4.5)
        if resp.status_code == 200:
            data = resp.json()
            if data.get("code") == "Ok" and data.get("routes"):
                route = data["routes"][0]
                result = RouteResult(
                    distance_km=round(float(route["distance"]) / 1000.0, 3),
                    duration_min=round(max(1.0, float(route.get("duration", 0.0)) / 60.0), 1),
                    geometry=route["geometry"],
                    source="osrm",
                )
                if cache is not None:
                    cache[rounded_key] = result
                return result
    except (httpx.HTTPError, ValueError, KeyError):
        pass

    # Fallback: Haversine sum with urban road factor
    total_km = 0.0
    for idx in range(len(waypoints) - 1):
        lat1, lng1 = waypoints[idx]
        lat2, lng2 = waypoints[idx + 1]
        total_km += haversine_km(lat1, lng1, lat2, lng2) * ROAD_TORTUOSITY_FACTOR

    fallback = RouteResult(
        distance_km=round(total_km, 3),
        duration_min=round(max(2.0, (total_km / 32.0) * 60.0), 1),
        geometry={
            "type": "LineString",
            "coordinates": [[round(lng, 6), round(lat, 6)] for lat, lng in waypoints],
        },
        source="haversine_fallback",
    )
    if cache is not None:
        cache[rounded_key] = fallback
    return fallback


async def evaluate_shared_detour(
    *,
    hub_coords: tuple[float, float],
    drop_a_coords: tuple[float, float],
    drop_a_name: str,
    drop_b_coords: tuple[float, float],
    drop_b_name: str,
    client: httpx.AsyncClient,
    cache: dict[tuple[tuple[float, float], ...], RouteResult] | None = None,
) -> dict[str, Any]:
    """
    Evaluate both drop-off orders (Hub->A->B and Hub->B->A) via OSRM and choose
    the sequence that minimizes route detour.
    """
    solo_a = await fetch_osrm_route([hub_coords, drop_a_coords], client, cache)
    solo_b = await fetch_osrm_route([hub_coords, drop_b_coords], client, cache)
    route_ab = await fetch_osrm_route([hub_coords, drop_a_coords, drop_b_coords], client, cache)
    route_ba = await fetch_osrm_route([hub_coords, drop_b_coords, drop_a_coords], client, cache)

    detour_ab = max(0.0, round(route_ab.distance_km - solo_b.distance_km, 3))
    detour_ba = max(0.0, round(route_ba.distance_km - solo_a.distance_km, 3))

    if detour_ab <= detour_ba:
        chosen_route = route_ab
        chosen_detour = detour_ab
        drop_order = [drop_a_name, drop_b_name]
    else:
        chosen_route = route_ba
        chosen_detour = detour_ba
        drop_order = [drop_b_name, drop_a_name]

    source: Literal["osrm", "haversine_fallback"] = (
        "osrm"
        if all(r.source == "osrm" for r in (solo_a, solo_b, chosen_route))
        else "haversine_fallback"
    )

    return {
        "solo_a_km": solo_a.distance_km,
        "solo_b_km": solo_b.distance_km,
        "shared_distance_km": chosen_route.distance_km,
        "detour_km": chosen_detour,
        "drop_order": drop_order,
        "route_geometry": chosen_route.geometry,
        "route_source": source,
    }
