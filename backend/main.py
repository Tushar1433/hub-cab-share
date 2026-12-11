from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import (
    Body,
    Depends,
    FastAPI,
    HTTPException,
    Query,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.middleware.cors import CORSMiddleware

from auth import create_access_token, get_optional_user
from config import Settings, get_settings
from database import GroupCapacityError, GroupPolicyError, store
from models import (
    AuthResponse,
    ConfirmPrivateRequest,
    ConfirmPrivateResponse,
    DemoLoginRequest,
    DropLocality,
    FindMatchesResponse,
    GeoPoint,
    Hub,
    JoinMatchRequest,
    JoinMatchResponse,
    LobbyMember,
    MatchGroup,
    PassengerSummary,
    PlaceSuggestion,
    PrivateOptionsResponse,
    ReversePlaceResponse,
    RideRequest,
    RideRequestCreate,
    UserProfile,
    VehicleInfo,
    VehicleLogRequest,
    VehicleLogResponse,
    VerifyPinRequest,
    VerifyPinResponse,
)
from seed import seed_database
from services.lobby import lobby_manager
from services.matcher import find_matches_for_request
from services.places import reverse_geocode_place, search_places
from services.private_options import get_private_options_for_request

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Connect to MongoDB (if MONGO_URI set) or initialize & seed the in-memory store."""
    await store.connect()
    await seed_database(store, only_if_empty=True)
    yield
    await store.close()


app = FastAPI(
    title="HubRide API",
    description="Hub-Based Shared Cab & Co-Passenger Matching Backend (FastAPI + MongoDB 2dsphere / In-Memory + OSRM)",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/", tags=["System"])
async def root() -> dict:
    return {
        "service": "HubRide API",
        "status": "ok",
        "storage_mode": store.mode,
        "docs": "/docs",
    }


@app.get("/api/health", tags=["System"])
async def health() -> dict:
    hubs = await store.list_hubs()
    req_count = await store.count_requests()
    return {
        "status": "healthy",
        "storage_mode": store.mode,
        "hubs_count": len(hubs),
        "active_requests_count": req_count,
    }


@app.post("/api/auth/demo-login", response_model=AuthResponse, tags=["Auth"])
async def demo_login(
    payload: DemoLoginRequest,
    cfg: Settings = Depends(get_settings),
) -> AuthResponse:
    """Instant role/profile login with name, gender, phone, and verified badge for fast testing."""
    user = UserProfile(
        id=f"usr_{uuid4().hex[:8]}",
        name=payload.name.strip(),
        gender=payload.gender,
        phone=payload.phone.strip(),
        verified=payload.verified,
        role=payload.role,
        created_at=datetime.now(timezone.utc),
    )
    await store.save_user(user)
    token = create_access_token(user, cfg)
    return AuthResponse(access_token=token, user=user)


@app.get("/api/hubs", response_model=list[Hub], tags=["Hubs"])
async def get_hubs() -> list[Hub]:
    """Return seeded airport, railway, and bus transit hubs with coordinates."""
    hubs = await store.list_hubs()
    return [h for h in hubs if not h.id.startswith("custom_")]


@app.get("/api/localities", response_model=list[DropLocality], tags=["Hubs"])
async def get_localities() -> list[DropLocality]:
    """Return seeded major city drop localities for quick selection and map pins."""
    return await store.list_localities()


@app.get("/api/places/search", response_model=list[PlaceSuggestion], tags=["Places"])
async def places_search(
    q: str = Query(..., min_length=1, max_length=120),
    lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    lon: float | None = Query(default=None, ge=-180.0, le=180.0),
    limit: int = Query(default=6, ge=1, le=15),
    cfg: Settings = Depends(get_settings),
) -> list[PlaceSuggestion]:
    """
    Search places across India (seeded localities first, then Ola Maps if configured or Photon/OSM).
    Supports optional hub lat/lon bias and a 10-minute in-memory TTL cache.
    """
    return await search_places(
        query=q,
        store=store,
        lat=lat,
        lon=lon,
        limit=limit,
        settings=cfg,
    )


@app.get("/api/places/reverse", response_model=ReversePlaceResponse, tags=["Places"])
async def places_reverse(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lon: float = Query(..., ge=-180.0, le=180.0),
    cfg: Settings = Depends(get_settings),
) -> ReversePlaceResponse:
    """Reverse-geocode any lat/lon coordinate into a readable Indian address/place name."""
    return await reverse_geocode_place(
        lat=lat,
        lon=lon,
        store=store,
        settings=cfg,
    )


@app.get("/api/requests", response_model=list[RideRequest], tags=["Ride Requests"])
async def list_requests(hub_id: str | None = Query(default=None)) -> list[RideRequest]:
    """List seeded and newly created ride requests, optionally filtered by hub_id."""
    return await store.list_requests(hub_id=hub_id)


@app.get("/api/requests/{request_id}", response_model=RideRequest, tags=["Ride Requests"])
async def get_request(request_id: str) -> RideRequest:
    req = await store.get_request(request_id)
    if req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ride request not found.")
    return req


@app.post(
    "/api/requests",
    response_model=RideRequest,
    status_code=status.HTTP_201_CREATED,
    tags=["Ride Requests"],
)
async def create_request(
    payload: RideRequestCreate,
    current_user: UserProfile | None = Depends(get_optional_user),
) -> RideRequest:
    """Create a new hub-based or custom-pickup ride request (shared or private)."""
    if payload.custom_pickup is not None:
        cp = payload.custom_pickup
        custom_id = f"custom_{round(cp.lat, 3):.3f}_{round(cp.lng, 3):.3f}".replace(".", "_").replace("-", "m")
        lower_name = cp.name.lower()
        inferred_type = (
            "airport"
            if "airport" in lower_name
            else "railway"
            if ("railway" in lower_name or "junction" in lower_name or "station" in lower_name)
            else "bus"
        )
        hub = Hub(
            id=custom_id,
            name=cp.name,
            code="PICKUP",
            hub_type=inferred_type,
            city="India",
            lat=cp.lat,
            lng=cp.lng,
            address=cp.name,
            location=GeoPoint.from_lat_lng(cp.lat, cp.lng),
        )
        await store.upsert_hubs([hub])
    else:
        hub = await store.get_hub(payload.hub_id or "")
        if hub is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Transit hub '{payload.hub_id}' does not exist.",
            )

    if current_user is not None:
        passenger = PassengerSummary(
            user_id=current_user.id,
            name=payload.passenger_name or current_user.name,
            gender=payload.passenger_gender or current_user.gender,
            phone=payload.passenger_phone or current_user.phone,
            verified=payload.passenger_verified if payload.passenger_verified is not None else current_user.verified,
        )
    else:
        passenger = PassengerSummary(
            user_id=f"usr_{uuid4().hex[:8]}",
            name=payload.passenger_name or "Demo Traveller",
            gender=payload.passenger_gender or ("female" if payload.women_only else "other"),
            phone=payload.passenger_phone or "+91-9800000000",
            verified=payload.passenger_verified if payload.passenger_verified is not None else True,
        )

    if payload.women_only and passenger.gender != "female":
        raise HTTPException(
            status_code=422,
            detail="Women-only shared rides can only be requested by female passengers.",
        )

    ride_req = RideRequest(
        id=f"req_{uuid4().hex[:8]}",
        hub_id=hub.id,
        hub_name=hub.name,
        passenger=passenger,
        drop_location=payload.drop_location,
        drop_geojson=GeoPoint.from_lat_lng(payload.drop_location.lat, payload.drop_location.lng),
        arrival_time=payload.arrival_time,
        window_minutes=payload.window_minutes,
        luggage_units=payload.luggage_units,
        women_only=payload.women_only,
        ride_mode=payload.ride_mode,
        status="active",
        created_at=datetime.now(timezone.utc),
    )
    return await store.upsert_request(ride_req)


@app.post(
    "/api/requests/{request_id}/find-matches",
    response_model=FindMatchesResponse,
    tags=["Matching"],
)
async def find_matches(
    request_id: str,
    cfg: Settings = Depends(get_settings),
) -> FindMatchesResponse:
    """
    Find compatible co-passengers for a ride request using hub, arrival window,
    women-only safety, luggage <= 4 units, geospatial proximity, OSRM detour <= 2.5 km,
    and distance-weighted fair fare splitting.
    """
    result = await find_matches_for_request(request_id, store, cfg)
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ride request not found.")
    return result


@app.get(
    "/api/requests/{request_id}/private-options",
    response_model=PrivateOptionsResponse,
    tags=["Private Mode"],
)
async def get_private_options(request_id: str) -> PrivateOptionsResponse:
    """
    Fetch direct OSRM route (distance, duration, polyline), 4 structured private cab
    options computed from distance and luggage units, and a pre-filled Uber deep link.
    """
    ride_req = await store.get_request(request_id)
    if ride_req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ride request not found.")

    hub = await store.get_hub(ride_req.hub_id)
    if hub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Transit hub '{ride_req.hub_id}' not found.",
        )

    return await get_private_options_for_request(hub=hub, req=ride_req)


@app.post(
    "/api/requests/{request_id}/confirm-private",
    response_model=ConfirmPrivateResponse,
    tags=["Private Mode"],
)
async def confirm_private_ride(
    request_id: str,
    payload: ConfirmPrivateRequest = Body(default_factory=ConfirmPrivateRequest),
) -> ConfirmPrivateResponse:
    """Confirm a private solo cab option and generate a #HR-... trip safety reference."""
    ride_req = await store.get_request(request_id)
    if ride_req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ride request not found.")

    hub = await store.get_hub(ride_req.hub_id)
    if hub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Transit hub '{ride_req.hub_id}' not found.",
        )

    private_opts = await get_private_options_for_request(hub=hub, req=ride_req)
    selected = None
    if payload.option_id:
        selected = next(
            (opt for opt in private_opts.options if opt.option_id == payload.option_id),
            None,
        )
        if selected is None:
            raise HTTPException(
                status_code=422,
                detail=f"Unknown private cab option '{payload.option_id}'.",
            )
    else:
        selected = next((opt for opt in private_opts.options if opt.recommended), private_opts.options[0])

    ride_req.ride_mode = "private"
    ride_req.status = "matched"
    await store.upsert_request(ride_req)

    vehicle_info = await store.get_private_vehicle(ride_req.id)
    trip_ref = f"HR-{ride_req.id.replace('req_', '').upper()}"
    return ConfirmPrivateResponse(
        trip_reference=trip_ref,
        request_id=ride_req.id,
        hub_id=hub.id,
        hub_name=hub.name,
        hub_code=hub.code,
        pickup_gate=private_opts.pickup_gate,
        drop_location=ride_req.drop_location,
        selected_option=selected,
        distance_km=private_opts.distance_km,
        duration_min=private_opts.duration_min,
        route_source=private_opts.route_source,
        route_geometry=private_opts.route_geometry,
        uber_deep_link=private_opts.uber_deep_link,
        vehicle_info=vehicle_info,
        confirmed_at=datetime.now(timezone.utc),
    )


@app.post(
    "/api/requests/{request_id}/vehicle",
    response_model=VehicleLogResponse,
    tags=["Private Mode"],
)
async def log_private_trip_vehicle(
    request_id: str,
    payload: VehicleLogRequest,
    current_user: UserProfile | None = Depends(get_optional_user),
) -> VehicleLogResponse:
    """Log an Indian commercial cab plate & note for a Private Mode trip."""
    ride_req = await store.get_request(request_id)
    if ride_req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ride request not found.")

    vehicle_info = VehicleInfo(
        plate_number=payload.plate_number,
        cab_note=payload.cab_note,
        logged_by=payload.logged_by or (current_user.name if current_user else ride_req.passenger.name),
    )
    await store.log_private_vehicle(request_id=request_id, vehicle_info=vehicle_info)
    return VehicleLogResponse(
        target_id=request_id,
        vehicle_info=vehicle_info,
        message=f"Vehicle {vehicle_info.plate_number} logged for private trip.",
    )


@app.get("/api/matches/{group_id}", response_model=MatchGroup, tags=["Lobby"])
async def get_match_group(group_id: str) -> MatchGroup:
    """Return current seat/luggage state and members of a shared cab group."""
    group = await store.get_group(group_id)
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match group not found.")
    return group


@app.post(
    "/api/matches/{group_id}/join",
    response_model=JoinMatchResponse,
    tags=["Lobby"],
)
async def join_match_group(
    group_id: str,
    payload: JoinMatchRequest,
    current_user: UserProfile | None = Depends(get_optional_user),
    cfg: Settings = Depends(get_settings),
) -> JoinMatchResponse:
    """
    Join a shared cab match group with atomic seat and luggage capacity locking.
    Returns 409 Conflict if the last seat or luggage capacity was claimed concurrently.
    """
    req_obj = await store.get_request(payload.request_id) if payload.request_id else None

    user_id = (
        payload.user_id
        or (req_obj.passenger.user_id if req_obj else None)
        or (current_user.id if current_user else None)
        or f"usr_{uuid4().hex[:8]}"
    )
    name = (
        payload.name
        or (req_obj.passenger.name if req_obj else None)
        or (current_user.name if current_user else None)
        or "Demo Traveller"
    )
    gender = (
        payload.gender
        or (req_obj.passenger.gender if req_obj else None)
        or (current_user.gender if current_user else None)
        or "other"
    )
    phone = (
        payload.phone
        or (req_obj.passenger.phone if req_obj else None)
        or (current_user.phone if current_user else None)
        or "+91-9800000000"
    )
    verified = (
        payload.verified
        if payload.verified is not None
        else (req_obj.passenger.verified if req_obj else (current_user.verified if current_user else True))
    )
    luggage_units = (
        payload.luggage_units
        if payload.luggage_units is not None
        else (req_obj.luggage_units if req_obj else 1)
    )
    women_only = (
        payload.women_only
        if payload.women_only is not None
        else (req_obj.women_only if req_obj else False)
    )
    drop_name = (
        payload.drop_name
        or (req_obj.drop_location.name if req_obj else "")
    )

    member = LobbyMember(
        user_id=user_id,
        request_id=payload.request_id,
        name=name,
        gender=gender,
        phone=phone,
        verified=verified,
        luggage_units=luggage_units,
        drop_name=drop_name,
        ready_at_gate=False,
        joined_at=datetime.now(timezone.utc),
    )

    try:
        group, already_member = await store.atomic_join_group(
            group_id=group_id,
            member=member,
            max_seats=payload.max_seats,
            max_luggage_units=cfg.max_cab_luggage_units,
            women_only=women_only,
            fallback_hub_id=req_obj.hub_id if req_obj else "hub_rpr_airport",
        )
    except GroupPolicyError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except GroupCapacityError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc

    if not already_member:
        await lobby_manager.broadcast(
            group_id,
            {
                "type": "member_joined",
                "group_id": group_id,
                "member": member.model_dump(mode="json"),
                "seats_taken": group.seats_taken,
                "max_seats": group.max_seats,
                "luggage_used": group.luggage_used,
            },
        )

    return JoinMatchResponse(
        group_id=group.group_id,
        hub_id=group.hub_id,
        seats_taken=group.seats_taken,
        max_seats=group.max_seats,
        luggage_used=group.luggage_used,
        max_luggage_units=group.max_luggage_units,
        already_member=already_member,
        meetup_pin=group.meetup_pin,
        beacon=group.beacon,
        meetup_status=group.meetup_status,
        vehicle_info=group.vehicle_info,
        members=group.members,
        message=(
            "Reconnected to shared cab lobby."
            if already_member
            else f"Seat confirmed ({group.seats_taken}/{group.max_seats} seats, {group.luggage_used}/{group.max_luggage_units} luggage units)."
        ),
    )


@app.post(
    "/api/matches/{group_id}/verify-pin",
    response_model=VerifyPinResponse,
    tags=["Lobby"],
)
async def verify_meetup_pin(
    group_id: str,
    payload: VerifyPinRequest,
) -> VerifyPinResponse:
    """Verify the 4-digit meetup PIN, mark meetup_status='boarded', and broadcast via WebSocket."""
    group, matched = await store.verify_group_pin(group_id=group_id, pin=payload.pin)
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match group not found.")
    if not matched:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid 4-digit Meetup PIN. Please check with your co-passenger.",
        )

    await lobby_manager.broadcast(
        group_id,
        {
            "type": "meetup_verified",
            "group_id": group_id,
            "meetup_status": "boarded",
        },
    )
    return VerifyPinResponse(
        group_id=group_id,
        verified=True,
        meetup_status=group.meetup_status,
        message="Boarded • PIN Verified",
    )


@app.post(
    "/api/matches/{group_id}/vehicle",
    response_model=VehicleLogResponse,
    tags=["Lobby"],
)
async def log_lobby_vehicle(
    group_id: str,
    payload: VehicleLogRequest,
    current_user: UserProfile | None = Depends(get_optional_user),
) -> VehicleLogResponse:
    """Validate & save Indian commercial cab license plate on the lobby group and broadcast live."""
    existing = await store.get_group(group_id)
    if existing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match group not found.")

    vehicle_info = VehicleInfo(
        plate_number=payload.plate_number,
        cab_note=payload.cab_note,
        logged_by=payload.logged_by or (current_user.name if current_user else "Rider"),
    )
    await store.log_group_vehicle(group_id=group_id, vehicle_info=vehicle_info)

    await lobby_manager.broadcast(
        group_id,
        {
            "type": "vehicle_logged",
            "group_id": group_id,
            "vehicle_info": vehicle_info.model_dump(mode="json"),
        },
    )
    return VehicleLogResponse(
        target_id=group_id,
        vehicle_info=vehicle_info,
        message=f"Cab plate {vehicle_info.plate_number} logged and shared with lobby.",
    )


@app.websocket("/ws/lobby/{group_id}")
async def websocket_lobby(
    websocket: WebSocket,
    group_id: str,
    user_id: str = Query(default="guest"),
    name: str = Query(default="Traveller"),
) -> None:
    """Room-based WebSocket endpoint for live pickup-gate status and chat synchronization."""
    await lobby_manager.connect(websocket, group_id=group_id, user_id=user_id, name=name)

    group = await store.get_group(group_id)
    await lobby_manager.send_personal(
        websocket,
        {
            "type": "room_snapshot",
            "group_id": group_id,
            "online_users": lobby_manager.get_online_users(group_id),
            "chat_history": lobby_manager.chat_history.get(group_id, []),
            "group": group.model_dump(mode="json") if group else None,
        },
    )

    await lobby_manager.broadcast(
        group_id,
        {
            "type": "member_joined",
            "group_id": group_id,
            "user_id": user_id,
            "name": name,
            "online_users": lobby_manager.get_online_users(group_id),
        },
        exclude_ws=websocket,
    )

    try:
        while True:
            data = await websocket.receive_json()
            event_type = data.get("type")

            if event_type in ("toggle_ready", "set_ready"):
                ready_val = bool(data.get("ready_at_gate", False))
                lobby_manager.set_ready_state(
                    group_id=group_id,
                    user_id=user_id,
                    ready_at_gate=ready_val,
                )
                await store.set_member_ready(
                    group_id=group_id,
                    user_id=user_id,
                    ready_at_gate=ready_val,
                )
                await lobby_manager.broadcast(
                    group_id,
                    {
                        "type": "status_updated",
                        "group_id": group_id,
                        "user_id": user_id,
                        "name": name,
                        "ready_at_gate": ready_val,
                        "online_users": lobby_manager.get_online_users(group_id),
                    },
                )
            elif event_type == "chat_message":
                text = str(data.get("text", "")).strip()
                if text:
                    msg = lobby_manager.record_chat_message(
                        group_id=group_id,
                        user_id=user_id,
                        sender=name,
                        text=text,
                    )
                    await lobby_manager.broadcast(
                        group_id,
                        {
                            "type": "chat_message",
                            "group_id": group_id,
                            "message": msg,
                        },
                    )
            elif event_type == "ping":
                await lobby_manager.send_personal(websocket, {"type": "pong"})
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        removed = lobby_manager.disconnect(websocket, group_id)
        if removed is not None:
            await lobby_manager.broadcast(
                group_id,
                {
                    "type": "member_left",
                    "group_id": group_id,
                    "user_id": removed["user_id"],
                    "name": removed["name"],
                    "online_users": lobby_manager.get_online_users(group_id),
                },
            )
