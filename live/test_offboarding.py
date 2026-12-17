"""Tests for onboarding visibility and offboarding."""
from __future__ import annotations

import io
import sqlite3
import unittest
import zipfile
from pathlib import Path
from unittest import mock

import db
import deploy_kits
import intune_graph
import offboarding
from enrollment import list_enrollment_keys, mint_enrollment_key


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.executescript(db.SCHEMA)
    return conn


class OnboardingViewTests(unittest.TestCase):
    def setUp(self):
        self.conn = _conn()
        db.ensure_tenant(self.conn, "biz_1", "Acme")
        db.upsert_device(
            self.conn,
            "biz_1",
            {
                "id": "d-intune",
                "deviceName": "INTUNE-PC",
                "manufacturer": "Dell",
                "model": "Latitude",
                "serialNumber": "S1",
                "operatingSystem": "Windows",
                "userPrincipalName": "amy@acme.test",
            },
            source="intune",
        )
        db.upsert_device(
            self.conn,
            "biz_1",
            {
                "id": "d-agent",
                "deviceName": "WIN-PC",
                "serialNumber": "S2",
                "operatingSystem": "win32",
                "userPrincipalName": "bob@acme.test",
            },
            source="agent-join",
        )
        db.upsert_device(
            self.conn,
            "biz_1",
            {
                "id": "d-mac",
                "deviceName": "MAC-1",
                "serialNumber": "S3",
                "operatingSystem": "macOS",
                "osVersion": "15.0",
            },
            source="agent",
        )
        db.upsert_device(
            self.conn,
            "biz_1",
            {
                "id": "d-linux",
                "deviceName": "LNX-1",
                "serialNumber": "S4",
                "operatingSystem": "Ubuntu",
                "osVersion": "24.04",
            },
            source="agent-refresh",
        )

    def test_channels_and_fields_are_reported(self):
        view = offboarding.onboarding_view(self.conn, "biz_1")
        self.assertEqual(view["total"], 4)
        by_id = {d["id"]: d for d in view["devices"]}
        self.assertEqual(by_id["d-intune"]["channel"], "intune-sync")
        self.assertEqual(by_id["d-agent"]["channel"], "windows-agent")
        self.assertEqual(by_id["d-mac"]["channel"], "macos-agent")
        self.assertEqual(by_id["d-linux"]["channel"], "linux-agent")
        self.assertEqual(by_id["d-intune"]["user"], "amy@acme.test")
        self.assertEqual(by_id["d-intune"]["serial"], "S1")
        self.assertEqual(by_id["d-intune"]["channelLabel"], "Intune sync")
        self.assertEqual(sum(c["count"] for c in view["channels"]), 4)

    def test_key_label_identifies_package_channel(self):
        channel, _ = offboarding.channel_for_device(
            {"source": "agent-join", "operating_system": "win32"},
            "RMM package · ops@example.com",
        )
        self.assertEqual(channel, "rmm")
        channel, _ = offboarding.channel_for_device(
            {"source": "agent-join", "operating_system": "Windows"},
            "Intune package · ops@example.com",
        )
        self.assertEqual(channel, "intune-package")
        channel, _ = offboarding.channel_for_device(
            {"source": "agent-join", "operating_system": "Windows"},
            "Device package · ops@example.com",
        )
        self.assertEqual(channel, "windows-msi")
        channel, _ = offboarding.channel_for_device(
            {"source": "api", "operating_system": ""},
            "",
        )
        self.assertEqual(channel, "manual")

    def test_offboard_removes_devices(self):
        result = offboarding.offboard_devices(self.conn, "biz_1", ["d-intune", "missing", ""])
        self.assertEqual(result["removed"], 1)
        self.assertEqual(result["removedIds"], ["d-intune"])
        self.assertEqual(result["missingIds"], ["missing"])
        ids = [d["id"] for d in db.list_devices(self.conn, "biz_1")]
        self.assertNotIn("d-intune", ids)
        self.assertEqual(len(ids), 3)

    def test_offboard_does_not_touch_other_business(self):
        db.ensure_tenant(self.conn, "biz_2", "Other")
        db.upsert_device(self.conn, "biz_2", {"id": "d-other", "deviceName": "OTHER"}, source="intune")
        result = offboarding.offboard_devices(self.conn, "biz_2", ["d-intune"])
        self.assertEqual(result["removed"], 0)
        self.assertEqual(result["missingIds"], ["d-intune"])
        self.assertIn("d-intune", [d["id"] for d in db.list_devices(self.conn, "biz_1")])

    def test_offboard_revokes_keys_used_by_devices(self):
        minted = mint_enrollment_key(
            self.conn, partner_id="p1", business_id="biz_1", label="RMM package", ttl_hours=24
        )
        tokens = [{"device_id": "d-agent", "enrollment_id": minted["id"]}]
        with mock.patch.object(offboarding, "_tokens_for_devices", return_value=tokens):
            result = offboarding.offboard_devices(self.conn, "biz_1", ["d-agent"], revoke_keys=True)
        self.assertEqual(result["removed"], 1)
        self.assertEqual([k["id"] for k in result["revokedKeys"]], [minted["id"]])
        keys = [k for k in list_enrollment_keys(self.conn, "p1") if k["id"] == minted["id"]]
        self.assertEqual(keys[0]["status"], "revoked")


class OffboardKitTests(unittest.TestCase):
    def test_ps1_escapes_business_name_and_removes_agent(self):
        raw = deploy_kits.offboard_ps1("O'Brien's <PC>")
        text = raw.decode("utf-8")
        self.assertIn("O''Brien''s PC", text)
        self.assertNotIn("<PC>", text)
        for needle in (
            "GlowOpsHeartbeat",
            "GlowOpsInventory",
            "apply-update.cmd",
            "GlowOpsAgent.new.exe",
            "msiexec.exe",
            "ProgramData\\GlowOps",
            "LOCALAPPDATA",
        ):
            self.assertIn(needle, text)

    def test_kit_contains_all_platform_scripts(self):
        data = deploy_kits.offboard_kit("Acme Corp")
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            names = zf.namelist()
            self.assertTrue(any(n.endswith("/Uninstall.ps1") for n in names))
            self.assertTrue(any(n.endswith("/Offboard-macOS.sh") for n in names))
            self.assertTrue(any(n.endswith("/Offboard-Linux.sh") for n in names))
            self.assertTrue(any(n.endswith("/README.txt") for n in names))
            ps1 = zf.read(next(n for n in names if n.endswith("Uninstall.ps1"))).decode("utf-8")
            mac = zf.read(next(n for n in names if n.endswith("Offboard-macOS.sh"))).decode("utf-8")
            linux = zf.read(next(n for n in names if n.endswith("Offboard-Linux.sh"))).decode("utf-8")
            readme = zf.read(next(n for n in names if n.endswith("README.txt"))).decode("utf-8")
        self.assertIn("Acme Corp", ps1)
        self.assertIn("launchctl bootout", mac)
        self.assertIn("com.glowops.agent", mac)
        self.assertIn("systemctl disable --now glowops-agent.timer", linux)
        self.assertIn("/usr/local/lib/glowops", linux)
        self.assertIn("Uninstall.ps1", readme)
        self.assertIn("Uninstall", readme)

    def test_agent_shell_scripts_support_uninstall_mode(self):
        agent_dir = Path(__file__).resolve().parent / "agent"
        mac = (agent_dir / "GlowOps-Mac.sh").read_text(encoding="utf-8")
        linux = (agent_dir / "GlowOps-Linux.sh").read_text(encoding="utf-8")
        self.assertIn("install|once|uninstall", mac)
        self.assertIn("launchctl bootout", mac)
        self.assertIn("install|once|uninstall", linux)
        self.assertIn("systemctl disable --now glowops-agent.timer", linux)

    def test_repo_uninstall_ps1_removes_msi_registration(self):
        text = (Path(__file__).resolve().parent / "agent" / "Uninstall.ps1").read_text(encoding="utf-8")
        self.assertIn("msiexec.exe", text)
        self.assertIn("DisplayName -match '^GLOW Ops Agent'", text)


class IntuneUninstallTests(unittest.TestCase):
    def test_uninstall_assigns_uninstall_intent_to_all_devices(self):
        calls = []

        def fake_request(method, url, *, token=None, body=None, **kwargs):
            calls.append((method, url, body))
            return {}

        with mock.patch.object(intune_graph, "_find_app", return_value="app-123"), mock.patch.object(
            intune_graph, "_request", side_effect=fake_request
        ):
            result = intune_graph.uninstall_win32(
                "dir-1", business_name="Acme", assign="all", token="tok"
            )
        self.assertEqual(result["appId"], "app-123")
        self.assertEqual(result["intent"], "uninstall")
        self.assertEqual(result["assigned"], "All devices")
        method, url, body = calls[-1]
        self.assertEqual(method, "POST")
        self.assertTrue(url.endswith("/mobileApps/app-123/assign"))
        assignment = body["mobileAppAssignments"][0]
        self.assertEqual(assignment["intent"], "uninstall")
        self.assertEqual(
            assignment["target"],
            {"@odata.type": "#microsoft.graph.allDevicesAssignmentTarget"},
        )

    def test_uninstall_group_requires_group_id(self):
        with self.assertRaises(intune_graph.IntuneError):
            intune_graph.uninstall_win32("dir-1", business_name="Acme", assign="group", token="tok")

    def test_uninstall_missing_app_is_an_error(self):
        with mock.patch.object(intune_graph, "_find_app", return_value=None):
            with self.assertRaises(intune_graph.IntuneError):
                intune_graph.uninstall_win32("dir-1", business_name="Acme", token="tok")


if __name__ == "__main__":
    unittest.main()
