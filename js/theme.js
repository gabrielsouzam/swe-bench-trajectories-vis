const STAGE_IDS = ['exploration', 'modification', 'verification', 'submission', 'other'];
const DIFF_CLASSES = {
  resolvedStrong: 'resolved-strong',
  resolved: 'resolved',
  neutral: 'neutral',
  failed: 'failed',
  failedStrong: 'failed-strong'
};
const DIFFICULTY_LEVELS = [0, 1, 2];

/**
 * Reads the design tokens declared in tokens.css so views never hard-code colors.
 */
export function readTheme(root = document.documentElement) {
  const styles = getComputedStyle(root);
  const token = (name) => styles.getPropertyValue(`--${name}`).trim();
  const pixels = (name) => parseFloat(token(name));

  return {
    color: {
      resolved: token('color-resolved'),
      failed: token('color-failed'),
      stage: Object.fromEntries(STAGE_IDS.map((id) => [id, token(`color-stage-${id}`)])),
      diff: Object.fromEntries(Object.entries(DIFF_CLASSES)
        .map(([key, suffix]) => [key, token(`color-diff-${suffix}`)])),
      text: token('color-text'),
      textSecondary: token('color-text-secondary'),
      axis: token('color-axis'),
      grid: token('color-grid'),
      surface: token('color-surface'),
      onText: token('color-on-text'),
      difficulty: DIFFICULTY_LEVELS.map((level) => token(`color-difficulty-${level}`))
    },
    size: {
      lineWidth: pixels('mark-line-width'),
      pointSize: pixels('mark-point-size'),
      markGap: pixels('mark-gap'),
      labelFont: pixels('font-size-label')
    },
    fontFamily: token('font-family')
  };
}
