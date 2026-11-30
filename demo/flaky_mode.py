"""Usage: python demo/flaky_mode.py [normal|slow|error|down]   (no arg = show current mode)"""
import os
import sys

import httpx

url = os.getenv("FLAKY_URL", "http://localhost:9002") + "/admin/mode"
if len(sys.argv) > 1:
    r = httpx.post(url, json={"mode": sys.argv[1]})
else:
    r = httpx.get(url)
print(r.status_code, r.text)
