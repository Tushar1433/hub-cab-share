from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

from database import DatabaseStore, store as default_store
from models import DropLocality, DropLocation, GeoPoint, Hub, PassengerSummary, RideRequest


def build_seed_hubs() -> list[Hub]:
    raw_hubs = [
        {
            "id": "hub_rpr_airport",
            "name": "Swami Vivekananda Airport, Raipur",
            "code": "RPR",
            "hub_type": "airport",
            "city": "Raipur",
            "lat": 21.1804,
            "lng": 81.7388,
            "address": "Mana Camp, Nava Raipur, Chhattisgarh 492015",
        },
        {
            "id": "hub_rpr_railway",
            "name": "Raipur Junction Railway Station",
            "code": "R",
            "hub_type": "railway",
            "city": "Raipur",
            "lat": 21.2571,
            "lng": 81.6296,
            "address": "Station Road, Naharpara, Raipur, Chhattisgarh 492001",
        },
        {
            "id": "hub_rpr_isbt",
            "name": "Bhatagaon Inter-State Bus Terminal (ISBT)",
            "code": "ISBT-RPR",
            "hub_type": "bus",
            "city": "Raipur",
            "lat": 21.2132,
            "lng": 81.6186,
            "address": "Ring Road 1, Bhatagaon, Raipur, Chhattisgarh 492013",
        },
        {
            "id": "hub_durg_railway",
            "name": "Durg Junction Railway Station",
            "code": "DURG",
            "hub_type": "railway",
            "city": "Durg",
            "lat": 21.1965,
            "lng": 81.2815,
            "address": "Station Road, Durg, Chhattisgarh 491001",
        },
    ]
    return [
        Hub(**h, location=GeoPoint.from_lat_lng(h["lat"], h["lng"]))
        for h in raw_hubs
    ]


def build_seed_localities() -> list[DropLocality]:
    raw_localities = [
        ("loc_telibandha", "Telibandha / Marine Drive", "Raipur", "Central-East", 21.2414, 81.6584, 11.4),
        ("loc_shankar_nagar", "Shankar Nagar", "Raipur", "North-East", 21.2588, 81.6625, 12.6),
        ("loc_civil_lines", "Civil Lines", "Raipur", "Central", 21.2400, 81.6448, 12.2),
        ("loc_pandri", "Pandri / City Centre", "Raipur", "Central-North", 21.2537, 81.6517, 12.8),
        ("loc_devendra_nagar", "Devendra Nagar", "Raipur", "North", 21.2614, 81.6410, 14.1),
        ("loc_vip_purena", "VIP Road / Purena", "Raipur", "East Corridor", 21.2275, 81.6820, 8.2),
        ("loc_tatibandh", "Tatibandh", "Raipur", "West", 21.2597, 81.5718, 20.1),
        ("loc_aiims", "AIIMS Raipur, Tatibandh", "Raipur", "West", 21.2564, 81.5789, 19.3),
        ("loc_nit_raipur", "NIT Raipur, GE Road", "Raipur", "West-Central", 21.2497, 81.6050, 16.5),
        ("loc_prsu", "Pt. Ravishankar Shukla University", "Raipur", "West-Central", 21.2449, 81.5945, 17.4),
        ("loc_saddu", "Saddu / Vidhan Sabha Road", "Raipur", "North-East", 21.2735, 81.6752, 13.0),
        ("loc_nava_raipur", "Nava Raipur Sector 19 (Mantralaya)", "Nava Raipur", "South-East", 21.1636, 81.7875, 5.8),
        ("loc_bhilai", "Bhilai Civic Centre", "Bhilai", "Durg-Bhilai", 21.1892, 81.3396, 42.5),
    ]
    return [
        DropLocality(
            id=loc_id,
            name=name,
            city=city,
            zone=zone,
            lat=lat,
            lng=lng,
            distance_from_airport_km=dist,
        )
        for loc_id, name, city, zone, lat, lng, dist in raw_localities
    ]


def build_seed_requests(base_time: datetime | None = None) -> list[RideRequest]:
    """Build 15 active sample ride requests across overlapping arrival windows."""
    now = (base_time or datetime.now(timezone.utc)).replace(second=0, microsecond=0)

    specs = [
        # --- Swami Vivekananda Airport Raipur (hub_rpr_airport) ---
        (
            "req_01", "hub_rpr_airport", "Swami Vivekananda Airport, Raipur",
            "usr_01", "Ananya Verma", "female", "+91-9826100101", True,
            21.2414, 81.6584, "Telibandha Marine Drive",
            10, 35, 2, True, "shared",
        ),
        (
            "req_02", "hub_rpr_airport", "Swami Vivekananda Airport, Raipur",
            "usr_02", "Priya Sharma", "female", "+91-9826100102", True,
            21.2588, 81.6625, "Shankar Nagar",
            20, 30, 1, True, "shared",
        ),
        (
            "req_03", "hub_rpr_airport", "Swami Vivekananda Airport, Raipur",
            "usr_03", "Neha Tiwari", "female", "+91-9826100103", True,
            21.2400, 81.6448, "Civil Lines",
            15, 40, 2, False, "shared",
        ),
        (
            "req_04", "hub_rpr_airport", "Swami Vivekananda Airport, Raipur",
            "usr_04", "Rohan Deshmukh", "male", "+91-9826100104", True,
            21.2275, 81.6820, "VIP Road / Purena",
            18, 30, 1, False, "shared",
        ),
        (
            "req_05", "hub_rpr_airport", "Swami Vivekananda Airport, Raipur",
            "usr_05", "Kabir Singhania", "male", "+91-9826100105", True,
            21.2537, 81.6517, "Pandri City Centre",
            22, 35, 2, False, "shared",
        ),
        (
            "req_06", "hub_rpr_airport", "Swami Vivekananda Airport, Raipur",
            "usr_06", "Siddharth Nair", "male", "+91-9826100106", True,
            21.2597, 81.5718, "Tatibandh Chowk",
            25, 30, 3, False, "shared",
        ),
        (
            "req_07", "hub_rpr_airport", "Swami Vivekananda Airport, Raipur",
            "usr_07", "Meera Kulkarni", "female", "+91-9826100107", True,
            21.1636, 81.7875, "Nava Raipur Sector 19",
            75, 30, 1, True, "shared",
        ),
        (
            "req_08", "hub_rpr_airport", "Swami Vivekananda Airport, Raipur",
            "usr_08", "Aditi Joshi", "female", "+91-9826100108", True,
            21.1665, 81.7830, "Nava Raipur Mantralaya Gate",
            85, 30, 2, False, "shared",
        ),
        (
            "req_09", "hub_rpr_airport", "Swami Vivekananda Airport, Raipur",
            "usr_09", "Vikramaditya Rao", "male", "+91-9826100109", True,
            21.2614, 81.6410, "Devendra Nagar",
            20, 30, 2, False, "private",
        ),
        # --- Raipur Junction Railway Station (hub_rpr_railway) ---
        (
            "req_10", "hub_rpr_railway", "Raipur Junction Railway Station",
            "usr_10", "Aarav Patel", "male", "+91-9826100110", True,
            21.2497, 81.6050, "NIT Raipur, GE Road",
            15, 30, 2, False, "shared",
        ),
        (
            "req_11", "hub_rpr_railway", "Raipur Junction Railway Station",
            "usr_11", "Sneha Agrawal", "female", "+91-9826100111", True,
            21.2449, 81.5945, "Pt. Ravishankar Shukla University",
            25, 30, 1, False, "shared",
        ),
        (
            "req_12", "hub_rpr_railway", "Raipur Junction Railway Station",
            "usr_12", "Ishaan Mishra", "male", "+91-9826100112", True,
            21.2564, 81.5789, "AIIMS Raipur, Tatibandh",
            20, 35, 2, False, "shared",
        ),
        (
            "req_13", "hub_rpr_railway", "Raipur Junction Railway Station",
            "usr_13", "Divya Chandrakar", "female", "+91-9826100113", True,
            21.2735, 81.6752, "Saddu, Vidhan Sabha Road",
            120, 25, 1, True, "shared",
        ),
        # --- Bhatagaon ISBT Bus Terminal (hub_rpr_isbt) ---
        (
            "req_14", "hub_rpr_isbt", "Bhatagaon Inter-State Bus Terminal (ISBT)",
            "usr_14", "Kunal Sahu", "male", "+91-9826100114", True,
            21.2588, 81.6625, "Shankar Nagar",
            15, 35, 1, False, "shared",
        ),
        (
            "req_15", "hub_rpr_isbt", "Bhatagaon Inter-State Bus Terminal (ISBT)",
            "usr_15", "Ritika Dewangan", "female", "+91-9826100115", False,
            21.2414, 81.6584, "Telibandha Marine Drive",
            25, 30, 2, False, "shared",
        ),
    ]

    requests: list[RideRequest] = []
    for (
        req_id, hub_id, hub_name,
        user_id, name, gender, phone, verified,
        lat, lng, drop_name,
        offset_mins, window_mins, luggage, women_only, ride_mode,
    ) in specs:
        requests.append(
            RideRequest(
                id=req_id,
                hub_id=hub_id,
                hub_name=hub_name,
                passenger=PassengerSummary(
                    user_id=user_id,
                    name=name,
                    gender=gender,  # type: ignore[arg-type]
                    phone=phone,
                    verified=verified,
                ),
                drop_location=DropLocation(lat=lat, lng=lng, name=drop_name),
                drop_geojson=GeoPoint.from_lat_lng(lat, lng),
                arrival_time=now + timedelta(minutes=offset_mins),
                window_minutes=window_mins,
                luggage_units=luggage,
                women_only=women_only,
                ride_mode=ride_mode,  # type: ignore[arg-type]
                status="active",
                created_at=now,
            )
        )

    return requests


async def seed_database(target_store: DatabaseStore | None = None, *, only_if_empty: bool = False) -> dict:
    """Populate hubs, drop localities, and 15 active ride requests into the configured store."""
    active_store = target_store or default_store

    if only_if_empty and await active_store.count_requests() > 0:
        hubs = await active_store.list_hubs()
        locs = await active_store.list_localities()
        reqs = await active_store.list_requests()
        return {
            "mode": active_store.mode,
            "hubs_seeded": len(hubs),
            "localities_seeded": len(locs),
            "requests_seeded": len(reqs),
            "skipped": True,
        }

    hubs = build_seed_hubs()
    localities = build_seed_localities()
    requests = build_seed_requests()

    await active_store.upsert_hubs(hubs)
    await active_store.upsert_localities(localities)
    for req in requests:
        await active_store.upsert_request(req)

    return {
        "mode": active_store.mode,
        "hubs_seeded": len(hubs),
        "localities_seeded": len(localities),
        "requests_seeded": len(requests),
        "skipped": False,
    }


async def _main() -> None:
    await default_store.connect()
    try:
        summary = await seed_database(default_store)
        print(
            f"[HubRide Seed] Store mode: {summary['mode']} | "
            f"Hubs: {summary['hubs_seeded']} | "
            f"Localities: {summary['localities_seeded']} | "
            f"Sample Requests: {summary['requests_seeded']}"
        )
        if summary["mode"] == "memory":
            print(
                "[HubRide Seed] MONGO_URI is not set; FastAPI will automatically "
                "seed these exact records into the in-memory fallback store on startup."
            )
    finally:
        await default_store.close()


if __name__ == "__main__":
    asyncio.run(_main())
