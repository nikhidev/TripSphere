import os
from collections import Counter
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from secrets import compare_digest

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="TripSphere travel processing")
PEAK_MONTHS = {11, 12, 1, 2}

class Quote(BaseModel):
    nightly: int = Field(gt=0, le=100_000_000)
    arrival: date
    nights: int = Field(ge=1, le=30)
    guests: int = Field(ge=1, le=4)

class Stay(BaseModel):
    id: str
    name: str
    destination: str
    description: str
    image: str
    rating: int = Field(ge=0, le=50)
    nightly: int = Field(gt=0)
    room_count: int = Field(gt=0)

class Catalogue(BaseModel):
    items: list[Stay] = Field(max_length=100)

def service_auth(x_service_key: str = Header(default="")):
    expected = os.getenv("SERVICE_KEY", "")
    if not expected or not compare_digest(x_service_key.encode(), expected.encode()):
        raise HTTPException(401, "Service authentication required")

def round_minor(value):
    return int(Decimal(value).quantize(Decimal("1"), rounding=ROUND_HALF_UP))

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/quote", dependencies=[Depends(service_auth)])
def quote(request: Quote):
    subtotal = 0
    for offset in range(request.nights):
        night = request.arrival + timedelta(days=offset)
        multiplier = Decimal("1.20") if night.month in PEAK_MONTHS else Decimal("1")
        subtotal += round_minor(request.nightly * multiplier) + max(0, request.guests - 2) * 70_000
    discounted = round_minor(subtotal * Decimal(".90")) if request.nights >= 7 else subtotal
    tax = round_minor(discounted * Decimal(".12"))
    return {"subtotal": subtotal, "discount": subtotal - discounted, "tax": tax, "total": discounted + tax, "currency": "INR"}

@app.post("/rank", dependencies=[Depends(service_auth)])
def rank(request: Catalogue):
    ordered = sorted(request.items, key=lambda item: (-item.rating, item.nightly, item.id))
    inventory = Counter()
    for item in ordered:
        inventory[item.destination] += item.room_count
    return {"items": ordered, "available_rooms_by_destination": dict(inventory)}
