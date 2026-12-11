from __future__ import annotations

import re
import time
from typing import Any
import httpx

from config import Settings, get_settings
from database import DatabaseStore, haversine_km
from models import PlaceSuggestion, ReversePlaceResponse

CACHE_TTL_SECONDS = 600.0  # 10-minute TTL cache
INDIA_BBOX = "68.1,6.5,97.4,35.7"
PHOTON_HEADERS = {
    "User-Agent": "HubRide/1.0 (https://github.com/hubride-app; contact@hubride.example)"
}

_places_cache: dict[tuple[Any, ...], tuple[float, Any]] = {}


def clear_places_cache() -> None:
    """Clear the in-memory places cache (useful in tests)."""
    _places_cache.clear()


def _cache_get(key: tuple[Any, ...]) -> Any | None:
    entry = _places_cache.get(key)
    if entry is None:
        return None
    expires_at, value = entry
    if time.monotonic() > expires_at:
        _places_cache.pop(key, None)
        return None
    return value


def _cache_set(key: tuple[Any, ...], value: Any) -> None:
    _places_cache[key] = (time.monotonic() + CACHE_TTL_SECONDS, value)


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[/\-,.|]+", " ", (text or "").lower())).strip()


def _build_photon_subtitle(props: dict[str, Any], primary_name: str) -> str:
    candidates = [
        props.get("street"),
        props.get("district") or props.get("suburb") or props.get("locality"),
        props.get("city") or props.get("town") or props.get("county"),
        props.get("state"),
    ]
    parts: list[str] = []
    seen = {_norm(primary_name)}
    for item in candidates:
        if not item:
            continue
        cleaned = str(item).strip().rstrip(",")
        normed = _norm(cleaned)
        if normed and normed not in seen:
            seen.add(normed)
            parts.append(cleaned)
    return ", ".join(parts) if parts else "India"


def _parse_photon_feature(feature: dict[str, Any]) -> tuple[str, str, float, float] | None:
    props = feature.get("properties") or {}
    country_code = str(props.get("countrycode", "IN")).upper()
    if country_code != "IN":
        return None

    coords = (feature.get("geometry") or {}).get("coordinates") or []
    if len(coords) < 2:
        return None

    lng, lat = float(coords[0]), float(coords[1])
    name = (
        props.get("name")
        or props.get("street")
        or props.get("district")
        or props.get("city")
        or props.get("county")
        or "Selected Location"
    )
    name = str(name).strip().rstrip(",")
    subtitle = _build_photon_subtitle(props, name)
    return name, subtitle, round(lat, 6), round(lng, 6)


async def _query_photon_search(
    *,
    q: str,
    lat: float | None,
    lon: float | None,
    limit: int,
    settings: Settings,
) -> list[PlaceSuggestion]:
    url = f"{settings.photon_base_url.rstrip('/')}/api"
    params: dict[str, Any] = {
        "q": q,
        "limit": max(limit, 6),
        "lang": "en",
        "bbox": INDIA_BBOX,
    }
    if lat is not None and lon is not None:
        params["lat"] = lat
        params["lon"] = lon

    async with httpx.AsyncClient() as client:
        resp = await client.get(url, params=params, headers=PHOTON_HEADERS, timeout=5.0)
        resp.raise_for_status()
        data = resp.json()

    results: list[PlaceSuggestion] = []
    for feat in data.get("features", []):
        parsed = _parse_photon_feature(feat)
        if not parsed:
            continue
        name, subtitle, plat, plng = parsed
        results.append(
            PlaceSuggestion(
                name=name,
                subtitle=subtitle,
                lat=plat,
                lng=plng,
                source="photon",
            )
        )
    return results


async def _query_ola_search(
    *,
    q: str,
    lat: float | None,
    lon: float | None,
    limit: int,
    settings: Settings,
) -> list[PlaceSuggestion]:
    url = "https://api.olamaps.io/places/v1/autocomplete"
    params: dict[str, Any] = {
        "input": q,
        "api_key": settings.ola_maps_api_key.strip(),
    }
    if lat is not None and lon is not None:
        params["location"] = f"{lat},{lon}"

    async with httpx.AsyncClient() as client:
        resp = await client.get(url, params=params, timeout=5.0)
        resp.raise_for_status()
        data = resp.json()

    results: list[PlaceSuggestion] = []
    for pred in data.get("predictions", [])[:limit]:
        loc = (pred.get("geometry") or {}).get("location") or {}
        if "lat" not in loc or "lng" not in loc:
            continue
        fmt = pred.get("structured_formatting") or {}
        name = fmt.get("main_text") or pred.get("description") or q
        subtitle = fmt.get("secondary_text") or pred.get("description") or "India"
        results.append(
            PlaceSuggestion(
                name=str(name),
                subtitle=str(subtitle),
                lat=round(float(loc["lat"]), 6),
                lng=round(float(loc["lng"]), 6),
                source="ola_maps",
            )
        )
    return results


async def search_places(
    *,
    query: str,
    store: DatabaseStore,
    lat: float | None = None,
    lon: float | None = None,
    limit: int = 6,
    settings: Settings | None = None,
) -> list[PlaceSuggestion]:
    """
    Search Indian places matching query:
    1. Matches seeded localities first (exact/prefix matches prioritized).
    2. Queries Ola Maps Autocomplete if OLA_MAPS_API_KEY is configured, else Photon.
    3. Caches external results for 10 minutes.
    """
    cfg = settings or get_settings()
    q_clean = query.strip()
    if not q_clean:
        return []

    q_norm = _norm(q_clean)
    localities = await store.list_localities()
    seeded_scored: list[tuple[int, PlaceSuggestion]] = []
    for loc in localities:
        loc_norm = _norm(loc.name)
        zone_norm = _norm(loc.zone)
        if loc_norm == q_norm:
            rank = 0
        elif loc_norm.startswith(q_norm):
            rank = 1
        elif q_norm in loc_norm or q_norm in zone_norm:
            rank = 2
        else:
            continue
        seeded_scored.append(
            (
                rank,
                PlaceSuggestion(
                    name=loc.name,
                    subtitle=f"{loc.zone}, {loc.city}",
                    lat=loc.lat,
                    lng=loc.lng,
                    source="seeded",
                ),
            )
        )
    seeded_scored.sort(key=lambda pair: pair[0])
    seeded_results = [item for _, item in seeded_scored]

    provider = "ola_maps" if cfg.ola_maps_api_key.strip() else "photon"
    cache_key = (
        "search",
        provider,
        q_norm,
        round(lat, 3) if lat is not None else None,
        round(lon, 3) if lon is not None else None,
        limit,
    )
    external_results = _cache_get(cache_key)
    if external_results is None:
        try:
            if provider == "ola_maps":
                external_results = await _query_ola_search(
                    q=q_clean, lat=lat, lon=lon, limit=limit, settings=cfg
                )
            else:
                external_results = await _query_photon_search(
                    q=q_clean, lat=lat, lon=lon, limit=limit, settings=cfg
                )
            _cache_set(cache_key, external_results)
        except (httpx.HTTPError, ValueError, KeyError):
            external_results = []

    combined: list[PlaceSuggestion] = []
    seen_keys: set[tuple[str, float, float]] = set()
    for item in [*seeded_results, *external_results]:
        dedupe_key = (_norm(item.name), round(item.lat, 3), round(item.lng, 3))
        if dedupe_key in seen_keys:
            continue
        seen_keys.add(dedupe_key)
        combined.append(item)
        if len(combined) >= limit:
            break

    return combined


async def reverse_geocode_place(
    *,
    lat: float,
    lon: float,
    store: DatabaseStore,
    settings: Settings | None = None,
) -> ReversePlaceResponse:
    """Reverse-geocode a coordinate into a human-readable Indian place name and subtitle."""
    cfg = settings or get_settings()
    provider = "ola_maps" if cfg.ola_maps_api_key.strip() else "photon"
    cache_key = ("reverse", provider, round(lat, 5), round(lon, 5))
    cached = _cache_get(cache_key)
    if cached is not None:
        return cached

    result: ReversePlaceResponse | None = None
    try:
        async with httpx.AsyncClient() as client:
            if provider == "ola_maps":
                url = "https://api.olamaps.io/places/v1/reverse-geocode"
                resp = await client.get(
                    url,
                    params={"latlng": f"{lat},{lon}", "api_key": cfg.ola_maps_api_key.strip()},
                    timeout=5.0,
                )
                resp.raise_for_status()
                data = resp.json()
                first = (data.get("results") or [None])[0]
                if first:
                    formatted = first.get("formatted_address") or f"Pinned Drop ({lat:.4f}, {lon:.4f})"
                    parts = [p.strip() for p in str(formatted).split(",") if p.strip()]
                    name = parts[0] if parts else str(formatted)
                    subtitle = ", ".join(parts[1:4]) if len(parts) > 1 else "India"
                    result = ReversePlaceResponse(
                        name=name,
                        subtitle=subtitle,
                        lat=round(lat, 6),
                        lng=round(lon, 6),
                        source="ola_maps",
                    )
            else:
                url = f"{cfg.photon_base_url.rstrip('/')}/reverse"
                resp = await client.get(
                    url,
                    params={"lat": lat, "lon": lon, "lang": "en"},
                    headers=PHOTON_HEADERS,
                    timeout=5.0,
                )
                resp.raise_for_status()
                data = resp.json()
                for feat in data.get("features", []):
                    parsed = _parse_photon_feature(feat)
                    if parsed:
                        name, subtitle, _, _ = parsed
                        result = ReversePlaceResponse(
                            name=name,
                            subtitle=subtitle,
                            lat=round(lat, 6),
                            lng=round(lon, 6),
                            source="photon",
                        )
                        break
    except (httpx.HTTPError, ValueError, KeyError):
        result = None

    if result is None:
        # Nearest seeded locality within 1.5 km fallback, else coordinates label
        localities = await store.list_localities()
        nearest = None
        best_dist = 1.5
        for loc in localities:
            d = haversine_km(lat, lon, loc.lat, loc.lng)
            if d < best_dist:
                best_dist = d
                nearest = loc
        if nearest is not None:
            result = ReversePlaceResponse(
                name=nearest.name,
                subtitle=f"Near {nearest.zone}, {nearest.city}",
                lat=round(lat, 6),
                lng=round(lon, 6),
                source="fallback",
            )
        else:
            result = ReversePlaceResponse(
                name=f"Pinned Drop ({lat:.4f}, {lon:.4f})",
                subtitle="Custom Map Location, India",
                lat=round(lat, 6),
                lng=round(lon, 6),
                source="fallback",
            )

    _cache_set(cache_key, result)
    return result
