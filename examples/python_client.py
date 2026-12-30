"""Minimal Python (stdlib only) client example for a running RateMesh instance.

Usage:
    python examples/python_client.py
"""

import json
import os
import urllib.parse
import urllib.request

BASE_URL = os.environ.get("RATEMESH_URL", "http://localhost:3001")


def get_rates(base: str = "USD", symbols: list[str] | None = None, amount: float = 100) -> dict:
    symbols = symbols or ["EUR", "GBP", "INR"]
    query = urllib.parse.urlencode({
        "base": base,
        "symbols": ",".join(symbols),
        "amount": amount,
    })
    url = f"{BASE_URL}/api/rates?{query}"
    with urllib.request.urlopen(url, timeout=5) as response:
        return json.loads(response.read().decode("utf-8"))


if __name__ == "__main__":
    data = get_rates()
    meta = data["meta"]
    print(f"Base: {data['base']} (status: {meta['status']}, sources: {', '.join(meta['sourcesOk'])})")
    for currency, quote in data["rates"].items():
        flag = " [median consensus]" if quote["disputed"] else ""
        print(f"  1 {data['base']} = {quote['rate']:.4f} {currency} ({data['amount']} -> {data['converted'][currency]}){flag}")
