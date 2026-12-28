"""The health check and the built frontend pages."""

from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import FileResponse

from app.services import ServicesDep

FRONTEND_DIR = Path(__file__).parents[2] / "frontend" / "dist"


def create_router(frontend_dir: Path) -> APIRouter:
    router = APIRouter()

    @router.get("/healthz")
    async def healthz(services: ServicesDep) -> dict[str, str]:
        await services.db.read(lambda conn: conn.execute("SELECT 1").fetchone())
        return {"status": "ok"}

    @router.get("/", include_in_schema=False)
    async def browser_page() -> FileResponse:
        return FileResponse(frontend_dir / "index.html")

    @router.get("/admin", include_in_schema=False)
    async def admin_page() -> FileResponse:
        return FileResponse(frontend_dir / "admin.html")

    return router
