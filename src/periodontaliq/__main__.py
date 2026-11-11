"""Launch the existing FastAPI application on the local loopback interface."""

import argparse
import json
from pathlib import Path
import sys

from . import installation_paths


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--show-paths", action="store_true", help="Print installed paths as JSON and exit")
    parser.add_argument("--check-models", action="store_true", help="Check checkpoint files exist; never load them")
    parser.add_argument("--port", type=int, default=8001, help="Local API port (default: 8001)")
    args = parser.parse_args(argv)
    paths = installation_paths()
    if args.show_paths:
        print(json.dumps(paths, indent=2))
        return 0
    if args.check_models:
        missing = [paths[key] for key in ("model1", "model2", "model3") if not Path(paths[key]).is_file()]
        for path in missing:
            print(f"Missing checkpoint: {path}", file=sys.stderr)
        if missing:
            return 1
        print("All three checkpoint files exist; model loading was not tested.")
        return 0
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")
    # Match the existing launch from backend/ so its bare sibling imports resolve.
    sys.path.insert(0, paths["backend"])
    import uvicorn

    uvicorn.run("windows_api:app", host="127.0.0.1", port=args.port)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
