"""Subset selection: which clips we download from the full dataset.

Input is the raw interaction log (one row per (interaction, tag), as upstream ships it).
"""
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from select_subset import select_subset  # noqa: E402


def log(rows):
    """rows: (pid, root_id, duration, n_interactions). Each interaction appears twice (two tags)."""
    out = []
    for pid, root, dur, n in rows:
        for i in range(n):
            for tag in ("a", "b"):
                out.append({"user_id": i, "pid": pid, "exposed_time": 1000 + i, "root_id": root,
                            "duration": dur, "tag_name": tag})
    return pd.DataFrame(out)


def test_keeps_short_well_watched_clips_in_chosen_topics():
    df = log([(1, 12, 30, 6), (2, 12, 90, 9), (3, 12, 30, 2), (4, 3, 30, 7), (5, 99, 30, 8)])
    sub = select_subset(df, topics=[12, 3], per_topic=10, max_duration=60, min_interactions=5)
    assert sorted(sub.pid) == [1, 4]  # 2 too long, 3 too rare, 5 not a chosen topic


def test_counts_interactions_not_tag_rows():
    df = log([(1, 12, 30, 3)])  # 3 interactions, 6 rows
    assert select_subset(df, topics=[12], per_topic=10, max_duration=60, min_interactions=4).empty
    assert list(select_subset(df, topics=[12], per_topic=10, max_duration=60, min_interactions=3).n_interactions) == [3]


def test_caps_each_topic_keeping_the_most_watched():
    df = log([(1, 12, 30, 5), (2, 12, 30, 9), (3, 12, 30, 7), (4, 3, 30, 6)])
    sub = select_subset(df, topics=[12, 3], per_topic=2, max_duration=60, min_interactions=5)
    assert sorted(sub[sub.root_id == 12].pid) == [2, 3]
    assert list(sub[sub.root_id == 3].pid) == [4]  # a thin topic keeps what it has


def test_order_is_deterministic():
    df = log([(7, 12, 30, 5), (3, 12, 30, 5), (5, 3, 30, 5)])
    a = select_subset(df, topics=[12, 3], per_topic=1, max_duration=60, min_interactions=5)
    b = select_subset(df.sample(frac=1, random_state=1), topics=[12, 3], per_topic=1, max_duration=60, min_interactions=5)
    assert list(a.pid) == list(b.pid) == [3, 5]  # pid 3 beats 7 on the tie (lower pid); output sorted by pid
