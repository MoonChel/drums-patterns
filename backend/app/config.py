import os
from pathlib import Path


class Settings:
    db_path: Path = Path(os.getenv("DB_PATH", "/data/patterns.db"))


settings = Settings()
