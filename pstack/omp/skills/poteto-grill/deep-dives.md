# Deep Dives (Architecture & Multi-Model)

Read this file only when the user explicitly asks (in their own words, never by skill name) for an architecture design or for several models to weigh in.

## 1. Confirmation Gate

Determine how specific the user's request is:

- **Specific models named** (e.g., asking two named models to each propose a design and compare them) → run directly with those exact seats and task. Do not pad to three seats or pause for another confirmation.
- **General request** (no specific seats/format named) → confirm once before starting:
  1. Restate in 1–2 lines, in the user's words, what they asked for.
  2. State what you will run and what they will get back.
  3. Wait for their yes.

## 2. Branch A: Architecture Design

Run `skill://architect`. That skill escalates large or contested designs to `skill://arena` (multiple models each build a candidate, then one is picked). In your confirmation line, state explicitly whether you will run `architect` (single design) or `arena` (multiple candidates).

- **Main scores by default (no extra judge subagent)**: In `poteto-grill`, whenever multiple architecture candidates are produced (`arena` or a named-model comparison), **skip `arena` Phase C (Cross-judge)**. The main session reads every candidate, scores against the rubric, picks the base, and synthesizes directly. Spawn an external judge subagent only if the user explicitly asks for one.

## 3. Branch B: Several Models (No Ranking, No Merging)

Do not run `skill://arena` or `skill://interrogate`. Spawn `poteto-reviewer-claude`, `poteto-reviewer-gpt`, and `poteto-reviewer-gemini` in a single `task` call with the same brief.

- **Think it over** (user wants ideas on an open question):
  - Brief: the question, what is settled so far, the user's own words on it, and instruction to think independently and return its line of thought.
  - Output: show each seat's thinking separately in plain words, then add one small suggestion of your own.
- **Review** (user wants a draft or existing documents checked):
  - Brief: the draft, the user's own words, and instruction to find problems—unreasonable logic, design flaws, missing architecture, or unasked inventions—each backed by evidence from code, data, or user quotes.
  - Output: explain every problem in plain words through the user's case and attribute which seats found it. Edit the draft only after the user agrees.

### Rejection Loop

When the user rejects a line of thought or finding, send their feedback to the same agents via `write agent://<id>` so they continue from where they stopped. Spawn a fresh agent only if a seat's agent is gone, passing its earlier output in the brief.

## 4. Returning to the Main Workflow

Treat conclusions settled by an architecture or multi-model deep dive as decided. Map them into the five modules and roll through without asking the user to re-confirm them item by item.
