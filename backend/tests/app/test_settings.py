from pathlib import Path

import pytest

import app.settings
import fake_stayfinder.settings


def test_defaults() -> None:
    settings = app.settings.Settings.from_env({"STAYFINDER_SECRET": "s3cret"})
    assert (settings.host, settings.port) == ("127.0.0.1", 3000)
    assert settings.stayfinder_base_url == "http://localhost:4000"
    assert settings.stayfinder_control_url == "http://localhost:4000"
    assert settings.stayfinder_affiliate_id == "AFF-7731"
    assert settings.database_path == Path("data/app.db")
    assert settings.offers_file == Path("config/offers.yaml")


def test_fake_defaults() -> None:
    settings = fake_stayfinder.settings.Settings.from_env({"FAKE_SECRET": "s3cret"})
    assert (settings.host, settings.port) == ("127.0.0.1", 4000)
    assert settings.notification_url == "http://localhost:3000/partners/stayfinder/notification"
    assert settings.database_path == Path("data/fake_stayfinder.db")


@pytest.mark.parametrize("env", [{}, {"STAYFINDER_SECRET": ""}])
def test_secret_is_required(env: dict[str, str]) -> None:
    with pytest.raises(app.settings.SettingsError, match="STAYFINDER_SECRET"):
        app.settings.Settings.from_env(env)


@pytest.mark.parametrize("env", [{}, {"FAKE_SECRET": ""}])
def test_fake_secret_is_required(env: dict[str, str]) -> None:
    with pytest.raises(fake_stayfinder.settings.SettingsError, match="FAKE_SECRET"):
        fake_stayfinder.settings.Settings.from_env(env)


def test_port_must_be_a_number() -> None:
    with pytest.raises(app.settings.SettingsError, match="APP_PORT"):
        app.settings.Settings.from_env({"STAYFINDER_SECRET": "s3cret", "APP_PORT": "web"})


def test_secrets_are_not_printed() -> None:
    ours = app.settings.Settings.from_env({"STAYFINDER_SECRET": "s3cret"})
    theirs = fake_stayfinder.settings.Settings.from_env({"FAKE_SECRET": "s3cret"})
    assert "s3cret" not in repr(ours) + repr(theirs)
