// Console preset-prompt categories from the catalog's own track vocabulary.
// Server-only: the Docker web build does not copy server sources, and Details keeps its existing labels.
// Validate new tracks with the manifest so this view never silently invents a category.
export const TRACK_LABELS = Object.freeze({
  foundations: 'Foundations',
  learn: 'Learn',
  controls: 'Controls',
  a2a: 'Agent to agent',
  hitl: 'Human in the loop',
  demo: 'Demos',
  attacks: 'Attacks',
  tools: 'Tools',
  nhi: 'Federated identity (NHI)',
});
