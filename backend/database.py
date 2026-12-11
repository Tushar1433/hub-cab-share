from __future__ import annotations

import asyncio
import secrets
from datetime import datetime, timezone
from math import atan2, cos, radians, sin, sqrt
from typing import Any
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo import GEOSPHERE, ReturnDocument

from config import Settings, get_settings
from models import (
    BeaconColor,
    DropLocality,
    Hub,
    LobbyMember,
    MatchGroup,
    RideRequest,
    UserProfile,
    VehicleInfo,
)

BEACON_PALETTE: list[tuple[str, str]] = [
    ("Neon Teal", "#00D4AA"),
    ("Solar Amber", "#FFB703"),
    ("Electric Coral", "#FF4D6D"),
    ("Vivid Indigo", "#4F46E5"),
]


def generate_meetup_pin() -> str:
    """Generate a random 4-digit numeric meetup PIN."""
    return f"{secrets.randbelow(9000) + 1000}"


def pick_beacon_color() -> BeaconColor:
    """Pick a high-visibility color beacon for hub meetup identification."""
    name, hex_code = BEACON_PALETTE[secrets.randbelow(len(BEACON_PALETTE))]
    return BeaconColor(name=name, hex=hex_code)  # type: ignore[arg-type]


class GroupCapacityError(Exception):
    """Raised when a cab group has no remaining seats or luggage capacity."""


class GroupPolicyError(Exception):
    """Raised when joining violates a group safety constraint (e.g. women-only)."""


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance between two (lat, lng) points in kilometers."""
    r = 6371.0
    d_lat = radians(lat2 - lat1)
    d_lng = radians(lng2 - lng1)
    a = sin(d_lat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(d_lng / 2) ** 2
    return 2.0 * r * atan2(sqrt(a), sqrt(1.0 - a))


class DatabaseStore:
    """
    Unified persistence layer.
    Uses MongoDB Atlas via Motor (with 2dsphere geospatial queries) when MONGO_URI is set,
    and automatically falls back to an in-memory store when MONGO_URI is empty.
    """

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.client: AsyncIOMotorClient | None = None
        self.db: AsyncIOMotorDatabase | None = None
        self.mode: str = "memory"

        # In-memory fallback collections
        self._users: dict[str, dict[str, Any]] = {}
        self._hubs: dict[str, dict[str, Any]] = {}
        self._localities: dict[str, dict[str, Any]] = {}
        self._requests: dict[str, dict[str, Any]] = {}
        self._groups: dict[str, dict[str, Any]] = {}
        self._group_locks: dict[str, asyncio.Lock] = {}
        self._private_vehicles: dict[str, dict[str, Any]] = {}

    async def connect(self) -> None:
        """Initialize MongoDB connection + 2dsphere indexes if MONGO_URI is configured."""
        uri = self.settings.mongo_uri.strip()
        if not uri:
            self.mode = "memory"
            return

        self.client = AsyncIOMotorClient(uri, serverSelectionTimeoutMS=5000)
        self.db = self.client[self.settings.mongo_db_name]
        # Verify connectivity
        await self.client.admin.command("ping")
        self.mode = "mongodb"

        # Create 2dsphere geospatial and lookup indexes
        await self.db["hubs"].create_index([("location", GEOSPHERE)])
        await self.db["ride_requests"].create_index([("drop_geojson", GEOSPHERE)])
        await self.db["ride_requests"].create_index([("hub_id", 1), ("status", 1), ("arrival_time", 1)])
        await self.db["users"].create_index([("phone", 1)])
        await self.db["match_groups"].create_index([("group_id", 1)], unique=True)

    async def close(self) -> None:
        if self.client is not None:
            self.client.close()
            self.client = None
            self.db = None

    # --- Users ---
    async def save_user(self, user: UserProfile) -> UserProfile:
        doc = user.model_dump(mode="python")
        if self.db is not None:
            await self.db["users"].update_one({"id": user.id}, {"$set": doc}, upsert=True)
        else:
            self._users[user.id] = doc
        return user

    # --- Hubs & Localities ---
    async def upsert_hubs(self, hubs: list[Hub]) -> int:
        if self.db is not None:
            for hub in hubs:
                await self.db["hubs"].update_one(
                    {"id": hub.id}, {"$set": hub.model_dump(mode="python")}, upsert=True
                )
        else:
            for hub in hubs:
                self._hubs[hub.id] = hub.model_dump(mode="python")
        return len(hubs)

    async def list_hubs(self) -> list[Hub]:
        if self.db is not None:
            cursor = self.db["hubs"].find({}, {"_id": 0})
            docs = await cursor.to_list(length=100)
            return [Hub(**doc) for doc in docs]
        return [Hub(**doc) for doc in self._hubs.values()]

    async def get_hub(self, hub_id: str) -> Hub | None:
        if self.db is not None:
            doc = await self.db["hubs"].find_one({"id": hub_id}, {"_id": 0})
            return Hub(**doc) if doc else None
        doc = self._hubs.get(hub_id)
        return Hub(**doc) if doc else None

    async def upsert_localities(self, localities: list[DropLocality]) -> int:
        if self.db is not None:
            for loc in localities:
                await self.db["localities"].update_one(
                    {"id": loc.id}, {"$set": loc.model_dump(mode="python")}, upsert=True
                )
        else:
            for loc in localities:
                self._localities[loc.id] = loc.model_dump(mode="python")
        return len(localities)

    async def list_localities(self) -> list[DropLocality]:
        if self.db is not None:
            cursor = self.db["localities"].find({}, {"_id": 0})
            docs = await cursor.to_list(length=200)
            return [DropLocality(**doc) for doc in docs]
        return [DropLocality(**doc) for doc in self._localities.values()]

    # --- Ride Requests ---
    async def upsert_request(self, req: RideRequest) -> RideRequest:
        doc = req.model_dump(mode="python")
        if self.db is not None:
            await self.db["ride_requests"].update_one({"id": req.id}, {"$set": doc}, upsert=True)
        else:
            self._requests[req.id] = doc
        return req

    async def get_request(self, request_id: str) -> RideRequest | None:
        if self.db is not None:
            doc = await self.db["ride_requests"].find_one({"id": request_id}, {"_id": 0})
            return RideRequest(**doc) if doc else None
        doc = self._requests.get(request_id)
        return RideRequest(**doc) if doc else None

    async def list_requests(self, hub_id: str | None = None) -> list[RideRequest]:
        query: dict[str, Any] = {}
        if hub_id:
            query["hub_id"] = hub_id

        if self.db is not None:
            cursor = self.db["ride_requests"].find(query, {"_id": 0}).sort("arrival_time", 1)
            docs = await cursor.to_list(length=500)
            return [RideRequest(**doc) for doc in docs]

        items = [RideRequest(**doc) for doc in self._requests.values()]
        if hub_id:
            items = [item for item in items if item.hub_id == hub_id]
        items.sort(key=lambda r: r.arrival_time)
        return items

    async def count_requests(self) -> int:
        if self.db is not None:
            return await self.db["ride_requests"].count_documents({})
        return len(self._requests)

    async def find_nearby_shared_requests(
        self,
        *,
        exclude_request_id: str,
        hub_id: str,
        center_lat: float,
        center_lng: float,
        max_distance_km: float,
    ) -> list[tuple[RideRequest, float]]:
        """
        Geospatial proximity query for active shared requests at the same hub.
        Uses MongoDB $geoNear (2dsphere) when connected to MongoDB, or Haversine in-memory.
        Returns list of (RideRequest, straight_line_distance_km).
        """
        if self.db is not None:
            pipeline = [
                {
                    "$geoNear": {
                        "near": {"type": "Point", "coordinates": [center_lng, center_lat]},
                        "distanceField": "geo_distance_meters",
                        "maxDistance": max_distance_km * 1000.0,
                        "spherical": True,
                        "query": {
                            "id": {"$ne": exclude_request_id},
                            "hub_id": hub_id,
                            "status": "active",
                            "ride_mode": "shared",
                        },
                    }
                },
                {"$project": {"_id": 0}},
            ]
            docs = await self.db["ride_requests"].aggregate(pipeline).to_list(length=200)
            results: list[tuple[RideRequest, float]] = []
            for doc in docs:
                dist_km = round(float(doc.pop("geo_distance_meters", 0.0)) / 1000.0, 3)
                results.append((RideRequest(**doc), dist_km))
            return results

        # In-memory fallback mirroring $geoNear spherical distance semantics
        results = []
        for doc in self._requests.values():
            if (
                doc["id"] == exclude_request_id
                or doc["hub_id"] != hub_id
                or doc["status"] != "active"
                or doc["ride_mode"] != "shared"
            ):
                continue
            req = RideRequest(**doc)
            dist_km = round(
                haversine_km(center_lat, center_lng, req.drop_location.lat, req.drop_location.lng),
                3,
            )
            if dist_km <= max_distance_km:
                results.append((req, dist_km))

        results.sort(key=lambda pair: pair[1])
        return results

    # --- Match Groups & Atomic Seat/Luggage Locking ---
    async def _build_initial_group_doc(
        self,
        group_id: str,
        *,
        max_seats: int,
        max_luggage_units: int,
        fallback_hub_id: str = "hub_rpr_airport",
    ) -> dict[str, Any]:
        anchor_id = group_id[4:] if group_id.startswith("grp_") else group_id
        anchor_req = await self.get_request(anchor_id)
        meetup_pin = generate_meetup_pin()
        beacon = pick_beacon_color()
        if anchor_req is not None:
            anchor_member = LobbyMember(
                user_id=anchor_req.passenger.user_id,
                request_id=anchor_req.id,
                name=anchor_req.passenger.name,
                gender=anchor_req.passenger.gender,
                phone=anchor_req.passenger.phone,
                verified=anchor_req.passenger.verified,
                luggage_units=anchor_req.luggage_units,
                drop_name=anchor_req.drop_location.name,
                ready_at_gate=False,
                joined_at=datetime.now(timezone.utc),
            )
            group = MatchGroup(
                group_id=group_id,
                hub_id=anchor_req.hub_id,
                anchor_request_id=anchor_req.id,
                seats_taken=1,
                max_seats=max_seats,
                luggage_used=anchor_req.luggage_units,
                max_luggage_units=max_luggage_units,
                women_only=anchor_req.women_only,
                meetup_pin=meetup_pin,
                beacon=beacon,
                meetup_status="waiting",
                vehicle_info=VehicleInfo(),
                members=[anchor_member],
            )
        else:
            group = MatchGroup(
                group_id=group_id,
                hub_id=fallback_hub_id,
                anchor_request_id=anchor_id,
                seats_taken=0,
                max_seats=max_seats,
                luggage_used=0,
                max_luggage_units=max_luggage_units,
                women_only=False,
                meetup_pin=meetup_pin,
                beacon=beacon,
                meetup_status="waiting",
                vehicle_info=VehicleInfo(),
                members=[],
            )
        return group.model_dump(mode="python")

    async def get_group(self, group_id: str) -> MatchGroup | None:
        if self.db is not None:
            doc = await self.db["match_groups"].find_one({"group_id": group_id}, {"_id": 0})
            return MatchGroup(**doc) if doc else None
        doc = self._groups.get(group_id)
        return MatchGroup(**doc) if doc else None

    async def atomic_join_group(
        self,
        *,
        group_id: str,
        member: LobbyMember,
        max_seats: int = 3,
        max_luggage_units: int = 4,
        women_only: bool = False,
        fallback_hub_id: str = "hub_rpr_airport",
    ) -> tuple[MatchGroup, bool]:
        """
        Atomically add a member to a cab group, enforcing seat and luggage capacity.
        Uses MongoDB conditional $lt/$lte find_one_and_update when MONGO_URI is set,
        or a per-group asyncio.Lock in memory mode.
        Returns (MatchGroup, already_member).
        """
        if self.db is not None:
            initial_doc = await self._build_initial_group_doc(
                group_id,
                max_seats=max_seats,
                max_luggage_units=max_luggage_units,
                fallback_hub_id=fallback_hub_id,
            )
            if women_only:
                initial_doc["women_only"] = True

            await self.db["match_groups"].update_one(
                {"group_id": group_id},
                {"$setOnInsert": initial_doc},
                upsert=True,
            )

            existing = await self.db["match_groups"].find_one(
                {"group_id": group_id, "members.user_id": member.user_id},
                {"_id": 0},
            )
            if existing is not None:
                return MatchGroup(**existing), True

            filter_query: dict[str, Any] = {
                "group_id": group_id,
                "seats_taken": {"$lt": max_seats},
                "luggage_used": {"$lte": max_luggage_units - member.luggage_units},
                "members.user_id": {"$ne": member.user_id},
            }
            if member.gender != "female":
                filter_query["women_only"] = {"$ne": True}

            update_doc: dict[str, Any] = {
                "$inc": {"seats_taken": 1, "luggage_used": member.luggage_units},
                "$push": {"members": member.model_dump(mode="python")},
            }
            if women_only:
                update_doc["$set"] = {"women_only": True}

            updated = await self.db["match_groups"].find_one_and_update(
                filter_query,
                update_doc,
                return_document=ReturnDocument.AFTER,
                projection={"_id": 0},
            )
            if updated is not None:
                return MatchGroup(**updated), False

            current = await self.get_group(group_id)
            if current is not None:
                if any(m.user_id == member.user_id for m in current.members):
                    return current, True
                if current.women_only and member.gender != "female":
                    raise GroupPolicyError("Women-only cab group accepts verified female riders only.")
                if current.seats_taken >= current.max_seats:
                    raise GroupCapacityError(
                        f"Cab group '{group_id}' is full ({current.seats_taken}/{current.max_seats} seats)."
                    )
                if current.luggage_used + member.luggage_units > current.max_luggage_units:
                    raise GroupCapacityError(
                        f"Luggage capacity exceeded ({current.luggage_used + member.luggage_units}/{current.max_luggage_units} units)."
                    )
            raise GroupCapacityError(f"Unable to join cab group '{group_id}'.")

        # In-memory atomic lock per group_id
        lock = self._group_locks.setdefault(group_id, asyncio.Lock())
        async with lock:
            if group_id not in self._groups:
                initial_doc = await self._build_initial_group_doc(
                    group_id,
                    max_seats=max_seats,
                    max_luggage_units=max_luggage_units,
                    fallback_hub_id=fallback_hub_id,
                )
                if women_only:
                    initial_doc["women_only"] = True
                self._groups[group_id] = initial_doc

            group = MatchGroup(**self._groups[group_id])

            if any(
                m.user_id == member.user_id
                or (member.request_id and m.request_id == member.request_id)
                for m in group.members
            ):
                return group, True

            if (group.women_only or women_only) and member.gender != "female":
                raise GroupPolicyError("Women-only cab group accepts verified female riders only.")
            if women_only and any(m.gender != "female" for m in group.members):
                raise GroupPolicyError("Cannot enforce women-only on a group with non-female members.")

            if group.seats_taken >= group.max_seats:
                raise GroupCapacityError(
                    f"Cab group '{group_id}' is full ({group.seats_taken}/{group.max_seats} seats)."
                )
            if group.luggage_used + member.luggage_units > group.max_luggage_units:
                raise GroupCapacityError(
                    f"Luggage capacity exceeded ({group.luggage_used + member.luggage_units}/{group.max_luggage_units} units)."
                )

            group.seats_taken += 1
            group.luggage_used += member.luggage_units
            if women_only:
                group.women_only = True
            group.members.append(member)
            self._groups[group_id] = group.model_dump(mode="python")
            return group, False

    async def set_member_ready(
        self,
        *,
        group_id: str,
        user_id: str,
        ready_at_gate: bool,
    ) -> MatchGroup | None:
        if self.db is not None:
            updated = await self.db["match_groups"].find_one_and_update(
                {"group_id": group_id, "members.user_id": user_id},
                {"$set": {"members.$.ready_at_gate": ready_at_gate}},
                return_document=ReturnDocument.AFTER,
                projection={"_id": 0},
            )
            return MatchGroup(**updated) if updated else None

        lock = self._group_locks.setdefault(group_id, asyncio.Lock())
        async with lock:
            doc = self._groups.get(group_id)
            if doc is None:
                return None
            group = MatchGroup(**doc)
            for member in group.members:
                if member.user_id == user_id:
                    member.ready_at_gate = ready_at_gate
            self._groups[group_id] = group.model_dump(mode="python")
            return group

    async def verify_group_pin(self, *, group_id: str, pin: str) -> tuple[MatchGroup | None, bool]:
        """Verify 4-digit meetup PIN and update meetup_status to 'boarded' on match."""
        if self.db is not None:
            updated = await self.db["match_groups"].find_one_and_update(
                {"group_id": group_id, "meetup_pin": pin},
                {"$set": {"meetup_status": "boarded"}},
                return_document=ReturnDocument.AFTER,
                projection={"_id": 0},
            )
            if updated is not None:
                return MatchGroup(**updated), True
            existing = await self.get_group(group_id)
            return existing, False

        lock = self._group_locks.setdefault(group_id, asyncio.Lock())
        async with lock:
            doc = self._groups.get(group_id)
            if doc is None:
                return None, False
            group = MatchGroup(**doc)
            if group.meetup_pin != pin:
                return group, False
            group.meetup_status = "boarded"
            self._groups[group_id] = group.model_dump(mode="python")
            return group, True

    async def log_group_vehicle(
        self,
        *,
        group_id: str,
        vehicle_info: VehicleInfo,
    ) -> MatchGroup | None:
        """Save cab license plate & note on a match group."""
        if self.db is not None:
            updated = await self.db["match_groups"].find_one_and_update(
                {"group_id": group_id},
                {"$set": {"vehicle_info": vehicle_info.model_dump(mode="python")}},
                return_document=ReturnDocument.AFTER,
                projection={"_id": 0},
            )
            return MatchGroup(**updated) if updated else None

        lock = self._group_locks.setdefault(group_id, asyncio.Lock())
        async with lock:
            doc = self._groups.get(group_id)
            if doc is None:
                return None
            group = MatchGroup(**doc)
            group.vehicle_info = vehicle_info
            self._groups[group_id] = group.model_dump(mode="python")
            return group

    async def log_private_vehicle(
        self,
        *,
        request_id: str,
        vehicle_info: VehicleInfo,
    ) -> VehicleInfo | None:
        """Save cab license plate & note for a private mode ride request."""
        req = await self.get_request(request_id)
        if req is None:
            return None
        v_doc = vehicle_info.model_dump(mode="python")
        if self.db is not None:
            await self.db["ride_requests"].update_one(
                {"id": request_id},
                {"$set": {"vehicle_info": v_doc}},
            )
        else:
            self._private_vehicles[request_id] = v_doc
        return vehicle_info

    async def get_private_vehicle(self, request_id: str) -> VehicleInfo:
        if self.db is not None:
            doc = await self.db["ride_requests"].find_one(
                {"id": request_id}, {"_id": 0, "vehicle_info": 1}
            )
            if doc and doc.get("vehicle_info"):
                return VehicleInfo(**doc["vehicle_info"])
            return VehicleInfo()
        doc = self._private_vehicles.get(request_id)
        return VehicleInfo(**doc) if doc else VehicleInfo()


store = DatabaseStore()
