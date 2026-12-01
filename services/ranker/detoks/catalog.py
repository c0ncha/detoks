"""The video catalog: metadata, embeddings and harm labels, loaded once and shared read-only.

Built by data/build_catalog.py; harm labels by services/classify. A Catalog can also be built
in memory (see tests/conftest.py), so tests and experiments never need the dataset.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from . import config
from .harm import FLAG_THRESHOLD

CAPTION_MAX = 80  # characters of transcript used as a caption


@dataclass
class Video:
    pid: int
    duration: float
    root_id: int
    category: str
    title_en: str = ""
    asr_en: str = ""
    title_cn: str = ""
    author_id: int = 0
    author_fans: int = 0
    tags_cn: list[str] = field(default_factory=list)
    has_clip: bool = True
    # Smoothed per-video rates from the interaction log: mean_watch_ratio, cvm_like_rate, ...
    stats: dict[str, float] = field(default_factory=dict)
    # Harm label -> score in [0, 1], from the classifier. Empty means "not classified yet".
    harm: dict[str, float] = field(default_factory=dict)
    # From clip_labels.json when present: unaudited LLM labels made from the clip's text, never from the video.
    label_caption: str = ""
    subtopic: str = ""
    keywords: list[str] = field(default_factory=list)
    do_together: float = 0.0  # how naturally friends could do this in person

    @property
    def caption(self) -> str:
        """What the app shows under the clip: the labeled caption, else the English title, else the opening of the English speech
        transcript (most subset clips have only a Chinese title), else the original title."""
        if self.label_caption:
            return self.label_caption
        if self.title_en:
            return self.title_en
        if self.asr_en:
            first = re.split(r"(?<=[.!?])\s", self.asr_en.strip(), maxsplit=1)[0]
            if len(first) <= CAPTION_MAX:
                return first
            return first[:CAPTION_MAX].rsplit(" ", 1)[0].rstrip(" ,;:") + "…"
        return self.title_cn

    @property
    def harm_score(self) -> float:
        return max(self.harm.values(), default=0.0)

    @property
    def flagged(self) -> bool:
        return self.harm_score >= FLAG_THRESHOLD

    def stat(self, name: str, default: float = 0.0) -> float:
        return self.stats.get(name, default)


class Catalog:
    def __init__(self, videos: list[Video], embeddings: np.ndarray):
        assert len(videos) == len(embeddings), "one embedding row per video"
        self.videos = videos
        self.embeddings = embeddings.astype(np.float32)
        self._index = {v.pid: i for i, v in enumerate(videos)}
        self.category_names = {v.root_id: v.category for v in videos}

    def __len__(self) -> int:
        return len(self.videos)

    def __contains__(self, pid: int) -> bool:
        return pid in self._index

    def get(self, pid: int) -> Video:
        return self.videos[self._index[pid]]

    def embedding(self, pid: int) -> np.ndarray:
        return self.embeddings[self._index[pid]]

    def embeddings_for(self, pids: list[int]) -> np.ndarray:
        return self.embeddings[[self._index[p] for p in pids]]

    @property
    def root_ids(self) -> list[int]:
        return sorted({v.root_id for v in self.videos})

    @classmethod
    def load(cls, data_dir: Path | str = config.DATA_DIR) -> "Catalog":
        data_dir = Path(data_dir)
        path = data_dir / "catalog.json"
        if not path.exists():
            raise FileNotFoundError(
                f"{path} not found. Run `make data` (data/download_sample.sh, then data/build_catalog.py)."
            )
        records = json.loads(path.read_text(encoding="utf-8"))
        labels_path = data_dir / "harm_labels.json"
        labels = json.loads(labels_path.read_text()) if labels_path.exists() else {}
        clip_path = data_dir / "clip_labels.json"
        clip_labels = json.loads(clip_path.read_text(encoding="utf-8")) if clip_path.exists() else {}
        videos = []
        for r in records:
            r["harm"] = labels.get(str(r["pid"]), {})
            if c := clip_labels.get(str(r["pid"])):  # better than the keyword placeholder, so they replace it
                r |= {"harm": c["harm"], "label_caption": c["caption"], "subtopic": c["subtopic"],
                      "keywords": c["keywords"], "do_together": c["do_together"]}
            videos.append(Video(**r))
        return cls(videos, np.load(data_dir / "embeddings.npy"))
