"""QA retries must never attest evidence left behind by an earlier attempt."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from manhattan_contract import fresh_evidence_directory
from run_suite import run_one


class EvidenceOutputTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def test_fresh_or_empty_directory(self):
        out = self.root / "new"
        self.assertEqual(fresh_evidence_directory(out), out)
        self.assertEqual(fresh_evidence_directory(out), out)

    def test_previous_evidence_is_not_overwritten(self):
        out = self.root / "old"
        out.mkdir()
        result = out / "results.json"
        result.write_text('{"complete":true}')
        with self.assertRaisesRegex(ValueError, "fresh empty"):
            fresh_evidence_directory(out)
        self.assertEqual(result.read_text(), '{"complete":true}')
        result.unlink()
        (out / "charles-partial").mkdir()
        with self.assertRaisesRegex(ValueError, "fresh empty"):
            fresh_evidence_directory(out)

    def test_only_regular_wrapper_log_allowed(self):
        out = self.root / "logs"
        out.mkdir()
        log = out / "run.log"
        log.touch()
        self.assertEqual(fresh_evidence_directory(out, permitted=("run.log",)), out)
        with self.assertRaises(ValueError):
            fresh_evidence_directory(out)
        log.unlink()
        log.symlink_to(self.root / "outside-file")
        with self.assertRaises(ValueError):
            fresh_evidence_directory(out, permitted=("run.log",))
        link = self.root / "directory-link"
        link.symlink_to(out, target_is_directory=True)
        with self.assertRaises(ValueError):
            fresh_evidence_directory(link)

    def fixture(self):
        receipt = self.root / "build.json"
        revision, digest = "a" * 40, "b" * 64
        receipt.write_text(json.dumps(dict(revision=revision, sha256=digest)))
        report = dict(revision=revision, distSha256=digest, complete=True,
                      errors=[], checks={"actual route": True}, stages={"startup": {}},
                      mode="city", ranges=True, viewport=[640, 360])
        return receipt, report

    def test_stale_run_refused_before_child_starts(self):
        receipt, report = self.fixture()
        out = self.root / "run"
        out.mkdir()
        (out / "results.json").write_text(json.dumps(report))
        with patch("run_suite.subprocess.run") as run:
            with self.assertRaises(ValueError):
                run_one(self.root, receipt, out, "city", True, 1, 60, 640, 360)
            run.assert_not_called()

    def test_missing_malformed_mismatched_or_valid_result(self):
        receipt, report = self.fixture()
        results = (
            (None, "Missing QA evidence"),
            ("{broken", "Malformed or unreadable QA evidence"),
            (json.dumps({**report, "checks": {}}), "Malformed or unreadable QA evidence"),
            (json.dumps({**report, "checks": None}), "Malformed or unreadable QA evidence"),
            (json.dumps({**report, "revision": "c" * 40}), "Evidence does not match"),
            (json.dumps({**report, "distSha256": "d" * 64}), "Evidence does not match"),
            (json.dumps({**report, "mode": "estate"}), "Evidence does not match"),
            (json.dumps({**report, "viewport": [999, 999]}), "Evidence does not match"),
            (json.dumps(report), None),
        )
        for i, (payload, error) in enumerate(results):
            with self.subTest(error=error, index=i):
                out = self.root / f"run-{i}"
                def child(*args, **kwargs):
                    if payload is not None:
                        (out / "results.json").write_text(payload)
                    return subprocess.CompletedProcess(args[0], 0)
                with patch("run_suite.subprocess.run", side_effect=child):
                    actual = run_one(self.root, receipt, out, "city", True, 1, 60, 640, 360)
                if error:
                    self.assertIsNone(actual["result"])
                    self.assertIn(error, actual["issues"][0])
                else:
                    self.assertEqual(actual["result"], "results.json")
                    self.assertEqual(actual["issues"], [])


if __name__ == "__main__":
    unittest.main()
