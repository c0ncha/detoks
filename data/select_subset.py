"""Choose which clips to download from the full dataset (3.3 TB, so never all of it).

Selection uses only the interaction log, so it runs before any video is fetched:
short clips (<= MAX_DURATION s) with enough logged views to estimate engagement, in the
topics the demo needs, the most-watched first, at most PER_TOPIC per topic.

Writes data/subset.csv, a small ID list that is committed so the download job
(.github/workflows/build-subset.yml) and every teammate get the same subset.

Usage: python data/select_subset.py [--per-topic 50] [--raw data/raw] [--out data/subset.csv]
"""
import argparse
import os

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
KEY = ["user_id", "pid", "exposed_time"]

# Root category ids (data/category_labels.csv). Chosen so the topic of a clip is obvious from the
# picture, the personas in detoks/users.py have their interests covered, and the harms in
# docs/background.md (body image, kids' content) have material.
TOPICS = {
    3: "Gaming", 6: "Celebrity", 8: "Looks", 9: "Comedy", 18: "Cars",           # Bob
    17: "Animals", 25: "Parenting & kids", 12: "Food", 15: "Talent",              # Katie's kid
    7: "Sports & fitness", 10: "Travel",                                          # George
    4: "Beauty & makeup", 1: "Dance",                                             # harms, variety
}
PER_TOPIC = 50
MAX_DURATION = 60.0
MIN_INTERACTIONS = 5


def select_subset(df: pd.DataFrame, topics: list[int], per_topic: int,
                  max_duration: float, min_interactions: int) -> pd.DataFrame:
    """Return one row per chosen clip: pid, root_id, duration, n_interactions (sorted by pid)."""
    ev = df.drop_duplicates(KEY)  # the log has one row per (interaction, tag)
    g = ev.groupby("pid").agg(root_id=("root_id", "first"), duration=("duration", "first"),
                              n_interactions=("user_id", "size")).reset_index()
    g = g[g.root_id.isin(topics) & (g.duration <= max_duration) & (g.n_interactions >= min_interactions)]
    g = g.sort_values(["n_interactions", "pid"], ascending=[False, True])
    picked = g.groupby("root_id", group_keys=False).head(per_topic)
    return picked.sort_values("pid").reset_index(drop=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default=os.path.join(HERE, "raw"))
    ap.add_argument("--out", default=os.path.join(HERE, "subset.csv"))
    ap.add_argument("--per-topic", type=int, default=PER_TOPIC)
    args = ap.parse_args()

    df = pd.read_csv(f"{args.raw}/interaction_sampled.csv", encoding="utf-8-sig",
                     usecols=KEY + ["root_id", "duration"])
    sub = select_subset(df, list(TOPICS), args.per_topic, MAX_DURATION, MIN_INTERACTIONS)
    sub["category"] = sub.root_id.map(TOPICS)
    sub.to_csv(args.out, index=False)
    print(f"{len(sub)} clips, {sub.duration.sum() / 60:.0f} min of video -> {args.out}")
    print(sub.groupby("category").size().sort_values(ascending=False).to_string())


if __name__ == "__main__":
    main()
