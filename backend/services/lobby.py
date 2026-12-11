from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import uuid4
from fastapi import WebSocket


class ConnectionManager:
    """Room-based WebSocket manager for HubRide Live Match Lobby coordination."""

    def __init__(self) -> None:
        self.rooms: dict[str, list[dict[str, Any]]] = {}
        self.chat_history: dict[str, list[dict[str, Any]]] = {}
        self.ready_states: dict[str, dict[str, bool]] = {}

    async def connect(
        self,
        websocket: WebSocket,
        *,
        group_id: str,
        user_id: str,
        name: str,
    ) -> dict[str, Any]:
        await websocket.accept()
        room = self.rooms.setdefault(group_id, [])
        client_entry = {"ws": websocket, "user_id": user_id, "name": name}
        room.append(client_entry)
        self.ready_states.setdefault(group_id, {}).setdefault(user_id, False)
        return client_entry

    def disconnect(self, websocket: WebSocket, group_id: str) -> dict[str, Any] | None:
        room = self.rooms.get(group_id)
        if not room:
            return None

        removed: dict[str, Any] | None = None
        remaining: list[dict[str, Any]] = []
        for entry in room:
            if entry["ws"] is websocket and removed is None:
                removed = entry
            else:
                remaining.append(entry)

        if remaining:
            self.rooms[group_id] = remaining
        else:
            self.rooms.pop(group_id, None)
        return removed

    def get_online_users(self, group_id: str) -> list[dict[str, Any]]:
        room = self.rooms.get(group_id, [])
        states = self.ready_states.get(group_id, {})
        seen: dict[str, dict[str, Any]] = {}
        for entry in room:
            uid = entry["user_id"]
            seen[uid] = {
                "user_id": uid,
                "name": entry["name"],
                "ready_at_gate": states.get(uid, False),
            }
        return list(seen.values())

    def record_chat_message(
        self,
        *,
        group_id: str,
        user_id: str,
        sender: str,
        text: str,
    ) -> dict[str, Any]:
        msg = {
            "id": f"msg_{uuid4().hex[:8]}",
            "group_id": group_id,
            "user_id": user_id,
            "sender": sender,
            "text": text.strip(),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        history = self.chat_history.setdefault(group_id, [])
        history.append(msg)
        if len(history) > 50:
            del history[:-50]
        return msg

    def set_ready_state(self, *, group_id: str, user_id: str, ready_at_gate: bool) -> None:
        self.ready_states.setdefault(group_id, {})[user_id] = ready_at_gate

    async def send_personal(self, websocket: WebSocket, payload: dict[str, Any]) -> None:
        await websocket.send_json(payload)

    async def broadcast(
        self,
        group_id: str,
        payload: dict[str, Any],
        *,
        exclude_ws: WebSocket | None = None,
    ) -> None:
        room = list(self.rooms.get(group_id, []))
        stale: list[WebSocket] = []
        for entry in room:
            ws: WebSocket = entry["ws"]
            if exclude_ws is not None and ws is exclude_ws:
                continue
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)

        for ws in stale:
            self.disconnect(ws, group_id)


lobby_manager = ConnectionManager()
