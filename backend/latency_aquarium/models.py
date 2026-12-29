"""Validated data shapes shared by the API, the monitor and the storage layer."""

from __future__ import annotations

import ipaddress
import re
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints
from pydantic.alias_generators import to_camel

SampleStatus = Literal["ok", "timeout", "refused", "dns_error", "error"]

MIN_INTERVAL_MS = 1_000
MAX_INTERVAL_MS = 300_000

_LABEL = re.compile(r"(?!-)[a-z0-9_-]{1,63}(?<!-)")


def normalize_host(value: str) -> str:
    """Accept an IP address or a hostname; reject URLs, ports and anything else."""
    host = value.strip().lower()
    if host.startswith("[") and host.endswith("]"):
        host = host[1:-1]
    try:
        return str(ipaddress.ip_address(host))
    except ValueError:
        pass
    host = host.removesuffix(".")
    try:
        ascii_host = host.encode("idna").decode("ascii")
    except UnicodeError:
        raise ValueError("Enter a hostname or an IP address") from None
    labels = ascii_host.split(".")
    if (
        not ascii_host
        or len(ascii_host) > 253
        or not all(_LABEL.fullmatch(label) for label in labels)
        # An all-numeric last label is a mistyped IPv4 address, not a name.
        or labels[-1].isdigit()
    ):
        raise ValueError("Enter a hostname or an IP address, without a URL scheme or port")
    return ascii_host


class ApiModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel, populate_by_name=True, extra="forbid", frozen=True
    )


Host = Annotated[str, Field(max_length=253), AfterValidator(normalize_host)]
Name = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=1, max_length=60, pattern=r"^[^\x00-\x1f]+$"
    ),
]


class TargetCreate(ApiModel):
    name: Name
    host: Host
    port: int = Field(ge=1, le=65_535, strict=True)
    interval_ms: int = Field(default=5_000, ge=MIN_INTERVAL_MS, le=MAX_INTERVAL_MS, strict=True)


class Target(TargetCreate):
    id: str


class Measurement(ApiModel):
    target_id: str
    #: Milliseconds between the start of the session and the start of the attempt.
    t: int = Field(ge=0)
    status: SampleStatus
    #: TCP connect time, only for successful attempts. DNS time is not included.
    connect_ms: float | None = None
    dns_ms: float | None = None


class SessionSummary(ApiModel):
    id: str
    started_at: int
    ended_at: int | None
    target_names: list[str]
    sample_count: int
    failure_count: int


class SessionDetail(ApiModel):
    id: str
    started_at: int
    ended_at: int | None
    targets: list[Target]
    samples: list[Measurement]


class StartRequest(ApiModel):
    target_ids: list[str] = Field(min_length=1, max_length=64)


class MonitorState(ApiModel):
    #: Session being recorded right now, if any.
    session_id: str | None
    started_at: int | None
    targets: list[Target]
    #: Lets the browser correct for clock differences.
    server_time: int
