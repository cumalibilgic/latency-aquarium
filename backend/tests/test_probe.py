"""Probe tests use local sockets and fakes only; nothing leaves this machine."""

from __future__ import annotations

import asyncio
import socket
from typing import Any

import pytest

from latency_aquarium import probe as probe_module
from latency_aquarium.probe import ProbeResult, probe


def run(host: str, port: int, *, resolver: Any = None, timeout: float = 5.0) -> ProbeResult:
    async def unexpected(_host: str, _port: int) -> list[str]:
        raise AssertionError("IP addresses must not be looked up")

    return asyncio.run(
        probe(
            host,
            port,
            resolver=resolver or unexpected,
            connect_timeout_s=timeout,
            dns_timeout_s=0.2,
        )
    )


def closed_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port: int = s.getsockname()[1]
        return port


@pytest.fixture
def open_port() -> Any:
    with socket.create_server(("127.0.0.1", 0)) as server:
        yield server.getsockname()[1]


def test_successful_connection(open_port: int) -> None:
    result = run("127.0.0.1", open_port)
    assert result.status == "ok"
    assert result.connect_ms is not None
    assert 0 <= result.connect_ms < 5000
    assert result.dns_ms is None


def test_dns_time_is_reported_separately(open_port: int) -> None:
    async def resolver(_host: str, _port: int) -> list[str]:
        await asyncio.sleep(0.12)
        return ["127.0.0.1"]

    result = run("service.test", open_port, resolver=resolver)
    assert result.status == "ok"
    assert result.dns_ms is not None
    assert result.connect_ms is not None
    assert result.dns_ms >= 100
    assert result.connect_ms < 100


def test_refused_connection() -> None:
    # Windows retries a refused loopback connection for about two seconds.
    result = run("127.0.0.1", closed_port(), timeout=8)
    assert result == ProbeResult("refused")


def test_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    async def never(*_args: object) -> None:
        await asyncio.sleep(60)

    monkeypatch.setattr(probe_module.asyncio, "open_connection", never)
    assert run("192.0.2.1", 443, timeout=0.05) == ProbeResult("timeout")


def test_other_network_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    async def unreachable(*_args: object) -> None:
        raise OSError(101, "Network is unreachable")

    monkeypatch.setattr(probe_module.asyncio, "open_connection", unreachable)
    assert run("192.0.2.1", 443) == ProbeResult("error")


def test_dns_failure() -> None:
    async def resolver(_host: str, _port: int) -> list[str]:
        raise socket.gaierror(socket.EAI_NONAME, "Name does not resolve")

    assert run("missing.test", 443, resolver=resolver) == ProbeResult("dns_error")


def test_dns_timeout_counts_as_dns_failure() -> None:
    async def resolver(_host: str, _port: int) -> list[str]:
        await asyncio.sleep(60)
        return []

    assert run("slow.test", 443, resolver=resolver) == ProbeResult("dns_error")


def test_falls_back_to_the_other_address_family(monkeypatch: pytest.MonkeyPatch) -> None:
    tried: list[str] = []
    real_open = asyncio.open_connection

    async def open_connection(address: str, port: int) -> Any:
        tried.append(address)
        if address == "2001:db8::1":
            return await real_open("127.0.0.1", port)
        raise ConnectionRefusedError

    async def resolver(_host: str, _port: int) -> list[str]:
        return ["2001:db8::1", "192.0.2.1", "192.0.2.2"]

    monkeypatch.setattr(probe_module.asyncio, "open_connection", open_connection)
    with socket.create_server(("127.0.0.1", 0)) as server:
        result = run("dual.test", server.getsockname()[1], resolver=resolver)
    assert result.status == "ok"
    assert tried == ["192.0.2.1", "2001:db8::1"]
