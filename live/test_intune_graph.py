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


if __name__ == "__main__":
    unittest.main()
