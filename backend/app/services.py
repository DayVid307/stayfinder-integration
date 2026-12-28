"""What route handlers need. Built once at startup by create_app()."""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Annotated

import httpx
from fastapi import Depends, Request

from app.db import Database
from app.offers.store import OffersStore
from app.partners.base import Partner
from app.settings import Settings


@dataclass(frozen=True)
class Services:
    settings: Settings
    db: Database
    http: httpx.AsyncClient
    partners: Mapping[str, Partner]
    offers: OffersStore


def get_services(request: Request) -> Services:
    services: Services = request.app.state.services
    return services


# In a route: `async def handler(services: ServicesDep) -> ...`
ServicesDep = Annotated[Services, Depends(get_services)]
