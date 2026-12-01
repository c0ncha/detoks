"""Vercel's entrypoint (vercel.json): it looks for a module-level `app`. Local development uses detoks.api."""
from detoks.serve import app  # noqa: F401
