"""Shared owned process-tree lifecycle utilities for cross-platform E2E orchestrators."""

from __future__ import annotations

import contextlib
import os
import shutil
import signal
import socket
import subprocess
import time
from dataclasses import dataclass, field
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen


@dataclass
class ManagedService:
    """Tracks one subprocess tree started and owned by an E2E orchestrator."""

    name: str
    port: int
    proc: subprocess.Popen[bytes]
    pgid: int | None = field(default=None)

    def __post_init__(self) -> None:
        if os.name != "nt" and self.pgid is None:
            with contextlib.suppress(ProcessLookupError):
                self.pgid = os.getpgid(self.proc.pid)


def is_port_in_use(port: int, host: str = "127.0.0.1") -> bool:
    """Return True when a TCP listener accepts connections on `(host, port)`."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.4)
        return sock.connect_ex((host, port)) == 0


def ensure_ports_free(ports: list[int], host: str = "127.0.0.1") -> None:
    """Fail fast if any required test port already has an unrelated active listener."""
    for port in ports:
        if is_port_in_use(port, host=host):
            raise RuntimeError(
                f"Port {host}:{port} is already in use; stop existing servers before running E2E."
            )


def wait_for_ports_released(
    ports: list[int],
    *,
    host: str = "127.0.0.1",
    timeout_s: float = 12.0,
) -> None:
    """Verify every owned service port stops listening before returning."""
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        busy = [port for port in ports if is_port_in_use(port, host=host)]
        if not busy:
            return
        time.sleep(0.2)
    still_busy = [port for port in ports if is_port_in_use(port, host=host)]
    if still_busy:
        joined = ", ".join(f"{host}:{p}" for p in still_busy)
        raise RuntimeError(
            f"Owned E2E service ports remained bound after process cleanup: {joined}"
        )


def resolve_vite_command(frontend_dir: Path, subcommand: str, port: int) -> list[str]:
    """Invoke Vite directly via Node to avoid orphan `npm` parent/child shells."""
    vite_bin = frontend_dir / "node_modules" / "vite" / "bin" / "vite.js"
    node_exe = shutil.which("node") or "node"
    if vite_bin.is_file():
        args = [node_exe, str(vite_bin)]
        if subcommand == "preview":
            args.append("preview")
        args.extend(["--host", "127.0.0.1", "--port", str(port), "--strictPort"])
        return args

    npm_cmd = (
        shutil.which("npm.cmd") or "npm.cmd" if os.name == "nt" else shutil.which("npm") or "npm"
    )
    return [
        npm_cmd,
        "run",
        subcommand,
        "--",
        "--host",
        "127.0.0.1",
        "--port",
        str(port),
        "--strictPort",
    ]


def start_owned_service(
    name: str,
    cmd: list[str],
    *,
    port: int,
    cwd: Path,
    env: dict[str, str] | None = None,
    capture_stderr: bool = True,
) -> ManagedService:
    """Launch an isolated owned service in its own process group/session."""
    popen_kwargs: dict[str, object] = {
        "cwd": str(cwd),
        "env": env,
        "stdout": subprocess.DEVNULL,
        "stderr": subprocess.PIPE if capture_stderr else subprocess.DEVNULL,
    }
    if os.name == "nt":
        popen_kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        popen_kwargs["start_new_session"] = True

    proc = subprocess.Popen(cmd, **popen_kwargs)  # type: ignore[call-overload]
    return ManagedService(name=name, port=port, proc=proc)


def terminate_owned_service(service: ManagedService, *, timeout_s: float = 8.0) -> bytes:
    """Terminate only this owned service's process tree/group and drain stderr."""
    proc = service.proc
    if proc.poll() is None:
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
            try:
                proc.wait(timeout=timeout_s)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=3)
        else:
            pgid = service.pgid
            if pgid is not None:
                with contextlib.suppress(ProcessLookupError):
                    os.killpg(pgid, signal.SIGTERM)
            else:
                proc.terminate()
            try:
                proc.wait(timeout=timeout_s)
            except subprocess.TimeoutExpired:
                if pgid is not None:
                    with contextlib.suppress(ProcessLookupError):
                        os.killpg(pgid, signal.SIGKILL)
                else:
                    proc.kill()
                proc.wait(timeout=3)

    if proc.stderr is not None:
        try:
            _, stderr_bytes = proc.communicate(timeout=2)
            return stderr_bytes or b""
        except (subprocess.TimeoutExpired, ValueError):
            with contextlib.suppress(OSError):
                proc.stderr.close()
    return b""


def stop_owned_services(
    services: list[ManagedService],
    *,
    port_release_timeout_s: float = 12.0,
) -> None:
    """Stop every owned service tree in reverse startup order and verify port release."""
    ports = [svc.port for svc in services if svc.port is not None]
    errors: list[str] = []
    for svc in reversed(services):
        try:
            terminate_owned_service(svc)
        except Exception as exc:  # pragma: no cover - defensive cleanup aggregation
            errors.append(f"{svc.name}: {exc}")
    wait_for_ports_released(ports, timeout_s=port_release_timeout_s)
    if errors:
        raise RuntimeError("Errors stopping owned E2E services: " + "; ".join(errors))


def wait_for_http(
    url: str,
    *,
    service: ManagedService | None = None,
    timeout_s: float = 40.0,
) -> None:
    """Poll an HTTP URL until it answers `<500` or fail immediately on early process exit."""
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        if service is not None and service.proc.poll() is not None:
            err_bytes = terminate_owned_service(service)
            err_text = err_bytes.decode("utf-8", errors="replace").strip()
            detail = f"\n[{service.name} stderr]\n{err_text}" if err_text else ""
            raise RuntimeError(
                f"Server process '{service.name}' for {url} exited early with code "
                f"{service.proc.returncode}.{detail}"
            )
        try:
            with urlopen(url, timeout=2.0) as res:
                if res.status < 500:
                    return
        except URLError:
            pass
        time.sleep(0.35)
    raise RuntimeError(f"Timed out waiting for {url}")
