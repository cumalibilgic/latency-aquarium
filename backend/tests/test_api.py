from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from .conftest import ORIGIN

# The test client would otherwise send its own "testserver" host name.
WS_URL = "ws://127.0.0.1:8765/ws/live"
TARGET = {"name": "Site", "host": "example.test", "port": 443, "intervalMs": 1000}


def create(client: TestClient, **overrides: object) -> dict[str, Any]:
    response = client.post("/api/targets", json={**TARGET, **overrides})
    assert response.status_code == 201, response.text
    result: dict[str, Any] = response.json()
    return result


def test_target_lifecycle(client: TestClient) -> None:
    target = create(client)
    assert client.get("/api/targets").json() == [target]
    assert client.delete(f"/api/targets/{target['id']}").status_code == 204
    assert client.delete(f"/api/targets/{target['id']}").status_code == 404


def test_rejects_invalid_targets(client: TestClient) -> None:
    for bad in ({"port": 0}, {"host": "http://x.test"}, {"intervalMs": 10}, {"name": ""}):
        assert client.post("/api/targets", json={**TARGET, **bad}).status_code == 422
    assert client.get("/api/targets").json() == []


def test_target_limit(client: TestClient) -> None:
    for i in range(3):
        create(client, name=f"T{i}")
    assert client.post("/api/targets", json=TARGET).status_code == 409


def test_nothing_is_measured_until_started(client: TestClient) -> None:
    create(client)
    assert client.get("/api/monitor").json()["sessionId"] is None
    assert client.get("/api/sessions").json() == []


def test_live_session_is_streamed_and_stored(client: TestClient) -> None:
    good, bad = create(client), create(client, name="Closed", port=1)
    with client.websocket_connect(WS_URL, headers={"origin": ORIGIN}) as socket:
        assert socket.receive_json()["sessionId"] is None
        started = client.post("/api/monitor/start", json={"targetIds": [good["id"], bad["id"]]})
        session_id = started.json()["sessionId"]
        assert socket.receive_json()["sessionId"] == session_id
        messages = [socket.receive_json(), socket.receive_json()]
        assert {m["sample"]["targetId"]: m["sample"]["status"] for m in messages} == {
            good["id"]: "ok",
            bad["id"]: "refused",
        }
        assert (
            client.post("/api/monitor/start", json={"targetIds": [good["id"]]}).status_code == 409
        )
        assert client.delete(f"/api/sessions/{session_id}").status_code == 409
        assert client.post("/api/monitor/stop").json()["sessionId"] is None
        while (message := socket.receive_json())["type"] == "sample":
            pass
        assert message["sessionId"] is None

    detail = client.get(f"/api/sessions/{session_id}").json()
    assert detail["endedAt"] is not None
    assert {s["status"] for s in detail["samples"]} == {"ok", "refused"}
    assert client.delete(f"/api/sessions/{session_id}").status_code == 204
    assert client.get(f"/api/sessions/{session_id}").status_code == 404


def test_start_requires_known_targets(client: TestClient) -> None:
    assert client.post("/api/monitor/start", json={"targetIds": ["nope"]}).status_code == 404
    assert client.post("/api/monitor/start", json={"targetIds": []}).status_code == 422


@pytest.mark.parametrize(
    "origin",
    [
        "https://evil.test",
        "http://127.0.0.1:9999",
        "http://127.0.0.1.evil.test:8765",
        "http://evil.test@127.0.0.1:8765",
        "file://",
        "null",
        "",
    ],
)
def test_foreign_origins_are_rejected(client: TestClient, origin: str) -> None:
    response = client.post("/api/targets", json=TARGET, headers={"origin": origin})
    assert response.status_code == 403
    with (
        pytest.raises(WebSocketDisconnect) as closed,
        client.websocket_connect(WS_URL, headers={"origin": origin}),
    ):
        pass
    assert closed.value.code == 1008


def test_websocket_requires_an_origin(client: TestClient) -> None:
    with pytest.raises(WebSocketDisconnect), client.websocket_connect(WS_URL):
        pass


@pytest.mark.parametrize(
    "origin", [ORIGIN, "http://localhost:8765", "http://[::1]:8765", "http://127.0.0.1:5180"]
)
def test_own_origins_are_accepted(client: TestClient, origin: str) -> None:
    assert client.get("/api/health", headers={"origin": origin}).status_code == 200
    with client.websocket_connect(WS_URL, headers={"origin": origin}) as socket:
        assert socket.receive_json()["type"] == "state"


@pytest.mark.parametrize("host", ["rebound.test", "rebound.test:8765", "", "127.0.0.1@evil.test"])
def test_foreign_hosts_are_rejected(client: TestClient, host: str) -> None:
    assert client.get("/api/health", headers={"host": host}).status_code == 403
    headers = {"host": host, "origin": ORIGIN}
    with pytest.raises(WebSocketDisconnect), client.websocket_connect(WS_URL, headers=headers):
        pass


def test_security_headers(client: TestClient) -> None:
    headers = client.get("/api/health").headers
    assert "default-src 'self'" in headers["content-security-policy"]
    assert headers["x-content-type-options"] == "nosniff"
