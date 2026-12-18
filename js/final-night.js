/**
 * Final night — celebratory home hero for a tournament's closing day.
 *
 * Kept in its own file (and wrapping renderHome instead of editing it) so that
 * returning visitors get it on their first load: the service worker serves
 * cached scripts stale-while-revalidate, but a brand-new URL always comes from
 * the network.
 */

const FINAL_NIGHT_TOURNAMENTS = ['28587521-23b3-4610-b042-68755d609bee'];

// Official pool ball colors; seeds 1-4 play with balls 1-4, the final is the 8-ball.
const FINAL_NIGHT_BALL_COLORS = { 1: '#f2b705', 2: '#1d4fb8', 3: '#c62f2a', 4: '#5a2d86', 8: '#141414' };

let _finalNightAnimated = false;

function isFinalNight(state) {
  return FINAL_NIGHT_TOURNAMENTS.includes(getActiveTournamentId())
    && state.campeonato.gameType === 'sinuca';
}

function _fnDuplaName(time) {
  if (!time) return '';
  return String(time.nome || '').split('|').map(s => s.trim()).filter(Boolean).join(' & ');
}

// ------------------------------------------------------------------
// View model: plain data, independent from AppState
// ------------------------------------------------------------------

function buildFinalNightView(state) {
  const tabela = AppState.calcularClassificacao(state);
  const status = state.campeonato.status;
  const view = { mode: 'projection', nome: state.campeonato.nome || 'Campeonato de Sinuca', notes: [] };

  const side = (time, seed, detail) => time ? { seed, name: _fnDuplaName(time), detail } : null;

  if (status === 'playoffs' || status === 'encerrado') {
    const m = state.playoffs.matches || {};
    const t = id => id ? AppState.getTimeById(state, id) : null;
    const seedOf = {};
    if (m['se-sf1']) { seedOf[m['se-sf1'].timeA] = 1; seedOf[m['se-sf1'].timeB] = 4; }
    if (m['se-sf2']) { seedOf[m['se-sf2'].timeA] = 2; seedOf[m['se-sf2'].timeB] = 3; }
    const sideOf = id => side(t(id), seedOf[id], seedOf[id] ? seedOf[id] + 'º da fase de grupos' : '');
    const match = (id, label, fallbackA, fallbackB) => {
      const x = m[id] || {};
      return {
        label,
        a: sideOf(x.timeA), b: sideOf(x.timeB),
        fallbackA, fallbackB,
        winner: x.vencedor ? (x.vencedor === x.timeA ? 'a' : 'b') : null
      };
    };
    view.mode = status === 'encerrado' && m['se-final'] && m['se-final'].vencedor ? 'champion' : 'playoffs';
    view.semis = [match('se-sf1', 'Semifinal 1'), match('se-sf2', 'Semifinal 2')];
    view.final = match('se-final', 'Final', 'Vencedor da semifinal 1', 'Vencedor da semifinal 2');
    if (view.mode === 'champion') {
      const f = view.final;
      view.champion = f.winner === 'a' ? f.a : f.b;
      view.runnerUp = f.winner === 'a' ? f.b : f.a;
    }
    return view;
  }

  const detail = r => r.pontos + ' pts, ' + r.vitorias + (r.vitorias === 1 ? ' vitória' : ' vitórias');
  const seeded = [1, 2, 3, 4].map(seed => tabela[seed - 1] ? side(tabela[seed - 1], seed, detail(tabela[seed - 1])) : null);
  view.semis = [
    { label: 'Semifinal 1', a: seeded[0], b: seeded[3], winner: null },
    { label: 'Semifinal 2', a: seeded[1], b: seeded[2], winner: null }
  ];
  view.final = { label: 'Final', a: null, b: null, fallbackA: 'Vencedor da semifinal 1', fallbackB: 'Vencedor da semifinal 2', winner: null };

  const pending = state.faseGrupos.partidas.filter(p => p.status === 'pendente').length;
  view.notes.push(pending > 0
    ? 'Confrontos provisórios, pela classificação parcial. Ainda ' + (pending === 1 ? 'falta 1 jogo' : 'faltam ' + pending + ' jogos') + ' da fase de grupos, e as vagas só se confirmam quando os playoffs começarem.'
    : 'Confrontos provisórios, pela classificação atual. As vagas só se confirmam quando os playoffs começarem.');
  const fourth = tabela[3], fifth = tabela[4];
  if (fourth && fifth && fourth.pontos === fifth.pontos && fourth.vitorias === fifth.vitorias) {
    view.notes.push('A 4ª vaga está empatada em pontos e vitórias. O admin escolhe quem avança.');
  }
  return view;
}

// ------------------------------------------------------------------
// Markup: pure function of the view model
// ------------------------------------------------------------------

function _fnEsc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function _fnBall(n, extraClass) {
  if (!n) return '<span class="fn-ball is-ghost' + (extraClass ? ' ' + extraClass : '') + '" aria-hidden="true"></span>';
  return '<span class="fn-ball' + (extraClass ? ' ' + extraClass : '') + '" style="--ball:' + FINAL_NIGHT_BALL_COLORS[n] + '" aria-hidden="true"><span>' + n + '</span></span>';
}

function _fnSide(s, fallback, result) {
  const cls = 'fn-side' + (result === 'won' ? ' is-winner' : result === 'lost' ? ' is-out' : '');
  if (!s) {
    return '<div class="fn-side is-empty">' + _fnBall(null) +
      '<div class="fn-side-text"><span class="fn-name">' + _fnEsc(fallback || 'A definir') + '</span></div></div>';
  }
  return '<div class="' + cls + '">' + _fnBall(s.seed) +
    '<div class="fn-side-text"><span class="fn-name">' + _fnEsc(s.name) + '</span>' +
    (s.detail ? '<span class="fn-detail">' + _fnEsc(s.detail) + '</span>' : '') + '</div>' +
    (result === 'won' ? '<span class="fn-tag">Venceu</span>' : '') + '</div>';
}

function _fnMatch(match, extraClass, provisional) {
  const res = k => match.winner ? (match.winner === k ? 'won' : 'lost') : null;
  return '<div class="fn-match ' + (extraClass || '') + (provisional ? ' is-provisional' : '') + '">' +
    '<div class="fn-match-head"><h3 class="fn-match-title">' + _fnEsc(match.label) + '</h3>' +
    (provisional ? '<span class="fn-chip" title="Pela classificação parcial. Pode mudar até o início dos playoffs.">Provisório</span>' : '') +
    '</div>' +
    _fnSide(match.a, match.fallbackA, res('a')) +
    '<div class="fn-cue" aria-hidden="true"></div>' +
    _fnSide(match.b, match.fallbackB, res('b')) +
    '</div>';
}

function buildFinalNightHtml(view) {
  let head;
  if (view.mode === 'champion') {
    head = '<p class="fn-overline">Campeões</p>' +
      '<h1 class="fn-title fn-title-champion">' + _fnEsc(view.champion.name) + '</h1>' +
      '<p class="fn-sub">Venceram ' + _fnEsc(view.runnerUp ? view.runnerUp.name : '') + ' na final do ' + _fnEsc(view.nome) + ', no happy hour da AMLabs.</p>';
  } else {
    const sub = view.mode === 'playoffs'
      ? 'Semifinais em jogo único, e quem vence vai pra final da bola 8.'
      : 'Semifinais e final hoje, entre um brinde e outro. As quatro melhores duplas da fase de grupos disputam o título.';
    head = '<p class="fn-overline">' + _fnEsc(view.nome) + '</p>' +
      '<h1 class="fn-title">Final no happy hour</h1>' +
      '<p class="fn-sub">' + sub + '</p>';
  }

  const finalBlock = '<div class="fn-final">' +
    _fnBall(8, 'fn-ball-eight') +
    _fnMatch(view.final, 'fn-match-final') +
    '</div>';

  const notes = view.notes && view.notes.length
    ? '<div class="fn-notes">' + view.notes.map(n => '<p>' + _fnEsc(n) + '</p>').join('') + '</div>'
    : '';

  return '<div class="fn-table fn-mode-' + view.mode + '">' +
    '<div class="fn-felt">' +
    '<span class="fn-pocket fn-p1"></span><span class="fn-pocket fn-p2"></span><span class="fn-pocket fn-p3"></span>' +
    '<span class="fn-pocket fn-p4"></span><span class="fn-pocket fn-p5"></span><span class="fn-pocket fn-p6"></span>' +
    '<header class="fn-head">' + head + '</header>' +
    '<div class="fn-stage">' +
    _fnMatch(view.semis[0], 'fn-match-sf1', view.mode === 'projection') +
    finalBlock +
    _fnMatch(view.semis[1], 'fn-match-sf2', view.mode === 'projection') +
    '</div>' +
    notes +
    '</div></div>';
}

// ------------------------------------------------------------------
// Hook into the home renderer
// ------------------------------------------------------------------

function renderFinalNight() {
  const container = document.getElementById('finalNight');
  if (!container) return;
  const hero = document.querySelector('#section-home .hero');
  const banner = document.getElementById('championBanner');

  const state = AppState.loadReadOnly();
  if (!isFinalNight(state)) {
    container.style.display = 'none';
    container.innerHTML = '';
    if (hero) hero.style.display = '';
    return;
  }

  container.innerHTML = buildFinalNightHtml(buildFinalNightView(state));
  container.style.display = 'block';
  if (hero) hero.style.display = 'none';
  if (banner) banner.style.display = 'none';

  // Roll the balls in once per page load; later re-renders come from live updates.
  if (!_finalNightAnimated) {
    container.firstElementChild.classList.add('fn-intro');
    _finalNightAnimated = true;
  }
}

if (typeof renderHome === 'function') {
  const _renderHomeBase = renderHome;
  // eslint-disable-next-line no-global-assign
  renderHome = function () {
    _renderHomeBase();
    if (getActiveTournamentId()) renderFinalNight();
  };
}
