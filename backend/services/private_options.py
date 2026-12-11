from __future__ import annotations

from urllib.parse import quote
import httpx

from models import Hub, PrivateCabOption, PrivateOptionsResponse, RideRequest
from services.geo_osrm import fetch_osrm_route


def build_pickup_gate_note(hub: Hub) -> tuple[str, str]:
    """Return (pickup_gate, prepaid_counter_note) tailored to hub type."""
    if hub.hub_type == "airport":
        return (
            "Arrival Gate 2 • Prepaid Taxi Counter",
            "Official Airport Prepaid Booth near Arrival Gate 2 • Zero Surge",
        )
    if hub.hub_type == "railway":
        return (
            "Platform 1 Main Exit • Prepaid Auto/Cab Booth",
            "Station Prepaid Taxi Counter at Platform 1 Exit • Zero Surge",
        )
    return (
        "Main Bus Bay Exit • Prepaid Cab Desk",
        "ISBT Prepaid Taxi Desk at Main Exit Gate • Zero Surge",
    )


def build_uber_deep_link(hub: Hub, req: RideRequest) -> str:
    """Build a pre-filled Uber universal deep link for the hub -> drop trip."""
    drop = req.drop_location
    return (
        "https://m.uber.com/looking"
        f"?pickup[latitude]={hub.lat:.6f}"
        f"&pickup[longitude]={hub.lng:.6f}"
        f"&pickup[nickname]={quote(hub.name)}"
        f"&dropoff[latitude]={drop.lat:.6f}"
        f"&dropoff[longitude]={drop.lng:.6f}"
        f"&dropoff[nickname]={quote(drop.name)}"
    )


def compute_private_cab_options(
    *,
    hub: Hub,
    luggage_units: int,
    distance_km: float,
) -> list[PrivateCabOption]:
    """Build 4 structured private cab options from route distance and luggage units."""
    _, prepaid_note = build_pickup_gate_note(hub)
    recommend_suv = luggage_units >= 3
    recommend_sedan = not recommend_suv

    prepaid_fare = round(max(130.0, 70.0 + 18.0 * distance_km), 2)
    mini_fare = round(max(110.0, 50.0 + 15.0 * distance_km), 2)
    sedan_fare = round(max(140.0, 65.0 + 18.0 * distance_km), 2)
    suv_fare = round(max(210.0, 100.0 + 24.0 * distance_km), 2)

    return [
        PrivateCabOption(
            option_id="prepaid_counter",
            title="Hub Prepaid Taxi",
            vehicle_examples="Fixed Counter Estimate • AC Cab",
            pickup_note=prepaid_note,
            max_luggage_units=3,
            luggage_fits=luggage_units <= 3,
            estimated_fare_inr=prepaid_fare,
            surge_free=True,
            recommended=False,
        ),
        PrivateCabOption(
            option_id="mini_hatch",
            title="Mini Hatchback",
            vehicle_examples="WagonR / Tiago • Compact",
            pickup_note="Direct app pickup at Arrival Lane",
            max_luggage_units=2,
            luggage_fits=luggage_units <= 2,
            estimated_fare_inr=mini_fare,
            surge_free=False,
            recommended=False,
        ),
        PrivateCabOption(
            option_id="comfort_sedan",
            title="Comfort Sedan",
            vehicle_examples="Dzire / Etios • AC Sedan",
            pickup_note="Spacious boot • Direct pickup at Arrival Lane",
            max_luggage_units=3,
            luggage_fits=luggage_units <= 3,
            estimated_fare_inr=sedan_fare,
            surge_free=False,
            recommended=recommend_sedan,
        ),
        PrivateCabOption(
            option_id="family_suv",
            title="Family SUV / XL",
            vehicle_examples="Ertiga / Innova • 6-Seater",
            pickup_note="Extra luggage capacity • Arrival Lane pickup",
            max_luggage_units=5,
            luggage_fits=luggage_units <= 5,
            estimated_fare_inr=suv_fare,
            surge_free=False,
            recommended=recommend_suv,
        ),
    ]


async def get_private_options_for_request(
    *,
    hub: Hub,
    req: RideRequest,
) -> PrivateOptionsResponse:
    """Fetch direct OSRM route and generate 4 structured private cab options."""
    async with httpx.AsyncClient() as client:
        route = await fetch_osrm_route(
            [(hub.lat, hub.lng), (req.drop_location.lat, req.drop_location.lng)],
            client,
        )

    pickup_gate, _ = build_pickup_gate_note(hub)
    options = compute_private_cab_options(
        hub=hub,
        luggage_units=req.luggage_units,
        distance_km=route.distance_km,
    )

    return PrivateOptionsResponse(
        request_id=req.id,
        hub_id=hub.id,
        hub_name=hub.name,
        hub_code=hub.code,
        pickup_gate=pickup_gate,
        drop_location=req.drop_location,
        distance_km=route.distance_km,
        duration_min=route.duration_min,
        route_source=route.source,
        route_geometry=route.geometry,
        uber_deep_link=build_uber_deep_link(hub, req),
        options=options,
    )
