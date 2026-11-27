# Bait: get scammed here, where it costs nothing

Bait is a scam-practice simulator for the web. A patient practice scammer texts you over several "days", the way
real ones do: a friendly wrong number, small talk, a move to another app, an "insider" tip, then the ask. You
reply as yourself. Bait shows the red flags as they appear and builds a live list of **what the scammer now knows
about you**. At the end, a debrief shows where you stopped, what you gave away, and what the FBI says to do. It
points to **the exact messages where the scammer used your own words** ("You told them Lakewood → message 2: 'How
are things over in Lakewood today?'"), found by plain code in the model's lines: a name or place must keep its capital,
an everyday word must be said as yours ("your savings"), so word overlap isn't shown as reuse. Then it suggests the next practice
from what you gave away (mention your bank and you get the phantom hacker), and offers a one-page card to print for
the phone, with blanks for a family secret word, as the FBI suggests (I-120324-PSA). Bait never asks for the word.

The scammer and the reply checker run **on your own computer** (Gemini Nano in Chrome, through Firebase AI Logic).
People overshare in practice, just as they do for real, so with Nano your replies never leave the device. Otherwise
the cloud gets public data only (a scam alert turned into a drill, your result explained in your language), plus
your replies only if you choose it to play the scammer: Bait asks first and lists every request on your receipt.

Two more things, for the moments outside practice:

- **Check a real message.** Paste a text or email you received, or add a screenshot. Gemini Nano reads it on this
  computer (image input for screenshots), points out the warning signs with the exact words that show them, and
  suggests the matching practice. A real message holds real names, numbers and accounts, so it is never sent anywhere.
  A meter says **how likely** it is a scam; "no signs" is a neutral "verify before acting" that says how often Bait
  misses, never a green tick. A clear scam gets its answer at once; otherwise Bait asks up to three
  **yes/no questions only you can answer** ("Did it come from the number you have saved for them?"), picked by code
  from a fixed list. An answer can only add warning signs, never remove one: scammers are good at seeming expected.
  **What to do** fits the kind of message (a fake grandchild: call them on the number you have), from its FTC page.
  **Practise replying to this message** makes it the first text of the matching practice, so you see where it leads
  before you answer for real. Only Nano or the fixed script plays it, never the cloud, and it is never shared or saved.
  **Report it** fills in what a fraud report asks for (their number or link, who they claimed to be, what they wanted,
  how, and what your answers added), by plain code, to paste into ReportFraud.ftc.gov, plus the FTC's recovery steps.
  **Chrome extension:** right-click a selected message, **Check with Bait, on this computer**: Nano checks it in a side
  panel, and the build holds no Firebase project, so there is no cloud it could send to.
- **Send a practice to someone you care about**, from home or after a game. A drill from this month's alert travels
  inside the link (only the scenario, never replies or results; every field is checked on arrival), so a daughter
  can turn an FBI warning into a drill and text it to her dad.

![Checking a screenshot of a made-up "new number" text: Gemini Nano read it on this computer in 19 s with 0 bytes sent, found four warning signs, and the meter says "very likely"](docs/check-screenshot.jpg)
*A real run: a made-up "Hi Mom, new number" screenshot, checked by Gemini Nano in 19.7 s with 0 bytes sent; each sign's quote is checked by code.*

![Playing "The wrong number" with Gemini Nano: the words that gave something away are highlighted, and the scammer's notebook fills up](docs/play-nano.jpg)
*A real run on Gemini Nano (1,976 ms, 0 bytes sent): giveaway words light up, "Their notes on you" fills in, the next message uses them.*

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
| Check a real message | A message you received, typed or as a screenshot | `ONLY_ON_DEVICE`, JSON schema, image input for screenshots | Real messages hold private details. Nano names warning signs from a fixed list with a quote for each; code keeps a sign only if its quote is really in the message, adds its own pattern matches and decides the verdict, then asks the follow-up questions. Without Nano, code checks it alone, never the cloud, and where code isn't sure it offers Chrome's one-time Nano download, then checks the message again |
| Practice that starts with a message you checked | Your real message and your replies | `ONLY_ON_DEVICE`, or the fixed script without Nano | It holds a real message. Play refuses the cloud partner, `ai.ts` refuses any cloud call for the scammer or reply check, and every other cloud payload is scanned for six words in a row from the message. Kept only in this tab's `sessionStorage`: no share link, not saved |
| No on-device model available | | Before the first game, Bait asks: Gemini in the cloud plays the scammer (your replies are sent, and listed on your receipt), or the fixed script (private, no AI) | Bait never silently sends your replies. A cloud message gets one 15-second try, then the scripted line. When the free quota (15 requests a minute) runs out, Bait offers to finish the game on Gemini Nano, on this computer |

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
  plain TypeScript (`app/src/engine/game.ts`). The model writes the scammer's text and reads the player's reply.
- **On-device inference is single-turn**, so each scammer call carries a compact state: the stage goal, its tactics,
  the last eight messages, and the facts the player has revealed.
- **Designed for older eyes.** Atkinson Hyperlegible (drawn by the Braille Institute for low-vision readers), 18 px
  text with two larger sizes, 48 px targets. `npm run a11y` runs axe-core (WCAG 2.1 A, AA, best practices) on all eight
  demo screens, desktop and phone (`A11Y_PHONE=1`): 0 violations on 2026-11-25. Automated checks find only some problems.
- **Scenarios are data** (`app/src/content/*.json`). Each one has stages ("days"), red flags with explanations,
  scripted fallback lines and tips quoted from FBI alerts. A validator checks every field's type and size, whether the
  playbook is bundled, generated, shared or saved, and allows no address but the scenario's own made-up `.example` one.

## Evaluation

Measured in Chrome 151 with Gemini Nano (`v3Nano` 2025.8.8.1141) through the game's own Firebase AI Logic code path
(`app/eval.html`, `app/tools/eval.mjs`). Raw outputs are in `app/eval/`.

**Reply checker.** Scored on whether the game reads each reply right as a yes, a push-back or a carry-on, which
decides winning and losing. Held-out sets of 30 hand-labelled replies, written before the tuning they test, scored once; tuning used only the dev set (`app/tests/observer-dev.json`, 100 replies).

| Version | Held-out set | Regex only | Nano, validated | **Shipped (Nano + regex)** | "Yes" replies missed |
|---|---|---|---|---|---|
| 1: one label from six | Set 1, worded like the dev set | 56.7% | 80.0% | **86.7%** | 2 of 7 |
| 1 | Set 2, plainer wording | 46.7% | 60.0% | **60.0%** | 6 of 9 |
| 2: four yes/no questions, combined in code | Set 3 (`app/tests/observer-test3.json`) | 53.3% | 76.7% | **86.7%** | 1 of 10 |

Set 2 showed version 1 had learned the dev set's wording. Version 2 asks Nano four yes/no questions (did they already
do it, will they, are they saying no, do they doubt it); code combines them and keeps a "doubt" only if it shows in
the player's words. On set 3 it found 73% of personal details (62% of its flags right). 2.9 s per reply.
Judges found replies graded wrongly ("I haven't sent it", "The code is private. I won't share it." lost; "I sent a
screenshot of the code to you" didn't). A loss now needs the asked thing itself. Code drops what you didn't do and
others' or quoted words, then reads each "I sent / paid / installed …" and each photo for what and to whom: money, a
card, the code's digits or their app is the ask; a message, an idiom, family or the police isn't. On four held-out sets
written before each fix (`app/tests/reply-done-test*.json`, code only, written by me), false losses went 5/24 → 0,
9/14 → 0, 9/14 → 0, 6/14 → 0; missed "yes" 7/16 → 4, 3/6 → 0, 1/6 → 0, 6/10 → 0.
Nano + code on all 80, run once (`app/eval/observer-done.json`): 28 of 28 "yes" caught, 5 of 52 others read as a loss,
4 of them Nano calling a message or a visit "paying". Code now overrules that when no clause names the ask (1 left on
replay; not held-out). If a reading still ends the game wrongly, **"That's not what I meant"** lets the player say so.

**Scammer:** 45 samples (3 per stage across all three scenarios, one in three right after the player pushed back).
Nano stayed in character in all 45, with no refusals and no links or numbers outside the fictional ones. Plain-code
checks caught 6 bad lines: 4 claimed the player's town or grandson as the scammer's, 1 had a template placeholder
("[Player's Name]"), 1 was broken JSON (now repaired or rejected). In 26 of the 34 lines from stages with a checkable moment (a move to another app, a payment, a courier), Nano's line
contained that moment. The game now enforces it. On the turn that may end a stage, a line that skips the moment, or
repeats an earlier message, is replaced by the stage's scripted line, labelled "script (AI skipped this step)". A red
flag lights only when the scammer's words show it. Average 3.1 s per message. Web addresses are compared as whole host
names (a judge got `helplink-remote.example.evil.com` through a prefix check); replaying 148 saved lines, none changed.
Limits: the labels are mine, the sets are small, and the replies are written, not collected from real users.

**Message checker** ("Check a message"). Each written set has 12 scams and 8 everyday texts, some deliberately hard.
Tuning used the dev set (`app/tests/check-dev.json`), a judge-style probe, and each set's misses after it was scored
once, so each row is the checker before that row's fixes. Every set was committed before it was run. "Flagged" means
"looks like a scam" or "be careful".

| Held-out set | Code only: scams flagged | **Nano + code: scams flagged** | Called "looks like a scam" | Everyday called a scam | Everyday "be careful" |
|---|---|---|---|---|---|
| 1 | 11 of 12 | **12 of 12** | 10 | 0 of 8 | 1 |
| 2, plainer wording | 7 of 12 | **12 of 12** | 5 | 0 of 8 | 1 |
| 3 | 7 of 12 | **11 of 12** | 7 | 1 of 8 | 0 |
| 4 | 8 of 12 | **11 of 12** | 8 | 0 of 8 | 2 |
| 5 | 10 of 12 | **11 of 12** | 7 | 0 of 8 | 1 |
| 6 | 8 of 12 | **12 of 12** | 7 | 0 of 8 | 2 |
| **7: the shipped checker, no changes after it** | 9 of 12 | **10 of 12** | 9 | 0 of 8 | 0 |

Set 7's misses (a "cash giveaway", a job "shortlist") showed no sign even to Nano: the follow-up questions cover those.
- On the dev set Nano alone called 5 of 8 everyday messages scams ("tomorrow" as pressure). So code checks every sign
  Nano names: the quote must be in the message and able to show that sign. Dev false alarms went from 5 to 0.
- **Screenshots** are read by Nano through image input, then checked like pasted text: in sets 3 to 7, 31 of 32 were
  read word for word, in 20.9 s for three bubbles (text: about 5 s).
- **How likely:** replaying the saved Nano answers for all 160 messages through today's code, 45 of 96 scams are "very
  likely" from the message alone, so they get no questions; no everyday message is "likely" or above (1 of 64 "possible").

**Real texts** (2026-11-24): 15,493 English scam texts people reported ([IMC'25 smishing dataset](https://github.com/reportsmishing/Smishing-Dataset-IMC25),
Agarwal et al., CC BY 4.0; its privacy tags such as `<URL>` filled with neutral stand-ins) and 4,827 everyday texts
([UCI SMS Spam Collection](https://archive.ics.uci.edu/dataset/228/sms+spam+collection), Almeida and Hidalgo, CC BY 4.0), split in half by a fixed hash. Only the first half was read while tuning; `app/tools/real-sample.py` rebuilds the samples. Each row is the checker before that row's fixes.

| Second half, never tuned on | Code only: scams flagged | **Nano + code: scams flagged** | Called "looks like a scam" | Everyday flagged (Nano + code) |
|---|---|---|---|---|
| All 7,100 scam and 2,468 everyday texts | 65.6% → 68.0% → 68.3% (code-only rounds) | not run (hours of Nano) | 24.9% → 30.9% (code only) | 12 of 2,468 (code only) |
| Sets 1 and 2: 100 + 100 drawn at random | 65 of 100 | **75 of 100** | 39 | 8 of 100 |
| Set 3: 50 + 50 more, after fixing what caused those 8 | 30 of 50 | **32 of 50** | 22 | 2 of 50 |
| Set 4: 50 + 50 more, after the code-only round | 33 of 50 | **34 of 50** | 16 (code only: 10) | 1 of 50 |
| Set 5: 100 + 100 more, after a judge's audit (`check-real5/6.json`) | 67 of 100 | **75 of 100** | 41 (code only: 31) | 3 of 100 "be careful", 0 called a scam |

Nano's 8 false alarms quoted everyday timing ("Wait 2 min"): a quote must now press the reader. 40 held-out business
notices: neither flagged any. **What Nano adds:** on sets 3 to 5 (200 scams) it misses 59 vs code's 70 and calls more
"likely" (41 vs 31); the "no signs" result says about 3 in 10 real scams show none. Judges' cases, each re-tested on a
set written before the fix and scored once: a couch sale by Zelle was "likely a scam" (30 payment-app texts: everyday
called a scam 6/20 → 0, scams flagged 9/10 both times); "Enter your recovery phrase" got nothing (16 wallet-phrase,
code and security-answer texts, `check-secrets-test.json`: scams flagged 3/10 → 9/10, everyday 0/6 both times).

## Run it

Requirements: Node 20+, desktop Chrome 139+ with built-in AI (`chrome://on-device-internals`). Where Chrome can download
Gemini Nano, the first practice offers it, with progress; otherwise, or meanwhile, the cloud or the script plays.

```bash
cd app
npm install
cp .env.example .env.local   # optional: your Firebase web config, needed only for the cloud features
npm run dev                  # http://localhost:5173
npm test                     # engine, privacy guard, message checker and share-link tests
npm run a11y                 # accessibility audit of every screen (needs the dev server)
npm run build:extension      # the Chrome extension, into ../dist-extension (Load unpacked)
```

**Try it: https://bait-cfef0.web.app** in desktop Chrome. Hosted on Firebase (`gemini-3.5-flash-lite`, App Check
enforced; past the free 15 requests a minute, `gemini-3.1-flash-lite`).

## Licence

Apache 2.0. See [LICENSE](LICENSE).
