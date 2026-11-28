from datetime import date
from time import perf_counter

from main import Quote, quote

sample = Quote(nightly=690_000, arrival=date(2030, 1, 5), nights=10, guests=3)
expected = 9_051_840
start = perf_counter()
iterations = 10_000
for _ in range(iterations):
    result = quote(sample)
    assert result["total"] == expected
seconds = perf_counter() - start
print(f"{iterations:,} quotes in {seconds:.3f}s ({iterations / seconds:,.0f} quotes/s).")
print(f"Each quote returned {expected:,} INR paise. Python computation only, without HTTP.")
