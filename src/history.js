// Undo history. Only actions that change the diagram are recorded;
// moving the selection alone is not.

export function createHistory() {
  const past = [];
  return {
    // Run `action`. Keep a copy of the model from before, if the diagram changed.
    run(model, action) {
      const before = structuredClone(model);
      const result = action();
      if (JSON.stringify(before.nodes) !== JSON.stringify(model.nodes)) past.push(before);
      return result;
    },
    // Put back the model from before the last recorded action.
    undo(model) {
      const previous = past.pop();
      if (!previous) return 'Nothing to undo.';
      Object.assign(model, previous);
      return null;
    },
  };
}
