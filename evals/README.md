# Wavelength evals

Does Wavelength understand what people type? 131 sentences, each with the right answer written before the reader was run.

The people and sentences are invented. This tests the app, not whether people want it. It is not user research.

| Set | Cases | How it was used |
|---|---|---|
| first50 | 1 to 50 | Used to improve the simple reader |
| second50 | 51 to 100 | Written before the improvements, but by the same author, so it is not a fair test |
| fresh20 | 101 to 120 | Written after the reader was frozen. The fairest test |
| fresh10 | 121 to 131, without 126 | Written after the AI's instructions changed |
| fixes | 132 onwards | Real mistakes found while using the app, added so they can't come back. Not a fair test |

## Results, simple reader, 27 December 2026

| Version | first50 | second50 | fresh20 |
|---|---|---|---|
| Before | 17 of 50 | 13 of 50 | not run |
| Rules rewritten | 50 of 50 | 49 of 50 | **6 of 20** |
| Everyday words no longer read as artists | 50 of 50 | 49 of 50 | 12 of 20 (no longer fresh) |

What it shows: rules learn the sentences they were written for and fail on new ones. That is the case for an AI reader.

## Launch rule

At least 85% correct, no opposite moods, no missed distress messages.

## AI reader, 28 December 2026

Model: openai/gpt-oss-20b on Groq. First run on fresh20: **17 of 20**, against 6 of 20 for the simple reader's first run.

| Case | What went wrong | Our reading |
|---|---|---|
| 108 "I don't feel like hearing anything cheerful" | Used the default route, which lifts | A real failure. The checker files it under wrong direction, but a listener would call it the opposite |
| 111 "dimag kharab hai aaj, shaant karo" | Read as drained, expected agitated. Calm goal was right | Partly right |
| 117 "kneading bread on a lazy morning" | Softer than expected | Debatable, check the expected answer |

Limits: 20 cases is a small sample, so the true score could be roughly 64% to 95%. The AI's instructions were finished after the simple reader's results on these cases had been seen.

## Product decisions by Parul, 28 December 2026

1. A lazy morning wants soft, gentle and fresh music. Case 117 now expects 10 to 50.
2. When someone's mood is off, play songs they can relate to, never motivational ones. Case 23 now expects 0 to 40, and case 111 no longer tests the starting mood.

These answers changed after the first run, so 17 of 20 stays the official first score.

After these decisions the AI's instructions changed, and the code now refuses to head towards something the person just turned down. Ten new cases, fresh10 (121 to 130), check that on sentences the AI has not been tested on.

## AI reader on first50, 28 December 2026

First run: **38 of 50**. The simple rules got 17 of 50 on the same sentences before they were tuned. With fresh20, the AI's first runs add up to 55 of 70, about 79%. This does not meet the launch rule.

| Cause | Cases | Fix |
|---|---|---|
| Missed exact requests (child, group, decade) | 42, 45, 47, 48 | Exact rules now check these alongside the AI |
| Gave no mood at all | 16, 34, 39 | Falls back to the simple reader's guess |
| Correct artist, short or different spelling | 7, 10 | Not an app mistake. The checker now looks names up in the catalog, as the app does |
| Wrong mood or direction | 22, 35, 40 | Clearer AI instructions, not tested yet |

Two went the opposite way: 16 "just let me be sad for a while" and 35 "3am and staring at the ceiling".

Replaying the failed answers through the new code fixes 9 of the 12. That is not a new score, because the fixes were made with these cases in view. fresh10 and second50 have not been seen by the AI and come next.

Every AI answer is now saved in `ai-answers.json`, so code changes can be scored again without new requests.

## AI reader on fresh10, 28 December 2026

First run: **8 of 10**, with no opposite moods and no missed distress. All first runs together: 63 of 80, about 79%. Still below the launch rule.

| Case | What went wrong | What we did |
|---|---|---|
| 126 "boss shouted at me in front of everyone" | Read as angry and stayed with it. We expected calm | Our answer was wrong, see below |
| 129 "don't tell me to stay positive, just play something" | Used the cheerful default | Now goes to soft songs |

**A change to the answer key.** Parul decided that the person chooses where to go, and if they don't say, the app matches how they feel now. So angry music was a fair answer to case 126, and calm was not the only right one. Case 126 is retired and no longer scored. A new sentence, 131, takes its place, with a destination nobody can argue about. 8 of 10 stays the official first score.

The AI also wrote 2 broken sentences in 10, such as "You boss shouted at me". The app now replaces those with its own, and the evals count them.

To run more:

    node --env-file=.env.local evals/run.mjs --ai --set fresh10
    node --env-file=.env.local evals/run.mjs --ai --id 131
    node --env-file=.env.local evals/run.mjs --ai --set second50
    node evals/run.mjs --rescore

`reader-cases.csv` holds the original 50 results from before any fixes. Results from each run are saved as `results-*.csv`.
