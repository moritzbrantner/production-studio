"""Shared helpers for the browser scripts (the subset of mmorpg's scripts/lib/harness.py they use)."""
import socket
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# Chromium without a GPU: SwiftShader's software WebGL.
SOFTWARE_GL_FLAGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]


def free_port(kind=socket.SOCK_STREAM):
    """An OS-selected loopback port for a disposable process."""
    with socket.socket(socket.AF_INET, kind) as reservation:
        reservation.bind(("127.0.0.1", 0))
        return reservation.getsockname()[1]
