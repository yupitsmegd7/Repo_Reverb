"""Runs the trusted local renderer in a disposable process without the service environment."""
import json
import os
from pathlib import Path
import sys


def deny_network(event, _args):
    if event in ("socket.connect", "socket.bind", "socket.getaddrinfo", "socket.sendto"):
        raise PermissionError("The renderer cannot access the network")


def main():
    if os.name == "posix":
        import resource
        for key, cap in [(resource.RLIMIT_CPU, 900), (resource.RLIMIT_FSIZE, 80_000_000),
                         (resource.RLIMIT_NOFILE, 256)]:
            current = resource.getrlimit(key)[1]
            bound = cap if current == resource.RLIM_INFINITY else min(cap, current)
            resource.setrlimit(key, (bound, bound))
    sys.addaudithook(deny_network)
    from renderer.render import render

    data = json.loads(Path("payload.json").read_text(encoding="utf-8"))

    def report(text):
        print(json.dumps({"message": str(text)[:280]}), flush=True)

    render(data["scenes"], Path.cwd(), aspect=data["aspect"], project=data["project"], progress=report)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        msg = f"{type(exc).__name__}: {str(exc)[:180]}"
        print(json.dumps({"error": msg}), flush=True)
        sys.exit(1)
