// Review only. Never persist the experiment in saved gardens.
export const meadowPreview =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('meadow') === 'fine';
