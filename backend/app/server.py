from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

import app.admin.routes
import app.offers.routes
import app.partners.routes
import app.test_tools.routes
from app import pages
from app.db import Database
from app.offers.store import OffersStore
from app.partners.base import Partner
from app.partners.registry import create_partners
from app.services import Services
from app.settings import Settings


def create_app(
    settings: Settings,
    partners: Mapping[str, Partner] | None = None,
    frontend_dir: Path = pages.FRONTEND_DIR,
) -> FastAPI:
    """Build our product's server. Tests can pass their own partners and pages.

    Raises OffersFileError if the offers file is invalid, before any server starts.
    """
    active_partners = create_partners(settings) if partners is None else partners
    offers = OffersStore(settings.offers_file, active_partners)

    @asynccontextmanager
    async def lifespan(server: FastAPI) -> AsyncIterator[None]:
        db = Database(settings.database_path)
        db.create_schema()
        # trust_env=False: a proxy set on the machine must not intercept calls to localhost.
        async with httpx.AsyncClient(timeout=5, trust_env=False) as http:
            server.state.services = Services(
                settings=settings,
                db=db,
                http=http,
                partners=active_partners,
                offers=offers,
            )
            yield

    server = FastAPI(title="StayFinder integration", lifespan=lifespan)
    server.include_router(app.offers.routes.router)
    server.include_router(app.partners.routes.router)
    server.include_router(app.admin.routes.router)
    server.include_router(app.test_tools.routes.router)
    server.include_router(pages.create_router(frontend_dir))
    server.mount("/assets", StaticFiles(directory=frontend_dir / "assets"))
    return server
