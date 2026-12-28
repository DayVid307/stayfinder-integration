import pytest
from fastapi.testclient import TestClient


@pytest.mark.parametrize(
    ("path", "content"),
    [
        ("/", "index page"),
        ("/admin", "admin page"),
        ("/assets/main.js", "// main"),
    ],
)
def test_pages(client: TestClient, path: str, content: str) -> None:
    response = client.get(path)
    assert response.status_code == 200
    assert response.text == content


def test_health(client: TestClient) -> None:
    assert client.get("/healthz").status_code == 200
