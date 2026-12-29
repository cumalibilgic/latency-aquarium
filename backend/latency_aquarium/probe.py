"""One TCP connection attempt, timed.

This measures how long the TCP handshake takes. It is not an ICMP ping, and a
failed attempt says nothing about packet loss.
"""

from __future__ import annotations

import asyncio
import errno
import ipaddress
import socket
import time
from collections.abc import Awaitable, Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from .models import SampleStatus

Resolver = Callable[[str, int], Awaitable[list[str]]]

_REFUSED = {errno.ECONNREFUSED, 10061, 1225}
_TIMED_OUT = {errno.ETIMEDOUT, 10060, 121}


@dataclass(frozen=True)
class ProbeResult:
    status: SampleStatus
    connect_ms: float | None = None
    dns_ms: float | None = None


class SystemResolver:
    """``getaddrinfo`` on its own threads.

    A lookup cannot be cancelled once it runs. A private pool keeps stuck
    lookups away from the event loop's default executor, which would otherwise
    hold up shutdown.
    """

    def __init__(self, workers: int = 8) -> None:
        self._pool = ThreadPoolExecutor(workers, thread_name_prefix="dns")

    async def __call__(self, host: str, port: int) -> list[str]:
        loop = asyncio.get_running_loop()
        infos = await loop.run_in_executor(
            self._pool, lambda: socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        )
        return [str(info[4][0]) for info in infos]

    def close(self) -> None:
        self._pool.shutdown(wait=False, cancel_futures=True)


def _pick_addresses(addresses: list[str]) -> list[str]:
    """First IPv4 and first IPv6 address: a fallback without hammering a whole pool."""
    first_v4 = next((a for a in addresses if ":" not in a), None)
    first_v6 = next((a for a in addresses if ":" in a), None)
    return [a for a in (first_v4, first_v6) if a is not None]


def _classify(error: OSError) -> SampleStatus:
    codes = {error.errno, getattr(error, "winerror", None)}
    if isinstance(error, ConnectionRefusedError) or codes & _REFUSED:
        return "refused"
    if codes & _TIMED_OUT:
        return "timeout"
    return "error"


async def _connect(address: str, port: int, timeout_s: float) -> ProbeResult:
    started = time.perf_counter()
    try:
        async with asyncio.timeout(timeout_s):
            _, writer = await asyncio.open_connection(address, port)
    except TimeoutError:
        return ProbeResult("timeout")
    except OSError as error:
        return ProbeResult(_classify(error))
    elapsed_ms = (time.perf_counter() - started) * 1000
    # Nothing was sent, so there is nothing to flush: drop the socket at once.
    writer.transport.abort()
    return ProbeResult("ok", connect_ms=round(elapsed_ms, 2))


async def probe(
    host: str,
    port: int,
    *,
    resolver: Resolver,
    connect_timeout_s: float,
    dns_timeout_s: float,
) -> ProbeResult:
    """Resolve ``host``, then time a TCP connection to it. Never raises for network errors."""
    dns_ms: float | None = None
    try:
        addresses = [str(ipaddress.ip_address(host))]
    except ValueError:
        started = time.perf_counter()
        try:
            async with asyncio.timeout(dns_timeout_s):
                addresses = _pick_addresses(await resolver(host, port))
        except (OSError, UnicodeError):  # gaierror and TimeoutError are both OSError
            return ProbeResult("dns_error")
        if not addresses:
            return ProbeResult("dns_error")
        dns_ms = round((time.perf_counter() - started) * 1000, 2)

    first_failure: ProbeResult | None = None
    for address in addresses:
        result = await _connect(address, port, connect_timeout_s)
        if result.status == "ok":
            return ProbeResult("ok", result.connect_ms, dns_ms)
        first_failure = first_failure or result
    status = first_failure.status if first_failure else "error"
    return ProbeResult(status, dns_ms=dns_ms)
