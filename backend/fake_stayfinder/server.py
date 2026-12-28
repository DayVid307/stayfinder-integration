from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI

from fake_stayfinder import routes
from fake_stayfinder.db import Database
from fake_stayfinder.services import Services
from fake_stayfinder.settings import Settings


def create_app(settings: Settings) -> FastAPI:
    """Build the fake partner's server."""

    @asynccontextmanager
    async def lifespan(server: FastAPI) -> AsyncIterator[None]:
        db = Database(settings.database_path)
        db.create_schema()
        # trust_env=False: a proxy set on the machine must not intercept calls to localhost.
        async with httpx.AsyncClient(timeout=5, trust_env=False) as http:
            server.state.services = Services(settings=settings, db=db, http=http)
            yield

    server = FastAPI(title="Fake StayFinder", lifespan=lifespan)
    server.include_router(routes.router)
    return server
