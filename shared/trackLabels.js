// One label module for the existing Details track picker and Console preset categories.
// Both Docker stages copy this file explicitly; the server does not import the React app.
// Tests validate every catalog track has one unambiguous label.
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
