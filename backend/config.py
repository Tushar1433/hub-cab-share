from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    mongo_uri: str = ""
    mongo_db_name: str = "hubride"
    jwt_secret: str = "hubride-dev-secret-change-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 1440
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"
    osrm_base_url: str = "https://router.project-osrm.org"
    photon_base_url: str = "https://photon.komoot.io"
    ola_maps_api_key: str = ""
    max_detour_km: float = 2.5
    max_cab_luggage_units: int = 4
    geo_proximity_km: float = 12.0

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [item.strip() for item in self.cors_origins.split(",") if item.strip()]
        return origins or ["*"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
