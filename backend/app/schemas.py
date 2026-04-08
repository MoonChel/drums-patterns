from datetime import datetime

from pydantic import BaseModel, Field, model_validator


TRACK_IDS = ("kick", "snare", "hihat", "hihatOpen", "tomHigh", "tomMid", "tomLow", "crash", "ride",
             "kick2", "snare2", "rimClick", "hihatFoot", "china", "splash", "cowbell", "rideBell")
VALID_CELL_VALUES = {0, 1, 2}
VALID_SWING_SUBDIVISIONS = {None, '8th', '16th', '8th-triplet', '16th-triplet'}
VALID_SUBDIVISIONS = {1, 2, 3, 4, 6, 8}
VALID_TIME_SIGNATURES = {
    (2, 4),
    (3, 4),
    (4, 4),
    (5, 4),
    (6, 8),
    (7, 8),
    (12, 8),
}


class PatternData(BaseModel):
    """Pattern content — validated on write, stored as JSON."""
    bpm: int = Field(ge=40, le=200)
    steps: int = Field(ge=1, le=256)
    beats_per_bar: int = Field(default=4, ge=1, le=12)
    beat_unit: int = Field(default=4, ge=1, le=16)
    beat_subdivisions: list[int] | None = None
    swing_subdivision: str | None = Field(default=None)
    swing_amount: float = Field(default=0.5, ge=0.5, le=0.75)
    tracks: dict[str, list[int]]

    @model_validator(mode="after")
    def validate_tracks(self) -> "PatternData":
        if (self.beats_per_bar, self.beat_unit) not in VALID_TIME_SIGNATURES:
            raise ValueError("unsupported time signature")

        if self.beat_subdivisions and len(self.beat_subdivisions) == self.beats_per_bar:
            normalized_subdivisions = self.beat_subdivisions
        elif self.steps % self.beats_per_bar == 0 and (self.steps // self.beats_per_bar) in VALID_SUBDIVISIONS:
            normalized_subdivisions = [self.steps // self.beats_per_bar] * self.beats_per_bar
        else:
            raise ValueError("beat_subdivisions must match beats_per_bar and sum to steps")

        if any(value not in VALID_SUBDIVISIONS for value in normalized_subdivisions):
            raise ValueError("unsupported beat subdivision")

        if sum(normalized_subdivisions) != self.steps:
            raise ValueError("beat_subdivisions must sum to steps")

        normalized_tracks = dict(self.tracks)
        for track_id in TRACK_IDS:
            normalized_tracks.setdefault(track_id, [0] * self.steps)

        for track_id in TRACK_IDS:
            cells = normalized_tracks[track_id]
            if len(cells) != self.steps:
                raise ValueError(f"{track_id} must have exactly {self.steps} steps")
            if any(cell not in VALID_CELL_VALUES for cell in cells):
                raise ValueError(f"{track_id} cells must use only values {sorted(VALID_CELL_VALUES)}")

        if self.swing_subdivision not in VALID_SWING_SUBDIVISIONS:
            raise ValueError(f"swing_subdivision must be one of {VALID_SWING_SUBDIVISIONS}")

        self.beat_subdivisions = normalized_subdivisions
        self.tracks = {track_id: normalized_tracks[track_id] for track_id in TRACK_IDS}
        return self


class PatternRead(PatternData):
    """Pattern as returned by the API — includes path and updated_at."""
    path: str
    updated_at: datetime


class PatternMove(BaseModel):
    new_path: str = Field(min_length=1, max_length=500)


class LibraryResponse(BaseModel):
    patterns: list[PatternRead]
    folders: list[str]
    favorites: list[str]
