"""Fan-out of live messages to WebSocket clients."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

QUEUE_SIZE = 512


class Hub:
    """Publishing never blocks: a client that stops reading is dropped.

    Dropping is safe because clients reload the running session after they
    reconnect.
    """

    def __init__(self) -> None:
        self._clients: set[asyncio.Queue[str | None]] = set()

    @contextmanager
    def subscribe(self) -> Iterator[asyncio.Queue[str | None]]:
        queue: asyncio.Queue[str | None] = asyncio.Queue(QUEUE_SIZE)
        self._clients.add(queue)
        try:
            yield queue
        finally:
            self._clients.discard(queue)

    def publish(self, message: dict[str, Any]) -> None:
        text = json.dumps(message, separators=(",", ":"))
        for queue in list(self._clients):
            try:
                queue.put_nowait(text)
            except asyncio.QueueFull:
                self._disconnect(queue)

    def close(self) -> None:
        for queue in list(self._clients):
            self._disconnect(queue)

    def _disconnect(self, queue: asyncio.Queue[str | None]) -> None:
        self._clients.discard(queue)
        while not queue.empty():
            queue.get_nowait()
        queue.put_nowait(None)
