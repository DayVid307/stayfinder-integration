import pytest
from fastapi.testclient import TestClient


@pytest.mark.parametrize(
    ("path", "content"),
    [
        ("/", "index page"),
        ("/vendors/staybook", "vendor page"),
        ("/vendors/agodo", "vendor page"),
        ("/vendors/tripnest", "vendor page"),
        ("/admin", "admin page"),
        ("/assets/chat.js", "// chat"),
    ],
)
def test_pages(client: TestClient, path: str, content: str) -> None:
    response = client.get(path)
    assert response.status_code == 200
    assert response.text == content


def test_unknown_vendor(client: TestClient) -> None:
    assert client.get("/vendors/other").status_code == 404


def test_health(client: TestClient) -> None:
    assert client.get("/healthz").status_code == 200
