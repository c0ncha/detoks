/**
 * The short "Still to build" checklist on the home page. Keep it to the next ~10 things and in step with
 * PLAN.md (the full list and open decisions) and docs/design.md (screen build order). When you finish one,
 * delete it here and add a CHANGELOG line.
 */
export const BUILT = "Swipe feed, both rankers, Why this, Not for me, the live Your feed strip, Behind the scenes, the cloud pipeline for a 622-clip catalog";

export const STILL_TO_BUILD: { name: string; note: string }[] = [
  { name: "English captions", note: "Most clips' titles are Chinese; add subtitles from the English transcripts" },
  { name: "Breathing break card", note: "A pause where “I'm good, end here” is the easy choice" },
  { name: "Dusk recap", note: "Minutes, topic mix, one “worth it?” check, nothing below" },
  { name: "Daily time cap", note: "Set a limit; at the cap, one “+5 min, once today”" },
  { name: "Intention prompt", note: "“What are you here for?” before the feed, and it steers the ranker" },
  { name: "Sensitive-content screen", note: "Blurred first frame with the reason; Skip is the primary button" },
  { name: "Parent controls", note: "A settings screen for Katie's kid instead of hard-coded rules" },
  { name: "Real harm classifier", note: "Replace the keyword placeholder" },
  { name: "Do this together", note: "Offline challenge cards to share with a friend" },
  { name: "Fair simulation metrics", note: "Compare rankers at equal session length" },
  { name: "Hosting", note: "Deploy the ranker and web app for the demo" },
];

export const PLAN_URL = "https://github.com/c0ncha/detoks/blob/main/PLAN.md";
