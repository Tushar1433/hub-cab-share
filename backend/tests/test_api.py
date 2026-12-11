from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
import httpx

from main import app
from services.matcher import dedupe_drop_order


def test_health_and_seeded_data() -> None:
    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        body = health.json()
        assert body["status"] == "healthy"
        assert body["hubs_count"] == 4
        assert body["active_requests_count"] >= 15

        hubs = client.get("/api/hubs")
        assert hubs.status_code == 200
        hub_ids = {h["id"] for h in hubs.json()}
        assert "hub_rpr_airport" in hub_ids
        assert "hub_rpr_railway" in hub_ids

        reqs = client.get("/api/requests")
        assert reqs.status_code == 200
        assert len(reqs.json()) >= 15


def test_demo_login_create_request_and_find_matches() -> None:
    with TestClient(app) as client:
        login_res = client.post(
            "/api/auth/demo-login",
            json={
                "name": "Kavya Sharma",
                "gender": "female",
                "phone": "+91-9826100199",
                "verified": True,
                "role": "passenger",
            },
        )
        assert login_res.status_code == 200
        token = login_res.json()["access_token"]
        assert login_res.json()["user"]["verified"] is True

        arrival = (datetime.now(timezone.utc) + timedelta(minutes=18)).isoformat()
        create_res = client.post(
            "/api/requests",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "hub_id": "hub_rpr_airport",
                "drop_location": [21.2465, 81.6598, "Telibandha Square"],
                "arrival_time": arrival,
                "window_minutes": 30,
                "luggage_units": 1,
                "women_only": True,
                "ride_mode": "shared",
            },
        )
        assert create_res.status_code == 201
        created = create_res.json()
        assert created["passenger"]["name"] == "Kavya Sharma"
        assert created["drop_location"]["name"] == "Telibandha Square"

        match_res = client.post(f"/api/requests/{created['id']}/find-matches")
        assert match_res.status_code == 200
        data = match_res.json()
        assert data["matches_found"] >= 1
        for match in data["matches"]:
            assert match["group_id"].startswith("grp_")
            assert match["passenger"]["gender"] == "female"
            assert match["combined_luggage_units"] <= 4
            assert match["detour_km"] <= 2.5
            assert match["fare"]["shared_fare_inr"] < match["fare"]["solo_fare_inr"]
            assert match["fare"]["savings_percent"] > 0


def test_self_matching_excluded_by_phone() -> None:
    with TestClient(app) as client:
        # Login with Ananya Verma's exact seeded phone (+91-9826100101 from req_01)
        login_res = client.post(
            "/api/auth/demo-login",
            json={
                "name": "Ananya Verma",
                "gender": "female",
                "phone": "9826100101",
                "verified": True,
                "role": "passenger",
            },
        )
        token = login_res.json()["access_token"]
        arrival = (datetime.now(timezone.utc) + timedelta(minutes=18)).isoformat()
        create_res = client.post(
            "/api/requests",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "hub_id": "hub_rpr_airport",
                "drop_location": [21.2414, 81.6584, "Telibandha / Marine Drive"],
                "arrival_time": arrival,
                "window_minutes": 30,
                "luggage_units": 1,
                "women_only": True,
                "ride_mode": "shared",
            },
        )
        req_id = create_res.json()["id"]
        match_res = client.post(f"/api/requests/{req_id}/find-matches")
        matched_ids = {m["matched_request_id"] for m in match_res.json()["matches"]}
        assert "req_01" not in matched_ids


def test_dedupe_drop_order() -> None:
    assert dedupe_drop_order(["Telibandha / Marine Drive", "Telibandha Marine Drive"]) == [
        "Telibandha / Marine Drive"
    ]
    assert dedupe_drop_order(["Civil Lines", "Shankar Nagar"]) == [
        "Civil Lines",
        "Shankar Nagar",
    ]


def test_private_mode_returns_options_and_confirms() -> None:
    with TestClient(app) as client:
        res = client.post("/api/requests/req_09/find-matches")
        assert res.status_code == 200
        data = res.json()
        assert data["ride_mode"] == "private"
        assert data["matches_found"] == 0
        opts = data["private_options"]
        assert opts is not None
        assert len(opts["options"]) == 4
        assert opts["distance_km"] > 0
        assert opts["duration_min"] > 0
        assert opts["route_geometry"]["type"] == "LineString"
        assert "https://m.uber.com/looking?" in opts["uber_deep_link"]
        # req_09 has luggage_units=2 -> comfort_sedan recommended
        rec = [o["option_id"] for o in opts["options"] if o["recommended"]]
        assert rec == ["comfort_sedan"]

        # Create a 3-luggage request -> family_suv should be recommended
        arrival = (datetime.now(timezone.utc) + timedelta(minutes=20)).isoformat()
        suv_req = client.post(
            "/api/requests",
            json={
                "hub_id": "hub_rpr_airport",
                "drop_location": [21.1636, 81.7875, "Nava Raipur Sector 19 (Mantralaya)"],
                "arrival_time": arrival,
                "window_minutes": 30,
                "luggage_units": 3,
                "women_only": False,
                "ride_mode": "private",
            },
        ).json()
        priv_res = client.get(f"/api/requests/{suv_req['id']}/private-options")
        assert priv_res.status_code == 200
        priv_data = priv_res.json()
        assert [o["option_id"] for o in priv_data["options"] if o["recommended"]] == [
            "family_suv"
        ]

        confirm_res = client.post(
            f"/api/requests/{suv_req['id']}/confirm-private",
            json={"option_id": "family_suv"},
        )
        assert confirm_res.status_code == 200
        confirmed = confirm_res.json()
        assert confirmed["status"] == "confirmed_private"
        assert confirmed["trip_reference"].startswith("HR-")
        assert confirmed["selected_option"]["option_id"] == "family_suv"


def test_women_only_constraint_rejects_male_requester() -> None:
    with TestClient(app) as client:
        arrival = (datetime.now(timezone.utc) + timedelta(minutes=20)).isoformat()
        res = client.post(
            "/api/requests",
            json={
                "hub_id": "hub_rpr_airport",
                "drop_location": {"lat": 21.2414, "lng": 81.6584, "name": "Telibandha"},
                "arrival_time": arrival,
                "window_minutes": 30,
                "luggage_units": 1,
                "women_only": True,
                "ride_mode": "shared",
                "passenger_name": "Test Male",
                "passenger_gender": "male",
                "passenger_phone": "+91-9999999999",
            },
        )
        assert res.status_code == 422


def test_atomic_join_concurrent_last_seat_lock() -> None:
    async def run_race() -> list[int]:
        transport = httpx.ASGITransport(app=app)
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
                group_id = "grp_race_test_seat"
                # Anchor has 0 seats; set max_seats=2 and race 3 concurrent joins
                r1, r2, r3 = await asyncio.gather(
                    ac.post(
                        f"/api/matches/{group_id}/join",
                        json={
                            "user_id": "race_u1",
                            "name": "Rider One",
                            "gender": "female",
                            "luggage_units": 1,
                            "max_seats": 2,
                        },
                    ),
                    ac.post(
                        f"/api/matches/{group_id}/join",
                        json={
                            "user_id": "race_u2",
                            "name": "Rider Two",
                            "gender": "female",
                            "luggage_units": 1,
                            "max_seats": 2,
                        },
                    ),
                    ac.post(
                        f"/api/matches/{group_id}/join",
                        json={
                            "user_id": "race_u3",
                            "name": "Rider Three",
                            "gender": "female",
                            "luggage_units": 1,
                            "max_seats": 2,
                        },
                    ),
                )
                return sorted([r1.status_code, r2.status_code, r3.status_code])

    statuses = asyncio.run(run_race())
    assert statuses == [200, 200, 409]


def test_websocket_lobby_broadcasts_ready_and_chat() -> None:
    with TestClient(app) as client:
        group_id = "grp_ws_test"
        with client.websocket_connect(
            f"/ws/lobby/{group_id}?user_id=u_alpha&name=Alpha"
        ) as ws1:
            snap1 = ws1.receive_json()
            assert snap1["type"] == "room_snapshot"

            with client.websocket_connect(
                f"/ws/lobby/{group_id}?user_id=u_beta&name=Beta"
            ) as ws2:
                snap2 = ws2.receive_json()
                assert snap2["type"] == "room_snapshot"
                assert len(snap2["online_users"]) == 2

                joined_notice = ws1.receive_json()
                assert joined_notice["type"] == "member_joined"
                assert joined_notice["user_id"] == "u_beta"

                # Alpha toggles ready status
                ws1.send_json({"type": "toggle_ready", "ready_at_gate": True})
                st1 = ws1.receive_json()
                st2 = ws2.receive_json()
                assert st1["type"] == "status_updated"
                assert st2["type"] == "status_updated"
                assert st2["ready_at_gate"] is True

                # Beta sends chat message
                ws2.send_json({"type": "chat_message", "text": "At Gate 2 pillar B"})
                chat1 = ws1.receive_json()
                chat2 = ws2.receive_json()
                assert chat1["type"] == "chat_message"
                assert chat2["type"] == "chat_message"
                assert chat1["message"]["text"] == "At Gate 2 pillar B"


def test_meetup_pin_beacon_and_vehicle_logging() -> None:
    with TestClient(app) as client:
        group_id = "grp_req_02"
        join_res = client.post(
            f"/api/matches/{group_id}/join",
            json={
                "user_id": "usr_pin_tester",
                "name": "Pin Tester",
                "gender": "female",
                "luggage_units": 1,
            },
        )
        assert join_res.status_code == 200
        joined = join_res.json()
        assert len(joined["meetup_pin"]) == 4 and joined["meetup_pin"].isdigit()
        assert joined["beacon"]["name"] in {
            "Neon Teal",
            "Solar Amber",
            "Electric Coral",
            "Vivid Indigo",
        }
        assert joined["beacon"]["hex"] in {
            "#00D4AA",
            "#FFB703",
            "#FF4D6D",
            "#4F46E5",
        }
        assert joined["meetup_status"] == "waiting"

        # Invalid Indian plate formats must fail with 422
        bad_plate = client.post(
            f"/api/matches/{group_id}/vehicle",
            json={"plate_number": "INVALID-123"},
        )
        assert bad_plate.status_code == 422

        bad_plate_2 = client.post(
            f"/api/matches/{group_id}/vehicle",
            json={"plate_number": "12 34 AB 5678"},
        )
        assert bad_plate_2.status_code == 422

        # Wrong PIN must fail with 400
        wrong_pin = "0000" if joined["meetup_pin"] != "0000" else "9999"
        bad_pin_res = client.post(
            f"/api/matches/{group_id}/verify-pin",
            json={"pin": wrong_pin},
        )
        assert bad_pin_res.status_code == 400

        with client.websocket_connect(
            f"/ws/lobby/{group_id}?user_id=usr_pin_tester&name=Pin+Tester"
        ) as ws:
            snap = ws.receive_json()
            assert snap["type"] == "room_snapshot"
            assert snap["group"]["meetup_pin"] == joined["meetup_pin"]

            # Valid PIN verifies and broadcasts meetup_verified
            ok_pin_res = client.post(
                f"/api/matches/{group_id}/verify-pin",
                json={"pin": joined["meetup_pin"]},
            )
            assert ok_pin_res.status_code == 200
            assert ok_pin_res.json()["meetup_status"] == "boarded"

            ws_verified = ws.receive_json()
            assert ws_verified["type"] == "meetup_verified"
            assert ws_verified["meetup_status"] == "boarded"

            # Valid lowercase plate normalizes to uppercase and broadcasts vehicle_logged
            ok_plate = client.post(
                f"/api/matches/{group_id}/vehicle",
                json={
                    "plate_number": "cg 04 tx 4821",
                    "cab_note": "White Dzire • Prepaid Gate 2",
                },
            )
            assert ok_plate.status_code == 200
            assert ok_plate.json()["vehicle_info"]["plate_number"] == "CG 04 TX 4821"

            ws_vehicle = ws.receive_json()
            assert ws_vehicle["type"] == "vehicle_logged"
            assert ws_vehicle["vehicle_info"]["plate_number"] == "CG 04 TX 4821"


def test_private_trip_vehicle_logging() -> None:
    with TestClient(app) as client:
        res = client.post(
            "/api/requests/req_09/vehicle",
            json={"plate_number": "CG-04-AB-9876", "cab_note": "Silver Etios"},
        )
        assert res.status_code == 200
        assert res.json()["vehicle_info"]["plate_number"] == "CG-04-AB-9876"

        confirmed = client.post("/api/requests/req_09/confirm-private", json={}).json()
        assert confirmed["vehicle_info"]["plate_number"] == "CG-04-AB-9876"
        assert confirmed["vehicle_info"]["cab_note"] == "Silver Etios"


def test_places_search_seeded_photon_and_ttl_cache(monkeypatch) -> None:
    from services import places as places_svc

    places_svc.clear_places_cache()
    call_counter = {"count": 0}

    class FakeResp:
        def __init__(self, payload: dict) -> None:
            self._payload = payload

        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return self._payload

    async def fake_get(self, url, params=None, headers=None, timeout=None):
        call_counter["count"] += 1
        return FakeResp(
            {
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "properties": {
                            "name": "Magneto The Mall",
                            "street": "GE Road, Labhandi",
                            "city": "Raipur",
                            "state": "Chhattisgarh",
                            "countrycode": "IN",
                        },
                        "geometry": {"type": "Point", "coordinates": [81.6932, 21.2391]},
                    }
                ],
            }
        )

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)

    with TestClient(app) as client:
        # 1. Non-seeded query hits Photon once
        res1 = client.get(
            "/api/places/search",
            params={"q": "Magneto Mall", "lat": 21.1804, "lon": 81.7388, "limit": 6},
        )
        assert res1.status_code == 200
        items1 = res1.json()
        assert len(items1) == 1
        assert items1[0]["name"] == "Magneto The Mall"
        assert items1[0]["source"] == "photon"
        assert call_counter["count"] == 1

        # 2. Repeated query hits 10-minute TTL cache (no extra HTTP call)
        res2 = client.get(
            "/api/places/search",
            params={"q": "Magneto Mall", "lat": 21.1804, "lon": 81.7388, "limit": 6},
        )
        assert res2.status_code == 200
        assert call_counter["count"] == 1

        # 3. Seeded locality query puts seeded match first
        res3 = client.get("/api/places/search", params={"q": "Telibandha", "limit": 6})
        assert res3.status_code == 200
        items3 = res3.json()
        assert items3[0]["source"] == "seeded"
        assert "Telibandha" in items3[0]["name"]


def test_places_reverse_and_custom_pickup_request(monkeypatch) -> None:
    from services import places as places_svc

    places_svc.clear_places_cache()

    class FakeResp:
        def __init__(self, payload: dict) -> None:
            self._payload = payload

        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return self._payload

    async def fake_get(self, url, params=None, headers=None, timeout=None):
        return FakeResp(
            {
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "properties": {
                            "name": "Marine Drive Square",
                            "street": "Gaurav Path",
                            "city": "Raipur",
                            "state": "Chhattisgarh",
                            "countrycode": "IN",
                        },
                        "geometry": {"type": "Point", "coordinates": [81.6584, 21.2414]},
                    }
                ],
            }
        )

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)

    with TestClient(app) as client:
        rev = client.get("/api/places/reverse", params={"lat": 21.2414, "lon": 81.6584})
        assert rev.status_code == 200
        rev_data = rev.json()
        assert rev_data["name"] == "Marine Drive Square"
        assert rev_data["source"] == "photon"

        # Custom pickup landmark request works end-to-end
        arrival = (datetime.now(timezone.utc) + timedelta(minutes=20)).isoformat()
        create_res = client.post(
            "/api/requests",
            json={
                "custom_pickup": {
                    "lat": 21.2537,
                    "lng": 81.6517,
                    "name": "Pandri Bus Stand, Raipur",
                },
                "drop_location": {
                    "lat": 21.2391,
                    "lng": 81.6932,
                    "name": "Magneto The Mall",
                },
                "arrival_time": arrival,
                "window_minutes": 30,
                "luggage_units": 1,
                "women_only": False,
                "ride_mode": "shared",
            },
        )
        assert create_res.status_code == 201
        created = create_res.json()
        assert created["hub_name"] == "Pandri Bus Stand, Raipur"
        assert created["hub_id"].startswith("custom_")
