"""FastAPI application factory."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import anyio
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from . import __version__
from .config import Settings
from .hub import Hub
from .models import (
    MonitorState,
    SessionDetail,
    SessionSummary,
    StartRequest,
    Target,
    TargetCreate,
)
from .monitor import AlreadyRunningError, Monitor, Probe
from .probe import ProbeResult, SystemResolver, probe
from .security import SECURITY_HEADERS, LocalOnlyMiddleware
from .storage import NotFoundError, Storage


def create_app(settings: Settings | None = None, probe_target: Probe | None = None) -> FastAPI:
    """Build the application. ``probe_target`` replaces the network in tests."""
    settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        resolver = SystemResolver()

        async def tcp_probe(target: Target) -> ProbeResult:
            return await probe(
                target.host,
                target.port,
                resolver=resolver,
                connect_timeout_s=settings.connect_timeout_s,
                dns_timeout_s=settings.dns_timeout_s,
            )

        storage = Storage(settings.db_path)
        storage.close_interrupted_sessions()
        hub = Hub()
        monitor = Monitor(storage, hub, probe_target or tcp_probe, settings.max_concurrent_probes)
        app.state.storage, app.state.hub, app.state.monitor = storage, hub, monitor
        try:
            yield
        finally:
            await monitor.stop()
            hub.close()
            resolver.close()
            storage.close()

    # The bundled API docs load assets from a CDN, so they stay disabled.
    app = FastAPI(
        title="Latency Aquarium",
        version=__version__,
        docs_url=None,
        redoc_url=None,
        lifespan=lifespan,
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next: Any) -> Response:
        response: Response = await call_next(request)
        response.headers.update(SECURITY_HEADERS)
        return response

    # Added last, so it runs first.
    app.add_middleware(LocalOnlyMiddleware, settings=settings)

    @app.exception_handler(NotFoundError)
    async def not_found(_request: Request, _error: NotFoundError) -> JSONResponse:
        return JSONResponse({"detail": "Not found"}, 404)

    def storage() -> Storage:
        result: Storage = app.state.storage
        return result

    def monitor() -> Monitor:
        result: Monitor = app.state.monitor
        return result

    # Endpoints that only touch SQLite are plain functions: FastAPI runs them in a
    # worker thread, which keeps the event loop free for timing connections.

    @app.get("/api/health")
    async def health() -> dict[str, str]:
        return {"status": "ok", "version": __version__}

    @app.get("/api/targets")
    def list_targets() -> list[Target]:
        return storage().list_targets()

    @app.post("/api/targets", status_code=201)
    def add_target(new: TargetCreate) -> Target:
        target = storage().add_target(new, settings.max_targets)
        if target is None:
            raise HTTPException(409, f"At most {settings.max_targets} targets are supported")
        return target

    @app.delete("/api/targets/{target_id}", status_code=204)
    def delete_target(target_id: str) -> None:
        storage().delete_target(target_id)

    @app.get("/api/monitor")
    async def monitor_state() -> MonitorState:
        return monitor().state()

    @app.post("/api/monitor/start")
    async def start_monitor(request: StartRequest) -> MonitorState:
        wanted = set(request.target_ids)
        known = await asyncio.to_thread(storage().list_targets)
        targets = [t for t in known if t.id in wanted]
        if len(targets) != len(wanted):
            raise HTTPException(404, "Unknown target")
        try:
            return await monitor().start(targets)
        except AlreadyRunningError:
            raise HTTPException(409, "Monitoring is already running") from None

    @app.post("/api/monitor/stop")
    async def stop_monitor() -> MonitorState:
        return await monitor().stop()

    @app.get("/api/sessions")
    def list_sessions() -> list[SessionSummary]:
        return storage().list_sessions()

    @app.get("/api/sessions/{session_id}")
    def get_session(session_id: str) -> SessionDetail:
        return storage().get_session(session_id)

    @app.delete("/api/sessions/{session_id}", status_code=204)
    def delete_session(session_id: str) -> None:
        if monitor().session_id == session_id:
            raise HTTPException(409, "Stop monitoring before deleting this session")
        storage().delete_session(session_id)

    @app.websocket("/ws/live")
    async def live(socket: WebSocket) -> None:
        hub: Hub = app.state.hub
        await socket.accept()
        with hub.subscribe() as queue:
            await socket.send_json({"type": "state", **monitor().state().model_dump(by_alias=True)})
            async with anyio.create_task_group() as tasks:

                async def until_closed() -> None:
                    await _wait_for_close(socket)
                    tasks.cancel_scope.cancel()

                tasks.start_soon(until_closed)
                await _forward(queue, socket)
                tasks.cancel_scope.cancel()

    if settings.static_dir.is_dir():
        app.mount("/", StaticFiles(directory=settings.static_dir, html=True), name="frontend")
    return app


async def _forward(queue: asyncio.Queue[str | None], socket: WebSocket) -> None:
    try:
        while (message := await queue.get()) is not None:
            await socket.send_text(message)
        await socket.close(1001)
    except WebSocketDisconnect:
        return


async def _wait_for_close(socket: WebSocket) -> None:
    """The channel is one-way; anything a client sends is read and ignored."""
    try:
        while True:
            await socket.receive_text()
    except WebSocketDisconnect:
        return
