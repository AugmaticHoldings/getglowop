"""Tests for the executive overview and grounded Ask-AI layer."""
from __future__ import annotations

import json
import sqlite3
import unittest
from datetime import datetime, timedelta, timezone

import db
import executive
from mcp_protocol import handle_mcp_rpc
from partners import bind_business, create_partner, mint_mcp_key, partner_from_mcp_key


def _iso_days_ago(days: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.executescript(db.SCHEMA)
    conn.execute(
        """
        CREATE TABLE audit_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          partner_id TEXT,
          business_id TEXT,
          action TEXT NOT NULL,
          meta TEXT,
          created_at TEXT NOT NULL
        )
        """
    )
    return conn


class ExecutiveTests(unittest.TestCase):
    def setUp(self):
        self.conn = _conn()
        db.ensure_tenant(self.conn, "biz_a", "Acme Corp")
        db.ensure_tenant(self.conn, "biz_b", "Beta Health")
        db.ensure_tenant(self.conn, "biz_other", "Other Partner Co")

        # Acme: keep, repair, refresh, ghost, and an audit-risk keep.
        db.upsert_device(
            self.conn,
            "biz_a",
            {
                "id": "a-keep",
                "deviceName": "ACME-KEEP",
                "manufacturer": "Dell",
                "model": "Latitude 7440",
                "serialNumber": "AKEEP1",
                "enrolledDateTime": _iso_days_ago(365),
                "lastSyncDateTime": _iso_days_ago(0),
                "batteryHealthPercent": 92,
                "complianceState": "compliant",
            },
            source="agent",
        )
        db.upsert_device(
            self.conn,
            "biz_a",
            {
                "id": "a-repair",
                "deviceName": "ACME-REPAIR",
                "manufacturer": "Dell",
                "model": "Latitude 7430",
                "serialNumber": "AREPAIR1",
                "enrolledDateTime": _iso_days_ago(365 * 2),
                "lastSyncDateTime": _iso_days_ago(1),
                "batteryHealthPercent": 55,
                "complianceState": "compliant",
            },
            source="agent",
        )
        db.upsert_device(
            self.conn,
            "biz_a",
            {
                "id": "a-refresh",
                "deviceName": "ACME-OLD",
                "manufacturer": "Dell",
                "model": "Latitude 5420",
                "serialNumber": "AOLD1",
                "enrolledDateTime": _iso_days_ago(365 * 6),
                "lastSyncDateTime": _iso_days_ago(1),
                "batteryHealthPercent": 75,
                "complianceState": "compliant",
            },
            source="agent",
        )
        db.upsert_device(
            self.conn,
            "biz_a",
            {
                "id": "a-ghost",
                "deviceName": "ACME-GHOST",
                "manufacturer": "Lenovo",
                "model": "ThinkPad T14",
                "serialNumber": "AGHOST1",
                "enrolledDateTime": _iso_days_ago(365 * 2),
                "lastSyncDateTime": _iso_days_ago(120),
                "batteryHealthPercent": 85,
                "complianceState": "compliant",
            },
            source="agent",
        )
        db.upsert_device(
            self.conn,
            "biz_a",
            {
                "id": "a-quiet",
                "deviceName": "ACME-QUIET",
                "manufacturer": "HP",
                "model": "EliteBook 840",
                "serialNumber": "AQUIET1",
                "enrolledDateTime": _iso_days_ago(365),
                "lastSyncDateTime": _iso_days_ago(10),
                "batteryHealthPercent": 61,
                "complianceState": "noncompliant",
            },
            source="agent",
        )
        # Beta: one keep device only.
        db.upsert_device(
            self.conn,
            "biz_b",
            {
                "id": "b-keep",
                "deviceName": "BETA-KEEP",
                "manufacturer": "Apple",
                "model": "MacBook Pro",
                "serialNumber": "BKEEP1",
                "enrolledDateTime": _iso_days_ago(200),
                "lastSyncDateTime": _iso_days_ago(0),
                "batteryHealthPercent": 95,
                "complianceState": "compliant",
            },
            source="agent",
        )
        # Other partner's device must never leak into Acme's answers.
        db.upsert_device(
            self.conn,
            "biz_other",
            {
                "id": "o-refresh",
                "deviceName": "OTHER-SECRET",
                "manufacturer": "Dell",
                "model": "Latitude 7000",
                "serialNumber": "OSECRET1",
                "enrolledDateTime": _iso_days_ago(365 * 6),
                "lastSyncDateTime": _iso_days_ago(0),
                "batteryHealthPercent": 75,
            },
            source="agent",
        )
        create_partner(
            self.conn,
            partner_id="partner_a",
            name="Partner A",
            email="partner@example.com",
            password="pw",
        )
        bind_business(self.conn, "partner_a", "biz_a", "Acme Corp")
        bind_business(self.conn, "partner_a", "biz_b", "Beta Health")
        self.partner = {"id": "partner_a", "name": "Partner A", "email": "partner@example.com"}

    def test_overview_totals_and_scope(self):
        overview = executive.build_overview(self.conn, self.partner)
        self.assertEqual(overview["businessCount"], 2)
        self.assertEqual(overview["deviceCount"], 6)
        self.assertEqual(overview["scope"]["businessIds"], ["biz_a", "biz_b"])
        self.assertTrue(overview["readOnly"])
        self.assertEqual(overview["byCall"]["keep"], 2)
        self.assertEqual(overview["byCall"]["repair"], 2)
        self.assertEqual(overview["byCall"]["refresh"], 1)
        self.assertEqual(overview["byCall"]["ghost"], 1)
        self.assertEqual(overview["atRiskCount"], 4)
        self.assertEqual(overview["refresh"]["count"], 1)
        self.assertEqual(overview["refresh"]["items"][0]["deviceName"], "ACME-OLD")
        self.assertGreater(overview["refresh"]["items"][0]["replacementCost"], 0)
        self.assertGreater(overview["cost"]["plannedSpend"], 0)
        self.assertGreater(overview["cost"]["savingsVsReplaceAll"], 0)
        self.assertEqual(len(overview["kpis"]), 8)
        self.assertTrue(all(k.get("explainPrompt") for k in overview["kpis"]))
        self.assertIn("2 businesses", overview["headline"])
        brief = overview["brief"]
        self.assertEqual(brief["decisionCount"], len(brief["decisions"]))
        self.assertTrue(
            any(d.get("businessId") == "biz_a" and d.get("category") == "lifecycle" for d in brief["decisions"])
        )
        self.assertTrue(
            any(d.get("businessId") == "biz_a" and d.get("category") == "refresh" for d in brief["decisions"])
        )
        self.assertEqual(
            brief["decisionCounts"]["high"],
            sum(1 for d in brief["decisions"] if d.get("priority") == "high"),
        )
        self.assertIn("Acme Corp", json.dumps(overview["risk"]["topBusinesses"]))
        self.assertGreaterEqual(overview["coverage"]["complianceNoncompliant"], 1)
        # Other partner's devices are absent.
        blob = json.dumps(overview)
        self.assertNotIn("OTHER-SECRET", blob)
        self.assertNotIn("biz_other", blob)

    def test_quick_prompt_answers_are_grounded(self):
        refresh = executive.answer_question(self.conn, self.partner, "What should I refresh this quarter?")
        self.assertEqual(refresh["intent"], "refresh")
        self.assertIn("ACME-OLD", refresh["answer"])
        self.assertTrue(refresh["readOnly"])
        self.assertTrue(refresh["audit"]["recorded"])
        self.assertTrue(any(h["label"] == "Refresh devices" for h in refresh["highlights"]))
        self.assertTrue(any(a["requiresConfirm"] for a in refresh["suggestedActions"]))

        exposure = executive.answer_question(self.conn, self.partner, "Where are we overexposed?")
        self.assertEqual(exposure["intent"], "exposure")
        self.assertIn("Acme Corp", exposure["answer"])

        savings = executive.answer_question(self.conn, self.partner, "What's our projected savings?")
        self.assertEqual(savings["intent"], "savings")
        self.assertIn("replace-all", savings["answer"])

        audit = executive.answer_question(self.conn, self.partner, "Which devices need attention before audit?")
        self.assertEqual(audit["intent"], "audit")
        self.assertIn("ACME-QUIET", "\n".join(audit["bullets"]))

        # Every question wrote an audit row.
        rows = self.conn.execute("SELECT action, meta FROM audit_events ORDER BY id").fetchall()
        self.assertEqual(len(rows), 4)
        self.assertTrue(all(r["action"] == "ai.ask" for r in rows))
        self.assertIn("question", json.loads(rows[0]["meta"]))

    def test_explain_kpi_and_search(self):
        explained = executive.answer_question(
            self.conn, self.partner, "Explain the average GLOW Score KPI.", kpi="avg_glow"
        )
        self.assertEqual(explained["intent"], "explain_kpi")
        self.assertIn("Average GLOW", explained["answer"])

        finding = executive.answer_question(self.conn, self.partner, "Find device ACME-OLD")
        self.assertEqual(finding["intent"], "search")
        self.assertIn("ACME-OLD", finding["answer"])
        self.assertNotIn("OTHER-SECRET", json.dumps(finding))

    def test_business_scope_and_denied_business(self):
        only_b = executive.build_overview(self.conn, self.partner, business_id="biz_b")
        self.assertEqual(only_b["businessCount"], 1)
        self.assertEqual(only_b["deviceCount"], 1)
        denied = executive.answer_question(self.conn, self.partner, "What should I refresh?", business_id="biz_other")
        self.assertIsNone(denied)

    def test_mcp_new_tools_and_scope(self):
        minted = mint_mcp_key(
            self.conn,
            "partner_a",
            label="Exec AI",
            scopes="read",
            account_scope="selected",
            business_ids=["biz_a"],
        )
        partner_key = partner_from_mcp_key(self.conn, minted["apiKey"])

        def call(name: str, args: dict | None = None):
            rpc = handle_mcp_rpc(
                self.conn,
                partner_key,
                {
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "tools/call",
                    "params": {"name": name, "arguments": args or {}},
                },
            )
            return rpc["result"]

        brief = call("glowops_executive_brief")
        self.assertFalse(brief["isError"])
        payload = json.loads(brief["content"][0]["text"])
        self.assertEqual(payload["scope"]["businessIds"], ["biz_a"])
        self.assertNotIn("BETA-KEEP", json.dumps(payload))

        denied_brief = call("glowops_executive_brief", {"businessId": "biz_b"})
        self.assertTrue(denied_brief["isError"])

        search = call("glowops_search_devices", {"query": "ACME"})
        self.assertFalse(search["isError"])
        found = json.loads(search["content"][0]["text"])
        self.assertEqual(found["count"], 5)
        self.assertNotIn("BETA-KEEP", json.dumps(found))

        denied_search = call("glowops_search_devices", {"query": "BETA", "businessId": "biz_b"})
        self.assertTrue(denied_search["isError"])

        trends = call("glowops_trends", {"days": 7})
        self.assertFalse(trends["isError"])
        trend_payload = json.loads(trends["content"][0]["text"])
        self.assertEqual(len(trend_payload["trend"]), 7)

        history = call("glowops_alert_history")
        self.assertFalse(history["isError"])

        ask = call("glowops_ask", {"question": "Where are we overexposed?"})
        self.assertFalse(ask["isError"])
        answer = json.loads(ask["content"][0]["text"])
        self.assertEqual(answer["intent"], "exposure")
        self.assertTrue(answer["audit"]["recorded"])

        denied_ask = call("glowops_ask", {"question": "Where are we overexposed?", "businessId": "biz_b"})
        self.assertTrue(denied_ask["isError"])

        rpc = handle_mcp_rpc(self.conn, partner_key, {"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
        names = {t["name"] for t in rpc["result"]["tools"]}
        self.assertTrue(
            {
                "glowops_executive_brief",
                "glowops_trends",
                "glowops_search_devices",
                "glowops_alert_history",
                "glowops_ask",
            }.issubset(names)
        )


if __name__ == "__main__":
    unittest.main()
