import sqlite3
import unittest

from partners import (
    bind_business,
    create_partner,
    list_mcp_keys,
    mint_mcp_key,
    partner_from_mcp_key,
)
from mcp_protocol import handle_mcp_rpc


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    return conn


class McpScopeTests(unittest.TestCase):
    def setUp(self):
        self.conn = _conn()
        create_partner(
            self.conn,
            partner_id="partner_1",
            name="Partner One",
            email="one@example.com",
            password="secret-password",
        )
        bind_business(self.conn, "partner_1", "biz_a", "Account A")
        bind_business(self.conn, "partner_1", "biz_b", "Account B")
        bind_business(self.conn, "partner_1", "biz_c", "Account C")

    def test_mint_read_all_and_authenticate(self):
        minted = mint_mcp_key(self.conn, "partner_1", label="Claude", scopes="read", account_scope="all")
        self.assertEqual(minted["scopes"], "read")
        self.assertEqual(minted["accountScope"], "all")
        self.assertEqual(minted["businessIds"], [])
        self.assertTrue(minted["apiKey"].startswith("gow_mcp_"))
        found = partner_from_mcp_key(self.conn, minted["apiKey"])
        self.assertEqual(found["scopes"], "read")
        self.assertEqual(found["accountScope"], "all")

    def test_selected_accounts_filter_list_businesses(self):
        minted = mint_mcp_key(
            self.conn,
            "partner_1",
            label="Selected",
            scopes="full",
            account_scope="selected",
            business_ids=["biz_a", "biz_c"],
        )
        self.assertEqual(minted["businessIds"], ["biz_a", "biz_c"])
        partner = partner_from_mcp_key(self.conn, minted["apiKey"])
        rpc = handle_mcp_rpc(
            self.conn,
            partner,
            {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "glowops_list_businesses", "arguments": {}}},
        )
        payload = rpc["result"]["content"][0]["text"]
        self.assertIn("biz_a", payload)
        self.assertIn("biz_c", payload)
        self.assertNotIn("biz_b", payload)

    def test_selected_requires_owned_business(self):
        with self.assertRaises(ValueError):
            mint_mcp_key(
                self.conn,
                "partner_1",
                label="Nope",
                account_scope="selected",
                business_ids=["not_mine"],
            )

    def test_key_columns_listed(self):
        mint_mcp_key(
            self.conn,
            "partner_1",
            label="Only A",
            scopes="full",
            account_scope="selected",
            business_ids=["biz_a"],
        )
        rows = list_mcp_keys(self.conn, "partner_1")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["scopes"], "full")
        self.assertEqual(rows[0]["accountScope"], "selected")
        self.assertEqual(rows[0]["businessIds"], ["biz_a"])

    def test_read_only_key_denies_non_read_tools(self):
        minted = mint_mcp_key(self.conn, "partner_1", label="Read", scopes="read")
        partner = partner_from_mcp_key(self.conn, minted["apiKey"])
        rpc = handle_mcp_rpc(
            self.conn,
            partner,
            {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "glowops_write_device", "arguments": {}}},
        )
        self.assertTrue(rpc["result"]["isError"])
        self.assertIn("read-only", rpc["result"]["content"][0]["text"])


if __name__ == "__main__":
    unittest.main()
