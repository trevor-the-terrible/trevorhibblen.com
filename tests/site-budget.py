from pathlib import Path


site = Path(__file__).resolve().parents[1] / "site"
total = sum(path.stat().st_size for path in site.rglob("*") if path.is_file())
limit = 70_000
print(f"Complete site, including both themes and font: {total:,} / {limit:,} bytes")
if total >= limit:
    raise SystemExit("Site must stay below 70KB before HTTP compression")
