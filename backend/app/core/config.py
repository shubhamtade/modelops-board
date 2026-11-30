from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    MONGODB_URL: str = "mongodb://localhost:27017"
    MONGODB_DB: str = "modelops"
    JWT_SECRET: str = "dev-secret-change-me"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 1440
    FIRST_ADMIN_EMAIL: str = "admin@modelops.local"
    FIRST_ADMIN_PASSWORD: str = "admin123"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    HEALTH_INTERVAL_S: int = 15
    HEALTH_TIMEOUT_S: int = 5
    STATUS_INTERVAL_S: int = 15
    ALERT_EVAL_INTERVAL_S: int = 30
    RAW_RETENTION_DAYS: int = 7

    LLM_PROVIDER: str = "nvidia"
    LLM_BASE_URL: str = "https://integrate.api.nvidia.com/v1"
    LLM_MODEL: str = "meta/llama-3.1-70b-instruct"
    LLM_API_KEY: str = ""

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


settings = Settings()
