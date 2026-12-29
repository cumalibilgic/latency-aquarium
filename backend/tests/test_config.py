from latency_aquarium.config import Settings


def test_defaults_listen_on_loopback_only() -> None:
    settings = Settings.from_env({})
    assert settings.host == "127.0.0.1"
    assert "127.0.0.1" in settings.allowed_hosts


def test_environment_overrides() -> None:
    settings = Settings.from_env(
        {"LATENCY_AQUARIUM_PORT": "9000", "LATENCY_AQUARIUM_ALLOWED_HOSTS": "Aqua.lan, "}
    )
    assert settings.port == 9000
    assert "aqua.lan" in settings.allowed_hosts
    assert "" not in settings.allowed_hosts
