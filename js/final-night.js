/**
 * Final night — celebratory home hero for a tournament's closing day.
 *
 * Kept in its own file (and wrapping renderHome instead of editing it) so that
 * returning visitors get it on their first load: the service worker serves
 * cached scripts stale-while-revalidate, but a brand-new URL always comes from
 * the network.
 */

const FINAL_NIGHT_TOURNAMENTS = ['28587521-23b3-4610-b042-68755d609bee'];

// Official pool ball colors; each seed plays with its ball number.
const FINAL_NIGHT_BALL_COLORS = {
  1: '#f2b705', 2: '#2563c9', 3: '#d23a2f', 4: '#6a3aa0',
  5: '#ea7a1e', 6: '#1f8a52', 7: '#8a2433', 8: '#0a0a0a'
};

// Bracket shape per format: rounds left to right, seeds per first-round slot.
const FINAL_NIGHT_LAYOUTS = {
  'single-elim-4': {
    rounds: [
      { label: 'Semifinais', ids: ['se-sf1', 'se-sf2'], seeds: [[1, 4], [2, 3]] },
      { label: 'Final', ids: ['se-final'] }
    ],
    third: 'se-third'
  },
  'single-elim-8': {
    rounds: [
      { label: 'Quartas de final', ids: ['se8-qf1', 'se8-qf2', 'se8-qf3', 'se8-qf4'], seeds: [[1, 8], [4, 5], [3, 6], [2, 7]] },
      { label: 'Semifinais', ids: ['se8-sf1', 'se8-sf2'] },
      { label: 'Final', ids: ['se8-final'] }
    ],
    third: 'se8-third'
  }
};

const FINAL_NIGHT_ROUND_NAMES = { 'Quartas de final': 'das quartas', 'Semifinais': 'da semifinal' };
const FINAL_NIGHT_MATCH_NAMES = { 'Quartas de final': 'Quartas', 'Semifinais': 'Semifinal' };

let _finalNightAnimated = false;

function isFinalNight(state) {
  return FINAL_NIGHT_TOURNAMENTS.includes(getActiveTournamentId())
    && state.campeonato.gameType === 'sinuca';
}

function _fnDuplaName(time) {
  if (!time) return '';
  return String(time.nome || '').split('|').map(s => s.trim()).filter(Boolean).join(' | ');
}

// ------------------------------------------------------------------
// View model: plain data, independent from AppState
// ------------------------------------------------------------------

function buildFinalNightView(state) {
  const formatId = state.playoffs.formato;
  const layout = FINAL_NIGHT_LAYOUTS[formatId];
  if (!layout) return null;

  const status = state.campeonato.status;
  const inPlayoffs = status === 'playoffs' || status === 'encerrado';
  const m = inPlayoffs ? (state.playoffs.matches || {}) : {};
  const first = layout.rounds[0];
  const classified = first.ids.length * 2;
  const tabela = inPlayoffs ? [] : AppState.calcularClassificacao(state);

  const seedOf = {};
  if (inPlayoffs) {
    first.ids.forEach((id, i) => {
      if (m[id]) { seedOf[m[id].timeA] = first.seeds[i][0]; seedOf[m[id].timeB] = first.seeds[i][1]; }
    });
  }
  const sideById = id => {
    const t = id ? AppState.getTimeById(state, id) : null;
    return t ? { seed: seedOf[id], name: _fnDuplaName(t), meta: '' } : null;
  };
  const sideBySeed = seed => {
    const r = tabela[seed - 1];
    return r ? { seed, name: _fnDuplaName(r), meta: r.pontos + ' pts' } : null;
  };
  const winnerKey = x => x && x.vencedor ? (x.vencedor === x.timeA ? 'a' : 'b') : null;

  const rounds = layout.rounds.map((round, ri) => ({
    label: round.label,
    matches: round.ids.map((id, mi) => {
      const x = m[id] || {};
      const prev = layout.rounds[ri - 1];
      const fallback = n => prev
        ? 'Vencedor ' + (FINAL_NIGHT_ROUND_NAMES[prev.label] || '') + ' ' + n
        : 'A definir';
      const match = {
        label: round.ids.length > 1 ? FINAL_NIGHT_MATCH_NAMES[round.label] + ' ' + (mi + 1) : round.label,
        a: null, b: null,
        fallbackA: fallback(mi * 2 + 1), fallbackB: fallback(mi * 2 + 2),
        winner: winnerKey(x)
      };
      if (inPlayoffs) {
        match.a = sideById(x.timeA);
        match.b = sideById(x.timeB);
      } else if (ri === 0) {
        match.a = sideBySeed(round.seeds[mi][0]);
        match.b = sideBySeed(round.seeds[mi][1]);
      }
      return match;
    })
  }));

  // Third place: shown when the tournament has the match, or ahead of playoffs
  // when the game type will create it.
  let third = null;
  const gt = getGameType(state.campeonato.gameType);
  if ((inPlayoffs && m[layout.third]) || (!inPlayoffs && gt.thirdPlace)) {
    const x = m[layout.third] || {};
    third = {
      label: 'Disputa de 3º lugar',
      a: inPlayoffs ? sideById(x.timeA) : null,
      b: inPlayoffs ? sideById(x.timeB) : null,
      fallbackA: 'Perdedor da semifinal 1',
      fallbackB: 'Perdedor da semifinal 2',
      winner: winnerKey(x)
    };
  }

  const final = rounds[rounds.length - 1].matches[0];
  const view = {
    mode: 'projection', nome: state.campeonato.nome || 'Campeonato de Sinuca',
    classified, rounds, third, notes: []
  };

  if (inPlayoffs) {
    view.mode = status === 'encerrado' && final.winner ? 'champion' : 'playoffs';
    if (view.mode === 'champion') {
      view.champion = final.winner === 'a' ? final.a : final.b;
      view.runnerUp = final.winner === 'a' ? final.b : final.a;
      if (third && third.winner) view.thirdWinner = third.winner === 'a' ? third.a : third.b;
    }
    return view;
  }

  const pending = state.faseGrupos.partidas.filter(p => p.status === 'pendente').length;
  view.notes.push(pending > 0
    ? 'Confrontos provisórios, pela classificação parcial. Ainda ' + (pending === 1 ? 'falta 1 jogo' : 'faltam ' + pending + ' jogos') + ' da fase de grupos, e as vagas só se confirmam quando os playoffs começarem.'
    : 'Confrontos provisórios, pela classificação atual. As vagas só se confirmam quando os playoffs começarem.');
  const last = tabela[classified - 1], next = tabela[classified];
  if (last && next && last.pontos === next.pontos && last.vitorias === next.vitorias) {
    view.notes.push('A ' + classified + 'ª vaga está empatada em pontos e vitórias. O admin escolhe quem avança.');
  }
  return view;
}

// ------------------------------------------------------------------
// Markup: pure function of the view model
// ------------------------------------------------------------------

function _fnEsc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function _fnBall(n) {
  if (!n) return '<span class="fn-ball is-ghost" aria-hidden="true"></span>';
  return '<span class="fn-ball" style="--ball:' + FINAL_NIGHT_BALL_COLORS[n] + '" aria-hidden="true"><span>' + n + '</span></span>';
}

function _fnSlot(s, fallback, result) {
  if (!s) {
    return '<div class="fn-slot is-empty">' + _fnBall(null) + '<span class="fn-name">' + _fnEsc(fallback || 'A definir') + '</span></div>';
  }
  const cls = 'fn-slot' + (result === 'won' ? ' is-winner' : result === 'lost' ? ' is-out' : '');
  const meta = result === 'won'
    ? '<span class="fn-check" aria-label="Venceu">✓</span>'
    : (s.meta ? '<span class="fn-meta">' + _fnEsc(s.meta) + '</span>' : '');
  return '<div class="' + cls + '">' + _fnBall(s.seed) +
    '<span class="fn-name">' + _fnEsc(s.name) + '</span>' + meta + '</div>';
}

function _fnMatchBox(match, kind) {
  const res = k => match.winner ? (match.winner === k ? 'won' : 'lost') : null;
  return '<div class="fn-match fn-match-' + kind + '" aria-label="' + _fnEsc(match.label) + '">' +
    _fnSlot(match.a, match.fallbackA, res('a')) +
    _fnSlot(match.b, match.fallbackB, res('b')) +
    '</div>';
}

// Same tree as the bracket page: rounds left to right joined by elbow lines,
// the final centered, and the third-place match below it at a lower weight.
function _fnBracket(view) {
  const n = view.rounds.length;
  const columns = [];
  for (let i = 0; i < n; i++) columns.push(i < n - 1 ? 'minmax(0, 1fr) 48px' : 'minmax(0, 1fr)');
  const chip = view.mode === 'projection'
    ? '<span class="fn-chip" title="Pela classificação parcial. Pode mudar até o início dos playoffs.">Provisório</span>'
    : '';

  let html = '<div class="fn-bracket" style="grid-template-columns:' + columns.join(' ') + '">';
  view.rounds.forEach((round, i) => {
    const isFinal = i === n - 1;
    html += '<section class="fn-round' + (isFinal ? ' fn-round-final' : '') + '" style="grid-column:' + (2 * i + 1) + '">' +
      '<div class="fn-phase">' + _fnEsc(round.label) + (i === 0 ? chip : '') + '</div>' +
      '<div class="fn-round-body">' +
      round.matches.map(m => '<div class="fn-cell">' + _fnMatchBox(m, isFinal ? 'final' : 'round') + '</div>').join('') +
      '</div></section>';
    if (!isFinal) {
      const pairs = view.rounds[i + 1].matches.length;
      html += '<div class="fn-link" style="grid-column:' + (2 * i + 2) + '" aria-hidden="true">' +
        '<span class="fn-elbow"></span>'.repeat(pairs) + '</div>';
    }
  });
  if (view.third) {
    html += '<section class="fn-third" style="grid-column:' + (2 * n - 1) + '">' +
      '<div class="fn-phase fn-phase-third">' + _fnEsc(view.third.label) + '</div>' +
      _fnMatchBox(view.third, 'third') + '</section>';
  }
  return html + '</div>';
}

function buildFinalNightHtml(view) {
  let head;
  if (view.mode === 'champion') {
    head = '<p class="fn-overline">Campeões do ' + _fnEsc(view.nome) + '</p>' +
      '<h1 class="fn-title">' + _fnEsc(view.champion.name) + '</h1>' +
      '<p class="fn-sub">Venceram ' + _fnEsc(view.runnerUp ? view.runnerUp.name : '') + ' na final, no happy hour da AMLabs.' +
      (view.thirdWinner ? ' ' + _fnEsc(view.thirdWinner.name) + ' ficaram em 3º.' : '') + '</p>';
  } else {
    const count = view.classified === 8 ? 'oito' : 'quatro';
    const sub = view.mode === 'playoffs'
      ? 'Mata-mata em jogo único. Quem vence avança' + (view.third ? ', e quem perde a semifinal ainda disputa o 3º lugar.' : '.')
      : 'Mata-mata e final hoje, entre um brinde e outro. As ' + count + ' melhores duplas da fase de grupos disputam o título.';
    head = '<p class="fn-overline">Final no happy hour</p>' +
      '<h1 class="fn-title fn-title-name">' + _fnEsc(view.nome) + '</h1>' +
      '<p class="fn-sub">' + sub + '</p>';
  }

  const notes = view.notes && view.notes.length
    ? '<div class="fn-notes">' + view.notes.map(n => '<p>' + _fnEsc(n) + '</p>').join('') + '</div>'
    : '';

  return '<div class="fn fn-mode-' + view.mode + '">' +
    '<div class="fn-eight" aria-hidden="true"><span>8</span></div>' +
    '<header class="fn-head">' + head + '</header>' +
    _fnBracket(view) +
    notes +
    '<button type="button" class="fn-fullscreen" onclick="toggleFinalNightFullscreen()">' +
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>' +
    '<span class="fn-fs-enter">Tela cheia</span><span class="fn-fs-exit">Sair da tela cheia</span>' +
    '</button>' +
    '</div>';
}

// ------------------------------------------------------------------
// Fullscreen (TV at the venue)
// Native Fullscreen API where available; iPhone Safari has none for page
// elements, so there the banner just covers the viewport. On wide screens
// the panel is laid out at a fixed width and scaled to fit the screen.
// ------------------------------------------------------------------

const FINAL_NIGHT_FS_WIDTH = 1280;

function _fnFsContainer() {
  return document.getElementById('finalNight');
}

function _fnIsFullscreen() {
  const c = _fnFsContainer();
  return !!(c && c.classList.contains('is-fullscreen'));
}

function _fnSetFullscreen(on) {
  const c = _fnFsContainer();
  if (!c) return;
  c.classList.toggle('is-fullscreen', on);
  document.documentElement.classList.toggle('fn-fs-lock', on);
  _fnFitFullscreen();
}

function _fnFitFullscreen() {
  const c = _fnFsContainer();
  const panel = c && c.firstElementChild;
  if (!panel) return;
  if (!_fnIsFullscreen()) {
    panel.style.width = '';
    panel.style.transform = '';
    return;
  }
  const wide = window.innerWidth >= 900;
  panel.style.transform = '';
  panel.style.width = wide ? FINAL_NIGHT_FS_WIDTH + 'px' : '100%';
  if (!wide) return;
  const scale = Math.min(window.innerWidth / FINAL_NIGHT_FS_WIDTH, window.innerHeight / panel.offsetHeight);
  panel.style.transform = 'scale(' + scale.toFixed(3) + ')';
}

function toggleFinalNightFullscreen() {
  const c = _fnFsContainer();
  if (!c) return;
  if (_fnIsFullscreen()) {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => _fnSetFullscreen(false));
    else _fnSetFullscreen(false);
    return;
  }
  if (c.requestFullscreen && document.fullscreenEnabled) {
    c.requestFullscreen().then(() => _fnSetFullscreen(true)).catch(() => _fnSetFullscreen(true));
  } else {
    _fnSetFullscreen(true);
  }
}
window.toggleFinalNightFullscreen = toggleFinalNightFullscreen;

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && _fnIsFullscreen()) _fnSetFullscreen(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && _fnIsFullscreen() && !document.fullscreenElement) _fnSetFullscreen(false);
});
window.addEventListener('resize', _fnFitFullscreen);

// ------------------------------------------------------------------
// Hook into the home renderer
// ------------------------------------------------------------------

function renderFinalNight() {
  const container = document.getElementById('finalNight');
  if (!container) return;
  const hero = document.querySelector('#section-home .hero');
  const banner = document.getElementById('championBanner');

  const state = AppState.loadReadOnly();
  const view = isFinalNight(state) ? buildFinalNightView(state) : null;
  if (!view) {
    if (_fnIsFullscreen()) toggleFinalNightFullscreen();
    container.style.display = 'none';
    container.innerHTML = '';
    if (hero) hero.style.display = '';
    return;
  }

  container.innerHTML = buildFinalNightHtml(view);
  container.style.display = 'block';
  if (hero) hero.style.display = 'none';
  if (banner) banner.style.display = 'none';

  // Roll the 8-ball in once per page load; later re-renders come from live updates.
  if (!_finalNightAnimated) {
    container.firstElementChild.classList.add('fn-intro');
    _finalNightAnimated = true;
  }
  _fnFitFullscreen();
}

if (typeof renderHome === 'function') {
  const _renderHomeBase = renderHome;
  // eslint-disable-next-line no-global-assign
  renderHome = function () {
    _renderHomeBase();
    if (getActiveTournamentId()) renderFinalNight();
  };
}
