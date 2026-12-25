from __future__ import annotations

import ipaddress
import re
import socket
from html.parser import HTMLParser
from typing import Callable
from urllib.parse import urljoin, urlparse

import httpx

from app.models.search import Source
from app.schemas.search import SourceContentRead


MAX_REDIRECTS = 5
MAX_RESPONSE_BYTES = 2_000_000
MAX_TEXT_CHARACTERS = 60_000
READABLE_CONTENT_TYPES = {"text/html", "application/xhtml+xml", "text/plain"}
BLOCKED_HTML_TAGS = {"script", "style", "noscript", "svg", "iframe", "object", "template"}
BLOCK_TAGS = {
    "article",
    "br",
    "div",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "li",
    "p",
    "section",
    "tr",
}


class SourceReadError(Exception):
    """A safe, user-facing source reading failure."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


class _ReadableHTMLParser(HTMLParser):
    """Extract visible text while discarding executable and embedded content."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.suppressed_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        if tag in BLOCKED_HTML_TAGS:
            self.suppressed_depth += 1
        if tag in BLOCK_TAGS:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in BLOCKED_HTML_TAGS and self.suppressed_depth:
            self.suppressed_depth -= 1
        if tag in BLOCK_TAGS:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if not self.suppressed_depth:
            self.parts.append(data)


def _normalise_text(value: str) -> str:
    lines = [" ".join(line.split()) for line in value.splitlines()]
    text = "\n".join(line for line in lines if line)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def _html_to_text(value: str) -> str:
    parser = _ReadableHTMLParser()
    try:
        parser.feed(value)
        parser.close()
    except Exception as exc:  # HTMLParser can reject severely malformed input.
        raise SourceReadError("The source page could not be read.", 422) from exc
    return _normalise_text("".join(parser.parts))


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
        if content_type == "text/plain":
            content = _normalise_text(text)
        else:
            content = _html_to_text(text)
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
        )
