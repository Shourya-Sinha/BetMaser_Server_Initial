from __future__ import annotations

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.routes.sources import get_source_reader
from app.main import app
from app.models.search import SearchQuery, Source
from app.schemas.search import SourceContentRead
from app.services.source_reader import SourceReader, SourceReadError


PUBLIC_RESOLVER = lambda host, port: ["93.184.216.34"]


def make_source(url: str = "https://example.com/article") -> Source:
    return Source(
        id=1,
        search_query_id=1,
        url=url,
        title="Example article",
        domain="example.com",
        snippet="A retrieved excerpt.",
    )


def test_source_reader_extracts_visible_text_and_removes_scripts() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={"content-type": "text/html; charset=utf-8"},
            content=b"""
                <html><head><title>Example</title><style>hidden</style></head>
                <body><h1>Readable article</h1><p>Visible article text.</p>
                <script>alert('not content')</script><p>Second paragraph.</p></body></html>
            """,
        )

    reader = SourceReader(transport=httpx.MockTransport(handler), resolver=PUBLIC_RESOLVER)
    result = reader.read(make_source())

    assert "Readable article" in result.content
    assert "Visible article text." in result.content
    assert "Second paragraph." in result.content
    assert "alert" not in result.content
    assert "hidden" not in result.content
    assert result.truncated is False


def test_wikipedia_reader_keeps_article_structure_without_page_boilerplate() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={"content-type": "text/html; charset=utf-8"},
            content=b"""
                <html><body>
                  <nav>Main menu and navigation</nav>
                  <div id="mw-content-text"><div class="mw-parser-output">
                    <table class="infobox"><tr><th>Born</th><td>9 January 1955</td></tr></table>
                    <div id="toc">Contents Early life and education</div>
                    <h1>S. Jaishankar</h1>
                    <p>Subrahmanyam Jaishankar is an Indian politician and retired diplomat.</p>
                    <h2>Early life and education <span class="mw-editsection">[edit]</span></h2>
                    <p>He was born in Delhi, India.</p>
                    <ul><li>First biographical point</li><li>Second biographical point</li></ul>
                    <table class="wikitable"><tr><th>Name</th><th>Role</th></tr><tr><td>A</td><td>B</td></tr></table>
                    <h2>References</h2><ol class="reflist"><li>Reference boilerplate</li></ol>
                  </div></div>
                </body></html>
            """,
        )

    reader = SourceReader(transport=httpx.MockTransport(handler), resolver=PUBLIC_RESOLVER)
    result = reader.read(make_source("https://en.wikipedia.org/wiki/S._Jaishankar"))

    assert "Main menu" not in result.content
    assert "9 January 1955" not in result.content
    assert "Contents Early life" not in result.content
    assert "Reference boilerplate" not in result.content
    assert "Subrahmanyam Jaishankar is an Indian politician" in result.content
    assert [block.kind for block in result.blocks] == [
        "heading",
        "paragraph",
        "heading",
        "paragraph",
        "list",
        "list",
    ]
    assert result.blocks[0].text == "S. Jaishankar"
    assert result.blocks[2].text == "Early life and education"
    assert result.blocks[4].items == ["First biographical point", "Second biographical point"]
    assert result.blocks[5].items == ["Name | Role", "A | B"]


def test_source_reader_blocks_private_redirects() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"location": "http://127.0.0.1/private"})

    reader = SourceReader(transport=httpx.MockTransport(handler), resolver=PUBLIC_RESOLVER)
    with pytest.raises(SourceReadError, match="not allowed"):
        reader.read(make_source("https://example.com/start"))


def test_source_reader_rejects_private_source_urls() -> None:
    reader = SourceReader(resolver=lambda host, port: ["93.184.216.34"])
    with pytest.raises(SourceReadError, match="not allowed"):
        reader.read(make_source("http://127.0.0.1/private"))


@pytest.mark.parametrize(
    "url",
    [
        "https://example.com:bad/article",
        "https://example.com/%zz",
        "https://exa\nmple.com/article",
    ],
)
def test_source_reader_rejects_malformed_urls(url: str) -> None:
    reader = SourceReader(resolver=PUBLIC_RESOLVER)
    with pytest.raises(SourceReadError):
        reader.read(make_source(url))


def test_source_reader_rejects_non_text_content() -> None:
    reader = SourceReader(
        transport=httpx.MockTransport(
            lambda request: httpx.Response(200, headers={"content-type": "image/png"}, content=b"image")
        ),
        resolver=PUBLIC_RESOLVER,
    )
    with pytest.raises(SourceReadError, match="not a readable web page"):
        reader.read(make_source())


def test_source_content_endpoint_uses_saved_source(
    client: TestClient, db_session: Session
) -> None:
    created = client.post("/api/conversations", json={"title": "Source reader"})
    conversation_id = created.json()["id"]
    search = SearchQuery(conversation_id=conversation_id, query="Iron Man", provider="searxng")
    db_session.add(search)
    db_session.commit()
    db_session.refresh(search)
    source = Source(
        search_query_id=search.id,
        url="https://example.com/article",
        title="Example article",
        domain="example.com",
        snippet="A retrieved excerpt.",
    )
    db_session.add(source)
    db_session.commit()
    db_session.refresh(source)

    class StubReader:
        def read(self, saved_source: Source) -> SourceContentRead:
            assert saved_source.id == source.id
            return SourceContentRead(
                id=saved_source.id,
                url=saved_source.url,
                title=saved_source.title,
                domain=saved_source.domain,
                content="Readable source content.",
            )

    app.dependency_overrides[get_source_reader] = lambda: StubReader()
    response = client.get(f"/api/sources/{source.id}/content")

    assert response.status_code == 200
    assert response.json()["content"] == "Readable source content."
    assert response.json()["url"] == "https://example.com/article"
    assert client.get("/api/sources/999999/content").status_code == 404
