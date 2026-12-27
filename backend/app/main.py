from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import conversations, health, providers, search, settings, speech, sources
from app.core.config import get_settings


def create_app() -> FastAPI:
    configuration = get_settings()
    application = FastAPI(
        title=configuration.app_name,
        version=configuration.app_version,
        description="NOVA AI local research platform API",
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=configuration.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type"],
    )
    application.include_router(health.router, prefix="/api")
    application.include_router(settings.router, prefix="/api")
    application.include_router(providers.router, prefix="/api")
    application.include_router(conversations.router, prefix="/api")
    application.include_router(search.router, prefix="/api")
    application.include_router(speech.router, prefix="/api")
    application.include_router(sources.router, prefix="/api")

    @application.get("/", include_in_schema=False)
    def root() -> dict[str, str]:
        return {"name": configuration.app_name, "api": "/api/health"}

    return application


app = create_app()
