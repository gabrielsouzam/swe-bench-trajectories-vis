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
  showTable: 'ver como tabela',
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
