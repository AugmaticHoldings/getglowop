import sqlite3
import unittest

import mail_settings


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    return conn


class MailSettingsTests(unittest.TestCase):
    def setUp(self):
        mail_settings._ensured = False
        self.conn = _conn()

    def test_save_and_mask_password(self):
        out = mail_settings.save_settings(
            self.conn,
            "partner_1",
            {
                "email": "Alerts@Acme.com",
                "fromName": "Acme Alerts",
                "smtpHost": "smtp.acme.com",
                "smtpPort": 587,
                "smtpUser": "alerts@acme.com",
                "smtpPassword": "secret",
                "enabled": True,
            },
        )
        self.assertEqual(out["email"], "alerts@acme.com")
        self.assertTrue(out["passwordSet"])
        self.assertNotIn("smtpPassword", out)
        cfg = mail_settings.sender_config(self.conn, "partner_1")
        self.assertEqual(cfg["email"], "alerts@acme.com")
        self.assertEqual(cfg["smtp"]["password"], "secret")

    def test_blank_password_keeps_saved(self):
        mail_settings.save_settings(
            self.conn,
            "partner_1",
            {"email": "a@acme.com", "smtpHost": "smtp.acme.com", "smtpPassword": "old"},
        )
        mail_settings.save_settings(
            self.conn,
            "partner_1",
            {"email": "a@acme.com", "smtpHost": "smtp.acme.com", "smtpPassword": ""},
        )
        cfg = mail_settings.sender_config(self.conn, "partner_1")
        self.assertEqual(cfg["smtp"]["password"], "old")

    def test_invalid_email_rejected(self):
        with self.assertRaises(ValueError):
            mail_settings.save_settings(self.conn, "partner_1", {"email": "not-an-email"})

    def test_disabled_returns_none(self):
        mail_settings.save_settings(
            self.conn,
            "partner_1",
            {"email": "a@acme.com", "smtpHost": "smtp.acme.com", "enabled": False},
        )
        self.assertIsNone(mail_settings.sender_config(self.conn, "partner_1"))


if __name__ == "__main__":
    unittest.main()
