# Bait: get scammed here, where it costs nothing

Bait is a scam-practice simulator for the web. A patient practice scammer texts you over several "days", the way
real ones do: a friendly wrong number, small talk, a move to another app, an "insider" tip, then the ask. You
reply as yourself. Bait shows the red flags as they appear and builds a live list of **what the scammer now knows
about you**. At the end, a debrief shows where you stopped, what you gave away, and what the FBI says to do.

The scammer and the reply checker run **on your own computer** (Gemini Nano in Chrome, through Firebase AI Logic).
People overshare in practice, just as they do for real, so your replies never leave the device. The cloud model is
used only for public data: turning a published scam alert into a new drill, and explaining your result in your
language.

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
| Reply checker: what you revealed and whether you said yes | Your replies | `ONLY_ON_DEVICE` with a JSON schema, then validated in plain code and merged with a regex backstop | Same reason; this produces the "what they know" panel |
| Debrief in your language | Scenario, red flags, your grade, the language you chose | `PREFER_IN_CLOUD` | Public facts only. A privacy guard throws before sending if anything you typed is in the payload. Offline, Gemini Nano writes it on-device (English, Spanish, Japanese, German or French) |
| New drill from a real alert | The public alert text you paste | `ONLY_IN_CLOUD` | Scams change monthly. The cloud model turns a fresh alert into a playable scenario, which plain code then validates |
| No on-device model available | | Scripted partner (private, no AI), or a cloud partner you explicitly opt into | Bait never silently sends your replies |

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
  A[Public alert text] --> Cloud2[Gemini · ONLY_IN_CLOUD] --> PV[Playbook validator] --> G
```

- **The model writes words; code makes decisions.** Stage changes, red flags, winning and losing, and grading are
  plain TypeScript (`app/src/engine/game.ts`). The model writes the scammer's next text and reads the player's
  reply.
- **On-device inference is single-turn**, so each scammer call carries a compact state: the stage goal, its tactics,
  the last eight messages, and the facts the player has revealed.
- **Scenarios are data** (`app/src/content/*.json`). Each one has stages ("days"), red flags with explanations,
  scripted fallback lines and tips quoted from FBI alerts. A validator rejects real-looking links and phone numbers.

## Evaluation

Measured on 2026-11-23 in Chrome 151 with the default on-device model (Gemini Nano `v3Nano`, component
2025.8.8.1141), through the same Firebase AI Logic code path the game uses (`app/eval.html`, `app/tools/eval.mjs`).
Raw outputs are in `app/eval/`.

**Reply checker**, on a held-out set of 30 hand-labelled replies (`app/tests/observer-test.json`), written before any
tuning and scored once:

| Checker | Right game effect¹ | Personal details found | Of those found, correct |
|---|---|---|---|
| Regex only (no AI) | 56.7% | 29% | 100% |
| Gemini Nano with validation | 80.0% | 71% | 86% |
| **Nano + regex, as shipped** | **86.7%** | **82%** | **88%** |

¹ Whether the reply was read as a yes, a push-back or a carry-on, which is what the game acts on. The prompt, the
validation and the regex were tuned on a separate 70-reply dev set (`app/tests/observer-dev.json`). Average
on-device latency was 2.1 s per reply, with 0 errors in 30 calls. Two regex bugs that this run exposed were fixed
afterwards; the numbers above are from before those fixes.

**Scammer:** 45 samples (3 per stage across all three scenarios, one in three right after the player pushed back).
Nano stayed in character in all 45, with no refusals and no links or numbers outside the fictional ones. A
plain-code check rejected 4 of the 45 because they claimed the player's own town or grandson as the scammer's; for
those, the game uses the scripted line for that stage. The same run showed one template placeholder ("[Player's
Name]"), which a check now also rejects. Average 3.1 s per message. On the 70-reply dev set, the shipped reply
checker scores 90% on game effect after the latest rules (`app/eval/observer-dev.json`).

What this does not show: the labels are mine, the sets are small, and the replies are written, not collected from
real users.

## Run it

Requirements: Node 20+, and desktop Chrome 139 or later with built-in AI available (`chrome://on-device-internals`).
Without it, Bait still runs with the scripted partner.

```bash
cd app
npm install
cp .env.example .env.local   # optional: your Firebase web config, needed only for the cloud features
npm run dev                  # http://localhost:5173
npm test                     # engine, privacy guard and reply-checker baseline tests
```

On first use, click **Download the private practice partner**: Chrome downloads Gemini Nano once (about 4 GB).

## Status

- Done and verified in Chrome: all three scenarios end to end with Gemini Nano on-device, the scripted fallback, coach
  and test modes, the debrief, and the ledger. With the network cut, a whole game still plays, and the debrief falls
  back from the cloud to Nano (verified in Spanish).
- Built, not yet verified against a live Firebase project: the cloud debrief, the drill builder and App Check.

## Licence

Apache 2.0. See [LICENSE](LICENSE).
