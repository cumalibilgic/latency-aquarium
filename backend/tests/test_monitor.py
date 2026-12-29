from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from pathlib import Path

import pytest

from latency_aquarium.hub import QUEUE_SIZE, Hub
from latency_aquarium.models import Target, TargetCreate
from latency_aquarium.monitor import AlreadyRunningError, Monitor
from latency_aquarium.probe import ProbeResult
from latency_aquarium.storage import Storage

Scenario = Callable[[Storage, Hub, list[Target]], Awaitable[None]]


def run(tmp_path: Path, count: int, scenario: Scenario) -> None:
    storage = Storage(tmp_path / "db.sqlite3")
    targets = []
    for i in range(count):
        new = TargetCreate(name=f"T{i}", host="example.test", port=443, interval_ms=1000)
        target = storage.add_target(new, 99)
        assert target
        targets.append(target)
    try:
        asyncio.run(asyncio.wait_for(scenario(storage, Hub(), targets), 10))
    finally:
        storage.close()


def test_stop_cancels_probes_in_flight_and_closes_the_session(tmp_path: Path) -> None:
    async def scenario(storage: Storage, hub: Hub, targets: list[Target]) -> None:
        started, cancelled = asyncio.Event(), asyncio.Event()

        async def hanging(_target: Target) -> ProbeResult:
            started.set()
            try:
                await asyncio.sleep(60)
            except asyncio.CancelledError:
                cancelled.set()
                raise
            raise AssertionError

        monitor = Monitor(storage, hub, hanging, 4)
        state = await monitor.start(targets)
        assert state.session_id
        await started.wait()
        await monitor.stop()
        assert cancelled.is_set()
        assert not monitor.running
        assert [t for t in asyncio.all_tasks() if t.get_name().startswith("watch-")] == []
        assert storage.get_session(state.session_id).ended_at is not None
        await monitor.stop()  # stopping twice is harmless

    run(tmp_path, 1, scenario)


def test_only_one_session_at_a_time(tmp_path: Path) -> None:
    async def scenario(storage: Storage, hub: Hub, targets: list[Target]) -> None:
        async def ok(_target: Target) -> ProbeResult:
            return ProbeResult("ok", 1.0)

        monitor = Monitor(storage, hub, ok, 4)
        await monitor.start(targets)
        with pytest.raises(AlreadyRunningError):
            await monitor.start(targets)
        await monitor.stop()

    run(tmp_path, 1, scenario)


def test_concurrency_limit(tmp_path: Path) -> None:
    async def scenario(storage: Storage, hub: Hub, targets: list[Target]) -> None:
        active = peak = done = 0
        finished = asyncio.Event()

        async def slow(_target: Target) -> ProbeResult:
            nonlocal active, peak, done
            active += 1
            peak = max(peak, active)
            await asyncio.sleep(0.02)
            active -= 1
            done += 1
            if done >= len(targets):
                finished.set()
            return ProbeResult("ok", 1.0)

        monitor = Monitor(storage, hub, slow, 2)
        await monitor.start(targets)
        await finished.wait()
        await monitor.stop()
        assert peak == 2

    run(tmp_path, 7, scenario)


def test_a_crashing_probe_is_recorded_and_does_not_stop_others(tmp_path: Path) -> None:
    async def scenario(storage: Storage, hub: Hub, targets: list[Target]) -> None:
        async def flaky(target: Target) -> ProbeResult:
            if target == targets[0]:
                raise ValueError("bug")
            return ProbeResult("ok", 1.0)

        monitor = Monitor(storage, hub, flaky, 4)
        with hub.subscribe() as queue:
            state = await monitor.start(targets)
            samples_seen = 0
            while samples_seen < len(targets):
                samples_seen += '"type":"sample"' in (await queue.get() or "")
        await monitor.stop()
        assert state.session_id
        samples = storage.get_session(state.session_id).samples
        assert {s.target_id: s.status for s in samples} == {
            targets[0].id: "error",
            targets[1].id: "ok",
        }

    run(tmp_path, 2, scenario)


def test_hub_drops_clients_that_stop_reading() -> None:
    async def scenario() -> None:
        hub = Hub()
        with hub.subscribe() as queue:
            for i in range(QUEUE_SIZE + 5):
                hub.publish({"n": i})
            assert await queue.get() is None
            assert queue.empty()

    asyncio.run(scenario())
