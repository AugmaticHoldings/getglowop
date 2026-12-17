"""Tests for the fleet cost-structure model."""
from __future__ import annotations

import unittest

import cost_model


def _dev(call: str, cls: str = "laptop", **extra):
    row = {"id": f"d-{call}-{cls}", "device_class": cls, "call_label": call, "device_name": "PC"}
    row.update(extra)
    return row


class CostModelTests(unittest.TestCase):
    def test_calls_roll_up_planned_avoided_and_baseline(self):
        rows = [
            _dev("keep"),
            _dev("repair", device_class="laptop", rationale="Battery health 62%"),
            _dev("redeploy", rationale="Storage looks like the failure"),
            _dev("refresh", cls="desktop"),
            _dev("recycle"),
            _dev("ghost"),
        ]
        out = cost_model.compute(rows)
        self.assertEqual(out["deviceCount"], 6)
        self.assertEqual(out["currency"], "USD")
        # keep 0 + repair battery 120 + redeploy storage 160 + refresh desktop 950 + recycle 0 + ghost 0
        self.assertEqual(out["plannedSpend"], 1230.0)
        self.assertEqual(out["repairSpend"], 280.0)
        self.assertEqual(out["refreshSpend"], 950.0)
        # avoided: keep laptop 1200 + repair (1200-120=1080) + redeploy (1200-160=1040)
        self.assertEqual(out["avoidedSpend"], 3320.0)
        # replace-all baseline: 5 laptops * 1200 + 1 desktop * 950
        self.assertEqual(out["replaceAllBaseline"], 6950.0)
        self.assertEqual(out["savingsVsReplaceAll"], 5720.0)
        self.assertEqual(out["costPerDevice"], 205.0)
        calls = {r["call"]: r for r in out["byCall"]}
        self.assertEqual(calls["repair"]["count"], 1)
        self.assertEqual(calls["refresh"]["planned"], 950.0)
        classes = {r["deviceClass"]: r for r in out["byClass"]}
        self.assertEqual(classes["desktop"]["count"], 1)
        self.assertEqual(classes["laptop"]["replacementUnit"], 1200.0)
        self.assertEqual(len(out["topRefresh"]), 1)
        self.assertEqual(out["topRefresh"][0]["replacementCost"], 950.0)

    def test_assumption_overrides_apply(self):
        out = cost_model.compute(
            [_dev("refresh"), _dev("repair", rationale="Battery")],
            assumptions={
                "replacement": {"laptop": 2000},
                "repairParts": {"battery": 150},
            },
        )
        self.assertEqual(out["refreshSpend"], 2000.0)
        self.assertEqual(out["repairSpend"], 150.0)
        self.assertEqual(out["avoidedSpend"], 1850.0)
        self.assertEqual(out["assumptions"]["replacement"]["desktop"], 950.0)

    def test_device_class_inferred_from_model(self):
        out = cost_model.compute(
            [
                {
                    "id": "d1",
                    "call_label": "refresh",
                    "model": "OptiPlex 7070",
                    "manufacturer": "Dell",
                }
            ]
        )
        self.assertEqual(out["byClass"][0]["deviceClass"], "desktop")
        self.assertEqual(out["plannedSpend"], 950.0)

    def test_empty_fleet_is_safe(self):
        out = cost_model.compute([])
        self.assertEqual(out["deviceCount"], 0)
        self.assertEqual(out["plannedSpend"], 0.0)
        self.assertEqual(out["costPerDevice"], 0.0)
        self.assertEqual(len(out["byCall"]), 6)

    def test_aggregate_combines_businesses(self):
        one = cost_model.compute([_dev("keep"), _dev("refresh")])
        two = cost_model.compute([_dev("repair", rationale="Battery")])
        out = cost_model.aggregate(
            [
                {"businessId": "b1", "businessName": "Alpha", "cost": one},
                {"businessId": "b2", "businessName": "Beta", "cost": two},
            ]
        )
        self.assertEqual(out["businessCount"], 2)
        self.assertEqual(out["deviceCount"], 3)
        self.assertEqual(out["plannedSpend"], 1320.0)
        self.assertEqual(out["avoidedSpend"], 2280.0)
        self.assertEqual(out["businesses"][0]["businessName"], "Alpha")
        self.assertEqual(out["repairSpend"], 120.0)


if __name__ == "__main__":
    unittest.main()
