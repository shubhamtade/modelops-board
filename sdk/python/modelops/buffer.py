"""Thread-safe bounded event buffer. When full, the oldest events are dropped."""
from __future__ import annotations

import threading
from collections import deque
from typing import Any, Deque, List


class EventBuffer:
    def __init__(self, maxlen: int = 50_000):
        self._dq: Deque[Any] = deque(maxlen=maxlen)
        self._lock = threading.Lock()
        self.dropped = 0

    def append(self, item: Any) -> None:
        with self._lock:
            if self._dq.maxlen is not None and len(self._dq) == self._dq.maxlen:
                self.dropped += 1
            self._dq.append(item)

    def drain(self, n: int) -> List[Any]:
        """Remove and return up to n oldest items."""
        with self._lock:
            return [self._dq.popleft() for _ in range(min(n, len(self._dq)))]

    def requeue_front(self, items: List[Any]) -> None:
        """Put items back at the front after a failed send (newer events win if full)."""
        with self._lock:
            room = (self._dq.maxlen or 0) - len(self._dq)
            if room <= 0:
                self.dropped += len(items)
                return
            keep = items[-room:] if len(items) > room else items
            self.dropped += len(items) - len(keep)
            self._dq.extendleft(reversed(keep))

    def __len__(self) -> int:
        with self._lock:
            return len(self._dq)
