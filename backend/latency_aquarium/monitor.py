"""Runs the measurement loops for one session at a time."""

from __future__ import annotations

import asyncio
import logging
import sqlite3
import time
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, field

from .hub import Hub
from .models import Measurement, MonitorState, Target
from .probe import ProbeResult
from .storage import Storage

logger = logging.getLogger(__name__)

Probe = Callable[[Target], Awaitable[ProbeResult]]


def now_ms() -> int:
    return time.time_ns() // 1_000_000


class AlreadyRunningError(RuntimeError):
    """A session is being recorded; only one can run at a time."""


@dataclass
class _Run:
    session_id: str
    started_at: int
    targets: list[Target]
    tasks: list[asyncio.Task[None]] = field(default_factory=list)


class Monitor:
    def __init__(self, storage: Storage, hub: Hub, probe: Probe, max_concurrent: int) -> None:
        self._storage = storage
        self._hub = hub
        self._probe = probe
        self._slots = asyncio.Semaphore(max_concurrent)
        self._run: _Run | None = None
        self._lock = asyncio.Lock()

    @property
    def running(self) -> bool:
        return self._run is not None

    @property
    def session_id(self) -> str | None:
        return self._run.session_id if self._run else None

    def state(self) -> MonitorState:
        run = self._run
        return MonitorState(
            session_id=run.session_id if run else None,
            started_at=run.started_at if run else None,
            targets=run.targets if run else [],
            server_time=now_ms(),
        )

    async def start(self, targets: Sequence[Target]) -> MonitorState:
        async with self._lock:
            if self._run:
                raise AlreadyRunningError
            started_at = now_ms()
            session_id = await asyncio.to_thread(self._storage.create_session, targets, started_at)
            run = _Run(session_id, started_at, list(targets))
            self._run = run
            self._broadcast_state()
            run.tasks = [
                asyncio.create_task(self._watch(run, target), name=f"watch-{target.id}")
                for target in targets
            ]
            return self.state()

    async def stop(self) -> MonitorState:
        """Cancel every loop, wait until they are gone, then close the session."""
        async with self._lock:
            run = self._run
            if run:
                for task in run.tasks:
                    task.cancel()
                await asyncio.gather(*run.tasks, return_exceptions=True)
                await asyncio.to_thread(self._storage.end_session, run.session_id, now_ms())
                self._run = None
                self._broadcast_state()
            return self.state()

    def _broadcast_state(self) -> None:
        self._hub.publish({"type": "state", **self.state().model_dump(by_alias=True)})

    async def _watch(self, run: _Run, target: Target) -> None:
        interval = target.interval_ms / 1000
        loop = asyncio.get_running_loop()
        due = loop.time()
        last_t = -1
        while True:
            async with self._slots:
                # The wall clock keeps a suspended laptop visible as a gap in the data.
                t = max(now_ms() - run.started_at, last_t + 1)
                result = await self._attempt(target)
            last_t = t
            measurement = Measurement(
                target_id=target.id,
                t=t,
                status=result.status,
                connect_ms=result.connect_ms,
                dns_ms=result.dns_ms,
            )
            await self._record(run.session_id, measurement)
            # Keep a fixed rhythm, but never try to catch up on missed rounds.
            due = max(due + interval, loop.time() + min(interval, 0.25))
            await asyncio.sleep(due - loop.time())

    async def _attempt(self, target: Target) -> ProbeResult:
        try:
            return await self._probe(target)
        except Exception:
            # One broken target must not end the session for the others.
            logger.exception("Unexpected error while probing a target")
            return ProbeResult("error")

    async def _record(self, session_id: str, measurement: Measurement) -> None:
        try:
            await asyncio.to_thread(self._storage.add_measurement, session_id, measurement)
        except sqlite3.Error:
            logger.exception("Could not store a measurement")
        self._hub.publish(
            {
                "type": "sample",
                "sessionId": session_id,
                "sample": measurement.model_dump(by_alias=True),
            }
        )
