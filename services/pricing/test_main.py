from fastapi.testclient import TestClient

from main import app

client = TestClient(app)
headers = {"X-Service-Key": "local-verification"}
quote = {"nightly": 10000, "arrival": "2030-01-01", "nights": 2, "guests": 2}


def test_peak_tax_and_authentication(monkeypatch):
    monkeypatch.setenv("SERVICE_KEY", "local-verification")
    assert client.post("/quote", json=quote).status_code == 401
    response = client.post("/quote", json=quote, headers=headers)
    assert response.json() == {"subtotal": 24000, "discount": 0, "tax": 2880, "total": 26880, "currency": "INR"}


def test_input_validation_and_weekly_discount(monkeypatch):
    monkeypatch.setenv("SERVICE_KEY", "local-verification")
    assert client.post("/quote", json={**quote, "nights": 0}, headers=headers).status_code == 422
    response = client.post("/quote", json={**quote, "nights": 7}, headers=headers)
    assert response.json()["discount"] == 8400


def test_ranking_and_analytics(monkeypatch):
    monkeypatch.setenv("SERVICE_KEY", "local-verification")
    stay = {"name": "Stay", "destination": "Goa", "description": "", "image": "", "rating": 49, "nightly": 200, "room_count": 2}
    response = client.post("/rank", json={"items": [{**stay, "id": "b"}, {**stay, "id": "a"}]}, headers=headers)
    assert [x["id"] for x in response.json()["items"]] == ["a", "b"]
    assert response.json()["available_rooms_by_destination"] == {"Goa": 4}
