export const MODEL_ORDER = [
  'claude-4-5-opus-high',
  'deepseek-3-2-high',
  'claude-4-5-haiku-high',
  'gpt-5-mini'
];

const DATA_DIR = 'data';
const RUNS_PER_COMMAND_BLOCK = 100;

const commandBlockCache = new Map();

async function fetchJson(path) {
  const response = await fetch(`${DATA_DIR}/${path}`);
  if (!response.ok) {
    throw new Error(`${path}: HTTP ${response.status}`);
  }
  return response.json();
}

function columnsToRows(columns) {
  const keys = Object.keys(columns);
  const length = columns[keys[0]].length;
  return Array.from({ length }, (_, index) => {
    const row = {};
    for (const key of keys) {
      row[key] = columns[key][index];
    }
    return row;
  });
}

function buildRuns(runColumns, instanceById, meta) {
  // runs.json stores model as an index into meta.models, which is alphabetical
  return columnsToRows(runColumns).map((run) => {
    const instance = instanceById.get(run.instance);
    return {
      ...run,
      model: meta.models[run.model].id,
      resolved: run.resolved === 1,
      limitExceeded: run.limitExceeded === 1,
      instanceName: instance.name,
      repo: instance.repo,
      difficultyGroup: instance.difficultyGroup
    };
  });
}

function countReposByInstances(instances) {
  return d3.rollups(instances, (group) => group.length, (instance) => instance.repo)
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => d3.descending(a.count, b.count) || d3.ascending(a.id, b.id));
}

export async function loadData() {
  const [meta, runColumns, instanceColumns, matrix, transitions, stepLimit, sequences] =
    await Promise.all([
      'meta.json',
      'runs.json',
      'instances.json',
      'matrix.json',
      'transitions.json',
      'step-limit.json',
      'sequences.json'
    ].map(fetchJson));

  const instances = columnsToRows(instanceColumns);
  const instanceById = new Map(instances.map((instance) => [instance.id, instance]));
  const runs = buildRuns(runColumns, instanceById, meta);
  const modelById = new Map(meta.models.map((model) => [model.id, model]));

  return {
    meta,
    models: MODEL_ORDER.map((id) => modelById.get(id)),
    runs,
    runById: new Map(runs.map((run) => [run.id, run])),
    instances,
    instanceById,
    repos: countReposByInstances(instances),
    matrix,
    transitions,
    stepLimit,
    sequences
  };
}

export function loadCommandBlock(runId) {
  const block = Math.floor(runId / RUNS_PER_COMMAND_BLOCK);
  if (!commandBlockCache.has(block)) {
    const fileName = `commands/${String(block).padStart(2, '0')}.json`;
    const request = fetchJson(fileName).catch((error) => {
      commandBlockCache.delete(block);
      throw error;
    });
    commandBlockCache.set(block, request);
  }
  return commandBlockCache.get(block);
}
