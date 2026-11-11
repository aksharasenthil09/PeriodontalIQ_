"""Local pseudonymous patient registry for PeriodontalIQ."""

import sqlite3
from pathlib import Path
from datetime import datetime, timezone
from contextlib import contextmanager

DB_PATH = Path(__file__).resolve().parent / "patient_registry.sqlite3"


@contextmanager
def connect():
    db = sqlite3.connect(str(DB_PATH), timeout=30)
    try:
        db.execute("PRAGMA foreign_keys = ON")
        with db:
            yield db
    finally:
        db.close()


def initialize():
    with connect() as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS patients (
                sequence INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_id TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
            )
        """)
        db.execute("""
            CREATE TABLE IF NOT EXISTS patient_cases (
                case_id TEXT PRIMARY KEY,
                patient_id TEXT NOT NULL,
                radiograph_date TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(patient_id)
                    REFERENCES patients(patient_id)
            )
        """)


def patient_exists(patient_id):
    initialize()
    with connect() as db:
        return db.execute(
            "SELECT 1 FROM patients WHERE patient_id = ?",
            (patient_id,)
        ).fetchone() is not None


def register_case(case_id, radiograph_date, patient_id=None):
    """Atomically create or verify patient and link a successful case."""
    initialize()

    if not isinstance(case_id, str) or not case_id.startswith("api_"):
        raise ValueError("Invalid backend Case ID")

    if not isinstance(radiograph_date, str):
        raise ValueError("Invalid radiograph date")

    try:
        parsed = datetime.strptime(radiograph_date, "%Y-%m-%d").date()
    except ValueError as exc:
        raise ValueError("Invalid radiograph date") from exc

    if parsed.isoformat() != radiograph_date:
        raise ValueError("Invalid radiograph date")

    if parsed > datetime.now().date():
        raise ValueError("Radiograph date cannot be in the future")

    now = datetime.now(timezone.utc).isoformat()

    with connect() as db:
        db.execute("BEGIN IMMEDIATE")

        if patient_id is None:
            cursor = db.execute(
                "INSERT INTO patients(patient_id, created_at) VALUES (?, ?)",
                ("P-PENDING", now)
            )
            sequence = cursor.lastrowid
            patient_id = f"P-{sequence:06d}"

            db.execute(
                "UPDATE patients SET patient_id = ? WHERE sequence = ?",
                (patient_id, sequence)
            )
        else:
            if not isinstance(patient_id, str) or not patient_id:
                raise ValueError("Invalid Patient ID")

            exists = db.execute(
                "SELECT 1 FROM patients WHERE patient_id = ?",
                (patient_id,)
            ).fetchone()

            if not exists:
                raise ValueError("Patient ID not found")

        db.execute(
            """
            INSERT INTO patient_cases
            (case_id, patient_id, radiograph_date, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (case_id, patient_id, radiograph_date, now)
        )

    return {
        "caseId": case_id,
        "patientId": patient_id,
        "radiographDate": radiograph_date
    }



def get_case_patient(case_id):
    """Retrieve the patient association for an existing case."""
    initialize()
    with connect() as db:
        row = db.execute(
            """
            SELECT patient_id, radiograph_date
            FROM patient_cases
            WHERE case_id = ?
            """,
            (case_id,)
        ).fetchone()

    if row is None:
        return None

    return {
        "caseId": case_id,
        "patientId": row[0],
        "radiographDate": row[1]
    }
