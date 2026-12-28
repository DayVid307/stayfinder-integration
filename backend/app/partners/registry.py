from app.partners.base import Partner
from app.partners.stayfinder import StayFinder
from app.settings import Settings


def create_partners(settings: Settings) -> dict[str, Partner]:
    """Every partner, by the name used in config/offers.yaml and in our URLs."""
    return {
        "stayfinder": StayFinder(
            base_url=settings.stayfinder_base_url,
            affiliate_id=settings.stayfinder_affiliate_id,
            secret=settings.stayfinder_secret,
        ),
    }
