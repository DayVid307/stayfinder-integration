"""Data for the admin page."""

from typing import Any

from fastapi import APIRouter

from app.admin.overview import read_overview
from app.services import ServicesDep

router = APIRouter()


@router.get("/api/admin/overview")
async def overview(services: ServicesDep) -> dict[str, Any]:
    # One read, so all numbers and rows come from the same moment.
    return await services.db.read(read_overview)
