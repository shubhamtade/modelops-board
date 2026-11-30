"""Launch the three demo models + traffic generator. Ctrl+C stops everything.

    python demo/run_all.py [--rps 6] [--no-traffic]
"""
import argparse
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
APPS = [("sentiment-api", 9001), ("flaky-model", 9002), ("image-classifier", 9003)]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--rps", type=float, default=6.0)
    ap.add_argument("--no-traffic", action="store_true")
    a = ap.parse_args()

    procs = []
    try:
        for name, port in APPS:
            cmd = [sys.executable, "-m", "uvicorn", "app:app", "--port", str(port), "--log-level", "warning"]
            procs.append(subprocess.Popen(cmd, cwd=os.path.join(HERE, name)))
            print(f"started {name} on http://localhost:{port}")
        time.sleep(3)
        if not a.no_traffic:
            procs.append(subprocess.Popen([sys.executable, os.path.join(HERE, "traffic.py"), "--rps", str(a.rps)]))
            print("started traffic generator")
        print("\nFlip flaky-model (modes: normal | slow | error | down):")
        print('  curl -X POST localhost:9002/admin/mode -H "Content-Type: application/json" -d "{\\"mode\\":\\"error\\"}"')
        print("  python demo/flaky_mode.py error      # same thing, easier on PowerShell")
        print("Ctrl+C to stop everything.\n")
        while True:
            time.sleep(1)
            if any(p.poll() is not None for p in procs[:3]):
                print("a demo app exited; shutting down")
                break
    except KeyboardInterrupt:
        pass
    finally:
        for p in procs:
            if p.poll() is None:
                p.terminate()
        for p in procs:
            try:
                p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                p.kill()
        print("stopped.")


if __name__ == "__main__":
    main()
