const ptBR = d3.formatLocale({
  decimal: ',',
  thousands: '.',
  grouping: [3],
  currency: ['US$ ', '']
});

const formatInteger = ptBR.format(',d');
const formatOneDecimal = ptBR.format(',.1f');
const formatTwoDecimals = ptBR.format(',.2f');
const formatDollars = ptBR.format('$,.2f');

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
  repoBars: {
    ariaLabel: 'Taxa de resolução por repositório e modelo. Use as setas para cima e para baixo para '
      + 'percorrer as barras e Enter para filtrar o modelo e o repositório.',
    repoAriaLabel: 'Repositórios. Use as setas para cima e para baixo e Enter para filtrar o repositório.',
    hint: 'Clique numa barra para filtrar o modelo e o repositório, ou no nome para filtrar só o repositório.',
    legend: {
      overall: 'Taxa geral do modelo',
      interval: 'Intervalo de 95% (Wilson)'
    },
    noRuns: 'Nenhuma instância passa pelo filtro de dificuldade atual.',
    tooltip: {
      resolved: 'Resolvidas',
      interval: 'Intervalo de 95%',
      overall: 'Taxa geral do modelo'
    },
    table: {
      caption: 'Taxa de resolução por repositório e modelo, com o intervalo de 95% de Wilson',
      repo: 'Repositório',
      resolved: 'Resolvidas',
      instances: 'Instâncias',
      rate: 'Taxa',
      lower: 'IC 95% inferior',
      upper: 'IC 95% superior',
      overall: 'Taxa geral do modelo',
      highlighted: 'Em destaque'
    }
  },
  modelBars: {
    runs: 'Execuções',
    notAvailable: '—',
    cost: {
      title: 'Custo total (US$)',
      tooltip: 'Custo total',
      tableCaption: 'Custo total por modelo nas execuções filtradas'
    },
    steps: {
      title: 'Mediana de passos',
      tooltip: 'Mediana de passos',
      tableCaption: 'Mediana de passos por modelo nas execuções filtradas'
    }
  },
  parallel: {
    axes: {
      difficulty: 'Dificuldade',
      steps: 'Passos',
      failedCommands: 'Comandos com erro',
      edit: 'Edições do código',
      execute: 'Rodar código',
      test: 'Testes',
      environment: 'Comandos de ambiente',
      patchLines: 'Linhas do patch'
    },
    tableCaption: 'Execuções filtradas com os valores de cada eixo das coordenadas paralelas',
    dragHint: 'Arraste sobre um eixo para selecionar.',
    noRuns: 'Nenhuma execução passa pelos filtros atuais.'
  },
  scatter: {
    dragHint: 'Arraste um retângulo num painel para selecionar.',
    noRuns: 'Nenhuma execução passa pelos filtros atuais.',
    panel: {
      outOfFilter: 'Modelo fora do filtro',
      noRuns: 'Nenhuma execução passa pelos filtros'
    },
    axes: {
      steps: 'Passos (escala log)',
      failedCommands: 'Comandos com erro'
    },
    legend: {
      medianResolved: 'Mediana das que resolveram',
      medianFailed: 'Mediana das que falharam'
    },
    tooltip: {
      steps: 'Passos',
      commands: 'Comandos',
      failedCommands: 'Comandos com erro',
      difficulty: 'Dificuldade'
    },
    table: {
      caption: 'Execuções filtradas com passos, comandos e comandos com erro',
      steps: 'Passos',
      commands: 'Comandos',
      failedCommands: 'Comandos com erro',
      difficulty: 'Dificuldade'
    }
  },
  transitions: {
    nodes: { start: 'Início', end: 'Fim' },
    modelSelector: 'Modelo do grafo',
    threshold: 'Mostrar transições com pelo menos',
    thresholdAria: 'Participação mínima de uma transição para aparecer no grafo',
    singleResult: 'O conjunto só tem execuções com um resultado; as cores de diferença foram desligadas.',
    noRuns: 'Nenhuma execução deste modelo passa pelos filtros atuais.',
    edgeAria: 'Selecionar execuções com esta transição',
    tooltip: {
      resolvedShare: 'Nas que resolveram',
      failedShare: 'Nas que falharam',
      difference: 'Diferença',
      meanPerRun: 'Média por execução',
      count: 'Ocorrências',
      notAvailable: '—'
    },
    classes: {
      resolvedStrong: 'mais nas que resolveram, ≥ 1 p.p.',
      resolved: 'mais nas que resolveram, 0,25 a 1 p.p.',
      neutral: 'diferença menor que 0,25 p.p.',
      failed: 'mais nas que falharam, 0,25 a 1 p.p.',
      failedStrong: 'mais nas que falharam, ≥ 1 p.p.'
    },
    classLegend: 'Diferença (resolveram − falharam):',
    classesShort: {
      resolvedStrong: '≥ +1 p.p.',
      resolved: '+0,25 a +1',
      neutral: 'menos de ±0,25',
      failed: '−0,25 a −1',
      failedStrong: '≤ −1 p.p.'
    },
    widthLegend: 'Espessura: média por execução',
    table: {
      caption: 'Transições visíveis no grafo, com a participação em cada resultado',
      from: 'De',
      to: 'Para',
      meanPerRun: 'Média por execução',
      resolvedShare: '% nas que resolveram',
      failedShare: '% nas que falharam',
      difference: 'Diferença (p.p.)',
      colorClass: 'Classe'
    }
  },
  sequence: {
    ariaLabel: 'Comandos das execuções selecionadas, um retângulo por comando colorido pela etapa',
    instruction: 'Selecione execuções nas coordenadas paralelas, no grafo de transições, no scatterplot '
      + 'ou no mapa de calor para ver os comandos de cada uma.',
    resample: 'Trocar amostra',
    blocks: { resolved: 'Resolveram', failed: 'Falharam' },
    axis: 'Posição do comando',
    errorLegend: 'comando com erro',
    tooltip: {
      position: 'Posição',
      stage: 'Etapa',
      returnCode: 'Código de retorno',
      noCode: 'sem código',
      loading: 'carregando…',
      unavailable: 'texto indisponível'
    },
    table: {
      caption: 'Execuções mostradas na sequência, com o número de comandos por etapa',
      commands: 'Comandos',
      failedCommands: 'Com erro'
    }
  },
  matrix: {
    ariaLabel: 'Resultado de cada modelo em cada instância. Use as setas para percorrer as instâncias e Enter para selecionar as quatro execuções.',
    difficultyBand: 'Dificuldade',
    patchBand: 'Linhas do patch',
    difficultyLegend: 'Dificuldade:',
    patchLegend: 'Barra abaixo: linhas do patch de referência, escala log',
    groupWords: ['nenhum', 'um', 'dois', 'três', 'os quatro resolvem'],
    tooltip: {
      repo: 'Repositório',
      difficulty: 'Dificuldade',
      refLines: 'Linhas do patch de referência'
    },
    outcomes: { resolved: 'resolveu', failed: 'falhou' },
    table: {
      caption: 'Instâncias visíveis no mapa, com o resultado de cada modelo',
      repo: 'Repositório',
      difficulty: 'Dificuldade',
      refLines: 'Linhas do patch',
      modelsResolved: 'Modelos que resolvem'
    }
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

export function formatPercentRounded(fraction) {
  return `${formatInteger(Math.round(fraction * 100))}%`;
}

export function formatDecimal(value) {
  return formatTwoDecimals(value);
}

export function formatPoints(points) {
  const sign = points > 0 ? '+' : points < 0 ? '−' : '';
  return `${sign}${formatTwoDecimals(Math.abs(points))} p.p.`;
}

export function formatCurrency(value) {
  return formatDollars(value);
}

export function formatMedian(value) {
  return Number.isInteger(value) ? formatInteger(value) : formatOneDecimal(value);
}

function joinList(items) {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}

export function formatResolvedOf(resolved, n, rate) {
  const noun = n === 1 ? 'instância' : 'instâncias';
  return `${formatCount(resolved)} de ${formatCount(n)} ${noun} (${formatPercent(rate)})`;
}

export function formatInterval(lower, upper) {
  return `${formatPercent(lower)} a ${formatPercent(upper)}`;
}

export function formatOverallRateLabel(difficultyLabels) {
  return difficultyLabels.length === 0
    ? LABELS.repoBars.tooltip.overall
    : `Taxa do modelo em ${joinList(difficultyLabels)}`;
}

export function formatRepoBarTitle(modelLabel, repo) {
  return `${modelLabel} em ${repo}`;
}

const BAR_FILTER_STATUS = {
  neutral: '',
  active: ' Está no filtro atual.',
  dimmed: ' Fora do filtro atual.'
};

export function formatRepoBarSentence({ modelLabel, bar, overallLabel, overallRate, emphasis, isFiltered }) {
  const action = isFiltered ? 'Enter remove o filtro' : 'Enter filtra este modelo e repositório';
  return `${formatRepoBarTitle(modelLabel, bar.repo)}: ${formatResolvedOf(bar.resolved, bar.n, bar.rate)}, `
    + `intervalo de 95% de ${formatInterval(bar.lower, bar.upper)}. ${overallLabel}: ${formatPercent(overallRate)}.`
    + `${BAR_FILTER_STATUS[emphasis]} ${action}.`;
}

export function formatRepoLabelCursor(repo, n, isFiltered) {
  const action = isFiltered ? 'Enter remove o filtro' : 'Enter filtra este repositório';
  return `${repo}, ${formatCount(n)} ${n === 1 ? 'instância' : 'instâncias'}. ${action}.`;
}

export function formatSmallReposNote(repos, minInstances) {
  if (repos.length === 0) {
    return '';
  }
  const verbs = repos.length === 1 ? 'fica fora do gráfico por ter' : 'ficam fora do gráfico por terem';
  const list = joinList(repos.map((repo) => formatRepoOption(repo.id, repo.count)));
  return `${list} ${verbs} menos de ${formatCount(minInstances)} instâncias.`;
}

export function formatModelTotalRuns(runs) {
  return `${formatCount(runs)} ${runs === 1 ? 'execução' : 'execuções'}`;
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

export function formatSelectionHint({ filteredCount, filteredRate }, { dragHint, noRuns }) {
  if (filteredCount === 0) {
    return noRuns;
  }
  return `${dragHint} ${formatPercent(filteredRate)} das `
    + `${formatCount(filteredCount)} execuções filtradas resolveram.`;
}

export function formatEdgeTitle(fromLabel, toLabel) {
  return `${fromLabel} → ${toLabel}`;
}

export function formatHiddenEdges(hiddenCount, threshold) {
  if (hiddenCount === 0) {
    return 'Todas as transições aparecem.';
  }
  const noun = hiddenCount === 1 ? 'transição abaixo' : 'transições abaixo';
  const verb = hiddenCount === 1 ? 'não aparece' : 'não aparecem';
  return `${formatCount(hiddenCount)} ${noun} de ${formatPercent(threshold)} ${verb}.`;
}

export function formatGraphBase({ count, resolved, failed, modelLabel, fromSelection }) {
  const runs = count === 1 ? 'execução' : 'execuções';
  const scope = fromSelection ? `nas ${formatCount(count)} ${runs} selecionadas` : `em ${formatCount(count)} ${runs}`;
  const resolvedVerb = resolved === 1 ? 'resolveu' : 'resolveram';
  const failedVerb = failed === 1 ? 'falhou' : 'falharam';
  return `Baseado ${scope} de ${modelLabel}: ${formatCount(resolved)} ${resolvedVerb}, `
    + `${formatCount(failed)} ${failedVerb}.`;
}

export function formatSelectionMissesModel(modelLabel) {
  return `Nenhuma execução selecionada é de ${modelLabel}; o grafo mostra todas as filtradas.`;
}

export function formatInstanceShort(instanceName) {
  return instanceName.split('__').pop();
}

export function formatSequenceRowLabel(instanceName, modelId) {
  return `${formatInstanceShort(instanceName)} · ${MODEL_SHORT_LABELS[modelId]}`;
}

export function formatSequenceRowAria(rowLabel, run, expanded) {
  const action = expanded ? 'fecha' : 'abre';
  return `${rowLabel}, ${formatResult(run.resolved).toLowerCase()}, ${formatCount(run.commands)} comandos, `
    + `${formatCount(run.failedCommands)} com erro. Enter ${action} as faixas por categoria.`;
}

export function formatBlockHeader(result, shown, total) {
  const count = shown < total ? `${formatCount(shown)} de ${formatCount(total)}` : formatCount(total);
  return `${LABELS.sequence.blocks[result]} (${count})`;
}

export function formatSequenceSummary(count) {
  return `${formatCount(count)} ${count === 1 ? 'execução selecionada' : 'execuções selecionadas'}`;
}

export function formatSampleNotice(shown, total) {
  return `Mostrando uma amostra de ${formatCount(shown)} das ${formatCount(total)} execuções selecionadas.`;
}

export function formatCommandPosition(position, total) {
  return `${formatCount(position)} de ${formatCount(total)}`;
}

export function formatMatrixGroup(modelsResolved, count) {
  return `${LABELS.matrix.groupWords[modelsResolved]} (${formatCount(count)})`;
}

export function formatMatrixGroupShort(count) {
  return `(${formatCount(count)})`;
}

export function formatInstanceCounter(count, total) {
  const noun = total === 1 ? 'instância' : 'instâncias';
  return count === total ? `${formatCount(total)} ${noun}` : `${formatCount(count)} de ${formatCount(total)} ${noun}`;
}

export function formatModelOutcome(resolved) {
  return resolved ? LABELS.matrix.outcomes.resolved : LABELS.matrix.outcomes.failed;
}

export function formatMatrixCursor(instanceName, outcomes) {
  return `${instanceName}: ${outcomes.map(({ model, resolved }) => `${model} ${formatModelOutcome(resolved)}`).join(', ')}.`;
}

function formatOutcomeMedian(word, outcome) {
  if (outcome === null) {
    return `nenhuma ${word}`;
  }
  return `${word} ${formatMedian(outcome.steps)} passos, ${formatMedian(outcome.failedCommands)} com erro`;
}

export function formatScatterMedians({ resolved, failed }) {
  return `Medianas: ${formatOutcomeMedian('resolveu', resolved)} · ${formatOutcomeMedian('falhou', failed)}`;
}
