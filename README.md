# H000035 Sternberg Working Memory Task

HTML/browser preview of Sternberg Working Memory Task built with `psyflow-web`.
Memory-set generation, old/new probe logic, response scoring, and block/final summary metrics are aligned to local `T000035-sternberg-working-memory`.

The web implementation now follows the same architecture as the local psyflow task:

- native `BlockUnit.generate_conditions(...)` for block-level load scheduling
- pure helper-based `TrialSpec` expansion for trial-level memory/probe sampling
- no task-local `controller`, because this task has no adaptive timing or response-window control requirement

## Layout

- `main.ts`: task orchestration
- `config/config.yaml`: declarative config
- `src/run_trial.ts`: trial logic that consumes a concrete trial spec and records trial outcome
- `src/utils.ts`: pure trial-spec helpers plus block/overall summary helpers

## Run

Start the adjacent psyflow-web runner and select `H000035-sternberg-working-memory`. Use Space for the instruction, break and final pages. The reduced export excludes these pages and includes 60 decision rows. Demo rows have `run_mode=demo`.

## Reproduction and scoring

Each block contains ten trials at each load of 3, 5 and 7 letters. The default seed 35035 produces block seeds 69209 and 59813. A separate PythonRandom stream shuffles the pool for each trial, draws the probe class and selects a letter. The old probability of 0.5 gives 28 old and 32 new probes in the default session. The Vitest fixtures compare all 60 ordered sets and probes with the desktop fixtures.

Press F for a member or J for a nonmember. Correct answers earn one point. Errors and omissions earn zero. A timeout leaves RT and correctness null. Accuracy excludes omitted responses and displays a dash if there are no answers. Report omission rate separately. The cumulative score continues across blocks.
