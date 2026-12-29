from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from latency_aquarium.app import create_app
from latency_aquarium.config import Settings
from latency_aquarium.models import Target
from latency_aquarium.probe import ProbeResult

ORIGIN = "http://127.0.0.1:8765"


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        db_path=tmp_path / "test.sqlite3", static_dir=tmp_path / "missing", max_targets=3
    )


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    async def fake_probe(target: Target) -> ProbeResult:
        if target.port == 1:
            return ProbeResult("refused")
        return ProbeResult("ok", connect_ms=12.5, dns_ms=1.0)

    with TestClient(create_app(settings, fake_probe), base_url=ORIGIN) as test_client:
        yield test_client
