"""Stream browser JPEGs directly to disk for slow or headless route checks."""
import base64
import json


class RouteFrames:
    def __init__(self, page, target):
        self.folder = target / "frames"
        self.folder.mkdir()
        self.count = self.size = 0
        self.session = page.context.new_cdp_session(page)
        self.session.on("Page.screencastFrame", self._frame)
        self.session.send("Page.startScreencast", {"format": "jpeg", "quality": 94})

    def _frame(self, event):
        data = base64.b64decode(event["data"], validate=True)
        (self.folder / f"{self.count:05d}.jpg").write_bytes(data)
        with (self.folder / "timestamps.jsonl").open("a", encoding="utf8") as output:
            print(json.dumps([self.count, event["metadata"]["timestamp"]]), file=output)
        self.size += len(data)
        self.count += 1
        self.session.send("Page.screencastFrameAck", {"sessionId": event["sessionId"]})

    def finish(self):
        self.session.send("Page.stopScreencast")
        self.session.detach()
        if not self.count or not self.size:
            raise RuntimeError("No browser frames were recorded")
        return {"folder": self.folder.name, "frames": self.count, "bytes": self.size}
