"""Plays the part of the viewer's device in API tests: it holds the profile and sends it with every request."""


class Device:
    def __init__(self, client, user, ranker, **settings):
        self.client, self.user, self.ranker, self.settings = client, user, ranker, settings
        self.past, self.history = [], []          # earlier feeds
        self.events, self.shown = [], []          # this feed
        self.less, self.blocked = {}, []
        self.mix, self.mix_since, self.past_since = None, 0, 0
        self.blocked_subtopics = []
        self.hold = False
        self.variety, self.learn_from, self.rules = .5, 0, []
        self.last_break_minutes = 0.0
        self.feedback = None

    def body(self, n=5):
        return {"user_id": self.user, "ranker": self.ranker, "n": n, "past": self.past, "history": self.history,
                "events": self.events, "shown": self.shown, "last_break_minutes": self.last_break_minutes,
                "steer": {"less": self.less, "blocked": self.blocked, "mix": self.mix, "mix_since": self.mix_since,
                          "past_since": self.past_since, "variety": self.variety, "learn_from": self.learn_from, "hold": self.hold,
                          "rules": self.rules, "blocked_subtopics": self.blocked_subtopics},
                "feedback": self.feedback, **self.settings}

    def plan(self, n=5):
        """Ask what comes next without moving on."""
        r = self.client.post("/feed", json=self.body(n))
        assert r.status_code == 200, r.text
        return r.json()

    def next(self, n=5):
        """Ask what comes next and reach all of it."""
        batch = self.plan(n)
        self.shown += [i["pid"] for i in batch["items"]]
        return batch

    def items(self, n=5):
        return self.next(n)["items"]

    def categories(self, n=5):
        return [i["category"] for i in self.items(n)]

    def state(self):
        return self.plan(1)["state"]

    def share(self, category):
        return next((t["share"] for t in self.state()["topics"] if t["category"] == category), 0.0)

    def watch(self, item, ratio=1.0, **actions):
        self.feedback = None
        self.events.append({"pid": item["pid"], "watch_seconds": ratio * item["duration"], **actions})

    def steer(self, item, kind):
        root = item["root_id"]
        if kind == "less":
            self.less[root] = self.less.get(root, 0) + 1
        elif kind == "undo_less":
            self.less[root] -= 1
        elif kind == "none":
            self.blocked.append(root)
        elif kind == "undo_none":
            self.blocked.remove(root)
        self.feedback = {"pid": item["pid"], "kind": kind}

    def set_mix(self, mix):
        self.mix, self.mix_since, self.past_since = mix, len(self.events), len(self.past)

    def new_feed(self):
        self.past_since += self.mix_since
        self.past, self.history = self.past + self.events, self.history + self.shown
        self.events, self.shown, self.feedback, self.mix_since = [], [], None, 0
        return self

    def recap(self):
        return self.client.post("/recap", json=self.body()).json()
