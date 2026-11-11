"""Create an exact source-release candidate manifest; never operate on Git."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import tarfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = "PUBLICATION_MANIFEST.json"
CHECKPOINT_EXTENSIONS = {
    ".pth", ".pt", ".ckpt", ".safetensors", ".onnx", ".h5", ".hdf5",
    ".pkl", ".pickle", ".joblib", ".dill", ".keras", ".weights", ".bin",
    ".tflite", ".pb", ".pbtxt", ".index", ".engine", ".plan", ".mlmodel",
    ".mlpackage", ".caffemodel", ".params", ".msgpack", ".npz", ".npy",
    ".gguf", ".ggml", ".ptl", ".pdparams", ".pdmodel", ".pdopt", ".mar", ".mnn",
}
TOP_LEVEL = {
    ".gitignore", "LICENSE", "README.md", "THIRD_PARTY_NOTICES.md", "pyproject.toml",
    "MANIFEST.in", "PUBLICATION_SAFETY.md", "PUBLICATION_READINESS.md", MANIFEST,
}
SAMPLE_REPORTS = {
    "Reports/Sample case report 1.pdf": "55887dac9412398aa656033558a379250f240f16681b3148ad11232d3593769a",
    "Reports/Sample case report 2.pdf": "d1fb1af9839db1ae8eb3776335d52f03b1d883c7caeb2964b4938ff96326c954",
    "Reports/sample case report 3.pdf": "f83453d7553e8e1e5f374b8edddb41842c7c885ef484d94b8bc2a49335d39da6",
    "Reports/Sample case report 4.pdf": "f070739717f1787a232a782860ff5be633b38b3bff020648dd1a2c9532440f04",
    "Reports/Sample case report 5.pdf": "554ecc0a6075a65863a2d36330c42d9fcac829749b802d6289b7943df0fc469c",
}



def report_assessment(name):
    """Record owner-confirmed privacy separately from unresolved report reviews."""
    if name not in SAMPLE_REPORTS:
        return None
    revision_pending = name in {
        "Reports/Sample case report 2.pdf", "Reports/Sample case report 4.pdf",
        "Reports/Sample case report 5.pdf",
    }
    remaining = ["Review the standalone research-only/non-clinically-validated disclaimer."]
    if revision_pending:
        remaining.append("Reconcile printed measurements with the saved research-report revision.")
    return {
        "privacy_review": {
            "status": "COMPLETE", "review_date": "2026-11-11",
            "basis": "Owner personally reviewed all five PDFs and confirmed no patient names or personally identifying information; metadata inspection found no identifying metadata concerns.",
        },
        "dataset_provenance": "Owner-confirmed DenPAR radiographs",
        "dataset_attribution": "Official citation, source, CC BY 4.0 link and overlay attribution recorded in README.md and THIRD_PARTY_NOTICES.md",
        "saved_revision_review": "RECONCILIATION_PENDING" if revision_pending else "MATCHED_CHECKED_REVISION",
        "standalone_research_disclaimer_review": "PENDING",
        "remaining_review_reasons": remaining,
    }

MEDIA = {
    "assets/architecture.png",
    "assets/screenshots/01-dashboard.png", "assets/screenshots/02-new-case.png",
    "assets/screenshots/03-image-preparation.png",
    "assets/screenshots/04-landmark-review.png", "assets/screenshots/05-bone-level-results.png",
    "frontend/public/LOGO.png", "frontend/public/LOGO_sidebar.png",
    "frontend/src/assets/demo/demo_xray.jpg",
    *{f"frontend/src/assets/demo/T{i}_overlay.png" for i in (1, 2, 3)},
    *{f"frontend/src/assets/demo/case_{case}/{name}" for case in (18, 51, 150)
      for name in (f"{case}.jpg", "T1_overlay.png", "T2_overlay.png", "T3_overlay.png")},
}
IGNORED_DIRS = {".git", ".cache", ".venv", "venv", "node_modules", "dist", "build", "__pycache__"}
SECRET_PATTERNS = {
    "private-key": re.compile(rb"-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----"),
    "access-key": re.compile(rb"(?:AKIA|ASIA)[A-Z0-9]{16}"),
    "google-api-key": re.compile(rb"AIza[A-Za-z0-9_-]{35}"),
    "github-token": re.compile(rb"(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})"),
    "api-secret": re.compile(rb"sk-(?:proj-|ant-)[A-Za-z0-9_-]{20,}"),
    "legacy-api-secret": re.compile(rb"sk-[A-Za-z0-9]{32,}"),
    "jwt": re.compile(rb"eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}"),
    "service-token": re.compile(rb"(?:xox[baprs]-[A-Za-z0-9-]{15,}|glpat-[A-Za-z0-9_-]{20,}|(?:sk|rk)_live_[A-Za-z0-9]{16,})"),
    "password-url": re.compile(rb"[a-z][a-z0-9+.-]{0,30}://[^\s/:]{1,100}:[^\s/@]{1,100}@", re.I),
    "literal-credential": re.compile(
        rb"(?<![A-Za-z0-9])(?:password|passwd|pwd|api[_-]?key|client[_-]?secret|secret[_-]?key|aws[_-]?secret[_-]?access[_-]?key|(?:access[_-]?|refresh[_-]?|auth[_-]?)?token)(?![A-Za-z0-9_])"
        rb"[\s\"']{0,6}[:=]\s*[\"']([^\"'\r\n]{4,})[\"']", re.I),
}


def secret_findings(data):
    """Return categories only, never matched credential values."""
    found = []
    for category, pattern in SECRET_PATTERNS.items():
        for match in pattern.finditer(data):
            if category == "literal-credential":
                value = match.group(1).lower()
                if any(marker in value for marker in (b"placeholder", b"example", b"changeme", b"your_", b"${", b"<")):
                    continue
            found.append(category)
    return sorted(set(found))


def selected(path):
    rel = path.relative_to(ROOT)
    name = rel.as_posix()
    if any(p in IGNORED_DIRS or p.endswith(".egg-info") for p in rel.parts):
        return False
    if name in TOP_LEVEL or name in MEDIA or name in SAMPLE_REPORTS:
        return True
    if rel.parts[0] in {"backend", "src", "tests", "tools"}:
        return path.suffix == ".py" or name == "backend/requirements.txt"
    if rel.parts[0] == "frontend":
        if len(rel.parts) == 2:
            return path.suffix in {".json", ".ts", ".js", ".html"}
        return len(rel.parts) > 2 and rel.parts[1] == "src" and path.suffix in {".ts", ".tsx", ".css", ".json"}
    return False


def validate_content(name, data, archive=False):
    path = Path(name)
    if path.suffix.lower() in CHECKPOINT_EXTENSIONS or ".data-" in path.name.lower():
        raise ValueError(f"Checkpoint format prohibited: {name}")
    if any(part in {"models", "LocalAPICases", "research_images"} for part in path.parts):
        raise ValueError(f"Private model/runtime directory prohibited: {name}")
    if path.name.startswith(".env") and path.name != ".env.example":
        raise ValueError(f"Environment file prohibited: {name}")
    if archive and path.suffix.lower() in {".exe", ".dll", ".pyc", ".png", ".jpg", ".jpeg", ".pdf", ".zip"}:
        raise ValueError(f"Unnecessary package binary prohibited: {name}")
    if path.suffix.lower() == ".pdf":
        if name not in SAMPLE_REPORTS:
            raise ValueError(f"PDF is outside the exact prospective-report allowlist: {name}")
        if not data.startswith(b"%PDF-") or hashlib.sha256(data).hexdigest() != SAMPLE_REPORTS[name]:
            raise ValueError(f"Report changed since inspection; review again: {name}")
        # Hash-pinned originals: privacy is complete; separate publication reviews remain.
        return
    if name not in MEDIA:
        data.decode("utf-8-sig")
        if re.search(rb"(?i)(?<![A-Za-z])[A-Z]:[\\/](?!/)|/(?:Users|home)/[^/\s]+|/content/(?:drive)|drive[.]google[.]com", data):
            raise ValueError(f"Personal/private path candidate in {name}")
        findings = secret_findings(data)
        if findings:
            raise ValueError(f"Sensitive-content candidate in {name}: {', '.join(findings)}")


def check_archive(path):
    if path.suffix == ".whl":
        with zipfile.ZipFile(path) as archive:
            members = [(n, archive.read(n)) for n in archive.namelist() if not n.endswith("/")]
    else:
        with tarfile.open(path) as archive:
            members = [(m.name, archive.extractfile(m).read()) for m in archive.getmembers() if m.isfile()]
    for name, data in members:
        validate_content(name, data, archive=True)
    return {"path": str(path), "files_checked": len(members), "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}


def publication_status(name):
    if name in SAMPLE_REPORTS:
        return ("PENDING_REVISION_AND_RESEARCH_DISCLAIMER_REVIEW"
                if report_assessment(name)["saved_revision_review"] == "RECONCILIATION_PENDING"
                else "PENDING_RESEARCH_DISCLAIMER_REVIEW")
    if name == "README.md":
        return "BLOCKED_BY_LINKED_REPORTS"
    if name in MEDIA or name.startswith("frontend/src/data/demo/"):
        return "MANUAL_REVIEW_REQUIRED"
    return "SOURCE_CHECKS_PASSED"



def refresh_documentation_manifest():
    """Refresh the existing allowlist without source scans or installer access."""
    path = ROOT / MANIFEST
    manifest = json.loads(path.read_text(encoding="utf-8"))
    targeted = {
        "README.md", "LICENSE", "THIRD_PARTY_NOTICES.md", "PUBLICATION_SAFETY.md",
        "PUBLICATION_READINESS.md", "tools/prepare_publication.py",
    } | set(SAMPLE_REPORTS)
    entries = {entry["path"]: entry for entry in manifest["files"]}
    if not targeted.issubset(entries):
        raise ValueError("Targeted refresh requires all expected entries in the existing manifest.")
    for name in targeted:
        data = (ROOT / name).read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        if name in SAMPLE_REPORTS and digest != SAMPLE_REPORTS[name]:
            raise ValueError(f"Report hash changed; review required: {name}")
        entries[name]["bytes"] = len(data)
        entries[name]["sha256"] = digest
        if name in SAMPLE_REPORTS:
            entries[name]["publication_status"] = publication_status(name)
            entries[name]["report_assessment"] = report_assessment(name)
    # Preserve prior installer inventory without opening or rehashing the installer.
    for asset in manifest["prospective_release_assets"]:
        asset["installation_evidence"] = {
            "status": "OWNER_REPORTED_LOCAL_INSTALL_AND_RUN_SUCCESSFUL",
            "independent_clean_machine_testing": "PENDING",
            "basis": "Owner confirmation; no retest performed for this update",
        }
    manifest["refresh_scope"] = "Targeted documentation/tool/LICENSE hashes and five PDF hash pins only; existing candidate list and prior checks retained; no source scan or installer inspection."
    path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Targeted manifest refresh: {len(entries)} existing entries; five PDF hash pins unchanged; no installer access.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, action="append", default=[], help="Inspect every wheel/sdist member")
    parser.add_argument("--stage", type=Path, help="Copy candidate files into a new repository-local directory")
    parser.add_argument("--refresh-docs", action="store_true", help="Refresh existing manifest documentation hashes without source scans or installer access")
    args = parser.parse_args()
    if args.refresh_docs:
        if args.archive or args.stage:
            parser.error("--refresh-docs cannot be combined with archive inspection or staging")
        refresh_documentation_manifest()
        return
    results = [check_archive(p) for p in args.archive]
    if results:
        print(json.dumps({"package_checks": results}, indent=2))
        if not args.stage:
            return
    paths = sorted({p for p in ROOT.rglob("*") if p.is_file() and selected(p)})
    missing = (TOP_LEVEL - {MANIFEST}) | MEDIA | set(SAMPLE_REPORTS)
    missing -= {p.relative_to(ROOT).as_posix() for p in paths}
    if missing:
        raise ValueError("Required candidate files missing: " + ", ".join(sorted(missing)))
    entries = []
    for path in paths:
        name = path.relative_to(ROOT).as_posix()
        if name == MANIFEST:
            continue
        data = path.read_bytes()
        validate_content(name, data)
        entries.append({"path": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
                        "manual_review": publication_status(name) != "SOURCE_CHECKS_PASSED",
                        "publication_status": publication_status(name)})
        if name in SAMPLE_REPORTS:
            entries[-1]["report_assessment"] = report_assessment(name)
    entries.append({"path": MANIFEST, "bytes": None, "sha256": None, "manual_review": False,
                    "publication_status": "SOURCE_CHECKS_PASSED"})
    entries.sort(key=lambda item: item["path"])
    installer = ROOT / "Installer/PeriodontalIQ-Setup-1.0.0-x64.exe"
    release_assets = []
    if installer.is_file():
        with installer.open("rb") as handle:
            digest = hashlib.file_digest(handle, "sha256").hexdigest()
        release_assets.append({
            "path": installer.relative_to(ROOT).as_posix(),
            "bytes": installer.stat().st_size, "sha256": digest,
            "channel": "GitHub Releases only; never a source commit or pip payload",
            "contains_model_weights": True,
            "publication_status": "NOT CLEARED FOR PUBLIC DISTRIBUTION",
            "requires": ["Model/dataset redistribution and notices review",
                         "Installer security, content and independent-machine review"],
        })
    manifest = {
        "status": "candidate_blocked_pending_manual_review",
        "purpose": "Exact upload allowlist after the recorded publication blockers are resolved; never upload the whole working folder.",
        "license": {"identifier": "MIT", "copyright": "2026 Akshara Senthil",
                    "scope": "Original PeriodontalIQ source code only"},
        "blockers": ["Review standalone research disclaimers for all five PDFs; privacy review is complete.",
                     "Reconcile saved research-report revisions for reports 2, 4 and 5; this is separate from privacy clearance.",
                     "Approve other research/presentation asset redistribution and privacy.",
                     "Review the three existing hook dependency warnings without changing behavior.",
                     "Verify the actual remote's tracked files and history."],
        "ready_source_files": [e["path"] for e in entries
                               if e["publication_status"] == "SOURCE_CHECKS_PASSED"],
        "requires_further_approval": [e["path"] for e in entries if e["manual_review"]],
        "prospective_release_assets": release_assets,
        "excluded": ["All standalone trained checkpoint formats and backend/models/",
                     "Installer binaries from source/pip; any separate Release remains subject to review",
                     "Unrelated PDFs; the five exact report originals remain listed but held for review",
                     "Archives, environments, caches, build outputs, package metadata, runtime records, credentials",
                     "Historical duplicate README folder and PACKAGING_REPORT.md"],
        "manifest_integrity": "Only the manifest's own entry omits its size/hash to avoid recursive hashing.",
        "files": entries,
    }
    (ROOT / MANIFEST).write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    if args.stage:
        if any(e.get("report_assessment", {}).get("remaining_review_reasons") for e in entries):
            raise ValueError(
                "Upload staging is blocked by unresolved report disclaimer/revision reviews, not privacy. "
                "All five remain in the manifest for review; none were silently omitted."
            )
        stage = args.stage.resolve()
        if not stage.is_relative_to(ROOT / ".cache") or stage.exists():
            raise ValueError("Staging requires a new directory beneath this repository's .cache; existing files are never replaced.")
        stage.mkdir(parents=True)
        for entry in entries:
            source = ROOT / entry["path"]
            target = stage / entry["path"]
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
            if entry["sha256"]:
                assert hashlib.sha256(target.read_bytes()).hexdigest() == entry["sha256"]
    print(f"Candidate: {len(entries)} exact files, including five PDF reports HELD for review. "
          "Text checks found no credential candidates; rasterized reports are not automatically cleared.")


if __name__ == "__main__":
    main()
