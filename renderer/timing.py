"""The wire format specifies film length through the last scene's end time."""

DURATIONS = (60, 120)
MAX_END_MS = max(DURATIONS) * 1000 + 1000
CHARS_PER_MINUTE = 2200


def duration_seconds(end_ms):
    """Normalize old, slightly rounded timelines while rejecting unsupported lengths."""
    if type(end_ms) is int:
        for seconds in DURATIONS:
            if abs(end_ms - seconds * 1000) <= 1000:
                return seconds
    raise ValueError("The last scene must end at one or two minutes.")


def script_limit(seconds):
    return CHARS_PER_MINUTE * (seconds // 60)
