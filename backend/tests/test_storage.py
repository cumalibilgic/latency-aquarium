from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from pathlib import Path

import pytest

from latency_aquarium.models import Measurement, Target, TargetCreate
from latency_aquarium.storage import NotFoundError, Storage


@pytest.fixture
def storage(tmp_path: Path) -> Iterator[Storage]:
    store = Storage(tmp_path / "nested" / "db.sqlite3")
    yield store
    store.close()


def add(storage: Storage, name: str = "Site") -> Target:
    target = storage.add_target(TargetCreate(name=name, host="example.test", port=443), limit=10)
    assert target is not None
    return target


def test_targets_survive_a_restart(tmp_path: Path) -> None:
    path = tmp_path / "db.sqlite3"
    first = Storage(path)
    target = add(first)
    first.close()
    second = Storage(path)
    assert second.list_targets() == [target]
    second.close()


def test_target_limit(storage: Storage) -> None:
    add(storage)
    assert storage.add_target(TargetCreate(name="B", host="b.test", port=1), limit=1) is None


def test_session_round_trip(storage: Storage) -> None:
    a, b = add(storage, "A"), add(storage, "B")
    session_id = storage.create_session([a, b], started_at=1_000)
    samples = [
        Measurement(target_id=a.id, t=0, status="ok", connect_ms=10.5, dns_ms=2.0),
        Measurement(target_id=b.id, t=5, status="refused"),
        Measurement(target_id=a.id, t=1000, status="dns_error"),
    ]
    for sample in reversed(samples):
        storage.add_measurement(session_id, sample)
    storage.end_session(session_id, 3_000)

    detail = storage.get_session(session_id)
    assert detail.targets == [a, b]
    assert detail.samples == samples
    assert (detail.started_at, detail.ended_at) == (1_000, 3_000)

    [summary] = storage.list_sessions()
    assert summary.target_names == ["A", "B"]
    assert (summary.sample_count, summary.failure_count) == (3, 2)


def test_history_keeps_deleted_targets(storage: Storage) -> None:
    target = add(storage)
    session_id = storage.create_session([target], 0)
    storage.delete_target(target.id)
    assert storage.list_targets() == []
    assert storage.get_session(session_id).targets == [target]


def test_interrupted_session_ends_at_last_measurement(storage: Storage) -> None:
    target = add(storage)
    session_id = storage.create_session([target], 1_000)
    storage.add_measurement(session_id, Measurement(target_id=target.id, t=700, status="timeout"))
    storage.close_interrupted_sessions()
    assert storage.get_session(session_id).ended_at == 1_700


def test_delete_session_removes_measurements(storage: Storage, tmp_path: Path) -> None:
    target = add(storage)
    session_id = storage.create_session([target], 0)
    storage.add_measurement(session_id, Measurement(target_id=target.id, t=0, status="ok"))
    storage.delete_session(session_id)
    with pytest.raises(NotFoundError):
        storage.get_session(session_id)
    with pytest.raises(NotFoundError):
        storage.delete_session(session_id)
    raw = sqlite3.connect(tmp_path / "nested" / "db.sqlite3")
    assert raw.execute("SELECT COUNT(*) FROM measurements").fetchone() == (0,)
    raw.close()


def test_refuses_a_database_from_a_newer_version(tmp_path: Path) -> None:
    path = tmp_path / "db.sqlite3"
    raw = sqlite3.connect(path)
    raw.execute("PRAGMA user_version = 99")
    raw.close()
    with pytest.raises(RuntimeError, match="newer version"):
        Storage(path)
