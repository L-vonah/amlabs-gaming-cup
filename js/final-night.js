/**
 * Final night — celebratory home hero for a tournament's closing day.
 *
 * Kept in its own file (and wrapping renderHome instead of editing it) so that
 * returning visitors get it on their first load: the service worker serves
 * cached scripts stale-while-revalidate, but a brand-new URL always comes from
 * the network.
 */

const FINAL_NIGHT_TOURNAMENTS = ['28587521-23b3-4610-b042-68755d609bee'];

// Official pool ball colors; seeds 1-4 play with balls 1-4.
const FINAL_NIGHT_BALL_COLORS = { 1: '#f2b705', 2: '#2563c9', 3: '#d23a2f', 4: '#6a3aa0' };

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
  const status = state.campeonato.status;
  const view = { mode: 'projection', nome: state.campeonato.nome || 'Campeonato de Sinuca', notes: [] };
  const side = (time, seed, meta) => time ? { seed, name: _fnDuplaName(time), meta: meta || '' } : null;

  if (status === 'playoffs' || status === 'encerrado') {
    const m = state.playoffs.matches || {};
    const seedOf = {};
    if (m['se-sf1']) { seedOf[m['se-sf1'].timeA] = 1; seedOf[m['se-sf1'].timeB] = 4; }
    if (m['se-sf2']) { seedOf[m['se-sf2'].timeA] = 2; seedOf[m['se-sf2'].timeB] = 3; }
    const sideOf = id => id ? side(AppState.getTimeById(state, id), seedOf[id]) : null;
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

  const tabela = AppState.calcularClassificacao(state);
  const seeded = [1, 2, 3, 4].map(seed => {
    const r = tabela[seed - 1];
    return r ? side(r, seed, r.pontos + ' pts') : null;
  });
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

function _fnBall(n) {
  if (!n) return '<span class="fn-ball is-ghost" aria-hidden="true"></span>';
  return '<span class="fn-ball" style="--ball:' + FINAL_NIGHT_BALL_COLORS[n] + '" aria-hidden="true"><span>' + n + '</span></span>';
}

function _fnRow(s, fallback, result) {
  if (!s) {
    return '<li class="fn-row is-empty">' + _fnBall(null) + '<span class="fn-name">' + _fnEsc(fallback || 'A definir') + '</span></li>';
  }
  const cls = 'fn-row' + (result === 'won' ? ' is-winner' : result === 'lost' ? ' is-out' : '');
  const meta = result === 'won' ? 'Venceu' : s.meta;
  return '<li class="' + cls + '">' + _fnBall(s.seed) +
    '<span class="fn-name">' + _fnEsc(s.name) + '</span>' +
    (meta ? '<span class="fn-meta">' + _fnEsc(meta) + '</span>' : '') + '</li>';
}

function _fnColumn(match, extraClass, provisional) {
  const res = k => match.winner ? (match.winner === k ? 'won' : 'lost') : null;
  return '<section class="fn-col ' + (extraClass || '') + '">' +
    '<div class="fn-col-head"><h3 class="fn-col-title">' + _fnEsc(match.label) + '</h3>' +
    (provisional ? '<span class="fn-chip" title="Pela classificação parcial. Pode mudar até o início dos playoffs.">Provisório</span>' : '') +
    '</div><ol class="fn-rows">' +
    _fnRow(match.a, match.fallbackA, res('a')) +
    _fnRow(match.b, match.fallbackB, res('b')) +
    '</ol></section>';
}

function buildFinalNightHtml(view) {
  let head;
  if (view.mode === 'champion') {
    head = '<p class="fn-overline">Campeões do ' + _fnEsc(view.nome) + '</p>' +
      '<h1 class="fn-title">' + _fnEsc(view.champion.name) + '</h1>' +
      '<p class="fn-sub">Venceram ' + _fnEsc(view.runnerUp ? view.runnerUp.name : '') + ' na final, no happy hour da AMLabs.</p>';
  } else {
    const sub = view.mode === 'playoffs'
      ? 'Semifinais em jogo único. Quem vence vai pra final, e a final decide o título.'
      : 'Semifinais e final hoje, entre um brinde e outro. As quatro melhores duplas da fase de grupos disputam o título.';
    head = '<p class="fn-overline">' + _fnEsc(view.nome) + '</p>' +
      '<h1 class="fn-title">Final no happy hour</h1>' +
      '<p class="fn-sub">' + sub + '</p>';
  }

  return '<div class="fn fn-mode-' + view.mode + '">' +
    '<div class="fn-eight" aria-hidden="true"><span>8</span></div>' +
    '<header class="fn-head">' + head + '</header>' +
    _fnBracketAndNotes(view) +
    '</div>';
}

function _fnBracketAndNotes(view) {
  const provisional = view.mode === 'projection';
  const notes = view.notes && view.notes.length
    ? '<div class="fn-notes">' + view.notes.map(n => '<p>' + _fnEsc(n) + '</p>').join('') + '</div>'
    : '';
  return '<div class="fn-bracket">' +
    _fnColumn(view.semis[0], 'fn-col-sf1', provisional) +
    _fnColumn(view.semis[1], 'fn-col-sf2', provisional) +
    _fnColumn(view.final, 'fn-col-final', false) +
    '</div>' +
    notes;
}

// Bracket page version: same bracket on the felt panel, without the hero heading.
function buildFinalNightBracketHtml(view) {
  return '<div class="fn fn-compact fn-mode-' + view.mode + '">' + _fnBracketAndNotes(view) + '</div>';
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

  // Roll the 8-ball in once per page load; later re-renders come from live updates.
  if (!_finalNightAnimated) {
    container.firstElementChild.classList.add('fn-intro');
    _finalNightAnimated = true;
  }
}

function renderFinalNightBracket() {
  const container = document.getElementById('bracketContainer');
  if (!container) return;
  const state = AppState.loadReadOnly();
  if (!isFinalNight(state)) return;

  const isPrePlayoffs = state.campeonato.status === 'configuracao' || state.campeonato.status === 'grupos';
  const sel = document.getElementById('playoffFormatSelect');
  const formatId = isPrePlayoffs ? (sel && sel.value ? sel.value : state.playoffs.formato) : state.playoffs.formato;
  if (formatId !== 'single-elim-4') return;

  container.innerHTML = buildFinalNightBracketHtml(buildFinalNightView(state));
}

if (typeof renderBracket === 'function') {
  const _renderBracketBase = renderBracket;
  // eslint-disable-next-line no-global-assign
  renderBracket = function () {
    _renderBracketBase();
    if (getActiveTournamentId()) renderFinalNightBracket();
  };
}

if (typeof renderHome === 'function') {
  const _renderHomeBase = renderHome;
  // eslint-disable-next-line no-global-assign
  renderHome = function () {
    _renderHomeBase();
    if (getActiveTournamentId()) renderFinalNight();
  };
}
