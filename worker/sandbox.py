"""Sandbox launcher for disposable Qiskit Aer runner execution (Docker or bounded host venv)."""

from __future__ import annotations

import asyncio
import contextlib
import ctypes
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

RunnerBackend = Literal["docker", "restricted_subprocess"]

ROOT_DIR = Path(__file__).resolve().parent.parent
WORKER_DIR = Path(__file__).resolve().parent
RUNNER_SCRIPT = WORKER_DIR / "runner.py"

MAX_WALL_TIME_SECONDS = 15.0
MAX_MEMORY_MB = 512
MAX_RESULT_BYTES = 524_288


@dataclass(frozen=True)
class SandboxRunOutcome:
    """Outcome emitted by launching one disposable isolated runner invocation."""

    status: Literal["succeeded", "failed", "timed_out", "cancelled"]
    result: dict[str, Any] | None
    error_code: str | None
    error_message: str | None
    isolation_level: str


def resolve_worker_python() -> str:
    """Resolve isolated worker/.venv interpreter without touching main FastAPI .venv."""
    if os.name == "nt":
        win_py = WORKER_DIR / ".venv" / "Scripts" / "python.exe"
        if win_py.exists():
            return str(win_py)
    else:
        posix_py = WORKER_DIR / ".venv" / "bin" / "python"
        if posix_py.exists():
            return str(posix_py)
    return sys.executable


def _apply_posix_rlimits(memory_mb: int, cpu_seconds: int) -> None:  # pragma: no cover - POSIX only
    import resource

    os.setsid()
    mem_bytes = memory_mb * 1024 * 1024
    with contextlib.suppress(ValueError, OSError):
        resource.setrlimit(resource.RLIMIT_AS, (mem_bytes, mem_bytes))
    with contextlib.suppress(ValueError, OSError):
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds))
    with contextlib.suppress(ValueError, OSError):
        resource.setrlimit(resource.RLIMIT_FSIZE, (16 * 1024 * 1024, 16 * 1024 * 1024))


def _attach_windows_job_limits(pid: int, memory_mb: int) -> int | None:
    """Attach Win32 JobObject memory/process/kill-on-close limits to `pid`."""
    if os.name != "nt":
        return None
    kernel32 = ctypes.windll.kernel32
    PROCESS_ALL_ACCESS = 0x1F0FFF
    JOB_OBJECT_LIMIT_ACTIVE_PROCESS = 0x00000008
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000
    JOB_OBJECT_LIMIT_PROCESS_MEMORY = 0x00000100
    JobObjectExtendedLimitInformation = 9

    class IO_COUNTERS(ctypes.Structure):
        _fields_ = [
            ("ReadOperationCount", ctypes.c_uint64),
            ("WriteOperationCount", ctypes.c_uint64),
            ("OtherOperationCount", ctypes.c_uint64),
            ("ReadTransferCount", ctypes.c_uint64),
            ("WriteTransferCount", ctypes.c_uint64),
            ("OtherTransferCount", ctypes.c_uint64),
        ]

    class JOBOBJECT_BASIC_LIMIT_INFORMATION(ctypes.Structure):
        _fields_ = [
            ("PerProcessUserTimeLimit", ctypes.c_int64),
            ("PerJobUserTimeLimit", ctypes.c_int64),
            ("LimitFlags", ctypes.c_uint32),
            ("MinimumWorkingSetSize", ctypes.c_size_t),
            ("MaximumWorkingSetSize", ctypes.c_size_t),
            ("ActiveProcessLimit", ctypes.c_uint32),
            ("Affinity", ctypes.c_size_t),
            ("PriorityClass", ctypes.c_uint32),
            ("SchedulingClass", ctypes.c_uint32),
        ]

    class JOBOBJECT_EXTENDED_LIMIT_INFORMATION(ctypes.Structure):
        _fields_ = [
            ("BasicLimitInformation", JOBOBJECT_BASIC_LIMIT_INFORMATION),
            ("IoInfo", IO_COUNTERS),
            ("ProcessMemoryLimit", ctypes.c_size_t),
            ("JobMemoryLimit", ctypes.c_size_t),
            ("PeakProcessMemoryUsed", ctypes.c_size_t),
            ("PeakJobMemoryUsed", ctypes.c_size_t),
        ]

    job_handle = kernel32.CreateJobObjectW(None, None)
    if not job_handle:
        return None
    proc_handle = kernel32.OpenProcess(PROCESS_ALL_ACCESS, False, pid)
    if not proc_handle:
        kernel32.CloseHandle(job_handle)
        return None

    info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION()
    info.BasicLimitInformation.LimitFlags = (
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        | JOB_OBJECT_LIMIT_PROCESS_MEMORY
        | JOB_OBJECT_LIMIT_ACTIVE_PROCESS
    )
    info.BasicLimitInformation.ActiveProcessLimit = 4
    info.ProcessMemoryLimit = memory_mb * 1024 * 1024

    ok = kernel32.SetInformationJobObject(
        job_handle,
        JobObjectExtendedLimitInformation,
        ctypes.byref(info),
        ctypes.sizeof(info),
    )
    if ok:
        kernel32.AssignProcessToJobObject(job_handle, proc_handle)
    kernel32.CloseHandle(proc_handle)
    return int(job_handle) if ok else None


def _close_windows_job(job_handle: int | None) -> None:
    if os.name == "nt" and job_handle:
        ctypes.windll.kernel32.CloseHandle(ctypes.c_void_p(job_handle))


def _kill_process_tree(proc: subprocess.Popen[bytes]) -> None:
    if proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(
            ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
    else:
        with contextlib.suppress(ProcessLookupError):
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
    with contextlib.suppress(Exception):
        proc.wait(timeout=3)


def check_docker_available() -> bool:
    """Return True when the Docker CLI and daemon respond cleanly."""
    docker_exe = shutil.which("docker")
    if not docker_exe:
        return False
    res = subprocess.run(
        [docker_exe, "info", "--format", "{{.ServerVersion}}"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=5,
        check=False,
    )
    return res.returncode == 0


async def run_in_sandbox(
    job_payload: dict[str, Any],
    *,
    backend: RunnerBackend,
    docker_image: str = "quriosity-worker-runner:latest",
    wall_time_seconds: float = MAX_WALL_TIME_SECONDS,
    memory_mb: int = MAX_MEMORY_MB,
    max_result_bytes: int = MAX_RESULT_BYTES,
    cancel_event: asyncio.Event | None = None,
) -> SandboxRunOutcome:
    """Execute one validated simulation payload inside an isolated disposable runner."""
    input_bytes = json.dumps(job_payload, allow_nan=False).encode("utf-8")
    container_name = f"quriosity-sim-{str(job_payload['job_id'])[:24]}"

    if backend == "docker":
        docker_exe = shutil.which("docker")
        if not docker_exe:
            return SandboxRunOutcome(
                status="failed",
                result=None,
                error_code="WORKER_UNAVAILABLE",
                error_message=(
                    "Docker runtime is required for isolated execution but was not "
                    "found on this host."
                ),
                isolation_level="docker_unavailable",
            )
        cmd = [
            docker_exe,
            "run",
            "--rm",
            "-i",
            "--init",
            "--name",
            container_name,
            "--network=none",
            "--read-only",
            "--cap-drop=ALL",
            "--security-opt=no-new-privileges:true",
            "--user",
            "65532:65532",
            "--pids-limit",
            "16",
            "--memory",
            f"{memory_mb}m",
            "--memory-swap",
            f"{memory_mb}m",
            "--cpus",
            "1.0",
            "--tmpfs",
            "/tmp:rw,noexec,nosuid,size=16m",
            "-e",
            "HOME=/tmp",
            "-e",
            "TMPDIR=/tmp",
            "-e",
            "OMP_NUM_THREADS=1",
            "-e",
            "OPENBLAS_NUM_THREADS=1",
            "-e",
            "MKL_NUM_THREADS=1",
            docker_image,
            "python",
            "-I",
            "/app/worker/runner.py",
            "--block-network",
        ]
        spawn_env = {"PATH": os.environ.get("PATH", "")}
        isolation_level = "docker_container_isolated"
        sandbox_cwd = None
        temp_ctx = None
    elif backend == "restricted_subprocess":
        temp_ctx = tempfile.TemporaryDirectory(prefix="quriosity_runner_")
        sandbox_cwd = Path(temp_ctx.name)
        py_exe = resolve_worker_python()
        cmd = [py_exe, "-s", str(RUNNER_SCRIPT), "--block-network"]
        # Strictly strip ALL DB URLs, JWT secrets, API keys, and user home env vars.
        spawn_env = {
            "HOME": str(sandbox_cwd),
            "TMPDIR": str(sandbox_cwd),
            "TEMP": str(sandbox_cwd),
            "TMP": str(sandbox_cwd),
            "PYTHONNOUSERSITE": "1",
            "OMP_NUM_THREADS": "1",
            "OPENBLAS_NUM_THREADS": "1",
            "MKL_NUM_THREADS": "1",
        }
        if os.name == "nt":
            for win_var in ("SYSTEMROOT", "WINDIR"):
                if win_var in os.environ:
                    spawn_env[win_var] = os.environ[win_var]
        else:
            spawn_env["PATH"] = "/usr/local/bin:/usr/bin:/bin"
        isolation_level = "restricted_subprocess"
    else:
        return SandboxRunOutcome(
            status="failed",
            result=None,
            error_code="WORKER_UNAVAILABLE",
            error_message=f"Unsupported worker runner backend: {backend!r}.",
            isolation_level="invalid",
        )

    proc: subprocess.Popen[bytes] | None = None
    win_job: int | None = None
    try:
        popen_kwargs: dict[str, Any] = {
            "stdin": subprocess.PIPE,
            "stdout": subprocess.PIPE,
            "stderr": subprocess.PIPE,
            "env": spawn_env,
            "cwd": str(sandbox_cwd) if sandbox_cwd is not None else str(ROOT_DIR),
        }
        if backend == "restricted_subprocess":
            if os.name == "nt":
                popen_kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
            else:
                cpu_cap = max(2, int(wall_time_seconds) + 2)
                popen_kwargs["preexec_fn"] = lambda: _apply_posix_rlimits(memory_mb, cpu_cap)

        proc = subprocess.Popen(cmd, **popen_kwargs)
        if backend == "restricted_subprocess" and os.name == "nt":
            win_job = _attach_windows_job_limits(proc.pid, memory_mb)

        assert proc.stdin is not None
        proc.stdin.write(input_bytes)
        proc.stdin.close()

        deadline = asyncio.get_running_loop().time() + wall_time_seconds
        while proc.poll() is None:
            if cancel_event is not None and cancel_event.is_set():
                if backend == "docker":
                    docker_exe = shutil.which("docker")
                    if docker_exe:
                        subprocess.run(
                            [docker_exe, "rm", "-f", container_name],
                            stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL,
                            check=False,
                        )
                _kill_process_tree(proc)
                return SandboxRunOutcome(
                    status="cancelled",
                    result=None,
                    error_code="EXECUTION_CANCELLED",
                    error_message="Simulation run was cancelled while executing.",
                    isolation_level=isolation_level,
                )
            if asyncio.get_running_loop().time() >= deadline:
                if backend == "docker":
                    docker_exe = shutil.which("docker")
                    if docker_exe:
                        subprocess.run(
                            [docker_exe, "rm", "-f", container_name],
                            stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL,
                            check=False,
                        )
                _kill_process_tree(proc)
                return SandboxRunOutcome(
                    status="timed_out",
                    result=None,
                    error_code="EXECUTION_TIMEOUT",
                    error_message=(
                        f"Simulation exceeded the {wall_time_seconds:.1f}s "
                        "wall-clock execution limit."
                    ),
                    isolation_level=isolation_level,
                )
            await asyncio.sleep(0.1)

        stdout_bytes = proc.stdout.read(max_result_bytes + 4096) if proc.stdout else b""
        if len(stdout_bytes) > max_result_bytes:
            return SandboxRunOutcome(
                status="failed",
                result=None,
                error_code="RESULT_SIZE_LIMIT_EXCEEDED",
                error_message="Simulation output exceeded the 512 KiB maximum result size limit.",
                isolation_level=isolation_level,
            )

        if not stdout_bytes.strip():
            stderr_preview = (
                proc.stderr.read(512).decode("utf-8", errors="replace").strip()
                if proc.stderr
                else ""
            )
            return SandboxRunOutcome(
                status="failed",
                result=None,
                error_code="SIMULATOR_PROCESS_ERROR",
                error_message=(
                    stderr_preview[:240]
                    if stderr_preview and "secret" not in stderr_preview.lower()
                    else (
                        f"Isolated simulation runner exited with code {proc.returncode} "
                        "without output."
                    )
                ),
                isolation_level=isolation_level,
            )

        parsed = json.loads(stdout_bytes.decode("utf-8"))
        status_val = parsed.get("status", "failed")
        if status_val == "succeeded":
            return SandboxRunOutcome(
                status="succeeded",
                result=parsed,
                error_code=None,
                error_message=None,
                isolation_level=isolation_level,
            )
        errs = parsed.get("errors") or []
        first_err = errs[0] if isinstance(errs, list) and errs else {}
        return SandboxRunOutcome(
            status="failed",
            result=parsed,
            error_code=str(first_err.get("code", "SIMULATOR_EXECUTION_FAILED")),
            error_message=str(first_err.get("message", "Simulation failed in isolated runner.")),
            isolation_level=isolation_level,
        )
    finally:
        if proc is not None and proc.poll() is None:
            _kill_process_tree(proc)
        _close_windows_job(win_job)
        if temp_ctx is not None:
            with contextlib.suppress(OSError):
                temp_ctx.cleanup()
