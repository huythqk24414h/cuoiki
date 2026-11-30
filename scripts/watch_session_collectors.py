"""Keep chart collectors running throughout the trading session."""
import os
import time
from datetime import date, datetime, time as clock
from scripts.reconcile_collectors import VN, reconcile


def main():
    now = datetime.now(VN)
    until = os.getenv("SSI_WATCH_UNTIL")
    include_books = os.getenv("SSI_WATCH_ORDER_BOOK") == "true"
    if now.weekday() >= 5 or (until and now.date() > date.fromisoformat(until)):
        print("Outside the configured SSI watch dates.", flush=True)
        return
    switch = clock(11,35) if include_books else clock(12)
    session = os.getenv("SSI_WATCH_SESSION") or ("morning" if now.time() < switch else "afternoon")
    deadline = datetime.combine(now.date(), clock(11,35) if session == "morning" else clock(15,10), VN)
    print("Watching SSI collectors until", deadline.isoformat(), flush=True)
    while datetime.now(VN) < deadline:
        now = datetime.now(VN)
        if now.time() >= (clock(7) if include_books else clock(9,17)):
            try:
                reconcile(now, charts_only=not include_books)
            except Exception as error:
                print("Collector check failed; retrying:", type(error).__name__, flush=True)
        for _ in range(3):
            if datetime.now(VN) >= deadline:
                return
            time.sleep(60)


if __name__ == "__main__":
    main()
