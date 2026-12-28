"""Pure validation for deterministic engine QA captures."""
import math
from pathlib import Path
import re


def fresh_evidence_directory(path, permitted=()):
    """Never mix a new QA result with prior evidence; allow an empty folder.

    The suite wrapper may create its fresh run.log before starting bench.py.
    No old result, screenshot, subfolder or symlink is permitted.
    """
    path = Path(path)
    if path.is_symlink():
        raise ValueError("Use a fresh empty evidence output directory")
    path.mkdir(parents=True, exist_ok=True)
    if any(entry.name not in permitted or entry.is_symlink() or not entry.is_file()
           for entry in path.iterdir()):
        raise ValueError("Use a fresh empty evidence output directory")
    return path


def expand_matrix(requested_views, requested_skies, views, skies):
    """Expand documented 'all' without silently skipping invalid/duplicate cases."""
    def expand(keys, available, label):
        if keys == ["all"]:
            return list(available)
        if not keys or len(keys) != len(set(keys)) or any(k not in available for k in keys):
            raise ValueError(f"Invalid or duplicate {label}; choose {', '.join(available)} or all")
        return keys
    return [(v, s) for v in expand(requested_views, views, "view")
            for s in expand(requested_skies, skies, "sky")]


def validate_comparison(before, after):
    """Do not compare mismatched captures or timing modes as like-for-like images."""
    for label, a, b in (
        ("Viewport", before["viewport"], after["viewport"]),
        ("Weather", before["city"]["weather"], after["city"]["weather"]),
        ("Quality", before["city"]["quality"], after["city"]["quality"]),
        ("Backend", before["city"]["backend"], after["city"]["backend"]),
        ("Clock", before.get("clockLimited"), after.get("clockLimited")),
        ("Graphics tier", before.get("graphicsTier"), after.get("graphicsTier")),
        ("Mobile", before.get("mobile"), after.get("mobile")),
        ("Fixture lens", before.get("fixtureLens"), after.get("fixtureLens")),
    ):
        if a != b:
            raise ValueError(f"{label} mismatch")
    dyaw = math.remainder(before["yaw"] - after["yaw"], 2 * math.pi)
    distances = [math.dist(before["room"], after["room"]), abs(dyaw),
                 abs(before["pitch"] - after["pitch"]), abs(before["fov"] - after["fov"])]
    if not all(math.isfinite(n) for n in distances) or any(
        value > maximum for value, maximum in zip(distances, (.02, .003, .003, .003))
    ):
        raise ValueError("Camera mismatch")
    if before.get("errors") or after.get("errors"):
        raise ValueError("Capture includes runtime errors")


def sanitize_console(text):
    """Redact URL query credentials from shared browser QA logs."""
    return re.sub(r"(?i)([?&](?:token|access_token|api_key|key|authorization)=)[^&\s'\"<>]+",r"\1[redacted]",text)
