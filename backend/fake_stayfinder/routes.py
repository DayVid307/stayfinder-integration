from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from fake_stayfinder.services import ServicesDep

router = APIRouter()


@router.get("/healthz")
async def healthz(services: ServicesDep) -> dict[str, str]:
    await services.db.read(lambda conn: conn.execute("SELECT 1").fetchone())
    return {"status": "ok"}


@router.get("/search")
async def search_page() -> HTMLResponse:
    # Placeholder until T04.
    return HTMLResponse(
        '<!doctype html><html lang="en"><meta charset="utf-8"><title>StayFinder</title>'
        "<h1>StayFinder (fake)</h1><p>This page is not built yet.</p></html>"
    )
