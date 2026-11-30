# If this were a real platform

Detoks is a proof of concept on a fixed dataset, so its topics are the 13 the dataset already assigns. This page describes what a platform that processes every upload could do instead, for the writeup and presentation. **Nothing here is built unless it says so.**

## Understanding a video when it's uploaded

| Step | What reads it | What it produces |
|---|---|---|
| Speech | Speech-to-text | Transcript in the original language, plus a translation |
| Visuals | A vision model on sampled frames | What's shown: setting, people, activity, on-screen text |
| Meaning | An LLM on the transcript, visuals, title and tags | Category → subcategory → specific topic, tone, keywords, possible harms |
| Similarity | A multimodal embedding | Near-duplicates and "more like this" |

For example, our dataset says only `Sports & fitness`. A pipeline like this could say `Sports & fitness → Strength training → Beginner form tips`, with the tone `instructional`.

## What that makes possible

- **Finer control.** "More beginner workouts, no body-transformation content" instead of more or less Sports.
- **Rules about meaning.** "No crash diets" catches a video that never says the word "diet". Our keyword rules only match text.
- **Finer echo-chamber detection.** A feed can look varied by category while every clip pushes one viewpoint. Subtopics expose that; categories can't.
- **Harm checks before the first view**, not after reports.

## Limits to acknowledge

- Models mislabel videos, and errors can fall unevenly across languages, dialects and communities. Labels need audits and an appeal path.
- Whoever defines the categories and the harms holds editorial power. Viewers should see the labels that shaped their feed and be able to dispute them.
- Detailed labels plus watch history make a sensitive profile. Detoks plans to keep that profile with the viewer (PLAN.md, "Live demo").
- Cost and delay grow with upload volume. A platform would run cheap models on everything and stronger ones on uncertain or fast-spreading videos.

## What the proof of concept does

- **Now:** dataset topics, plus a keyword placeholder for harms. The placeholder is not a classifier result.
- **Planned:** a one-time LLM pass over each clip's Chinese title, tags and transcript (text only, no visuals) for an English caption, subtopic, keywords and harm labels. Report these as unaudited LLM labels.
