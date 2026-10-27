const ptBR = d3.formatLocale({
  decimal: ',',
  thousands: '.',
  grouping: [3],
  currency: ['US$ ', '']
});

const formatInteger = ptBR.format(',d');
const formatOneDecimal = ptBR.format(',.1f');

export const LABELS = {
  filterBar: {
    ariaLabel: 'Filtros',
    models: 'Modelos',
    repo: 'Repositório',
    allRepos: 'Todos os repositórios',
    difficulty: 'Dificuldade',
    clear: 'Limpar filtros'
  },
  result: {
    resolved: 'Resolveu',
    failed: 'Falhou'
  },
  tableView: {
    show: 'ver como tabela',
    hide: 'ocultar tabela',
    instance: 'Instância',
    model: 'Modelo',
    result: 'Resultado',
    selected: 'Selecionada',
    yes: 'sim',
    no: 'não'
  },
  parallel: {
    axes: {
      difficulty: 'Dificuldade',
      steps: 'Passos',
      failedCommands: 'Comandos com erro',
      edit: 'Edições do código',
      test: 'Testes',
      environment: 'Comandos de ambiente',
      patchLines: 'Linhas do patch'
    },
    tableCaption: 'Execuções filtradas com os valores de cada eixo das coordenadas paralelas',
    noRuns: 'Nenhuma execução passa pelos filtros atuais.'
  },
  loadError: 'Não foi possível carregar os dados. Abra a página por um servidor local (python3 -m http.server) em vez de abrir o arquivo diretamente.'
};

export const MODEL_SHORT_LABELS = {
  'claude-4-5-opus-high': 'Opus',
  'deepseek-3-2-high': 'DeepSeek',
  'claude-4-5-haiku-high': 'Haiku',
  'gpt-5-mini': 'GPT-5 mini'
};

export function formatCount(value) {
  return formatInteger(value);
}

export function formatPercent(fraction) {
  return `${formatOneDecimal(fraction * 100)}%`;
}

export function formatRunCounter(count, total) {
  return `${formatCount(count)} de ${formatCount(total)} execuções`;
}

export function formatRepoOption(repo, count) {
  return `${repo} (${formatCount(count)})`;
}

export function formatResult(resolved) {
  return resolved ? LABELS.result.resolved : LABELS.result.failed;
}

export function formatMoveAxisLabel(axisLabel) {
  return `Mover eixo ${axisLabel}: use as setas para a esquerda e para a direita`;
}

export function formatSelectionSummary({ selectedCount, selectedResolved, selectedRate, filteredRate }) {
  const runs = selectedCount === 1 ? 'execução selecionada' : 'execuções selecionadas';
  const resolved = selectedResolved === 1 ? 'resolveu' : 'resolveram';
  const rate = selectedRate === null ? '' : ` (${formatPercent(selectedRate)})`;
  return `${formatCount(selectedCount)} ${runs}, ${formatCount(selectedResolved)} ${resolved}${rate}, `
    + `contra ${formatPercent(filteredRate)} no conjunto filtrado`;
}

export function formatSelectionHint({ filteredCount, filteredRate }) {
  if (filteredCount === 0) {
    return LABELS.parallel.noRuns;
  }
  return `Arraste sobre um eixo para selecionar. ${formatPercent(filteredRate)} das `
    + `${formatCount(filteredCount)} execuções filtradas resolveram.`;
}
