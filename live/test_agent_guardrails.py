"""Regression tests for agent CPU / update bottlenecks."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import agent_policy
import agent_release


class AgentUpdateOfferTests(unittest.TestCase):
    def setUp(self):
        agent_release.clear_offer_cache()

    def tearDown(self):
        agent_release.clear_offer_cache()

    def test_same_version_does_not_offer_update(self):
        answer = {"policy": {"autoUpdate": True}}
        offer = {
            "version": "0.4.1",
            "url": "https://getglowop.com/download/GlowOpsAgent.exe",
            "sha256": "a" * 64,
        }
        agent_release.attach_agent_update(answer, {"version": "0.4.1"}, offer=offer)
        self.assertNotIn("update", answer["policy"])

    def test_older_agent_gets_update_when_auto_update_on(self):
        answer = {"policy": {"autoUpdate": True}}
        offer = {
            "version": "0.4.1",
            "url": "https://getglowop.com/download/GlowOpsAgent.exe",
            "sha256": "b" * 64,
        }
        agent_release.attach_agent_update(answer, {"version": "0.3.0"}, offer=offer)
        self.assertEqual(answer["policy"]["update"], offer)

    def test_auto_update_off_never_offers(self):
        answer = {"policy": {"autoUpdate": False}}
        offer = {
            "version": "9.9.9",
            "url": "https://getglowop.com/download/GlowOpsAgent.exe",
            "sha256": "c" * 64,
        }
        agent_release.attach_agent_update(answer, {"version": "0.1.0"}, offer=offer)
        self.assertNotIn("update", answer["policy"])

    def test_newer_version_compare(self):
        self.assertTrue(agent_release.newer_version("0.4.1", "0.4.0"))
        self.assertTrue(agent_release.newer_version("0.4.0", "0.3.0"))
        self.assertFalse(agent_release.newer_version("0.4.1", "0.4.1"))
        self.assertFalse(agent_release.newer_version("0.3.0", "0.4.1"))

    def test_offer_reads_version_and_sha_sidecars(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "VERSION").write_text("0.4.1\n", encoding="utf-8")
            (root / "SHA256").write_text("d" * 64 + "\n", encoding="utf-8")
            offer = agent_release.agent_update_offer(root)
        self.assertEqual(offer["version"], "0.4.1")
        self.assertEqual(offer["sha256"], "d" * 64)
        self.assertTrue(offer["url"].endswith("/download/GlowOpsAgent.exe"))

    def test_offer_cache_invalidates_when_sidecars_change(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            # Point the module cache at this temp tree via monkeypatch of AGENT_DIR.
            old_dir = agent_release.AGENT_DIR
            agent_release.AGENT_DIR = root
            try:
                (root / "VERSION").write_text("0.4.1\n", encoding="utf-8")
                (root / "SHA256").write_text("e" * 64 + "\n", encoding="utf-8")
                first = agent_release.agent_update_offer()
                self.assertEqual(first["version"], "0.4.1")
                import time
                time.sleep(0.05)
                (root / "VERSION").write_text("0.4.2\n", encoding="utf-8")
                second = agent_release.agent_update_offer()
                self.assertEqual(second["version"], "0.4.2")
            finally:
                agent_release.AGENT_DIR = old_dir
                agent_release.clear_offer_cache()

    def test_uninstall_stops_staged_update_artifacts(self):
        text = (Path(__file__).resolve().parent / "agent" / "Uninstall.ps1").read_text(encoding="utf-8")
        self.assertIn("apply-update.cmd", text)
        self.assertIn("GlowOpsAgent.new.exe", text)


class AgentPackagingTests(unittest.TestCase):
    def test_published_version_matches_python_agent(self):
        root = Path(__file__).resolve().parent
        version = (root / "agent" / "VERSION").read_text(encoding="utf-8").strip()
        agent_py = (root / "agent" / "agent.py").read_text(encoding="utf-8")
        self.assertIn(f'VERSION = "{version}"', agent_py)

    def test_register_script_forces_single_instance_and_time_limits(self):
        text = (Path(__file__).resolve().parent / "agent" / "Register-GlowOpsTasks.ps1").read_text(encoding="utf-8")
        self.assertIn("MultipleInstances IgnoreNew", text)
        self.assertIn("-Hidden", text)
        self.assertIn("ExecutionTimeLimit (New-TimeSpan -Minutes 5)", text)
        self.assertIn("ExecutionTimeLimit (New-TimeSpan -Minutes 20)", text)
        self.assertIn("Run-Hidden.vbs", text)
        self.assertIn("Start-ScheduledTask", text)

    def test_scheduled_commands_accept_quiet_flag(self):
        import subprocess
        import sys

        agent = Path(__file__).resolve().parent / "agent" / "agent.py"
        for cmd in ("join", "heartbeat", "inventory"):
            res = subprocess.run(
                [sys.executable, str(agent), cmd, "--help"],
                capture_output=True,
                text=True,
                timeout=30,
            )
            self.assertEqual(res.returncode, 0, res.stderr)
            self.assertIn("--quiet", res.stdout)

    def test_install_primes_first_inventory_checkin(self):
        text = (Path(__file__).resolve().parent / "agent" / "agent.py").read_text(encoding="utf-8")
        self.assertIn("_prime_device", text)
        self.assertIn("/api/agent/inventory", text)
        self.assertIn("_prime_device(url, token", text)

    def test_uninstall_script_removes_both_tasks(self):
        text = (Path(__file__).resolve().parent / "agent" / "Uninstall.ps1").read_text(encoding="utf-8")
        self.assertIn("GlowOpsHeartbeat", text)
        self.assertIn("GlowOpsInventory", text)
        self.assertIn("ProgramData", text)

    def test_exe_reports_matching_file_version(self):
        exe = Path(__file__).resolve().parent / "agent" / "GlowOpsAgent.exe"
        version = (Path(__file__).resolve().parent / "agent" / "VERSION").read_text(encoding="utf-8").strip()
        self.assertTrue(exe.is_file(), "GlowOpsAgent.exe missing")
        # Product version is embedded as UTF-16 in the version resource.
        blob = exe.read_bytes()
        needle = version.encode("utf-16-le")
        self.assertIn(needle, blob, f"EXE should embed product version {version}")

    def test_published_sha_matches_local_release_exe(self):
        import hashlib

        agent = Path(__file__).resolve().parent / "agent"
        exe = agent / "GlowOpsAgent.exe"
        sha = (agent / "SHA256").read_text(encoding="utf-8").strip().lower()
        self.assertTrue(exe.is_file(), "GlowOpsAgent.exe missing")
        digest = hashlib.sha256(exe.read_bytes()).hexdigest()
        self.assertEqual(digest, sha, "live/agent/SHA256 must match GlowOpsAgent.exe")

    def test_deploy_scripts_use_cache_busted_newest_agent_url(self):
        root = Path(__file__).resolve().parent
        version = (root / "agent" / "VERSION").read_text(encoding="utf-8").strip()
        rmm = (root / "deploy_kits.py").read_text(encoding="utf-8")
        self.assertIn("/download/GlowOpsAgent.exe?v=__VERSION__", rmm)
        self.assertIn(".replace(\"__VERSION__\", _agent_version())", rmm)
        self.assertTrue(version, "live/agent/VERSION is empty")

    def test_agent_shows_terms_dialog_before_double_click_install(self):
        text = (Path(__file__).resolve().parent / "agent" / "agent.py").read_text(encoding="utf-8")
        self.assertIn("Terms of Service", text)
        self.assertIn("https://getglowop.com/terms", text)
        self.assertIn("https://getglowop.com/privacy", text)
        self.assertIn("_confirm_install", text)
        self.assertIn("_show_result", text)
        self.assertIn("interactive=True", text)

    def test_sidecar_includes_business_name_for_setup_dialog(self):
        import deploy_kits

        minted = {
            "dashboardUrl": "https://getglowop.com",
            "joinKey": "sk_test",
            "joinPassword": "pw",
            "businessId": "biz_1",
            "expiresAt": "2027-01-01T00:00:00+00:00",
        }
        pack = deploy_kits.device_exe_zip(minted, "Demo devices")
        import io
        import zipfile

        with zipfile.ZipFile(io.BytesIO(pack)) as zf:
            names = zf.namelist()
            side_name = next(n for n in names if n.endswith("glowops.join.json"))
            doc = zf.read(side_name).decode("utf-8")
        self.assertIn('"businessName": "Demo devices"', doc)

    def test_device_pack_uses_click_through_msi_when_published(self):
        import io
        import tempfile
        import zipfile
        from unittest.mock import patch

        import deploy_kits

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "GlowOpsAgent.msi").write_bytes(b"fake-msi-content")
            (root / "GlowOpsAgent.exe").write_bytes(b"fake-exe-content")
            minted = {
                "dashboardUrl": "https://getglowop.com",
                "joinKey": "sk_test",
                "joinPassword": "pw",
                "businessId": "biz_1",
                "expiresAt": "2027-01-01T00:00:00+00:00",
            }
            with patch.object(deploy_kits, "AGENT_DIR", root):
                pack = deploy_kits.device_exe_zip(minted, "Demo devices")
            with zipfile.ZipFile(io.BytesIO(pack)) as zf:
                names = zf.namelist()
                self.assertTrue(any(n.endswith("/GlowOpsAgent.msi") for n in names))
                self.assertTrue(any(n.endswith("/glowops.join.json") for n in names))
                self.assertFalse(any(n.endswith("/GlowOpsAgent.exe") for n in names))

    def test_rmm_script_cache_busts_agent_download_by_version(self):
        import deploy_kits

        version = (Path(__file__).resolve().parent / "agent" / "VERSION").read_text(encoding="utf-8").strip()
        minted = {
            "dashboardUrl": "https://getglowop.com",
            "joinKey": "sk_test",
            "joinPassword": "pw",
            "businessId": "biz_1",
            "expiresAt": "2027-01-01T00:00:00+00:00",
        }
        script = deploy_kits.rmm_script(minted, "Demo devices").decode("utf-8")
        self.assertIn(f"/download/GlowOpsAgent.exe?v={version}", script)
        self.assertNotIn("__VERSION__", script)

    def test_msi_wizard_declares_terms_and_sidecar_join(self):
        root = Path(__file__).resolve().parent.parent
        wxs = (root / "packaging" / "agent.wxs").read_text(encoding="utf-8")
        self.assertIn('UIRef Id="WixUI_Minimal"', wxs)
        self.assertIn("WixUILicenseRtf", wxs)
        self.assertIn("--sidecar", wxs)
        self.assertIn("terms.rtf", wxs)
        self.assertTrue((root / "packaging" / "terms.rtf").is_file())
        self.assertTrue((root / "packaging" / "wix-banner.bmp").is_file())
        self.assertTrue((root / "packaging" / "wix-dialog.bmp").is_file())
        agent_py = (Path(__file__).resolve().parent / "agent" / "agent.py").read_text(encoding="utf-8")
        self.assertIn('"--sidecar"', agent_py)


class AgentPolicyHeartbeatTests(unittest.TestCase):
    def test_heartbeat_policy_exposes_auto_update_flag(self):
        reply = agent_policy.heartbeat_reply(None, "biz", {}, [])
        self.assertIn("autoUpdate", reply["policy"])
        self.assertIs(reply["policy"]["autoUpdate"], False)
        self.assertEqual(reply["jobs"], [])


if __name__ == "__main__":
    unittest.main()
