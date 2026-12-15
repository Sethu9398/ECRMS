import sys
from pathlib import Path

# Make the `app` package importable no matter which directory pytest is run from
# (e.g. the project root or the Backend folder).
BACKEND_DIR = Path(__file__).resolve().parents[2]

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))
