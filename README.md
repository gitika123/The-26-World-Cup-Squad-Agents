# The 26: an AI selection committee for the World Cup

**2nd place, Sports World Cup Hackathon 2026** (Track 4, Sports Business and Operations)

Every World Cup, each federation cuts 60 to 80 eligible players down to 26. The 26 shows the reasoning behind
that cut. Pick a qualified nation and a committee of five AI scouts debates, live, who makes the squad. Every
claim is cited, every citation is checked against real player data, and every dissent is on the record. When a
player is injured, the committee reconvenes and votes on a replacement found by vector similarity.

![Committee mid-debate](the26/e2e/shots/02-committee-mid-debate.png)

## What it does

- **Committee Room.** Five scout agents stream a full 26-player selection over server-sent events, argue the
  contested spots, record dissents and handle an injury what-if with a re-vote.
- **Scout.** Free-text scouting queries ("ball-winning midfielder with elite pressing, under 25") go through an
  input guardrail, intent parsing and a style search over player vectors, and come back as a cited dossier.
- **Explorer.** Browse each nation's player pool with filters, sortable stats and "similar players".
- **Judges Panel.** Live view of every Qdrant query, agent run and guardrail verdict.

## How it works

```
React + Vite + Tailwind
   |  SSE (committee, scout) + JSON (explorer)
   v
FastAPI backend
   1. Enkrypt AI input guardrails (prompt injection and toxicity)
   2. Lyzr agents write each scout's arguments
        -> Qdrant: 2,155 players, named vectors for style, form and durability,
           filtered ranking, Recommend API for injury replacements
   3. Citation verifier checks every [[cite:...]] against the real player rows
   v
Squad board, debate feed, verdict minutes
```

Two layers of safety: Enkrypt AI screens what goes in, and the citation verifier proves what comes out.

## Tech stack

Python, FastAPI, Qdrant, Lyzr AI, Enkrypt AI, Deepgram Aura voices, React, TypeScript, Vite, Tailwind CSS,
Docker, Render.

## Run it

The app runs with no API keys: the committee falls back to template arguments, citation checks run locally and
Qdrant runs embedded on disk. Full setup, including the live sponsor stack, is in
[the26/README.md](the26/README.md).

```bash
cd the26
(cd backend && pip install -r requirements.txt)
(cd frontend && npm install)
python data/generate_dataset.py
python data/ingest.py
./run.sh            # Windows: .\run.ps1
```

Then open http://localhost:5173 and press **Run the demo**.

## Team

Built by Gitika Rath and Aldridge Fonseca.
