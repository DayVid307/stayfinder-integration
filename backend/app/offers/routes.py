"""Chat and site offer routes."""

import json
from collections.abc import Sequence
from typing import Annotated, Any

from fastapi import APIRouter
from pydantic import BaseModel, Field, model_validator

from app import clock
from app.offers.cards import Card, build_card, usable_details
from app.offers.limits import Visit, save_first_allowed
from app.offers.matching import Match, chat_offers, match_message, match_site, site_offers
from app.services import Services, ServicesDep

OFFER_REPLY = "Here's an offer that may help."
UNKNOWN_SENTENCE_REPLY = "Sorry, this demo only understands a few example sentences."
NO_OFFER_REPLY = "Sorry, I have nothing to suggest for that right now."

router = APIRouter()


class OfferRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=128)
    conversation_id: str = Field(min_length=1, max_length=128)

    @model_validator(mode="before")
    @classmethod
    def _replace_broken_characters(cls, body: Any) -> Any:
        """JSON can carry half an emoji, which can't be saved or sent back. Turn it into "?"."""
        if isinstance(body, bytes):  # not JSON; the normal checks reject it
            return body
        return json.loads(json.dumps(body, ensure_ascii=False).encode("utf-8", "replace"))


class ChatRequest(OfferRequest):
    message: str = Field(min_length=1, max_length=2000)


class SiteOfferRequest(OfferRequest):
    offer_id: str = Field(min_length=1, max_length=100)
    domain: str = Field(min_length=1, max_length=253)
    details: dict[
        Annotated[str, Field(max_length=100)],
        Annotated[str, Field(max_length=200)],
    ] = Field(max_length=20)


class Suggestions(BaseModel):
    sentences: list[str]


class ChatResponse(BaseModel):
    reply: str
    offer: Card | None


class SiteOfferResponse(BaseModel):
    offer: Card | None


class VendorRule(BaseModel):
    domain: str
    gather_info_seconds: int
    fields: dict[str, str]  # our detail name to the vendor's URL parameter


class SiteRule(BaseModel):
    offer_id: str
    priority: int
    must_have: list[str]  # details an address needs to start the timer
    vendors: list[VendorRule]


class SiteRulesResponse(BaseModel):
    offers: list[SiteRule]


@router.get("/api/chat/suggestions")
async def chat_suggestions(services: ServicesDep) -> Suggestions:
    config = await services.offers.current()
    sentences = [
        listed.sentence
        for offer in chat_offers(config)
        for listed in offer.show_on.chat.simple_sentence_match
    ]
    return Suggestions(sentences=list(dict.fromkeys(sentences)))  # no duplicates, same order


@router.post("/api/chat")
async def chat(request: ChatRequest, services: ServicesDep) -> ChatResponse:
    config = await services.offers.current()
    now = clock.utc_now()
    found = match_message(config, request.message, now.date())
    if not found:
        return ChatResponse(reply=UNKNOWN_SENTENCE_REPLY, offer=None)
    matches = [keep_usable_details(services, match) for match in found]

    visit = Visit(request.user_id, request.conversation_id, surface="chat", vendor_domain=None, now=now)
    card = await show_offer(services, matches, visit)
    return ChatResponse(reply=OFFER_REPLY if card else NO_OFFER_REPLY, offer=card)


@router.get("/api/site-rules")
async def site_rules(services: ServicesDep) -> SiteRulesResponse:
    config = await services.offers.current()
    return SiteRulesResponse(
        offers=[
            SiteRule(
                offer_id=offer.id,
                priority=offer.priority,
                must_have=offer.show_on.sites.must_have,
                vendors=[
                    VendorRule(
                        domain=vendor.domain,
                        gather_info_seconds=vendor.gather_info_seconds,
                        fields=vendor.fields,
                    )
                    for vendor in offer.show_on.sites.vendors
                ],
            )
            for offer in site_offers(config)
        ]
    )


@router.post("/api/offers/site")
async def site_offer(request: SiteOfferRequest, services: ServicesDep) -> SiteOfferResponse:
    config = await services.offers.current()
    found = match_site(config, request.offer_id, request.domain, request.details)
    if found is None:
        return SiteOfferResponse(offer=None)
    # The browser checked must_have too, but its rules may be old, and it can't know which
    # values the partner would refuse.
    match = keep_usable_details(services, found)
    if any(name not in match.details for name in match.offer.show_on.sites.must_have):
        return SiteOfferResponse(offer=None)

    visit = Visit(
        request.user_id,
        request.conversation_id,
        surface="site",
        vendor_domain=request.domain,  # equal to a domain in our rules, or there is no match
        now=clock.utc_now(),
    )
    return SiteOfferResponse(offer=await show_offer(services, [match], visit))


def keep_usable_details(services: Services, match: Match) -> Match:
    partner = services.partners[match.offer.partner]
    return Match(match.offer, usable_details(partner, match.details))


async def show_offer(services: Services, matches: Sequence[Match], visit: Visit) -> Card | None:
    """Show the first match that passes its limits."""
    saved = await save_first_allowed(services.db, matches, visit)
    if saved is None:
        return None
    shown_id, match = saved
    return build_card(shown_id, match.offer, match.details)
