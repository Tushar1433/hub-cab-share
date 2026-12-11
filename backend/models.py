from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Literal
from pydantic import BaseModel, Field, field_validator, model_validator

INDIAN_PLATE_REGEX = re.compile(r"^[A-Z]{2}[\s-]?[0-9]{2}[\s-]?[A-Z]{1,2}[\s-]?[0-9]{4}$")


def ensure_utc(dt: datetime) -> datetime:
    """Normalize any datetime to timezone-aware UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class GeoPoint(BaseModel):
    """GeoJSON Point ([lng, lat]) for MongoDB 2dsphere geospatial indexing."""

    type: Literal["Point"] = "Point"
    coordinates: list[float] = Field(..., min_length=2, max_length=2)

    @classmethod
    def from_lat_lng(cls, lat: float, lng: float) -> "GeoPoint":
        return cls(type="Point", coordinates=[round(float(lng), 6), round(float(lat), 6)])


class DropLocation(BaseModel):
    """Drop-off destination supporting both {lat, lng, name} object and [lat, lng, name] list."""

    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    name: str = Field(..., min_length=1, max_length=160)

    @model_validator(mode="before")
    @classmethod
    def parse_list_or_dict(cls, value: Any) -> Any:
        if isinstance(value, (list, tuple)):
            if len(value) != 3:
                raise ValueError("drop_location list must be [lat, lng, name]")
            return {"lat": value[0], "lng": value[1], "name": str(value[2])}
        return value


class DemoLoginRequest(BaseModel):
    """Instant demo profile login payload for testing roles & safety filters."""

    name: str = Field(..., min_length=2, max_length=80)
    gender: Literal["female", "male", "other"]
    phone: str = Field(..., min_length=6, max_length=20)
    verified: bool = True
    role: Literal["passenger", "admin"] = "passenger"


class UserProfile(BaseModel):
    id: str
    name: str
    gender: Literal["female", "male", "other"]
    phone: str
    verified: bool = True
    role: Literal["passenger", "admin"] = "passenger"
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfile


class Hub(BaseModel):
    id: str
    name: str
    code: str
    hub_type: Literal["airport", "railway", "bus"]
    city: str
    lat: float
    lng: float
    address: str
    location: GeoPoint


class DropLocality(BaseModel):
    id: str
    name: str
    city: str
    zone: str
    lat: float
    lng: float
    distance_from_airport_km: float


class PlaceSuggestion(BaseModel):
    name: str
    subtitle: str
    lat: float
    lng: float
    source: Literal["seeded", "photon", "ola_maps"]


class ReversePlaceResponse(BaseModel):
    name: str
    subtitle: str
    lat: float
    lng: float
    source: Literal["photon", "ola_maps", "fallback"] = "photon"


class RideRequestCreate(BaseModel):
    hub_id: str | None = Field(default=None, min_length=1)
    custom_pickup: DropLocation | None = None
    drop_location: DropLocation
    arrival_time: datetime
    window_minutes: int = Field(default=30, ge=5, le=180)
    luggage_units: int = Field(default=1, ge=0, le=4)
    women_only: bool = False
    ride_mode: Literal["shared", "private"] = "shared"

    # Optional inline passenger overrides when testing without Bearer token
    passenger_name: str | None = Field(default=None, min_length=2, max_length=80)
    passenger_gender: Literal["female", "male", "other"] | None = None
    passenger_phone: str | None = Field(default=None, min_length=6, max_length=20)
    passenger_verified: bool | None = None

    @model_validator(mode="after")
    def require_hub_or_custom_pickup(self) -> "RideRequestCreate":
        if not self.hub_id and self.custom_pickup is None:
            raise ValueError("Either hub_id or custom_pickup must be provided.")
        return self

    @field_validator("arrival_time")
    @classmethod
    def normalize_arrival_time(cls, value: datetime) -> datetime:
        return ensure_utc(value)


class PassengerSummary(BaseModel):
    user_id: str
    name: str
    gender: Literal["female", "male", "other"]
    phone: str
    verified: bool


class RideRequest(BaseModel):
    id: str
    hub_id: str
    hub_name: str | None = None
    passenger: PassengerSummary
    drop_location: DropLocation
    drop_geojson: GeoPoint
    arrival_time: datetime
    window_minutes: int
    luggage_units: int
    women_only: bool
    ride_mode: Literal["shared", "private"]
    status: Literal["active", "matched", "cancelled"] = "active"
    created_at: datetime


class FareBreakdown(BaseModel):
    solo_fare_inr: float
    shared_fare_inr: float
    co_passenger_solo_fare_inr: float
    co_passenger_shared_fare_inr: float
    total_cab_fare_inr: float
    savings_inr: float
    savings_percent: float
    distance_weight_ratio: float


class MatchCandidate(BaseModel):
    group_id: str
    matched_request_id: str
    passenger: PassengerSummary
    drop_location: DropLocation
    arrival_time: datetime
    window_minutes: int
    overlap_minutes: int
    luggage_units: int
    combined_luggage_units: int
    women_only: bool
    geospatial_distance_km: float
    detour_km: float
    solo_distance_km: float
    shared_route_distance_km: float
    drop_order: list[str]
    route_source: Literal["osrm", "haversine_fallback"]
    route_geometry: dict[str, Any] | None = None
    fare: FareBreakdown
    match_score: float


class LobbyMember(BaseModel):
    user_id: str
    request_id: str | None = None
    name: str
    gender: Literal["female", "male", "other"] = "other"
    phone: str = ""
    verified: bool = True
    luggage_units: int = 1
    drop_name: str = ""
    ready_at_gate: bool = False
    joined_at: datetime


class BeaconColor(BaseModel):
    name: Literal["Neon Teal", "Solar Amber", "Electric Coral", "Vivid Indigo"]
    hex: Literal["#00D4AA", "#FFB703", "#FF4D6D", "#4F46E5"]


class VehicleInfo(BaseModel):
    plate_number: str | None = None
    cab_note: str | None = None
    logged_by: str | None = None


class MatchGroup(BaseModel):
    group_id: str
    hub_id: str
    anchor_request_id: str
    seats_taken: int
    max_seats: int = 3
    luggage_used: int
    max_luggage_units: int = 4
    women_only: bool = False
    meetup_pin: str = "4829"
    beacon: BeaconColor = Field(
        default_factory=lambda: BeaconColor(name="Neon Teal", hex="#00D4AA")
    )
    meetup_status: Literal["waiting", "boarded"] = "waiting"
    vehicle_info: VehicleInfo = Field(default_factory=VehicleInfo)
    members: list[LobbyMember]


class JoinMatchRequest(BaseModel):
    request_id: str | None = None
    user_id: str | None = None
    name: str | None = None
    gender: Literal["female", "male", "other"] | None = None
    phone: str | None = None
    verified: bool | None = None
    luggage_units: int | None = Field(default=None, ge=0, le=4)
    women_only: bool | None = None
    drop_name: str | None = None
    max_seats: int = Field(default=3, ge=2, le=4)


class JoinMatchResponse(BaseModel):
    group_id: str
    hub_id: str
    seats_taken: int
    max_seats: int
    luggage_used: int
    max_luggage_units: int
    already_member: bool = False
    meetup_pin: str
    beacon: BeaconColor
    meetup_status: Literal["waiting", "boarded"]
    vehicle_info: VehicleInfo = Field(default_factory=VehicleInfo)
    members: list[LobbyMember]
    message: str


class VerifyPinRequest(BaseModel):
    pin: str = Field(..., min_length=4, max_length=4)

    @field_validator("pin")
    @classmethod
    def validate_pin_digits(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned.isdigit() or len(cleaned) != 4:
            raise ValueError("Meetup PIN must be a 4-digit number.")
        return cleaned


class VerifyPinResponse(BaseModel):
    group_id: str
    verified: bool
    meetup_status: Literal["waiting", "boarded"]
    message: str


class VehicleLogRequest(BaseModel):
    plate_number: str = Field(..., min_length=8, max_length=20)
    cab_note: str | None = Field(default=None, max_length=120)
    logged_by: str | None = Field(default=None, max_length=80)

    @field_validator("plate_number")
    @classmethod
    def validate_indian_plate(cls, value: str) -> str:
        upper = re.sub(r"\s+", " ", value.strip().upper())
        if not INDIAN_PLATE_REGEX.match(upper):
            raise ValueError(
                "Invalid Indian vehicle plate format. Expected e.g. 'CG 04 TX 4821'."
            )
        return upper

    @field_validator("cab_note", "logged_by")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class VehicleLogResponse(BaseModel):
    target_id: str
    vehicle_info: VehicleInfo
    message: str


class PrivateCabOption(BaseModel):
    option_id: Literal["prepaid_counter", "mini_hatch", "comfort_sedan", "family_suv"]
    title: str
    vehicle_examples: str
    pickup_note: str
    max_luggage_units: int
    luggage_fits: bool
    estimated_fare_inr: float
    surge_free: bool = False
    recommended: bool = False


class PrivateOptionsResponse(BaseModel):
    request_id: str
    hub_id: str
    hub_name: str
    hub_code: str
    pickup_gate: str
    drop_location: DropLocation
    distance_km: float
    duration_min: float
    route_source: Literal["osrm", "haversine_fallback"]
    route_geometry: dict[str, Any]
    uber_deep_link: str
    options: list[PrivateCabOption]


class ConfirmPrivateRequest(BaseModel):
    option_id: Literal["prepaid_counter", "mini_hatch", "comfort_sedan", "family_suv"] | None = None


class ConfirmPrivateResponse(BaseModel):
    trip_reference: str
    request_id: str
    status: Literal["confirmed_private"] = "confirmed_private"
    hub_id: str
    hub_name: str
    hub_code: str
    pickup_gate: str
    drop_location: DropLocation
    selected_option: PrivateCabOption
    distance_km: float
    duration_min: float
    route_source: Literal["osrm", "haversine_fallback"]
    route_geometry: dict[str, Any]
    uber_deep_link: str
    vehicle_info: VehicleInfo = Field(default_factory=VehicleInfo)
    confirmed_at: datetime


class FindMatchesResponse(BaseModel):
    request_id: str
    hub_id: str
    hub_name: str
    ride_mode: Literal["shared", "private"]
    total_candidates_evaluated: int
    matches_found: int
    max_detour_km: float
    max_luggage_units: int
    message: str
    matches: list[MatchCandidate]
    private_options: PrivateOptionsResponse | None = None
