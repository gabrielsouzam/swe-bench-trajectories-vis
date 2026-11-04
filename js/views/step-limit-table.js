import { LABELS, formatCount, formatPercent, formatRateAtLimitHeader } from '../labels.js';
import { rateAt } from '../derive/step-limit.js';
import { createTableView } from '../components/table-view.js';

const TABLE_LIMITS = [25, 50, 100, 200];

/**
 * Table view of the step-limit chart: one row per model, with the rate at a few fixed limits.
 */
export function createStepLimitTable(container, { modelLabels, measure, isFiltered }) {
  const labels = LABELS.stepLimit.table;
  const table = createTableView(container, {
    id: 'step-limit-table',
    caption: labels.caption[measure],
    columns: [
      { label: LABELS.tableView.model, value: (curve) => modelLabels.get(curve.model) },
      { label: labels.instances, numeric: true, value: (curve) => formatCount(curve.instances) },
      { label: labels.finalRate, numeric: true, value: (curve) => formatPercent(curve.finalRate) },
      { label: labels.maxObserved, numeric: true, value: (curve) => formatCount(curve.maxObserved) },
      { label: labels.k90, numeric: true, value: (curve) => formatCount(curve.k90) },
      { label: labels.k95, numeric: true, value: (curve) => formatCount(curve.k95) },
      ...TABLE_LIMITS.map((k) => ({
        label: formatRateAtLimitHeader(k), numeric: true, value: (curve) => formatPercent(rateAt(curve, k))
      })),
      {
        label: labels.highlighted,
        value: (curve) => (isFiltered(curve.model) ? LABELS.tableView.yes : LABELS.tableView.no)
      }
    ]
  });
  const caption = d3.select(container).select('#step-limit-table caption');

  return {
    update: table.update,
    setMeasure(nextMeasure) {
      caption.text(labels.caption[nextMeasure]);
    }
  };
}
