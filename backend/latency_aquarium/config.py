"""Runtime configuration, read from ``LATENCY_AQUARIUM_*`` environment variables."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})
DEV_SERVER_PORT = 5180


@dataclass(frozen=True)
class Settings:
    host: str = "127.0.0.1"
    port: int = 8765
    db_path: Path = REPO_ROOT / "data" / "aquarium.sqlite3"
    static_dir: Path = REPO_ROOT / "frontend" / "dist"
    #: Host names accepted in ``Host`` and ``Origin`` headers (DNS-rebinding defence).
    allowed_hosts: frozenset[str] = LOOPBACK_HOSTS
    #: Ports accepted in ``Origin`` in addition to the port the server listens on.
    extra_origin_ports: frozenset[int] = field(default=frozenset({DEV_SERVER_PORT}))
    connect_timeout_s: float = 3.0
    dns_timeout_s: float = 3.0
    max_concurrent_probes: int = 16
    max_targets: int = 24

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> Settings:
        env = os.environ if env is None else env
        prefix = "LATENCY_AQUARIUM_"
        extra_hosts = {
            part.strip().lower()
            for part in env.get(f"{prefix}ALLOWED_HOSTS", "").split(",")
            if part.strip()
        }
        return cls(
            host=env.get(f"{prefix}HOST", cls.host),
            port=int(env.get(f"{prefix}PORT", cls.port)),
            db_path=Path(env.get(f"{prefix}DB", cls.db_path)),
            allowed_hosts=LOOPBACK_HOSTS | extra_hosts,
        )
