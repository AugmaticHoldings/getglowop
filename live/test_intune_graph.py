import io
import unittest
import urllib.error
from unittest.mock import patch

import intune_graph


class IntuneGraphTests(unittest.TestCase):
    def test_list_groups_sorts_locally_without_orderby(self):
        calls = []

        def fake_request(method, url, **kwargs):
            calls.append((method, url))
            return {
                "value": [
                    {"id": "g2", "displayName": "Zebra", "mailEnabled": False},
                    {"id": "g1", "displayName": "alpha", "mailEnabled": True},
                ]
            }

        with patch.object(intune_graph, "_request", side_effect=fake_request):
            groups = intune_graph.list_groups("tenant", token="tok")
        self.assertEqual([g["name"] for g in groups], ["alpha", "Zebra"])
        self.assertEqual(groups[0]["kind"], "Microsoft 365")
        self.assertNotIn("orderby", calls[0][1])

    def test_list_groups_403_is_actionable(self):
        def deny(method, url, **kwargs):
            raise intune_graph.IntuneError("GET https://graph.microsoft.com/v1.0/groups failed (403): denied")

        with patch.object(intune_graph, "_request", side_effect=deny):
            with self.assertRaises(intune_graph.IntuneError) as ctx:
                intune_graph.list_groups("tenant", token="tok")
        self.assertIn("Refresh Microsoft permissions", str(ctx.exception))

    def test_request_wraps_network_error(self):
        err = urllib.error.URLError("dns failure")
        with patch("urllib.request.urlopen", side_effect=err):
            with self.assertRaises(intune_graph.IntuneError) as ctx:
                intune_graph._request("GET", "https://graph.microsoft.com/v1.0/groups", token="tok")
        self.assertIn("Could not reach", str(ctx.exception))

    def test_app_token_invalid_client_hints_refresh(self):
        body = io.BytesIO(b'{"error":"invalid_client","error_description":"AADSTS7000215"}')
        err = urllib.error.HTTPError(
            "https://login.microsoftonline.com/t/oauth2/v2.0/token", 401, "Unauthorized", {}, body
        )
        with patch("urllib.request.urlopen", side_effect=err):
            with self.assertRaises(intune_graph.IntuneError) as ctx:
                intune_graph.app_token("tenant", client_id="abc", client_secret="secret")
        self.assertIn("Refresh Microsoft permissions", str(ctx.exception))

    def test_app_logo_is_a_small_png_base64(self):
        import base64
        from pathlib import Path

        logo = intune_graph.app_logo_b64()
        self.assertTrue(logo, "GLOW app logo should exist for the consent screen")
        raw = base64.b64decode(logo)
        self.assertLessEqual(len(raw), 10 * 1024)
        self.assertTrue(raw.startswith(b"\x89PNG"))
        # The committed source file stays within Graph's 215x215 / 10 KB limits.
        path = Path(__file__).resolve().parent.parent / "glowops-app-logo.png"
        self.assertTrue(path.is_file())
        self.assertLessEqual(path.stat().st_size, 10 * 1024)

    def test_provision_tenant_app_sets_logo(self):
        calls = []

        def fake_request(method, url, token=None, body=None, **kwargs):
            base = url.split("?")[0]
            calls.append((method, base, body))
            if method == "GET" and base.endswith("/organization"):
                return {"value": [{"id": "tenant1"}]}
            if method == "GET" and "/applications?" in url:
                return {"value": []}
            if method == "GET" and "servicePrincipals" in url:
                return {"value": [{"id": "graph_sp"}]}
            if method == "POST" and base.endswith("/applications"):
                return {"appId": "app1", "id": "obj1"}
            if method == "POST" and "servicePrincipals" in url:
                return {"id": "sp1"}
            if method == "POST" and "addPassword" in url:
                return {"secretText": "x" * 24}
            return {}

        with patch.object(intune_graph, "_request", side_effect=fake_request):
            out = intune_graph.provision_tenant_app("tok", "Demo devices")
        self.assertEqual(out["clientId"], "app1")
        logo_patches = [c for c in calls if c[0] == "PATCH" and isinstance(c[2], dict) and "logo" in c[2]]
        self.assertTrue(logo_patches, "provision_tenant_app should PATCH the app logo")


if __name__ == "__main__":
    unittest.main()
