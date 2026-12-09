/**
 * Picks the commands at `positions` (0-based) of one run and joins each with its category.
 * Returns [] when any position is missing, so the intro shows nothing rather than a partial list.
 */
export function pickExampleCommands(commands, code, categories, positions) {
  if (!commands || !code) {
    return [];
  }
  const examples = positions.map((position) => {
    const command = commands[position];
    const category = categories[Number(code[position])];
    if (!command || !category) {
      return null;
    }
    return {
      position,
      text: command[0],
      categoryLabel: category.label,
      stage: category.stage
    };
  });
  return examples.includes(null) ? [] : examples;
}
