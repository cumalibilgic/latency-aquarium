"""Reject requests from other websites and from rebound DNS names.

A local server without a login is reachable by every page the user opens. The
``Host`` check stops DNS rebinding; the ``Origin`` check stops cross-site
requests and cross-site WebSocket connections.
"""

from __future__ import annotations

from urllib.parse import urlsplit

from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from .config import Settings

SECURITY_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; "
        "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    ),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
}


def _host_and_port(netloc: str) -> tuple[str, int | None] | None:
    try:
        parts = urlsplit(f"//{netloc}")
        if parts.hostname is None or parts.username is not None or parts.path:
            return None
        return parts.hostname.lower(), parts.port
    except ValueError:
        return None


class LocalOnlyMiddleware:
    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        self.app = app
        self.hosts = settings.allowed_hosts
        self.origin_ports = {settings.port} | settings.extra_origin_ports

    def host_allowed(self, host: str | None) -> bool:
        parsed = _host_and_port(host) if host else None
        return parsed is not None and parsed[0] in self.hosts

    def origin_allowed(self, origin: str) -> bool:
        scheme, _, netloc = origin.partition("://")
        parsed = _host_and_port(netloc) if scheme in {"http", "https"} else None
        if parsed is None or parsed[0] not in self.hosts:
            return False
        port = parsed[1] or (443 if scheme == "https" else 80)
        return port in self.origin_ports

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] not in {"http", "websocket"}:
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        origin = headers.get("origin")
        # Browsers always send Origin on WebSocket handshakes, so it is mandatory there.
        # Same-origin GET requests legitimately omit it.
        origin_ok = self.origin_allowed(origin) if origin is not None else scope["type"] == "http"
        if not self.host_allowed(headers.get("host")) or not origin_ok:
            if scope["type"] == "websocket":
                await receive()  # consume "websocket.connect" before refusing it
                await send({"type": "websocket.close", "code": 1008})
            else:
                response = JSONResponse({"detail": "Host or origin not allowed"}, 403)
                await response(scope, receive, send)
            return
        await self.app(scope, receive, send)
