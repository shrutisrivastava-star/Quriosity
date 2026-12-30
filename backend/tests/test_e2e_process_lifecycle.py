"""Regression tests verifying owned E2E process-tree cleanup and sequential port reuse."""

from __future__ import annotations

import socket
import subprocess
import sys
import time
from pathlib import Path

import pytest

SCRIPTS_DIR = Path(__file__).resolve().parents[2] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from e2e_process import (  # noqa: E402
    ensure_ports_free,
    is_port_in_use,
    start_owned_service,
    stop_owned_services,
    wait_for_ports_released,
)

CHILD_LISTENER_CODE = (
    "import socket; "
    "s = socket.socket(); "
    "s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); "
    "s.bind(('127.0.0.1', int(__import__('sys').argv[1]))); "
    "s.listen(16); "
    "[c.close() for c, _ in iter(s.accept, None)]"
)


def _reserve_ephemeral_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def test_stop_owned_services_terminates_child_process_tree_and_preserves_unrelated_port() -> None:
    owned_port = _reserve_ephemeral_port()
    unrelated_port = _reserve_ephemeral_port()
    assert owned_port != unrelated_port

    # Start an unrelated background server that MUST remain untouched after cleanup.
    unrelated_proc = subprocess.Popen(
        [sys.executable, "-c", CHILD_LISTENER_CODE, str(unrelated_port)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        deadline = time.monotonic() + 5.0
        while not is_port_in_use(unrelated_port) and time.monotonic() < deadline:
            time.sleep(0.05)
        assert is_port_in_use(unrelated_port)

        # Spawn a parent wrapper process launching a grandchild listening on owned_port.
        wrapper_code = (
            "import subprocess, sys, time; "
            "c = subprocess.Popen([sys.executable, '-c', sys.argv[1], sys.argv[2]]); "
            "time.sleep(60)"
        )
        for run_index in range(2):
            ensure_ports_free([owned_port])
            svc = start_owned_service(
                f"wrapper-{run_index}",
                [sys.executable, "-c", wrapper_code, CHILD_LISTENER_CODE, str(owned_port)],
                port=owned_port,
                cwd=SCRIPTS_DIR,
            )
            wait_deadline = time.monotonic() + 5.0
            while not is_port_in_use(owned_port) and time.monotonic() < wait_deadline:
                time.sleep(0.05)
            assert is_port_in_use(owned_port)

            stop_owned_services([svc], port_release_timeout_s=5.0)
            wait_for_ports_released([owned_port], timeout_s=5.0)
            assert not is_port_in_use(owned_port)
            assert svc.proc.poll() is not None

        # Unrelated process must remain alive and untouched throughout sequential cleanups.
        assert unrelated_proc.poll() is None
        assert is_port_in_use(unrelated_port)
        with pytest.raises(RuntimeError, match="already in use"):
            ensure_ports_free([unrelated_port])
    finally:
        unrelated_proc.terminate()
        unrelated_proc.wait(timeout=5)
