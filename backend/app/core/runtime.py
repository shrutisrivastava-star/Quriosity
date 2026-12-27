"""Async runtime utilities (e.g. Windows SelectorEventLoop policy for psycopg 3)."""

from __future__ import annotations

import asyncio
import sys


def configure_windows_selector_event_loop() -> None:
    """Ensure Windows uses SelectorEventLoop so psycopg 3 async sockets work cleanly."""
    if sys.platform != "win32":
        return
    policy = asyncio.get_event_loop_policy()
    selector_policy_cls = getattr(asyncio, "WindowsSelectorEventLoopPolicy", None)
    if selector_policy_cls is not None and not isinstance(policy, selector_policy_cls):
        asyncio.set_event_loop_policy(selector_policy_cls())
