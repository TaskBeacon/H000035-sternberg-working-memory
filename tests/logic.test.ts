import { expect, it } from "vitest";
import { BlockUnit, parsePsyflowConfig, StimBank, TaskSettings, TrialBuilder } from "psyflow-web";
import config from "../config/config.yaml?raw";
import { schedule, summarizeBlock, summarizeOverall } from "../src/utils";
import { run_trial } from "../src/run_trial";

const parsed = parsePsyflowConfig(config, import.meta.url);
const settings = TaskSettings.from_dict(parsed.task_config);
settings.triggers = parsed.trigger_config;

it("matches each native memory set and probe, including the block transition", () => {
  // Each token ends with the probe. The preceding letters are the ordered memory set.
  const plans = [
    "LHDFRD QMHQ MPKFGLTL KLGBPK BMHRPQ MKBQ QHLL QBRM TMBGFRDG TRHBQR DBKLQG HFKMLGRT FPDR KHBLDPRR MRGG BDPP MTDKPR RLDFKMHR LTQKRFHH PKGFRBHM LMTKDM GTFKRBPH LTPDHKQQ RLMKBK HQMF THLPGT LBTDHK DBKRHMFR DBQG GPDD",
    "RDKHLB TRQK MLKQGBFH PQHFKP QRDM KQPGDTRF GFMBLKDF MLGHKQDF MPBDQR RMGQTT KMPP GKTG RDFBKH TRMDKFPB LHKK DRQGBFKT MFGTKQ FGQMDD TMHD KGHBLDTK QFDQ TGQDRB QRGBPMKT KQFF PDQBFH KMGLRPFH HDGKLMQB HLDR DTPF PMBLKH",
  ];
  expect(settings.block_seed).toEqual([69209, 59813]);
  plans.forEach((plan, i) => {
    const block = new BlockUnit({block_id: String(i), block_idx: i, settings})
      .generate_conditions({weights: settings.resolve_condition_weights()});
    const specs = schedule(block.conditions, Number(settings.block_seed[i]),
      settings.letter_pool, Number(settings.probe_old_prob));
    expect(specs.map(t => t.memory_items.join("") + t.probe_item).join(" ")).toBe(plan);
    for (const t of specs) {
      expect(new Set(t.memory_items).size).toBe(t.set_size);
      expect(t.probe_type).toBe(t.memory_items.includes(t.probe_item) ? "old" : "new");
    }
  });
});

it("rejects duplicate symbols, impossible probes, bad probabilities and unknown loads", () => {
  expect(() => schedule(["set3"], 1, [..."ABCA"], .5)).toThrow();
  expect(() => schedule(["set3"], 1, [..."ABC"], .5)).toThrow();
  expect(() => schedule(["set3"], 1, [..."ABCD"], 1.1)).toThrow();
  expect(() => schedule(["set4"], 1, [..."ABCDE"], .5)).toThrow();
});

it("binds both probe classes and all three load triggers", () => {
  const stimBank = new StimBank(parsed.stim_config);
  for (const p of [0, 1]) {
    const labels = ["set3", "set5", "set7"];
    schedule(labels, 1, settings.letter_pool, p).forEach((trialSpec, i) => {
      const trial = new TrialBuilder({block_id: "b", trial_index: i, trial_id: i+1, condition: labels[i]});
      const {units} = run_trial(trial, labels[i], {settings, stimBank, trialSpec, block_id: "b",
        block_idx: 0, task_state: {total_score: 0}}).build();
      expect(units.map(u => u.onset_trigger)).toEqual([23 + 2*i, 30, 40, null, expect.any(Function), 60]);
      expect(units[2].response_cfg).toMatchObject({
        correct_keys: [p ? "f" : "j"], response_trigger: {f: 41, j: 42}, timeout_trigger: 43
      });
    });
  }
});

it("keeps omissions out of accuracy and carries cumulative points across blocks", () => {
  const rows = [
    {block_id: "a", probe_timed_out: false, is_correct: true, score_after: 1},
    {block_id: "a", probe_timed_out: false, is_correct: false, score_after: 1},
    {block_id: "b", probe_timed_out: true, is_correct: null, score_after: 1},
  ];
  expect(summarizeBlock(rows, "b")).toMatchObject({accuracy: null, accuracy_pct: "—", score_after: 1});
  expect(summarizeOverall(rows)).toMatchObject({accuracy: .5, total_trials: 3, answered: 2, score_after: 1});
});
