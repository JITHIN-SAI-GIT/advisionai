import sys
from pathlib import Path

# Ensure root of ml-service is in sys.path
root_dir = Path(__file__).resolve().parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from app.main import app

# Vercel's Python runtime natively detects ASGI/WSGI applications exposed as `app`
__all__ = ["app"]

