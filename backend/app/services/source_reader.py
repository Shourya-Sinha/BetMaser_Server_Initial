from __future__ import annotations

import ipaddress
import re
import socket
from typing import Callable
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup, Comment, NavigableString, Tag

from app.models.search import Source
from app.schemas.search import SourceBlockRead, SourceContentRead


MAX_REDIRECTS = 5
MAX_RESPONSE_BYTES = 2_000_000
MAX_TEXT_CHARACTERS = 60_000
READABLE_CONTENT_TYPES = {"text/html", "application/xhtml+xml", "text/plain"}
BLOCKED_HTML_TAGS = {
    "script",
    "style",
    "noscript",
    "svg",
    "iframe",
    "object",
    "template",
    "nav",
    "header",
    "footer",
    "aside",
    "form",
    "button",
    "input",
    "select",
    "textarea",
    "dialog",
    "menu",
}
# These elements are navigation, metadata, or reference furniture rather than
# the article itself. In particular, Wikipedia infoboxes otherwise dominate the
# reader with a large unstructured wall of personal and political details.
BOILERPLATE_SELECTORS = (
    "#mw-navigation",
    "#mw-page-base",
    "#mw-head",
    "#mw-panel",
    "#mw-footer",
    "#catlinks",
    "#toc",
    "#mw-toc",
    "#siteSub",
    "#contentSub",
    "#jump-to-nav",
    "#mw-language-list",
    ".infobox",
    ".navbox",
    ".vertical-navbox",
    ".sidebar",
    ".toc",
    ".mw-toc",
    ".mw-language-list",
    ".interlanguage-link",
    ".mw-wikibase-element",
    ".mw-wikibase-interface",
    ".mw-wikibase-itemlink",
    ".mw-wikibase-sitelink",
    ".mw-wikibase-tool",
    ".mw-wikibase-tools",
    ".mw-editsection",
    ".reference",
    ".references",
    ".reflist",
    ".refbegin",
    ".refend",
    ".mw-references-wrap",
    ".mw-cite-backlink",
    ".mw-cite-references",
    ".catlinks",
    ".metadata",
    ".ambox",
    ".hatnote",
    ".mw-jump-link",
    ".noprint",
    ".mw-empty-elt",
    ".mw-indicators",
    ".mw-kartographer-maplink",
    ".mw-collapsible-toggle",
    ".printfooter",
    ".siteNotice",
    ".centralNotice",
    ".mw-dismissable-notice",
    ".mw-message-box",
    ".mw-warning",
    ".mw-error",
    ".mw-success",
    ".mw-info",
)
READABLE_BLOCK_TAGS = ["h1", "h2", "h3", "h4", "h5", "h6", "p", "ul", "ol", "blockquote", "table"]


class SourceReadError(Exception):
    """A safe, user-facing source reading failure."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def _clean_text(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


def _normalise_text(value: str) -> str:
    lines = [" ".join(line.split()) for line in value.splitlines()]
    text = "\n".join(line for line in lines if line)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def _select_article_root(soup: BeautifulSoup) -> Tag:
    # Wikipedia's parser output is the most reliable article boundary. The
    # semantic fallbacks keep the reader useful for ordinary news/blog pages.
    for selector in (
        "#mw-content-text .mw-parser-output",
        "#mw-content-text",
        "#bodyContent .mw-parser-output",
        "#bodyContent",
        "article",
        "main",
    ):
        root = soup.select_one(selector)
        if isinstance(root, Tag):
            return root
    return soup.body or soup


def _remove_boilerplate(soup: BeautifulSoup) -> None:
    for element in list(soup.find_all(BLOCKED_HTML_TAGS)):
        if element.parent is not None:
            element.decompose()
    for selector in BOILERPLATE_SELECTORS:
        for element in soup.select(selector):
            if element.parent is not None:
                element.decompose()


def _own_text(element: Tag) -> str:
    """Read a list item without absorbing its nested list into the parent."""
    parts: list[str] = []
    for child in element.children:
        if isinstance(child, Comment):
            continue
        if isinstance(child, NavigableString):
            parts.append(str(child))
        elif isinstance(child, Tag) and child.name not in {"ul", "ol"}:
            parts.append(child.get_text(" ", strip=True))
    return _clean_text(" ".join(parts))


def _list_items(list_tag: Tag) -> list[str]:
    items: list[str] = []
    for item in list_tag.find_all("li", recursive=False):
        text = _own_text(item)
        if text:
            items.append(text)
        for nested in item.find_all(["ul", "ol"], recursive=False):
            items.extend(_list_items(nested))
    return items


def _table_rows(table: Tag) -> list[str]:
    rows: list[str] = []
    for row in table.find_all("tr"):
        if row.find_parent("table") is not table:
            continue
        cells = row.find_all(["th", "td"], recursive=False)
        values = [_clean_text(cell.get_text(" ", strip=True)) for cell in cells]
        values = [value for value in values if value]
        if values:
            rows.append(" | ".join(values))
    return rows


def _extract_blocks(root: Tag) -> list[SourceBlockRead]:
    blocks: list[SourceBlockRead] = []
    selected_ids: set[int] = set()
    for element in root.find_all(READABLE_BLOCK_TAGS):
        # A list, quote, or table owns its nested semantic elements. Processing
        # only the outer element prevents duplicated paragraphs and list items.
        if any(id(parent) in selected_ids for parent in element.parents):
            continue
        selected_ids.add(id(element))
        if re.fullmatch(r"h[1-6]", element.name or ""):
            text = _clean_text(element.get_text(" ", strip=True))
            if text:
                blocks.append(
                    SourceBlockRead(
                        kind="heading",
                        text=text,
                        level=int(element.name[1]),
                    )
                )
        elif element.name == "p":
            text = _clean_text(element.get_text(" ", strip=True))
            if text:
                blocks.append(SourceBlockRead(kind="paragraph", text=text))
        elif element.name == "blockquote":
            text = _clean_text(element.get_text(" ", strip=True))
            if text:
                blocks.append(SourceBlockRead(kind="quote", text=text))
        elif element.name in {"ul", "ol"}:
            items = _list_items(element)
            if items:
                blocks.append(SourceBlockRead(kind="list", items=items))
        elif element.name == "table":
            rows = _table_rows(element)
            if rows:
                blocks.append(SourceBlockRead(kind="list", items=rows))

    # Do not leave empty section headings after references or other boilerplate
    # has been removed.
    pruned: list[SourceBlockRead] = []
    for index, block in enumerate(blocks):
        if block.kind == "heading":
            next_block = blocks[index + 1] if index + 1 < len(blocks) else None
            if next_block is None or next_block.kind == "heading":
                continue
        pruned.append(block)
    return pruned


def _blocks_to_text(blocks: list[SourceBlockRead]) -> str:
    parts: list[str] = []
    for block in blocks:
        if block.kind == "list":
            parts.append("\n".join(f"- {item}" for item in block.items))
        elif block.text:
            parts.append(block.text)
    return _normalise_text("\n\n".join(parts))


def _html_to_readable(value: str) -> tuple[str, list[SourceBlockRead]]:
    try:
        soup = BeautifulSoup(value, "html.parser")
        _remove_boilerplate(soup)
        root = _select_article_root(soup)
        blocks = _extract_blocks(root)
        content = _blocks_to_text(blocks)
        if not content:
            content = _normalise_text(root.get_text("\n", strip=True))
        if content and not blocks:
            blocks = [SourceBlockRead(kind="paragraph", text=content)]
    except Exception as exc:  # Keep malformed pages behind a safe API error.
        raise SourceReadError("The source page could not be read.", 422) from exc
    return content, blocks


def _html_to_text(value: str) -> str:
    """Backward-compatible plain-text view of the readable HTML extractor."""
    return _html_to_readable(value)[0]


class SourceReader:
    """Fetch and extract a saved web source without exposing raw page markup."""

    def __init__(
        self,
        timeout_seconds: float = 15.0,
        transport: httpx.BaseTransport | None = None,
        resolver: Callable[[str, int], list[str]] | None = None,
    ) -> None:
        self.timeout_seconds = timeout_seconds
        self.transport = transport
        self.resolver = resolver or self._resolve_host

    @staticmethod
    def _resolve_host(host: str, port: int) -> list[str]:
        try:
            addresses = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        except (OSError, socket.gaierror) as exc:
            raise SourceReadError("The source hostname could not be resolved.") from exc
        return sorted({item[4][0] for item in addresses})

    def _validate_url(self, value: str) -> str:
        try:
            if len(value) > 2048 or any(ord(character) < 32 for character in value):
                raise SourceReadError("The source URL is not allowed for in-app reading.", 400)
            parsed = urlparse(value)
            if (
                parsed.scheme not in {"http", "https"}
                or not parsed.hostname
                or parsed.username is not None
                or parsed.password is not None
            ):
                raise SourceReadError("The source URL is not allowed for in-app reading.", 400)
            port = parsed.port or (443 if parsed.scheme == "https" else 80)
            host = parsed.hostname.encode("idna").decode("ascii").lower()
        except SourceReadError:
            raise
        except (ValueError, UnicodeError) as exc:
            raise SourceReadError("The source URL is not allowed for in-app reading.", 400) from exc
        if host == "localhost" or host.endswith(".localhost"):
            raise SourceReadError("The source address is not allowed for in-app reading.", 400)
        try:
            literal_address = ipaddress.ip_address(host.strip("[]"))
        except ValueError:
            literal_address = None
        if literal_address is not None and not literal_address.is_global:
            raise SourceReadError("The source address is not allowed for in-app reading.", 400)
        try:
            addresses = self.resolver(host, port)
        except SourceReadError:
            raise
        except (OSError, ValueError) as exc:
            raise SourceReadError("The source hostname could not be resolved.") from exc
        if not addresses:
            raise SourceReadError("The source hostname could not be resolved.")
        for address in addresses:
            try:
                parsed_address = ipaddress.ip_address(address)
            except ValueError as exc:
                raise SourceReadError("The source hostname could not be resolved.") from exc
            if not parsed_address.is_global:
                raise SourceReadError("The source address is not allowed for in-app reading.", 400)
        return value

    def _read_limited(self, response: httpx.Response) -> bytes:
        chunks: list[bytes] = []
        total = 0
        for chunk in response.iter_bytes():
            total += len(chunk)
            if total > MAX_RESPONSE_BYTES:
                raise SourceReadError("The source page is too large to read.", 413)
            chunks.append(chunk)
        return b"".join(chunks)

    def _fetch(self, url: str) -> tuple[bytes, str, str | None]:
        current_url = self._validate_url(url)
        try:
            with httpx.Client(
                timeout=self.timeout_seconds,
                transport=self.transport,
                follow_redirects=False,
                trust_env=False,
            ) as client:
                for redirect_count in range(MAX_REDIRECTS + 1):
                    with client.stream(
                        "GET",
                        current_url,
                        headers={
                            "Accept": "text/html, application/xhtml+xml, text/plain",
                            "User-Agent": "NOVA-AI-SourceReader/0.1",
                        },
                    ) as response:
                        if response.status_code in {301, 302, 303, 307, 308}:
                            location = response.headers.get("location")
                            if not location:
                                raise SourceReadError("The source returned an invalid redirect.")
                            if redirect_count >= MAX_REDIRECTS:
                                raise SourceReadError("The source redirected too many times.")
                            current_url = self._validate_url(urljoin(current_url, location))
                            continue
                        if response.status_code in {401, 403}:
                            raise SourceReadError("The source blocked automated reading.", 403)
                        if response.status_code == 404:
                            raise SourceReadError("The source page was not found.", 404)
                        if response.status_code == 429:
                            raise SourceReadError("The source rate limit was reached.", 429)
                        if response.status_code >= 400:
                            raise SourceReadError("The source returned an error.")
                        content_type = response.headers.get("content-type", "").split(";", 1)[0].strip().lower()
                        if content_type and content_type not in READABLE_CONTENT_TYPES:
                            raise SourceReadError("This source is not a readable web page.", 415)
                        body = self._read_limited(response)
                        return body, content_type, response.encoding
        except SourceReadError:
            raise
        except httpx.TimeoutException as exc:
            raise SourceReadError("The source timed out.", 504) from exc
        except (httpx.HTTPError, ValueError, UnicodeError) as exc:
            raise SourceReadError("The source could not be fetched.") from exc
        raise SourceReadError("The source could not be fetched.")

    def read(self, source: Source) -> SourceContentRead:
        body, content_type, encoding = self._fetch(source.url)
        try:
            text = body.decode(encoding or "utf-8", errors="replace")
        except (LookupError, TypeError):
            text = body.decode("utf-8", errors="replace")
        blocks: list[SourceBlockRead] = []
        if content_type == "text/plain":
            content = _normalise_text(text)
        else:
            content, blocks = _html_to_readable(text)
        if len(content) < 20 or not any(character.isalnum() for character in content):
            raise SourceReadError("The page did not contain readable text.", 422)
        truncated = len(content) > MAX_TEXT_CHARACTERS
        return SourceContentRead(
            id=source.id,
            url=source.url,
            title=source.title,
            domain=source.domain,
            content=content[:MAX_TEXT_CHARACTERS].rstrip(),
            truncated=truncated,
            # Do not return a second, untruncated copy of a long article.
            blocks=[] if truncated else blocks,
        )
