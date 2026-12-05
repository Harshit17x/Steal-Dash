#!/usr/bin/env python3
"""Send a Blender Python script or command to the Blender MCP socket on port 9876."""
import argparse
import json
import socket
import sys
from pathlib import Path


def send_command(cmd_type: str, params: dict, host: str = "127.0.0.1", port: int = 9876, timeout: float = 60.0) -> dict:
    payload = json.dumps({"type": cmd_type, "params": params}).encode("utf-8")
    with socket.create_connection((host, port), timeout=timeout) as sock:
        sock.settimeout(timeout)
        sock.sendall(payload)
        chunks = []
        while True:
            chunk = sock.recv(65536)
            if not chunk:
                break
            chunks.append(chunk)
            raw = b"".join(chunks).decode("utf-8", errors="replace")
            try:
                return json.loads(raw)
            except json.JSONDecodeError:
                continue
        raise RuntimeError("Socket closed before complete JSON response received")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--type", default="execute_code")
    parser.add_argument("--code", default=None)
    parser.add_argument("--file", default=None)
    args = parser.parse_args()

    params: dict = {}
    if args.file:
        abs_path = str(Path(args.file).resolve())
        params["code"] = (
            "import traceback\n"
            "try:\n"
            f"    exec(compile(open({abs_path!r}, encoding='utf-8').read(), {abs_path!r}, 'exec'), {{'__name__': '__main__'}})\n"
            "except Exception:\n"
            "    print(traceback.format_exc())\n"
            "    raise\n"
        )
    elif args.code:
        params["code"] = args.code

    resp = send_command(args.type, params)
    print(json.dumps(resp, indent=2))
    if resp.get("status") != "success":
        sys.exit(1)


if __name__ == "__main__":
    main()
