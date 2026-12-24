import sqlite3
import unittest
from datetime import datetime, timedelta, timezone

from enrollment import (
    align_reporting,
    bulk_enrollment_action,
    delete_enrollment_key,
    list_enrollment_keys,
    mask_key_code,
    mint_enrollment_key,
    revoke_enrollment_key,
    verify_enrollment,
)


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    return conn


class EnrollmentExpiryTests(unittest.TestCase):
    def setUp(self):
        self.conn = _conn()
        self.minted = mint_enrollment_key(
            self.conn,
            partner_id="partner_test",
            business_id="biz_test",
            ttl_hours=24,
        )

    def test_expired_key_cannot_report(self):
        past = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
        self.conn.execute(
            "UPDATE enrollment_keys SET expires_at = ? WHERE id = ?",
            (past, self.minted["id"]),
        )
        self.conn.commit()
        found = verify_enrollment(
            self.conn,
            join_key=self.minted["joinKey"],
            join_password=self.minted["joinPassword"],
            allow_expired_refresh=True,
        )
        self.assertIsNone(found)

    def test_key_alone_joins_without_password(self):
        found = verify_enrollment(
            self.conn,
            join_key=self.minted["joinKey"],
            join_password="",
        )
        self.assertIsNotNone(found)
        self.assertEqual(found["businessId"], "biz_test")

    def test_wrong_password_still_rejected(self):
        found = verify_enrollment(
            self.conn,
            join_key=self.minted["joinKey"],
            join_password="not-the-password",
        )
        self.assertIsNone(found)

    def test_trial_cap_pins_the_key_to_the_trial_end(self):
        end = datetime.now(timezone.utc) + timedelta(days=10)
        align_reporting(self.conn, "partner_test", end, cap=True)
        found = verify_enrollment(
            self.conn,
            join_key=self.minted["joinKey"],
            join_password=self.minted["joinPassword"],
        )
        self.assertIsNotNone(found)
        self.assertAlmostEqual(
            datetime.fromisoformat(found["expiresAt"]).timestamp(),
            end.timestamp(),
            delta=2,
        )

    def test_closed_account_expires_the_key(self):
        align_reporting(self.conn, "partner_test", None, cap=False)
        found = verify_enrollment(
            self.conn,
            join_key=self.minted["joinKey"],
            join_password=self.minted["joinPassword"],
        )
        self.assertIsNone(found)

    def test_paid_account_extends_a_short_key(self):
        past = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
        self.conn.execute(
            "UPDATE enrollment_keys SET expires_at = ? WHERE id = ?",
            (past, self.minted["id"]),
        )
        self.conn.commit()
        until = datetime.now(timezone.utc) + timedelta(days=366)
        align_reporting(self.conn, "partner_test", until, cap=False)
        found = verify_enrollment(
            self.conn,
            join_key=self.minted["joinKey"],
            join_password=self.minted["joinPassword"],
        )
        self.assertIsNotNone(found)

    def test_active_key_cannot_be_deleted(self):
        self.assertFalse(delete_enrollment_key(self.conn, "partner_test", self.minted["id"]))
        row = self.conn.execute("SELECT id FROM enrollment_keys WHERE id = ?", (self.minted["id"],)).fetchone()
        self.assertIsNotNone(row)

    def test_revoked_key_can_be_deleted(self):
        self.assertTrue(revoke_enrollment_key(self.conn, "partner_test", self.minted["id"]))
        self.assertFalse(delete_enrollment_key(self.conn, "partner_other", self.minted["id"]))
        self.assertTrue(delete_enrollment_key(self.conn, "partner_test", self.minted["id"]))
        row = self.conn.execute("SELECT id FROM enrollment_keys WHERE id = ?", (self.minted["id"],)).fetchone()
        self.assertIsNone(row)

    def test_mask_key_code_hides_middle(self):
        full = "sk_lvq6qAExVefIQh3uZSC3lH5yoNxo0wPnjpZY"
        masked = mask_key_code(full)
        self.assertEqual(masked, "sk_lvq6…jpZY")
        self.assertNotIn("AExVefIQh3uZSC", masked)
        self.assertEqual(mask_key_code("GOW-EXGD-OUQF-4JAH"), "GOW-EXG…4JAH")

    def test_ledger_returns_masked_key_not_full(self):
        rows = list_enrollment_keys(self.conn, "partner_test")
        self.assertEqual(len(rows), 1)
        row = rows[0]
        full = self.minted["joinKey"]
        self.assertNotIn(full, str(row))
        self.assertTrue(row["key_masked"].endswith(full[-4:]))
        self.assertTrue(row["key_masked"].startswith(full[:7]))
        self.assertNotEqual(row["key_code"], full)

    def test_one_time_key_enrolls_once_then_exhausted(self):
        one = mint_enrollment_key(
            self.conn, partner_id="partner_test", business_id="biz_test", ttl_hours=168, max_uses=1
        )
        self.assertEqual(one["maxUses"], 1)
        first = verify_enrollment(self.conn, join_key=one["joinKey"])
        self.assertIsNotNone(first)
        second = verify_enrollment(self.conn, join_key=one["joinKey"])
        self.assertIsNone(second)
        rows = [r for r in list_enrollment_keys(self.conn, "partner_test") if r["id"] == one["id"]]
        self.assertEqual(rows[0]["status"], "exhausted")
        self.assertEqual(rows[0]["uses_remaining"], 0)

    def test_multi_device_limit(self):
        key = mint_enrollment_key(
            self.conn, partner_id="partner_test", business_id="biz_test", ttl_hours=24, max_uses=2
        )
        self.assertIsNotNone(verify_enrollment(self.conn, join_key=key["joinKey"]))
        self.assertIsNotNone(verify_enrollment(self.conn, join_key=key["joinKey"]))
        self.assertIsNone(verify_enrollment(self.conn, join_key=key["joinKey"]))

    def test_unlimited_key_has_no_max_uses(self):
        one = mint_enrollment_key(
            self.conn, partner_id="partner_test", business_id="biz_test", ttl_hours=24, max_uses=0
        )
        self.assertEqual(one["maxUses"], 0)
        rows = [r for r in list_enrollment_keys(self.conn, "partner_test") if r["id"] == one["id"]]
        self.assertIsNone(rows[0]["uses_remaining"])
        self.assertEqual(rows[0]["status"], "active")

    def test_bulk_revoke_and_delete_respect_owner(self):
        second = mint_enrollment_key(self.conn, partner_id="partner_test", business_id="biz_test", ttl_hours=24)
        third = mint_enrollment_key(self.conn, partner_id="partner_other", business_id="biz_other", ttl_hours=24)
        ids = [self.minted["id"], second["id"], third["id"]]
        # Revoke only this partner's two keys.
        self.assertEqual(bulk_enrollment_action(self.conn, "partner_test", ids, "revoke"), 2)
        rows = {r["id"]: r for r in list_enrollment_keys(self.conn, "partner_test")}
        self.assertTrue(all(r["status"] == "revoked" for r in rows.values()))
        other = list_enrollment_keys(self.conn, "partner_other")
        self.assertEqual(other[0]["status"], "active")
        # Delete removes owned selected rows only (even if active).
        fourth = mint_enrollment_key(self.conn, partner_id="partner_test", business_id="biz_test", ttl_hours=24)
        count = bulk_enrollment_action(self.conn, "partner_test", [self.minted["id"], fourth["id"], third["id"]], "delete")
        self.assertEqual(count, 2)
        remaining = {r["id"] for r in list_enrollment_keys(self.conn, "partner_test")}
        self.assertEqual(remaining, {second["id"]})
        self.assertEqual(len(list_enrollment_keys(self.conn, "partner_other")), 1)


class _NoSchemaSqlite:
    """SQLite stand-in for the Postgres wrapper: executescript is a no-op."""

    execute_native = None  # marks this as a Postgres-style conn (no local DDL)

    def __init__(self, conn: sqlite3.Connection) -> None:
        self._conn = conn

    def execute(self, sql: str, params=()):
        return self._conn.execute(sql, params)

    def executescript(self, _sql: str) -> None:
        return None

    def commit(self) -> None:
        return None


class EnrollmentLegacySchemaTests(unittest.TestCase):
    def test_mint_still_works_before_migration_19(self):
        raw = _conn()
        raw.execute(
            """
            CREATE TABLE enrollment_keys (
              id TEXT PRIMARY KEY, partner_id TEXT NOT NULL, business_id TEXT NOT NULL,
              label TEXT NOT NULL, key_code TEXT NOT NULL UNIQUE, secret_hash TEXT NOT NULL,
              secret_salt TEXT NOT NULL, key_prefix TEXT NOT NULL,
              scope TEXT NOT NULL DEFAULT 'device-join', created_at TEXT NOT NULL,
              expires_at TEXT NOT NULL, revoked_at TEXT, last_used_at TEXT,
              use_count INTEGER NOT NULL DEFAULT 0
            )
            """
        )
        conn = _NoSchemaSqlite(raw)
        minted = mint_enrollment_key(
            conn, partner_id="partner_test", business_id="biz_test", ttl_hours=24, max_uses=1
        )
        self.assertEqual(minted["maxUses"], 0)
        self.assertFalse(minted["oneTime"])
        rows = list_enrollment_keys(conn, "partner_test")
        self.assertEqual(len(rows), 1)
        self.assertIsNotNone(verify_enrollment(conn, join_key=minted["joinKey"]))


if __name__ == "__main__":
    unittest.main()
