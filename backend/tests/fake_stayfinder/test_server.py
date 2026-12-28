from fastapi.testclient import TestClient


def test_health(fake_client: TestClient) -> None:
    assert fake_client.get("/healthz").status_code == 200


def test_search_page(fake_client: TestClient) -> None:
    response = fake_client.get("/search")
    assert response.status_code == 200
    assert "StayFinder" in response.text
