# Simulation: four games, four engines, one contract

There is no shared rules engine for these games, so DeckSage cannot have "a
simulator". It has adapters behind one type system in `src/ml/simulation/`:
`DeckList`, `BatchResult`, `Capabilities`, `Refusal`, and a `Simulator`
protocol. A caller asks `for_game(...)` and gets the same result shape whatever
the engine underneath.

Each engine can also be played one decision at a time, by anything that can pick
from a list of options.

## State of each adapter (2026-12-26)

| Game | Engine | Same seed, same game | Simple player against random | Limits |
|---|---|---|---|---|
| Pokémon | `cabt` (kaggle-environments) | no: it shuffles from its own clock | 172-28 | decks need 60 integer card ids; one card pool |
| Magic | Forge 2.0.16 (GPL-3, separate process) | yes | 36-4 | about 14 s to start, then 1 game/s |
| Yu-Gi-Oh! | `ygopro-core` 11.0 (AGPL-3) | yes | 58-2 | local use only; offering it as a service is a licence decision |
| Force of Will | our own, from Comprehensive Rules 13.2 | yes | 400-0 | cards without card-specific text: 109 resonators, 12 magic stones, 5 rulers |

Every adapter reports `available=False` with a reason when its engine is not
installed, and raises `Refusal` for a card it cannot play. It never returns a
zero in place of an answer.

## Playing step by step

```python
from ml.simulation import RandomPlayer, environment, play_batch, simple_player

env = environment("force_of_will")
result = play_batch(env, deck_a, deck_b, [simple_player("force_of_will"), RandomPlayer()], games=20)
env.close()
```

`env.reset(deck_a, deck_b, seed)` returns a `Decision`: whose it is, what kind,
the legal `options`, how many to pick, and `view`, which holds only what that
player may see. `env.step([index])` returns the next `Decision`, or a
`GameOutcome`. `env.repeatable` says whether a seed replays the same game, and
`env.delegated` lists the choices that the engine makes by itself.

`play_batch` swaps seats every game, and each pair of games shares a seed.

| Player | What it does |
|---|---|
| `RandomPlayer` | any legal choice |
| `FirstPlayer` | always the first option |
| `simple_player(game)` | a fixed order of preference, such as land, creature, other spells. It aims at the opponent when it can, even with a card that helps its target |
| `EnginePlayer` | the engine's own AI. Only Forge has one; it beat the simple player 17-3 |

## Setting up the engines

Everything below goes in `data-local/`, which git ignores.

**Pokémon.** `kaggle-environments` pulls heavy optional wheels (`pygame`,
`tensorstore`) that do not build on this machine. The cabt engine itself needs
only `jsonschema` and `requests`:

```sh
python -m venv data-local/simenv
data-local/simenv/bin/pip install jsonschema requests
data-local/simenv/bin/pip install --no-deps kaggle-environments
```

**Magic.** Unpack a [Forge release](https://github.com/Card-Forge/forge/releases)
and set `DECKSAGE_FORGE_JAR` to its `forge-gui-desktop-*-jar-with-dependencies.jar`.
Set `DECKSAGE_JAVA` to the `java` of a JDK; a JRE is not enough, because
`ForgeBridge.java` is compiled when it starts.

**Yu-Gi-Oh!** Clone three repositories, build the first, and set
`DECKSAGE_YGOPRO_DIR` to `data-local/engines`:

```sh
cd data-local/engines
git clone --recursive https://github.com/edo9300/ygopro-core ygocore
git clone https://github.com/ProjectIgnis/CardScripts ygoscripts
git clone https://github.com/ProjectIgnis/BabelCDB ygocdb
../../scripts/simulation/build_ygopro.sh ygocore libocgcore.dylib
```

**Force of Will.** Set `DECKSAGE_FOW_CARDS` to a card list in FoWSim's
`cards.json` format. Card text belongs to its publisher, so none is in this
repository. The engine leaves out standby and refuses any card whose printings
disagree. The TypeScript engine's tests read the same variable.

## Checking an engine

```sh
PYTHONPATH=src data-local/simenv/bin/python scripts/simulation/gate_a.py --game magic
```

Magic, Yu-Gi-Oh! and Force of Will pass. Pokémon fails `determinism` and
`even_mirror`, because its engine takes no seed.

Until 2026-12-26 this page reported that a Pokémon mirror match always went to
seat A. That was a bug in the adapter, which read the engine's winner number
wrongly. Mirror matches between random players split 90-110 over 200 games.

## Contract rules

- A batch result carries `status` and `coverage`. `partial` means the numbers
  exist but some step is unverified; nothing may rank decks on a partial result
  without saying so.
- `DeckList.card_ids` is required whenever the engine addresses cards by id.
  Guessing a mapping would silently play a different deck.
- Measured throughput belongs in the result (`games_per_second`), not in a doc
  that drifts.

## What this cannot establish

A win rate from these engines is a ranking under a named policy, seed panel and
coverage list. It is not a human win rate, not a metagame prediction, and not
evidence that one deck is better in a tournament. `docs/adr/0004-*` sets the
gate any optimisation claim must pass first.
