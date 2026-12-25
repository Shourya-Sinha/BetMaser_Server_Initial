from fastapi.testclient import TestClient


def test_settings_are_created_with_safe_local_defaults(client: TestClient) -> None:
    response = client.get("/api/settings")

    assert response.status_code == 200
    settings = response.json()
    assert settings["theme"] == "dark"
    assert settings["local_only"] is True
    assert settings["cloud_usage_permission"] is False
    assert "api_key" not in settings


def test_settings_can_be_updated_and_persisted(client: TestClient) -> None:
    response = client.patch(
        "/api/settings",
        json={
            "theme": "light",
            "sidebar_collapsed": True,
            "search_result_limit": 8,
            "region": "in",
            "language": "en-IN",
        },
    )

    assert response.status_code == 200
    assert response.json()["theme"] == "light"
    assert response.json()["sidebar_collapsed"] is True
    assert response.json()["search_result_limit"] == 8
    assert response.json()["region"] == "in"
    assert client.get("/api/settings").json()["language"] == "en-IN"


def test_settings_reject_invalid_result_limit(client: TestClient) -> None:
    response = client.patch("/api/settings", json={"search_result_limit": 0})

    assert response.status_code == 422
