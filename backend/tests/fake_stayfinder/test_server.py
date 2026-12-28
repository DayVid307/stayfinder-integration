from fastapi.testclient import TestClient


def test_health(fake_client: TestClient) -> None:
    assert fake_client.get("/healthz").status_code == 200
