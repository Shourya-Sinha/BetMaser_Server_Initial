from fastapi.testclient import TestClient


def test_health_check_reports_database_connection(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["application"] == "NOVA AI"
    assert response.json()["database"] == "connected"


def test_root_points_to_health_endpoint(client: TestClient) -> None:
    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["api"] == "/api/health"
