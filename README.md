# H000035 Sternberg Working Memory Task

HTML/browser preview of Sternberg Working Memory Task built with `psyflow-web`.
Memory-set generation, old/new probe logic, response scoring, and block/final summary metrics are aligned to local `T000035-sternberg-working-memory`.

## Layout

- `main.ts`: task orchestration
- `config/config.yaml`: declarative config
- `src/controller.ts`: trial material generator and scoring tracker
- `src/run_trial.ts`: trial logic
- `src/utils.ts`: block/overall summary helpers

## Run

From `e:\xhmhc\TaskBeacon\psyflow-web`:

```powershell
npm install
npm run dev
```

Open:

```text
http://127.0.0.1:4173/?task=H000035-sternberg-working-memory
```

