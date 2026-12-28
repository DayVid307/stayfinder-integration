import secrets


def new_id() -> str:
    """A random ID that can't be guessed: 22 URL-safe characters, within StayFinder's limit of 64."""
    return secrets.token_urlsafe(16)
