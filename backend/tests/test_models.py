import pytest
from pydantic import ValidationError

from latency_aquarium.models import TargetCreate


def make(**overrides: object) -> TargetCreate:
    return TargetCreate.model_validate(
        {"name": "Site", "host": "example.test", "port": 443, **overrides}
    )


@pytest.mark.parametrize(
    ("given", "stored"),
    [
        ("example.test", "example.test"),
        ("  Example.TEST. ", "example.test"),
        ("localhost", "localhost"),
        ("my_host-1", "my_host-1"),
        ("bücher.test", "xn--bcher-kva.test"),
        ("192.0.2.7", "192.0.2.7"),
        ("[2001:DB8::1]", "2001:db8::1"),
    ],
)
def test_valid_hosts(given: str, stored: str) -> None:
    assert make(host=given).host == stored


@pytest.mark.parametrize(
    "host",
    [
        "",
        "  ",
        "https://example.test",
        "example.test:443",
        "example.test/path",
        "user@example.test",
        "a..b",
        "-bad.test",
        "256.1.1.1",
        "1.2.3",
        "two words",
        "host;rm -rf",
        "a" * 64 + ".test",
        "a." * 130 + "test",
    ],
)
def test_invalid_hosts(host: str) -> None:
    with pytest.raises(ValidationError):
        make(host=host)


@pytest.mark.parametrize("port", [1, 80, 65_535])
def test_valid_ports(port: int) -> None:
    assert make(port=port).port == port


@pytest.mark.parametrize("port", [0, -1, 65_536, "443", 80.5, None, True])
def test_invalid_ports(port: object) -> None:
    with pytest.raises(ValidationError):
        make(port=port)


@pytest.mark.parametrize("interval", [999, 300_001, "5000"])
def test_invalid_intervals(interval: object) -> None:
    with pytest.raises(ValidationError):
        make(interval_ms=interval)


@pytest.mark.parametrize("name", ["", "   ", "x" * 61, "line\nbreak"])
def test_invalid_names(name: str) -> None:
    with pytest.raises(ValidationError):
        make(name=name)


def test_unknown_fields_are_rejected() -> None:
    with pytest.raises(ValidationError):
        make(command="whoami")
