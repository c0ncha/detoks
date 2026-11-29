# Detoks

A short-form video app that works like TikTok but ranks for the viewer's well-being instead of watch time, and shows its reasoning.

Built for 17-200 (Ethics and Policy Issues in Computing) at CMU. Two recommenders run behind the same feed:

- **Baseline**: ranks by predicted watch time, standing in for current platforms.
- **Detoks**: relevance plus quality and variety, minus classified harm. It learns only from what you choose (likes, sends), not from what you passively watch.

The demo compares the two, live and in simulation, to support the argument that a platform can put user well-being ahead of watch time and still be worth using. The direction: it should *feel* like TikTok; the health comes from what the algorithm picks and how openly it explains itself ([docs/design.md](docs/design.md)).

## What works now

- Swipe feed with Like, Send, **Why this** (a plain reason plus the score breakdown) and **Not for me** ("Show less of this" / "No videos like this", with Undo).
- **Your feed** strip: what the ranker currently believes about you, and the last thing that changed it.
- **Behind the scenes** panel: what the ranker considered, why it picked the clip on screen, and what it would pick right now.
- No repeats across feeds, and a Refresh button. Compare mode runs both rankers side by side.
- A 622-clip catalog in a private cloud bucket (or the 100-clip sample offline), and a simulation harness.

What's left is on the app's home page ("Still to build", from `apps/web/lib/roadmap.ts`) and in [PLAN.md](PLAN.md).

## Quick start

Requires Python ≥ 3.11, Node ≥ 20.9 and ffmpeg.

```bash
make setup         # Python venv + web deps

# Either: the 622-clip catalog from the cloud (recommended; a few MB to download)
cp .env.example .env   # then paste the read-only R2 keys (ask Nathan)
make subset-pull

# Or: the 100-clip sample, offline (~2 GB download)
make data

make ranker        # API on :8000; /health says which catalog it's serving
make web           # app on http://localhost:3000 (also works from your phone on the same Wi-Fi)
```

## Contributing

1. Pick something from "Still to build" (or PLAN.md) and tell the group.
2. Branch from `main` (`feat/<topic>`), write the failing test first, then the code. Rules: [CLAUDE.md](CLAUDE.md).
3. `make test && make e2e`, add a line to [CHANGELOG.md](CHANGELOG.md), open a PR.

- [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md): how the code fits together and where each feature goes.
- Using Claude Code? It reads [CLAUDE.md](CLAUDE.md) and loads only the area skill your task needs (`.claude/skills/`).
- [docs/background.md](docs/background.md): the harms, alignment strategy, scenarios and argument maps this project builds on.

**Rules that matter most:** the repo is public, so never commit `.env`, keys, dataset files or clips. Label simulation output as simulation.

## Team

Nathan, Caleb, Aayush, Will
