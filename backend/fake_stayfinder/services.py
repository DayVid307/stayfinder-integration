"""What the fake partner's route handlers need. Built once at startup by create_app()."""

from dataclasses import dataclass
from typing import Annotated

import httpx
from fastapi import Depends, Request

from fake_stayfinder.db import Database
from fake_stayfinder.settings import Settings


@dataclass(frozen=True)
class Services:
    settings: Settings
    db: Database
    http: httpx.AsyncClient


def get_services(request: Request) -> Services:
    services: Services = request.app.state.services
    return services


ServicesDep = Annotated[Services, Depends(get_services)]
