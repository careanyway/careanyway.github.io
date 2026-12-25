// Runs the map page. Phase 1: shows the empty state.
export function start() {
  document.getElementById('app').classList.add('no-data');
  document.getElementById('list').replaceChildren();
  document.getElementById('count').textContent = '0 places';
  document.getElementById('results').removeAttribute('aria-busy');
  document.getElementById('state').innerHTML = `
    <div class="state">
      <span class="state-icon"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.500a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><path d="M12 6.500v6M9 9.500h6"/></svg></span>
      <h2 class="state-title">No places listed yet.</h2>
      <p>We only list places we have personally verified.</p>
    </div>`;
}
