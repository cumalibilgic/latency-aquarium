"""SQLite persistence for targets, sessions and measurements."""

from __future__ import annotations

import sqlite3
import threading
import uuid
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from pathlib import Path

from .models import Measurement, SessionDetail, SessionSummary, Target, TargetCreate

SCHEMA_VERSION = 1
SCHEMA = """
CREATE TABLE targets (
    id TEXT PRIMARY KEY,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    host TEXT NOT NULL,
    port INTEGER NOT NULL,
    interval_ms INTEGER NOT NULL
);
CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    started_at INTEGER NOT NULL,
    ended_at INTEGER
);
-- Copies of the targets as they were, so history survives later edits.
CREATE TABLE session_targets (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    target_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    host TEXT NOT NULL,
    port INTEGER NOT NULL,
    interval_ms INTEGER NOT NULL,
    PRIMARY KEY (session_id, target_id)
);
CREATE TABLE measurements (
    id INTEGER PRIMARY KEY,
    session_id TEXT NOT NULL,
    target_id TEXT NOT NULL,
    t INTEGER NOT NULL,
    status TEXT NOT NULL,
    connect_ms REAL,
    dns_ms REAL,
    FOREIGN KEY (session_id, target_id)
        REFERENCES session_targets(session_id, target_id) ON DELETE CASCADE
);
CREATE INDEX measurements_by_session ON measurements(session_id, target_id, t);
"""


class NotFoundError(LookupError):
    """The requested row does not exist."""


class Storage:
    """Thread-safe: every method takes the lock and runs in one transaction."""

    def __init__(self, path: Path | str) -> None:
        if isinstance(path, Path):
            path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._db = sqlite3.connect(path, check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._db.execute("PRAGMA journal_mode = WAL")
        self._db.execute("PRAGMA synchronous = NORMAL")
        self._db.execute("PRAGMA foreign_keys = ON")
        self._migrate()

    def _migrate(self) -> None:
        version = self._db.execute("PRAGMA user_version").fetchone()[0]
        if version > SCHEMA_VERSION:
            self._db.close()
            raise RuntimeError("The database was created by a newer version of Latency Aquarium")
        if version == 0:
            self._db.executescript(
                f"BEGIN; {SCHEMA} PRAGMA user_version = {SCHEMA_VERSION}; COMMIT;"
            )

    @contextmanager
    def _transaction(self) -> Iterator[sqlite3.Connection]:
        with self._lock, self._db:
            yield self._db

    def close(self) -> None:
        with self._lock:
            self._db.close()

    # Targets

    def list_targets(self) -> list[Target]:
        with self._transaction() as db:
            rows = db.execute("SELECT * FROM targets ORDER BY position").fetchall()
        return [_target(row, row["id"]) for row in rows]

    def add_target(self, new: TargetCreate, limit: int) -> Target | None:
        """Store a target, or return ``None`` when ``limit`` is already reached."""
        target = Target(id=uuid.uuid4().hex[:12], **new.model_dump())
        with self._transaction() as db:
            count, last = db.execute("SELECT COUNT(*), MAX(position) FROM targets").fetchone()
            if count >= limit:
                return None
            db.execute(
                "INSERT INTO targets VALUES (?, ?, ?, ?, ?, ?)",
                (
                    target.id,
                    (last or 0) + 1,
                    target.name,
                    target.host,
                    target.port,
                    target.interval_ms,
                ),
            )
        return target

    def delete_target(self, target_id: str) -> None:
        with self._transaction() as db:
            if db.execute("DELETE FROM targets WHERE id = ?", (target_id,)).rowcount == 0:
                raise NotFoundError(target_id)

    # Sessions

    def create_session(self, targets: Sequence[Target], started_at: int) -> str:
        session_id = uuid.uuid4().hex
        with self._transaction() as db:
            db.execute("INSERT INTO sessions VALUES (?, ?, NULL)", (session_id, started_at))
            db.executemany(
                "INSERT INTO session_targets VALUES (?, ?, ?, ?, ?, ?, ?)",
                [
                    (session_id, t.id, i, t.name, t.host, t.port, t.interval_ms)
                    for i, t in enumerate(targets)
                ],
            )
        return session_id

    def end_session(self, session_id: str, ended_at: int) -> None:
        with self._transaction() as db:
            db.execute(
                "UPDATE sessions SET ended_at = ? WHERE id = ? AND ended_at IS NULL",
                (ended_at, session_id),
            )

    def close_interrupted_sessions(self) -> None:
        """After a crash, end open sessions at their last measurement."""
        with self._transaction() as db:
            db.execute(
                """UPDATE sessions SET ended_at = started_at + COALESCE(
                       (SELECT MAX(t) FROM measurements WHERE session_id = sessions.id), 0)
                   WHERE ended_at IS NULL"""
            )

    def add_measurement(self, session_id: str, m: Measurement) -> None:
        with self._transaction() as db:
            db.execute(
                """INSERT INTO measurements (session_id, target_id, t, status, connect_ms, dns_ms)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (session_id, m.target_id, m.t, m.status, m.connect_ms, m.dns_ms),
            )

    def list_sessions(self) -> list[SessionSummary]:
        with self._transaction() as db:
            rows = db.execute(
                """SELECT s.*, COUNT(m.id) AS samples,
                          COALESCE(SUM(m.status <> 'ok'), 0) AS failures
                   FROM sessions s LEFT JOIN measurements m ON m.session_id = s.id
                   GROUP BY s.id ORDER BY s.started_at DESC, s.rowid DESC"""
            ).fetchall()
            names: dict[str, list[str]] = {}
            for row in db.execute("SELECT session_id, name FROM session_targets ORDER BY position"):
                names.setdefault(row["session_id"], []).append(row["name"])
        return [
            SessionSummary(
                id=row["id"],
                started_at=row["started_at"],
                ended_at=row["ended_at"],
                target_names=names.get(row["id"], []),
                sample_count=row["samples"],
                failure_count=row["failures"],
            )
            for row in rows
        ]

    def get_session(self, session_id: str) -> SessionDetail:
        with self._transaction() as db:
            session = db.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if session is None:
                raise NotFoundError(session_id)
            targets = db.execute(
                "SELECT * FROM session_targets WHERE session_id = ? ORDER BY position",
                (session_id,),
            ).fetchall()
            samples = db.execute(
                "SELECT * FROM measurements WHERE session_id = ? ORDER BY t, id", (session_id,)
            ).fetchall()
        return SessionDetail(
            id=session["id"],
            started_at=session["started_at"],
            ended_at=session["ended_at"],
            targets=[_target(row, row["target_id"]) for row in targets],
            samples=[
                Measurement(
                    target_id=row["target_id"],
                    t=row["t"],
                    status=row["status"],
                    connect_ms=row["connect_ms"],
                    dns_ms=row["dns_ms"],
                )
                for row in samples
            ],
        )

    def delete_session(self, session_id: str) -> None:
        with self._transaction() as db:
            if db.execute("DELETE FROM sessions WHERE id = ?", (session_id,)).rowcount == 0:
                raise NotFoundError(session_id)


def _target(row: sqlite3.Row, target_id: str) -> Target:
    return Target(
        id=target_id,
        name=row["name"],
        host=row["host"],
        port=row["port"],
        interval_ms=row["interval_ms"],
    )
