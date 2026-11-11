
"""Local reviewer authentication for PeriodontalIQ.

Research prototype. Accounts and sessions remain local.
No clinical credential verification is performed.
"""

import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time


ITERATIONS = 600_000
SESSION_SECONDS = 3600


class AuthenticationError(Exception):
    pass


class ReviewerAuth:
    def __init__(self, database_path):
        self.database_path = str(database_path)

        with self._connect() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS reviewers (
                    reviewer_id TEXT PRIMARY KEY,
                    display_name TEXT NOT NULL,
                    role TEXT NOT NULL,
                    salt BLOB NOT NULL,
                    password_hash BLOB NOT NULL,
                    iterations INTEGER NOT NULL,
                    created_at INTEGER NOT NULL,
                    active INTEGER NOT NULL DEFAULT 1
                )
            """)

            conn.execute("""
                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash TEXT PRIMARY KEY,
                    reviewer_id TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    expires_at INTEGER NOT NULL,
                    revoked INTEGER NOT NULL DEFAULT 0,
                    FOREIGN KEY (reviewer_id)
                    REFERENCES reviewers(reviewer_id)
                )
            """)

    def _connect(self):
        conn = sqlite3.connect(
            self.database_path,
            timeout=10
        )
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    @staticmethod
    def _hash_password(password, salt, iterations):
        return hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt,
            iterations
        )

    @staticmethod
    def _hash_token(token):
        return hashlib.sha256(
            token.encode("utf-8")
        ).hexdigest()

    def create_reviewer(
        self,
        reviewer_id,
        display_name,
        role,
        password
    ):
        if not all(
            isinstance(v, str) and v.strip()
            for v in (
                reviewer_id,
                display_name,
                role,
                password
            )
        ):
            raise AuthenticationError(
                "All reviewer fields are required"
            )

        if len(password) < 12:
            raise AuthenticationError(
                "Password must contain at least 12 characters"
            )

        salt = os.urandom(16)
        digest = self._hash_password(
            password,
            salt,
            ITERATIONS
        )

        try:
            with self._connect() as conn:
                conn.execute(
                    """
                    INSERT INTO reviewers (
                        reviewer_id,
                        display_name,
                        role,
                        salt,
                        password_hash,
                        iterations,
                        created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        reviewer_id,
                        display_name,
                        role,
                        salt,
                        digest,
                        ITERATIONS,
                        int(time.time())
                    )
                )
        except sqlite3.IntegrityError:
            raise AuthenticationError(
                "Reviewer ID already exists"
            )

    def login(self, reviewer_id, password):
        if not isinstance(
            reviewer_id, str
        ) or not isinstance(password, str):
            raise AuthenticationError(
                "Invalid credentials"
            )

        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT
                    display_name,
                    role,
                    salt,
                    password_hash,
                    iterations,
                    active
                FROM reviewers
                WHERE reviewer_id = ?
                """,
                (reviewer_id,)
            ).fetchone()

            if row is None:
                raise AuthenticationError(
                    "Invalid credentials"
                )

            (
                display_name,
                role,
                salt,
                stored_hash,
                iterations,
                active
            ) = row

            supplied_hash = self._hash_password(
                password,
                salt,
                iterations
            )

            if (
                not active
                or not hmac.compare_digest(
                    supplied_hash,
                    stored_hash
                )
            ):
                raise AuthenticationError(
                    "Invalid credentials"
                )

            token = secrets.token_urlsafe(32)
            now = int(time.time())

            conn.execute(
                """
                INSERT INTO sessions (
                    token_hash,
                    reviewer_id,
                    created_at,
                    expires_at
                )
                VALUES (?, ?, ?, ?)
                """,
                (
                    self._hash_token(token),
                    reviewer_id,
                    now,
                    now + SESSION_SECONDS
                )
            )

        return {
            "token": token,
            "expires_at": now + SESSION_SECONDS,
            "reviewer_id": reviewer_id,
            "display_name": display_name,
            "role": role
        }

    def authenticate(self, token):
        if not isinstance(
            token, str
        ) or not token:
            raise AuthenticationError(
                "Missing session token"
            )

        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT
                    r.reviewer_id,
                    r.display_name,
                    r.role,
                    r.active,
                    s.expires_at,
                    s.revoked
                FROM sessions s
                JOIN reviewers r
                    ON r.reviewer_id = s.reviewer_id
                WHERE s.token_hash = ?
                """,
                (self._hash_token(token),)
            ).fetchone()

        if row is None:
            raise AuthenticationError(
                "Invalid session"
            )

        (
            reviewer_id,
            display_name,
            role,
            active,
            expires_at,
            revoked
        ) = row

        if (
            not active
            or revoked
            or int(time.time()) >= expires_at
        ):
            raise AuthenticationError(
                "Session expired or revoked"
            )

        return {
            "reviewer_id": reviewer_id,
            "display_name": display_name,
            "role": role,
            "identity_authenticated": True,
            "professional_credentials_verified": False
        }

    def logout(self, token):
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE sessions
                SET revoked = 1
                WHERE token_hash = ?
                """,
                (self._hash_token(token),)
            )
