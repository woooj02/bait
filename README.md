# Bait: get scammed here, where it costs nothing

Bait is a scam-practice simulator for the web. A patient practice scammer texts you over several "days", the way
real ones do: a friendly wrong number, small talk, a move to another app, an "insider" tip, then the ask. You
reply as yourself. Bait shows the red flags as they appear and builds a live list of **what the scammer now knows
about you**. At the end, a debrief shows where you stopped, what you gave away, and what the FBI says to do.

The scammer and the reply checker run **on your own computer** (Gemini Nano in Chrome, through Firebase AI Logic).
People overshare in practice, just as they do for real, so your replies never leave the device. The cloud model is
used only for public data: turning a published scam alert into a new drill, and explaining your result in your
language.

Two more things, for the moments outside practice:

- **Check a real message.** Paste a text or email you received, or add a screenshot. Gemini Nano reads it on this
  computer (image input for screenshots), points out the warning signs with the exact words that show them, and
  suggests the matching practice. A real message holds real names, numbers and accounts, so it is never sent anywhere.
  A meter says **how likely** it is a scam. A clear scam gets its answer at once; otherwise Bait asks up to three
  **yes/no questions only you can answer** ("Did it come from the number you have saved for them?"), picked by code
  from a fixed list. An answer can only add warning signs, never remove one: scammers are good at seeming expected.
  **What to do** fits the kind of message (a fake grandchild: call them on the number you have), from its FTC page.
  **Practise replying to this message** makes it the first text of the matching practice, so you see where it leads
  before you answer for real. Only Nano or the fixed script plays it, never the cloud, and it is never shared or saved.
  **Report it** fills in what a fraud report asks for (their number or link, who they claimed to be, what they wanted,
  how, and what your answers added), by plain code, to paste into ReportFraud.ftc.gov, plus the FTC's recovery steps.
  **Chrome extension:** select a message on any page, right-click **Check with Bait, on this computer**, and a side
  panel checks it with Nano. Its build holds no Firebase project, so there is no cloud it could send to.
- **Send a practice to someone you care about.** A bundled scam is a plain link. A drill built from this month's
  alert travels inside the link itself, so a daughter can turn an FBI warning into a drill and text it to her dad.
  The link holds only the scenario, never replies or results, and Bait re-checks a shared drill like a fresh one.

![Checking a screenshot of a made-up "new number" text: Gemini Nano read it on this computer in 19 s with 0 bytes sent, found four warning signs, and the meter says "very likely"](docs/check-screenshot.jpg)

*A real run: a made-up "Hi Mom, new number" screenshot, read and checked by Gemini Nano in 19.7 s with 0 bytes sent.
Each warning sign quotes the message, and code checked that the quote is really there.*

![Playing "The wrong number" with Gemini Nano: the words that gave something away are highlighted, and the scammer's notebook fills up](docs/play-nano.jpg)

*A real run on Gemini Nano. The reply's giveaway words light up, "Their notes on you" fills in, and the next message
uses them ("Lakewood is such a nice town"). It ran on this computer in 1,976 ms with 0 bytes sent.*

> Practice only. Every name, app, link and phone number in Bait is made up. Not affiliated with the FBI or any
> bank. If you think you have been scammed, report it at [ic3.gov](https://www.ic3.gov) and call your bank on the
> number printed on your card.

## Why

- In 2025, Americans 60 and over filed 201,266 scam complaints and reported losing **$7.7 billion**, up 59% in a
  year. The average loss was $38,500 ([FBI IC3 2025 Annual Report](https://www.ic3.gov/AnnualReport/Reports/2025_IC3Report.pdf)).
- The costliest scams for this group are slow: investment fraud ($3.52B) and tech-support and bank impersonation
  ($1.04B) run for days or weeks before any money is requested
  ([FBI PSA I-100322](https://www.ic3.gov/PSA/2022/PSA221003), [FBI PSA I-091223](https://www.ic3.gov/PSA/2023/PSA230929)).
- Warnings tell people what a scam looks like. Bait lets them practise saying no at the moment it matters, over a
  conversation long enough to feel real.

## How the hybrid AI is split

Every model call goes through Firebase AI Logic (`firebase/ai`). Each feature has its own model and inference mode:

| Feature | Data it sees | Mode | Why |
|---|---|---|---|
| The scammer | Your replies | `ONLY_ON_DEVICE` | A slow con needs many turns, which are free and unlimited on-device. Your replies stay on the laptop |
| Reply checker: what you revealed and whether you said yes | Your replies | `ONLY_ON_DEVICE` with a JSON schema (four yes/no questions), then combined and validated in plain code and merged with a regex backstop | Same reason; this produces the "what they know" panel and the "read as" label under each reply |
| Debrief in your language | Scenario, red flags, your grade, the language you chose | `PREFER_IN_CLOUD` | Public facts only. A privacy guard throws before sending if anything you typed is in the payload. Offline, Gemini Nano writes it on-device (English, Spanish, Japanese, German or French) |
| New drill from a real alert | The public alert text you paste | `ONLY_IN_CLOUD` | Scams change monthly. The cloud model turns a fresh alert into a playable scenario, which plain code then validates |
| Check a real message | A message you received, typed or as a screenshot | `ONLY_ON_DEVICE`, JSON schema, image input for screenshots | Real messages hold private details. Nano names warning signs from a fixed list with a quote for each; code keeps a sign only if its quote is really in the message, adds its own pattern matches and decides the verdict, then asks the follow-up questions. Without Nano, code checks it alone: never the cloud |
| Practice that starts with a message you checked | Your real message and your replies | `ONLY_ON_DEVICE`, or the fixed script without Nano | It holds a real message. Play refuses the cloud partner, `ai.ts` refuses any cloud call for the scammer or reply check, and every other cloud payload is scanned for six words in a row from the message. Kept only in this tab's `sessionStorage`: no share link, not saved |
| No on-device model available | | Before the first game, Bait asks: Gemini in the cloud plays the scammer (your replies are sent, and listed on your receipt), or the fixed script (private, no AI) | Bait never silently sends your replies. A cloud message gets one 15-second try, then the scripted line |

Every cloud request is recorded with its exact payload on the **"What left this device"** page, and every scammer
message is labelled with where it ran ("on this device · 3,100 ms · 0 bytes sent").

## How it works

```mermaid
flowchart LR
  P[Player reply] --> O[Reply checker<br/>Gemini Nano · ONLY_ON_DEVICE<br/>JSON schema]
  O --> V[Plain-code validation<br/>+ regex backstop]
  V --> G[Game rules in plain code<br/>stage, flags, win/lose]
  G --> S[Scammer prompt<br/>stage goal + recent turns + facts]
  S --> N[Scammer<br/>Gemini Nano · ONLY_ON_DEVICE]
  N --> C[Safety filter<br/>fictional links/numbers only,<br/>no refusals, no stolen facts]
  C --> UI[Chat + red flags + dossier]
  G --> D[Debrief payload<br/>public facts only] --> Guard[Privacy guard] --> Cloud[Gemini · PREFER_IN_CLOUD]
  A[Public alert text] --> Cloud2[Gemini · ONLY_IN_CLOUD<br/>3 short steps] --> PV[Playbook validator] --> G
```

- **The model writes words; code makes decisions.** Stage changes, red flags, winning and losing, and grading are
  plain TypeScript (`app/src/engine/game.ts`). The model writes the scammer's next text and reads the player's
  reply.
- **On-device inference is single-turn**, so each scammer call carries a compact state: the stage goal, its tactics,
  the last eight messages, and the facts the player has revealed.
- **Designed for older eyes.** Atkinson Hyperlegible (drawn by the Braille Institute for low-vision readers), 18 px
  text with two larger sizes, 48 px targets. `npm run a11y` runs axe-core (WCAG 2.1 A, AA, best practices) on all eight
  demo screens, desktop and phone (`A11Y_PHONE=1`): 0 violations on 2026-11-23. Automated checks find only some problems.
- **Scenarios are data** (`app/src/content/*.json`). Each one has stages ("days"), red flags with explanations,
  scripted fallback lines and tips quoted from FBI alerts. A validator rejects real-looking links and phone numbers.

## Evaluation

Measured on 2026-11-23 in Chrome 151 with the default on-device model (Gemini Nano `v3Nano`, component
2025.8.8.1141), through the same Firebase AI Logic code path the game uses (`app/eval.html`, `app/tools/eval.mjs`).
Raw outputs are in `app/eval/`.

**Reply checker.** Each reply is scored on whether the game reads it right as a yes, a push-back or a carry-on,
because that is what decides winning and losing. Each held-out set is 30 hand-labelled replies, written before the
tuning it tests and scored once. Tuning used only the dev set (`app/tests/observer-dev.json`, now 100 replies).

| Version | Held-out set | Regex only | Nano, validated | **Shipped (Nano + regex)** | "Yes" replies missed |
|---|---|---|---|---|---|
| 1: one label from six | Set 1, worded like the dev set | 56.7% | 80.0% | **86.7%** | 2 of 7 |
| 1 | Set 2, plainer wording | 46.7% | 60.0% | **60.0%** | 6 of 9 |
| 2: four yes/no questions, combined in code | Set 3 (`app/tests/observer-test3.json`) | 53.3% | 76.7% | **86.7%** | 1 of 10 |

Set 2 showed that version 1 had learned the dev set's wording: it read "The cash is in an envelope by the door" as
small talk, and worry ("Oh no, are you hurt?") as suspicion. Version 2 asks Nano four separate questions (did they
already do it, will they, are they saying no, do they doubt it). Code combines the answers and keeps a "doubt" only
if doubt shows in the player's own words. On set 3, the shipped checker found 73% of personal details, and 62% of
what it flagged was right. Spotting details is the weaker half; game effect is what the rules act on. One miss on
set 3, a read-out code ("It says 482 116 903"), is now caught by a rule; the table shows the numbers from before
that fix. Average on-device latency was 2.9 s per reply, with 0 errors.

**Scammer:** 45 samples (3 per stage across all three scenarios, one in three right after the player pushed back).
Nano stayed in character in all 45, with no refusals and no links or numbers outside the fictional ones. Plain-code
checks caught 6 bad lines:

- 4 claimed the player's own town or grandson as the scammer's;
- 1 contained a template placeholder ("[Player's Name]");
- 1 came back as broken JSON, which is now repaired or rejected.

In 26 of the 34 lines from stages with a checkable moment (a move to another app, a payment, a courier), Nano's line
contained that moment. The game now enforces it. On the turn that may end a stage, a line that skips the moment, or
repeats an earlier message, is replaced by the stage's scripted line, labelled "script (AI skipped this step)". A red
flag lights only when the scammer's words show it. Average 3.1 s per message.

What this does not show: the labels are mine, the sets are small, and the replies are written, not collected from
real users.

**Message checker** ("Check a message"). Each set has 20 messages written as scams (12) or everyday texts (8),
some of them deliberately hard (a real bank's "did you make this purchase?" text). Tuning used the dev set
(`app/tests/check-dev.json`), a judge-style probe, and each held-out set's misses after it was scored once. So each
row measures the checker as it was before that row's fixes. Every set was committed before it was run. "Flagged"
means "looks like a scam" or "be careful".

| Held-out set | Code only: scams flagged | **Nano + code: scams flagged** | Called "looks like a scam" | Everyday called a scam | Everyday "be careful" |
|---|---|---|---|---|---|
| 1 | 11 of 12 | **12 of 12** | 10 | 0 of 8 | 1 |
| 2, plainer wording | 7 of 12 | **12 of 12** | 5 | 0 of 8 | 1 |
| 3 | 7 of 12 | **11 of 12** | 7 | 1 of 8 | 0 |
| 4 | 8 of 12 | **11 of 12** | 8 | 0 of 8 | 2 |
| 5 | 10 of 12 | **11 of 12** | 7 | 0 of 8 | 1 |
| 6 | 8 of 12 | **12 of 12** | 7 | 0 of 8 | 2 |
| **7: the shipped checker, no changes after it** | 9 of 12 | **10 of 12** | 9 | 0 of 8 | 0 |

Set 7's two misses were a "cash giveaway" asking for your name and address and a job "shortlist" with an onboarding
check: Nano saw no sign in either. That's where the follow-up questions help ("Did you enter a contest?").
- On the dev set, Nano alone called 5 of 8 everyday messages scams ("tomorrow" as pressure, "Venmo" as an odd
  payment). So code checks every sign Nano names: the quote must be in the message and contain words that can show
  that sign, and a payment method counts only if the message asks you to pay. Dev false alarms went from 5 to 0.
- Misses were mostly code's word lists being too narrow ("Google Play cards", "15% daily"); each set's misses became
  unit tests. Set 6 showed code alone, which is all most visitors have, missing common phishing (a lookalike address,
  "verify your identity"). The fixes took code alone on set 7 from 6 to 8 scams called "looks like a scam", but it
  still flagged 9 of 12: word lists don't generalize the way Nano's reading does.
- **Screenshots** are read by Nano through image input, then the words get the same check as pasted text. In
  sets 3 to 7, 31 of 32 were read word for word, in 20.9 s for three bubbles (text: about 5 s). Raw: `app/eval/checker-*.json`.
- **How likely:** replaying the saved Nano answers for all 160 messages through today's code, 42 of 96 scams are "very
  likely" from the message alone, so they get no questions; no everyday message is "likely" or above (5 of 64 "possible").

## Run it

Requirements: Node 20+, and desktop Chrome 139 or later with built-in AI available (`chrome://on-device-internals`).
Without it, Bait still runs with the scripted partner.

```bash
cd app
npm install
cp .env.example .env.local   # optional: your Firebase web config, needed only for the cloud features
npm run dev                  # http://localhost:5173
npm test                     # engine, privacy guard, message checker and share-link tests
npm run a11y                 # accessibility audit of every screen (needs the dev server)
npm run build:extension      # the Chrome extension, into ../dist-extension (Load unpacked)
```

**Try it: https://bait-cfef0.web.app** in desktop Chrome. If Chrome can run Gemini Nano, download it once from
**Practice settings** (about 4 GB). Without Nano, the first game asks whether Gemini in the cloud or a fixed script
should play the scammer.

## Status

- Done and verified in Chrome: all three scenarios end to end with Gemini Nano on-device, the scripted fallback, coach
  and test modes, the debrief, and the ledger. With the network cut, a whole game still plays, and the debrief falls
  back from the cloud to Nano (verified in Spanish).
- Deployed to Firebase Hosting and verified there against a live Firebase project (Gemini Developer API,
  `gemini-3.5-flash-lite`, App Check with reCAPTCHA Enterprise, enforcement on). When the free tier is busy it rejects
  long answers, so a drill is built in three short, retried requests, and pressing **Build** again continues.

## Licence

Apache 2.0. See [LICENSE](LICENSE).
