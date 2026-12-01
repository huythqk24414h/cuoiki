import unittest
from datetime import datetime
from unittest.mock import patch
from scripts.capture_order_book import can_capture, main as capture_order_book
from scripts.reconcile_collectors import VN, active, reconcile


class CollectorRecoveryTests(unittest.TestCase):
    def test_capture_window_includes_preopen_and_excludes_close_and_weekends(self):
        for day, hour, minute, session, expected in (
            (30, 8, 57, "morning", True),
            (30, 11, 29, "morning", True),
            (30, 11, 30, "morning", False),
            (30, 12, 57, "afternoon", True),
            (30, 14, 44, "afternoon", True),
            (30, 14, 45, "afternoon", False),
            (29, 9, 0, "morning", False),
        ):
            with self.subTest(day=day, hour=hour, minute=minute, session=session):
                self.assertEqual(can_capture(datetime(2026, 11, day, hour, minute, tzinfo=VN), session), expected)

    def test_late_scheduled_capture_does_not_authenticate_or_request_archiving(self):
        with patch("scripts.capture_order_book.datetime") as clock, \
                patch("scripts.capture_order_book.SSIReadonly") as client, \
                patch("scripts.capture_order_book.set_output") as output, \
                patch.dict("os.environ", {"SSI_CAPTURE_SESSION": "morning", "GITHUB_EVENT_NAME": "schedule"}):
            clock.now.return_value = datetime(2026, 11, 30, 17, 44, tzinfo=VN)
            capture_order_book()
        client.assert_not_called()
        output.assert_not_called()

    def test_automatic_dispatch_cannot_collect_on_a_later_date(self):
        now = datetime(2026, 12, 1, 9, tzinfo=VN)
        self.assertFalse(can_capture(now, "morning", "2026-11-30"))
        self.assertTrue(can_capture(now, "morning", "2026-12-01"))
        self.assertTrue(can_capture(now, "morning"))

    def test_missing_afternoon_starts_capture_and_both_chart_collectors(self):
        with patch("scripts.reconcile_collectors.active", return_value=False), patch("scripts.reconcile_collectors.github", return_value={"workflow_runs":[]}) as dispatch:
            started = reconcile(datetime(2026,11,18,13,20,tzinfo=VN))
        self.assertEqual(started, ["ssi-live-capture.yml", "ssi-intraday.yml", "ssi-intraday-index-board.yml"])
        requests = [call for call in dispatch.call_args_list if len(call.args) == 2]
        self.assertEqual(requests[0].args[1]["inputs"], {
            "session": "afternoon", "dispatch_date": "2026-11-18",
        })
        self.assertTrue(requests[1].args[1]["inputs"]["follow_session"])

    def test_active_collectors_are_preserved(self):
        with patch("scripts.reconcile_collectors.active", return_value=True), patch("scripts.reconcile_collectors.github", return_value={"workflow_runs":[]}) as dispatch:
            self.assertEqual(reconcile(datetime(2026,11,18,10,20,tzinfo=VN)), [])
            dispatch.assert_not_called()

    def test_skip_nights_weekends_and_morning_charts_before_open(self):
        with patch("scripts.reconcile_collectors.active", return_value=False), patch("scripts.reconcile_collectors.github", return_value={"workflow_runs":[]}) as dispatch:
            self.assertEqual(reconcile(datetime(2026,11,21,10,tzinfo=VN)), [])
            self.assertEqual(reconcile(datetime(2026,11,18,20,tzinfo=VN)), [])
            self.assertEqual(reconcile(datetime(2026,11,18,8,49,tzinfo=VN)), [])
            self.assertEqual(reconcile(datetime(2026,11,18,8,50,tzinfo=VN)), ["ssi-live-capture.yml"])
            self.assertEqual(sum(len(call.args) == 2 for call in dispatch.call_args_list), 1)

    def test_order_book_recovery_skips_lunch_and_finishes_before_close(self):
        for hour, minute, expected in ((11, 25, False), (12, 49, False), (12, 50, True), (14, 40, False)):
            with self.subTest(hour=hour, minute=minute), \
                    patch("scripts.reconcile_collectors.active", return_value=False), \
                    patch("scripts.reconcile_collectors.github", return_value={"workflow_runs": []}):
                runs = reconcile(datetime(2026, 12, 1, hour, minute, tzinfo=VN))
                self.assertEqual("ssi-live-capture.yml" in runs, expected)

    def test_an_afternoon_waiter_does_not_hide_a_missing_morning_capture(self):
        def reply(path):
            if "status=in_progress" in path:
                return {"workflow_runs":[{"id":1}]}
            if "/jobs?" in path:
                return {"jobs":[{"name":"morning","status":"completed"},{"name":"afternoon","status":"in_progress"}]}
            return {"workflow_runs":[]}
        with patch("scripts.reconcile_collectors.github", side_effect=reply):
            self.assertFalse(active("ssi-live-capture.yml", "morning"))
            self.assertTrue(active("ssi-live-capture.yml", "afternoon"))

    def test_failed_collector_has_a_ten_minute_retry_delay(self):
        failed={"workflow_runs":[{"conclusion":"failure","updated_at":"2026-11-18T01:59:00Z"}]}
        with patch("scripts.reconcile_collectors.active", return_value=False), patch("scripts.reconcile_collectors.github", return_value=failed) as dispatch:
            self.assertEqual(reconcile(datetime(2026,11,18,9,0,tzinfo=VN)), [])
            self.assertTrue(all(len(call.args) == 1 for call in dispatch.call_args_list))

    def test_chart_watch_recovers_charts_without_dispatching_order_book(self):
        with patch("scripts.reconcile_collectors.active", return_value=False), patch("scripts.reconcile_collectors.github", return_value={"workflow_runs":[]}) as request:
            started = reconcile(datetime(2026,11,24,9,20,tzinfo=VN), charts_only=True)
        self.assertEqual(started, ["ssi-intraday.yml", "ssi-intraday-index-board.yml"])
        self.assertTrue(all("ssi-live-capture" not in call.args[0] for call in request.call_args_list))
