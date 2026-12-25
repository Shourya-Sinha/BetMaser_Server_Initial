from fastapi.testclient import TestClient


def test_conversation_lifecycle_and_messages(client: TestClient) -> None:
    created = client.post("/api/conversations", json={"title": "  Compare search engines  "})
    assert created.status_code == 201
    conversation = created.json()
    conversation_id = conversation["id"]
    assert conversation["title"] == "Compare search engines"
    assert conversation["message_count"] == 0

    message = client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"role": "user", "content": "What changed in local search?"},
    )
    assert message.status_code == 201
    assert message.json()["role"] == "user"

    fetched = client.get(f"/api/conversations/{conversation_id}")
    assert fetched.status_code == 200
    assert fetched.json()["message_count"] == 1
    assert fetched.json()["messages"][0]["content"] == "What changed in local search?"

    updated = client.patch(
        f"/api/conversations/{conversation_id}", json={"title": "Pinned research", "pinned": True}
    )
    assert updated.status_code == 200
    assert updated.json()["pinned"] is True
    assert client.get("/api/conversations").json()[0]["id"] == conversation_id

    deleted = client.delete(f"/api/conversations/{conversation_id}")
    assert deleted.status_code == 204
    assert client.get(f"/api/conversations/{conversation_id}").status_code == 404


def test_invalid_conversation_input_is_rejected(client: TestClient) -> None:
    assert client.post("/api/conversations", json={"title": "   "}).status_code == 422
    assert (
        client.post(
            "/api/conversations/not-a-real-id/messages",
            json={"role": "user", "content": "Hello"},
        ).status_code
        == 404
    )
