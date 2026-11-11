
"""Local hash-chained audit events for PeriodontalIQ.

Research prototype. Detects changes to event content or
chain continuity within the available database.

Does not prevent full-database replacement or rollback.
"""

import hashlib
import json
import sqlite3
from datetime import datetime, timezone


GENESIS_HASH = "0" * 64


class AuditError(Exception):
    pass


def canonical_json(value):
    return json.dumps(
        value,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False
    )


def calculate_hash(previous_hash, event_json):
    return hashlib.sha256(
        (
            previous_hash + "\n" + event_json
        ).encode("utf-8")
    ).hexdigest()


class ReviewAudit:
    def __init__(self, database_path):
        self.database_path = str(database_path)

        with self._connect() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS audit_events (
                    event_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    event_json TEXT NOT NULL,
                    previous_hash TEXT NOT NULL,
                    event_hash TEXT NOT NULL
                )
            """)

    def _connect(self):
        conn = sqlite3.connect(
            self.database_path,
            timeout=10,
            isolation_level=None
        )
        conn.execute("PRAGMA busy_timeout = 10000")
        return conn

    def append(
        self,
        *,
        event_type,
        reviewer_id,
        case_id=None,
        draft_id=None,
        outcome,
        details=None
    ):
        if not (
            isinstance(event_type, str)
            and event_type.strip()
            and isinstance(reviewer_id, str)
            and reviewer_id.strip()
            and isinstance(outcome, str)
            and outcome.strip()
        ):
            raise AuditError(
                "Event type, reviewer and outcome required"
            )

        event = {
            "timestamp_utc": datetime.now(
                timezone.utc
            ).isoformat(),
            "event_type": event_type,
            "reviewer_id": reviewer_id,
            "case_id": case_id,
            "draft_id": draft_id,
            "outcome": outcome,
            "details": details or {}
        }

        event_json = canonical_json(event)

        conn = self._connect()

        try:
            # Serialize concurrent append operations.
            conn.execute("BEGIN IMMEDIATE")

            row = conn.execute(
                """
                SELECT event_id, event_hash
                FROM audit_events
                ORDER BY event_id DESC
                LIMIT 1
                """
            ).fetchone()

            previous_hash = (
                row[1] if row else GENESIS_HASH
            )

            event_hash = calculate_hash(
                previous_hash,
                event_json
            )

            cursor = conn.execute(
                """
                INSERT INTO audit_events (
                    event_json,
                    previous_hash,
                    event_hash
                )
                VALUES (?, ?, ?)
                """,
                (
                    event_json,
                    previous_hash,
                    event_hash
                )
            )

            event_id = cursor.lastrowid
            conn.execute("COMMIT")

            return {
                "event_id": event_id,
                "event_hash": event_hash
            }

        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise

        finally:
            conn.close()

    def verify_chain(self):
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT
                    event_id,
                    event_json,
                    previous_hash,
                    event_hash
                FROM audit_events
                ORDER BY event_id
                """
            ).fetchall()

        expected_previous = GENESIS_HASH
        expected_id = 1

        for (
            event_id,
            event_json,
            previous_hash,
            event_hash
        ) in rows:

            if event_id != expected_id:
                return {
                    "valid": False,
                    "reason": "EVENT_SEQUENCE_GAP",
                    "event_id": event_id
                }

            if previous_hash != expected_previous:
                return {
                    "valid": False,
                    "reason": "PREVIOUS_HASH_MISMATCH",
                    "event_id": event_id
                }

            try:
                parsed = json.loads(event_json)
                normalized = canonical_json(parsed)
            except (ValueError, TypeError):
                return {
                    "valid": False,
                    "reason": "INVALID_EVENT_JSON",
                    "event_id": event_id
                }

            if normalized != event_json:
                return {
                    "valid": False,
                    "reason": "NONCANONICAL_EVENT",
                    "event_id": event_id
                }

            expected_hash = calculate_hash(
                previous_hash,
                event_json
            )

            if expected_hash != event_hash:
                return {
                    "valid": False,
                    "reason": "EVENT_HASH_MISMATCH",
                    "event_id": event_id
                }

            expected_previous = event_hash
            expected_id += 1

        return {
            "valid": True,
            "events_verified": len(rows),
            "latest_hash": expected_previous
        }

    def list_events(self, limit=100):
        if not (
            isinstance(limit, int)
            and 1 <= limit <= 1000
        ):
            raise AuditError(
                "Invalid event limit"
            )

        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT
                    event_id,
                    event_json,
                    previous_hash,
                    event_hash
                FROM audit_events
                ORDER BY event_id DESC
                LIMIT ?
                """,
                (limit,)
            ).fetchall()

        return [
            {
                "event_id": row[0],
                "event": json.loads(row[1]),
                "previous_hash": row[2],
                "event_hash": row[3]
            }
            for row in rows
        ]
