/**
 * Actions — Campeonatos AMLabs
 * All user-triggered event handlers
 */

const REGISTRATION_COOLDOWN_MS = 5000;
const REGISTRATION_MIN_FILL_MS = 1000;
const REGISTRATION_FORM_READY_AT = Date.now();
const REGISTRATION_COOLDOWN_KEY_PREFIX = 'amlabs_reg_last_submit';

// ------------------------------------------------------------------
// Tournament Selection
// ------------------------------------------------------------------

/**
 * Enter a tournament by UUID. Navigates to campeonato.html.
 */
function enterTournament(uuid) {
  setActiveTournamentId(uuid);
  window.location.href = 'campeonato.html';
}
window.enterTournament = enterTournament;

// ------------------------------------------------------------------
// Browser fingerprint — replaces name prompt for audit log identity
// ------------------------------------------------------------------

/**
 * Generates a stable fingerprint for this browser/device.
 * Used in the audit log as the device identifier.
 * @returns {string} e.g. "PC-3A7F1C2B"
 */
function getBrowserFingerprint() {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'top';
  ctx.font = '14px Arial';
  ctx.fillText('fingerprint', 2, 2);
  const canvasData = canvas.toDataURL();

  const data = [
    navigator.userAgent,
    navigator.language,
    screen.width + 'x' + screen.height,
    screen.colorDepth,
    new Date().getTimezoneOffset(),
    navigator.hardwareConcurrency || 'unknown',
    canvasData.slice(-50)
  ].join('|');

  // Simple hash
  let hash = 0;
  for (let i = 0; i < data.length; i++) {
    const char = data.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  const fingerprint = Math.abs(hash).toString(16).toUpperCase().padStart(8, '0').slice(0, 8);
  return 'PC-' + fingerprint;
}

// Cache fingerprint so it's computed only once per session
let _cachedFingerprint = null;
function getDeviceId() {
  if (!_cachedFingerprint) {
    _cachedFingerprint = getBrowserFingerprint();
  }
  return _cachedFingerprint;
}

/**
 * Returns the best identifier for audit log: admin email if logged in, device fingerprint otherwise.
 */
function getAuditUser() {
  if (typeof currentUser !== 'undefined' && currentUser && currentUser.email) {
    return currentUser.email;
  }
  return getDeviceId();
}

// ------------------------------------------------------------------
// Loading state helper
// ------------------------------------------------------------------

function setLoading(btn, loading) {
  if (!btn) return;
  if (loading) {
    btn.classList.add('btn-loading');
    btn.disabled = true;
    btn._origText = btn.textContent;
  } else {
    btn.classList.remove('btn-loading');
    btn.disabled = false;
  }
}

function normalizeRegistrationText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function normalizeLookupKey(value) {
  return normalizeRegistrationText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function getRegistrationCooldownKey() {
  return REGISTRATION_COOLDOWN_KEY_PREFIX + '_' + (getActiveTournamentId() || 'global') + '_' + getDeviceId();
}

function getRemainingRegistrationCooldownMs() {
  try {
    const lastSubmitAt = parseInt(localStorage.getItem(getRegistrationCooldownKey()) || '0', 10);
    if (!lastSubmitAt) return 0;
    return Math.max(0, REGISTRATION_COOLDOWN_MS - (Date.now() - lastSubmitAt));
  } catch (_) {
    return 0;
  }
}

function markRegistrationSubmitted() {
  try {
    localStorage.setItem(getRegistrationCooldownKey(), String(Date.now()));
  } catch (_) {}
}

function getRegistrationSpamBlockReason() {
  const honeypotValue = UI.getFormValue('inputInscWebsite');
  if (honeypotValue) {
    return 'Não foi possível enviar sua inscrição. Recarregue a página e tente novamente.';
  }

  if ((Date.now() - REGISTRATION_FORM_READY_AT) < REGISTRATION_MIN_FILL_MS) {
    return 'Aguarde alguns segundos antes de enviar a inscrição.';
  }

  const cooldownRemaining = getRemainingRegistrationCooldownMs();
  if (cooldownRemaining > 0) {
    return 'Aguarde ' + Math.ceil(cooldownRemaining / 1000) + 's antes de enviar outra inscrição.';
  }

  return '';
}

// ------------------------------------------------------------------
// Teams
// ------------------------------------------------------------------

function submitAddTime() {
  if (!UI.checkAdmin()) { UI.showToast('Voc\u00ea precisa estar logado como admin para editar.', 'error'); return; }

  const state = AppState.load();
  const isDuplas = state.campeonato.teamMode === 'duplas';
  const cor = document.getElementById('inputCorTimo')?.value || UI.getRandomColor();

  if (state.campeonato.status !== 'configuracao' && state.campeonato.status !== 'grupos') {
    UI.showToast('N\u00e3o \u00e9 poss\u00edvel adicionar times durante os playoffs.', 'error');
    return;
  }

  if (isDuplas) {
    const p1 = UI.getFormValue('inputPartTimo');
    const p2 = UI.getFormValue('inputPart2Timo');
    const elP1 = document.getElementById('inputPartTimo');
    const elP2 = document.getElementById('inputPart2Timo');
    if (elP1) elP1.style.borderColor = '';
    if (elP2) elP2.style.borderColor = '';

    if (!p1) {
      if (elP1) elP1.style.borderColor = 'var(--color-loss)';
      UI.showToast('Informe o nome do Participante 1.', 'error');
      return;
    }
    if (!p2) {
      if (elP2) elP2.style.borderColor = 'var(--color-loss)';
      UI.showToast('Informe o nome do Participante 2.', 'error');
      return;
    }

    const alreadyPaired = state.times.some(t =>
      [t.participante, t.participante2].some(p =>
        p && (p.toLowerCase() === p1.toLowerCase() || p.toLowerCase() === p2.toLowerCase())
      )
    );
    if (alreadyPaired) {
      UI.showToast('Um dos participantes j\u00e1 est\u00e1 em uma dupla.', 'error');
      return;
    }

    const novoTime = AppState.pairPlayers(state, p1, p2, cor);
    const partidasAntes = state.faseGrupos.partidas.length;
    if (state.campeonato.status === 'grupos') AppState.regenerarFaseGrupos(state);
    const novasPartidas = state.faseGrupos.partidas.length - partidasAntes;

    AppState.save(state);
    AppState.addAuditLog(getAuditUser(), `Dupla adicionada: "${novoTime.nome}"`, { participante: p1, participante2: p2 });

    UI.clearForm('inputPartTimo', 'inputPart2Timo');
    const colorInput = document.getElementById('inputCorTimo');
    if (colorInput) colorInput.value = UI.getRandomColor();

    const msg = novasPartidas > 0
      ? `Dupla "${novoTime.nome}" adicionada! ${novasPartidas} partidas geradas.`
      : `Dupla "${novoTime.nome}" adicionada!`;
    UI.showToast(msg, 'success');
    Renderers.times();
    if (novasPartidas > 0) Renderers.partidas();
    return;
  }

  // ── Individual flow ──────────────────────────────────────────
  const participante = UI.getFormValue('inputPartTimo');
  const nome = UI.getFormValue('inputNomeTimo');
  let abrev = UI.getFormValue('inputAbrevTimo').replace(/[^A-Za-z]/g, '');

  const elPart = document.getElementById('inputPartTimo');
  const elNome = document.getElementById('inputNomeTimo');
  if (elPart) elPart.style.borderColor = '';
  if (elNome) elNome.style.borderColor = '';

  if (!participante) {
    if (elPart) elPart.style.borderColor = 'var(--color-loss)';
    UI.showToast('Informe o nome do participante.', 'error');
    return;
  }
  if (!nome) {
    if (elNome) elNome.style.borderColor = 'var(--color-loss)';
    UI.showToast('Informe o nome do time.', 'error');
    return;
  }
  if (!abrev) {
    abrev = nome.replace(/[aeiouAEIOU\s]/g, '').slice(0, 3).toUpperCase() || nome.slice(0, 3).toUpperCase();
  }
  if (state.times.some(t => t.nome.toLowerCase() === nome.toLowerCase())) {
    UI.showToast('J\u00e1 existe um time com esse nome.', 'error');
    return;
  }

  const novoTime = AppState.addTime(state, { nome, abreviacao: abrev, cor, participante });
  const partidasAntes = state.faseGrupos.partidas.length;
  if (state.campeonato.status === 'grupos') AppState.regenerarFaseGrupos(state);
  const novasPartidas = state.faseGrupos.partidas.length - partidasAntes;

  AppState.save(state);
  AppState.addAuditLog(getAuditUser(), `Adicionou o time "${nome}" (${participante})`, { abreviacao: abrev, cor, participante });

  UI.clearForm('inputPartTimo', 'inputNomeTimo', 'inputAbrevTimo');
  const colorInput = document.getElementById('inputCorTimo');
  if (colorInput) colorInput.value = UI.getRandomColor();

  const msg = novasPartidas > 0
    ? `Time "${nome}" adicionado! ${novasPartidas} partidas geradas.`
    : `Time "${nome}" adicionado!`;
  UI.showToast(msg, 'success');
  Renderers.times();
  if (novasPartidas > 0) Renderers.partidas();
}

function deleteTime(id) {
  if (!UI.checkAdmin()) { UI.showToast('Voc\u00ea precisa estar logado como admin para editar.', 'error'); return; }
  const state = AppState.load();
  const time = AppState.getTimeById(state, id);
  if (!time) return;

  if (state.campeonato.status === 'playoffs' || state.campeonato.status === 'encerrado') {
    UI.showToast('Não é possível remover times durante os playoffs.', 'error');
    return;
  }

  if (state.campeonato.status === 'grupos') {
    const jogou = state.faseGrupos.partidas.some(
      p => (p.timeA === id || p.timeB === id) && p.status === 'concluida'
    );
    if (jogou) {
      UI.showToast('Não é possível remover um time que já disputou partidas.', 'error');
      return;
    }
  }

  const partidasAntes = state.faseGrupos.partidas.length;
  AppState.removeTime(state, id);
  if (state.campeonato.status === 'grupos') AppState.regenerarFaseGrupos(state);
  const novasPartidas = state.faseGrupos.partidas.length - partidasAntes;

  AppState.save(state);
  AppState.addAuditLog(getAuditUser(), `Removeu o time "${time.nome}"`);
  const msg = novasPartidas < 0
    ? `Time "${time.nome}" removido. ${Math.abs(novasPartidas)} partidas removidas.`
    : `Time "${time.nome}" removido.`;
  UI.showToast(msg, 'info');
  Renderers.times();
  if (state.campeonato.status === 'grupos') Renderers.partidas();
}

// ------------------------------------------------------------------
// Edit Team
// ------------------------------------------------------------------

function openEditTeamModal(id) {
  if (!UI.checkAdmin()) { UI.showToast('Apenas o admin pode editar.', 'error'); return; }
  const state = AppState.load();
  const time = AppState.getTimeById(state, id);
  if (!time) return;

  document.getElementById('editTeamId').value = id;
  document.getElementById('editTeamParticipante').value = time.participante || '';
  document.getElementById('editTeamNome').value = time.nome;
  document.getElementById('editTeamAbrev').value = time.abreviacao;
  document.getElementById('editTeamCor').value = time.cor || '#6c5ce7';

  const p2Group = document.getElementById('editTeamParticipante2Group');
  const p2Input = document.getElementById('editTeamParticipante2');
  if (p2Group && p2Input) {
    if (time.participante2) {
      p2Input.value = time.participante2;
      p2Group.style.display = '';
    } else {
      p2Group.style.display = 'none';
    }
  }

  UI.openModal('modalEditTeam');
}
window.openEditTeamModal = openEditTeamModal;

function saveEditTeam() {
  if (!UI.checkAdmin()) return;
  const id = document.getElementById('editTeamId').value;
  const participante = document.getElementById('editTeamParticipante').value.trim();
  const nome = document.getElementById('editTeamNome').value.trim();
  const abrev = document.getElementById('editTeamAbrev').value.trim().replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3);
  const cor = document.getElementById('editTeamCor').value;

  const inputPart = document.getElementById('editTeamParticipante');
  const inputNome = document.getElementById('editTeamNome');
  inputPart.style.borderColor = '';
  inputNome.style.borderColor = '';

  if (!participante || !nome) {
    if (!participante) inputPart.style.borderColor = 'var(--color-loss)';
    if (!nome) inputNome.style.borderColor = 'var(--color-loss)';
    UI.showToast('Participante e nome do time s\u00e3o obrigat\u00f3rios.', 'error');
    return;
  }

  const state = AppState.load();
  const time = state.times.find(t => t.id === id);
  if (!time) return;

  const oldName = time.nome;
  time.participante = participante;
  time.nome = nome;
  time.abreviacao = abrev || time.abreviacao;
  time.cor = cor;

  AppState.save(state);
  AppState.addAuditLog(getAuditUser(), 'Editou time "' + oldName + '"', { novoNome: nome, participante });
  UI.closeModal('modalEditTeam');
  UI.showToast('Time atualizado!', 'success');
  Renderers.times();
}
window.saveEditTeam = saveEditTeam;

// ------------------------------------------------------------------
// Phase Management
// ------------------------------------------------------------------

function gerarFaseGrupos() {
  if (!UI.checkAdmin()) { UI.showToast('Voc\u00ea precisa estar logado como admin para editar.', 'error'); return; }
  const state = AppState.load();

  if (state.times.length < 5) {
    UI.showToast('Minimo de 5 times para gerar a fase de grupos. Atualmente: ' + state.times.length + ' time' + (state.times.length !== 1 ? 's' : '') + '.', 'error');
    return;
  }

  const ok = AppState.gerarFaseGrupos(state);
  if (!ok) {
    UI.showToast('Erro ao gerar a fase de grupos.', 'error');
    return;
  }

  AppState.save(state);
  AppState.addAuditLog(getAuditUser(), 'Fase de grupos gerada', { totalPartidas: state.faseGrupos.partidas.length, totalTimes: state.times.length });
  UI.showToast(`Fase de grupos gerada! ${state.faseGrupos.partidas.length} partidas criadas.`, 'success');

  // Navigate to classification
  UI.navigateTo('classificacao');
}

function iniciarPlayoffs() {
  if (!UI.checkAdmin()) { UI.showToast('Voc\u00ea precisa estar logado como admin para editar.', 'error'); return; }
  const state = AppState.load();
  const gt = getGameType(state.campeonato.gameType);
  const formatId = typeof getSelectedPlayoffFormatId === 'function' ? getSelectedPlayoffFormatId() : PlayoffFormats.DEFAULT;

  if (!canStartPlayoffs(state)) {
    const msg = gt.requireAllMatches
      ? 'Conclua todos os jogos da fase de grupos primeiro.'
      : 'Verifique se há pelo menos 4 times cadastrados.';
    UI.showToast(msg, 'error');
    return;
  }

  // Warn if there are pending matches and game doesn't require all matches
  if (!gt.requireAllMatches) {
    const pending = state.faseGrupos.partidas.filter(p => p.status === 'pendente').length;
    if (pending > 0) {
      document.getElementById('modalPlayoffsPendentesCount').textContent = pending;
      document.getElementById('modalPlayoffsFormatId').value = formatId;
      UI.openModal('modalPlayoffsPendentes');
      return;
    }
  }

  const format = PlayoffFormats.get(formatId);
  const tabela = AppState.calcularClassificacao(state);

  // Check for ties at cutoff if game type uses admin tiebreaker
  if (gt.tiebreakers.includes('admin')) {
    const tiedGroups = _detectTiesAtCutoff(tabela, format.classified);
    if (tiedGroups.length > 0) {
      _showTiebreakerModal(tiedGroups, tabela, format.classified, formatId);
      return;
    }
  }

  _executeIniciarPlayoffs(state, formatId);
}

// Option B: explicit "force start" for games that require all group matches
// (futebol). Bypasses the pending-matches hard block, but still requires
// enough classified teams and always routes through the confirmation modal.
function forcarIniciarPlayoffs() {
  if (!UI.checkAdmin()) { UI.showToast('Você precisa estar logado como admin para editar.', 'error'); return; }
  const state = AppState.load();
  const formatId = typeof getSelectedPlayoffFormatId === 'function' ? getSelectedPlayoffFormatId() : PlayoffFormats.DEFAULT;
  const format = PlayoffFormats.get(formatId);
  const tabela = AppState.calcularClassificacao(state);

  if (tabela.length < format.classified) {
    UI.showToast('Necessário pelo menos ' + format.classified + ' times na classificação.', 'error');
    return;
  }

  const pending = state.faseGrupos.partidas.filter(p => p.status === 'pendente').length;
  if (pending === 0) {
    // Nada a forçar — segue o fluxo normal.
    iniciarPlayoffs();
    return;
  }

  document.getElementById('modalPlayoffsPendentesCount').textContent = pending;
  document.getElementById('modalPlayoffsFormatId').value = formatId;
  UI.openModal('modalPlayoffsPendentes');
}
window.forcarIniciarPlayoffs = forcarIniciarPlayoffs;

function _detectTiesAtCutoff(tabela, classified) {
  const groups = [];
  let i = 0;
  while (i < tabela.length) {
    let j = i + 1;
    while (j < tabela.length && tabela[j].pontos === tabela[i].pontos && tabela[j].vitorias === tabela[i].vitorias) {
      j++;
    }
    // Check if this tied group spans the cutoff
    if (j > i + 1 && i < classified && j > classified) {
      const slotsAvailable = classified - i;
      groups.push({ players: tabela.slice(i, j), startPos: i + 1, endPos: j, slotsAvailable });
    }
    i = j;
  }
  return groups;
}

let _tiebreakerState = null;

function _showTiebreakerModal(tiedGroups, tabela, classified, formatId) {
  _tiebreakerState = { tiedGroups, tabela, classified, formatId };
  const body = document.getElementById('tiebreakerBody');
  let html = '';

  tiedGroups.forEach((group, gi) => {
    html += `<div class="tiebreaker-group">
      <div class="tiebreaker-group-header">
        Empate nas posi&ccedil;&otilde;es ${group.startPos}-${group.endPos}
        <span class="tiebreaker-slots">${group.players.length} jogadores para ${group.slotsAvailable} vaga${group.slotsAvailable > 1 ? 's' : ''}</span>
      </div>`;
    group.players.forEach(p => {
      html += `<label class="tiebreaker-item">
        <input type="checkbox" data-group="${gi}" data-team="${p.id}" onchange="updateTiebreakerSelection()">
        <span class="tiebreaker-name">${UI.escapeHtml(p.nome)}</span>
        <span class="tiebreaker-stats">${p.pontos}pts ${p.vitorias}V ${p.derrotas}D</span>
      </label>`;
    });
    html += `<div class="tiebreaker-count" id="tiebreakerCount${gi}">Selecionados: 0 de ${group.slotsAvailable}</div></div>`;
  });

  body.innerHTML = html;
  document.getElementById('btnConfirmTiebreaker').disabled = true;
  UI.openModal('modalTiebreaker');
}

function updateTiebreakerSelection() {
  if (!_tiebreakerState) return;
  let allValid = true;
  _tiebreakerState.tiedGroups.forEach((group, gi) => {
    const checked = document.querySelectorAll('input[data-group="' + gi + '"]:checked');
    const count = checked.length;
    const countEl = document.getElementById('tiebreakerCount' + gi);
    if (countEl) countEl.textContent = 'Selecionados: ' + count + ' de ' + group.slotsAvailable;
    if (count !== group.slotsAvailable) allValid = false;
    // Disable unchecked if limit reached
    document.querySelectorAll('input[data-group="' + gi + '"]').forEach(cb => {
      if (!cb.checked) cb.disabled = count >= group.slotsAvailable;
    });
  });
  document.getElementById('btnConfirmTiebreaker').disabled = !allValid;
}

function confirmTiebreaker() {
  if (!_tiebreakerState) return;
  const promotedIds = new Set();
  _tiebreakerState.tiedGroups.forEach((group, gi) => {
    document.querySelectorAll('input[data-group="' + gi + '"]:checked').forEach(cb => {
      promotedIds.add(cb.dataset.team);
    });
  });

  // Reorder tabela: promoted above non-promoted in their group
  const tabela = _tiebreakerState.tabela;
  _tiebreakerState.tiedGroups.forEach(group => {
    const startIdx = group.startPos - 1;
    const groupPlayers = tabela.slice(startIdx, group.endPos);
    const promoted = groupPlayers.filter(p => promotedIds.has(p.id));
    const demoted = groupPlayers.filter(p => !promotedIds.has(p.id));
    tabela.splice(startIdx, groupPlayers.length, ...promoted, ...demoted);
  });

  UI.closeModal('modalTiebreaker');
  const state = AppState.load();
  _executeIniciarPlayoffsWithTabela(state, _tiebreakerState.formatId, tabela);
  _tiebreakerState = null;
}

function _executeIniciarPlayoffs(state, formatId) {
  const format = PlayoffFormats.get(formatId);
  const tabela = AppState.calcularClassificacao(state);
  if (tabela.length < format.classified) {
    UI.showToast('Erro ao iniciar os playoffs. Verifique se h\u00e1 pelo menos ' + format.classified + ' times classificados.', 'error');
    return;
  }
  _executeIniciarPlayoffsWithTabela(state, formatId, tabela);
}

function _executeIniciarPlayoffsWithTabela(state, formatId, tabela) {
  const format = PlayoffFormats.get(formatId);
  const classified = tabela.slice(0, format.classified);
  state.playoffs.formato = format.id;
  state.playoffs.matches = format.defaultMatches({ thirdPlace: thirdPlaceEnabled(state.campeonato.gameType, format) });
  format.generateBracket(classified, state.playoffs.matches);
  state.playoffs.status = 'andamento';
  state.campeonato.status = 'playoffs';

  AppState.save(state);
  AppState.addAuditLog(getAuditUser(), 'Playoffs iniciados (' + format.name + ') com os ' + format.classified + ' classificados');
  UI.showToast('Playoffs iniciados! ' + format.name + ' com os ' + format.classified + ' classificados.', 'success');
  UI.navigateTo('bracket');
}

window.updateTiebreakerSelection = updateTiebreakerSelection;
window.confirmTiebreaker = confirmTiebreaker;

function confirmPlayoffsPendentes() {
  UI.closeModal('modalPlayoffsPendentes');
  const formatId = document.getElementById('modalPlayoffsFormatId').value;
  const state = AppState.load();
  const gt = getGameType(state.campeonato.gameType);
  const tabela = AppState.calcularClassificacao(state);
  const format = PlayoffFormats.get(formatId);
  if (gt.tiebreakers.includes('admin')) {
    const tiedGroups = _detectTiesAtCutoff(tabela, format.classified);
    if (tiedGroups.length > 0) {
      _showTiebreakerModal(tiedGroups, tabela, format.classified, formatId);
      return;
    }
  }
  _executeIniciarPlayoffs(state, formatId);
}
window.confirmPlayoffsPendentes = confirmPlayoffsPendentes;

// ------------------------------------------------------------------
// Group Stage Results — inline calendar form
// ------------------------------------------------------------------

/**
 * Saves a group stage result. Called by the score modal (submitScoreModal).
 * Supports both numeric scores (EA Sports FC) and winner-only (Sinuca).
 */
function saveInlineResult(partidaId, scoreA, scoreB, winnerSide) {
  if (!UI.checkAdmin()) { UI.showToast('Voc\u00ea precisa estar logado como admin para editar.', 'error'); return; }

  const gt = getActiveGameType();

  if (gt.scoreType === 'numeric') {
    if (isNaN(scoreA) || isNaN(scoreB) || scoreA < 0 || scoreB < 0) {
      UI.showToast('Informe placar válido (números não negativos).', 'error');
      return;
    }
    if (gt.maxScore && (scoreA > gt.maxScore || scoreB > gt.maxScore)) {
      UI.showToast('Placar máximo permitido: ' + gt.maxScore + '.', 'error');
      return;
    }
  }

  const state = AppState.load();

  if (state.campeonato.status === 'playoffs' || state.campeonato.status === 'encerrado') {
    UI.showToast('N\u00e3o \u00e9 poss\u00edvel editar partidas da fase de grupos durante os playoffs. Refaça os playoffs primeiro.', 'error');
    return;
  }

  const partida = state.faseGrupos.partidas.find(p => p.id === partidaId);
  if (!partida) {
    UI.showToast('Partida não encontrada.', 'error');
    return;
  }

  const tA = AppState.getTimeById(state, partida.timeA);
  const tB = AppState.getTimeById(state, partida.timeB);

  partida.scoreA = gt.scoreType === 'numeric' ? scoreA : null;
  partida.scoreB = gt.scoreType === 'numeric' ? scoreB : null;
  partida.status = 'concluida';

  // Set vencedor
  if (gt.scoreType === 'numeric') {
    if (scoreA > scoreB) partida.vencedor = partida.timeA;
    else if (scoreB > scoreA) partida.vencedor = partida.timeB;
    else partida.vencedor = null; // draw
  } else {
    partida.vencedor = winnerSide === 'A' ? partida.timeA : partida.timeB;
  }

  AppState.save(state);

  const nomeA = tA ? tA.nome : '?';
  const nomeB = tB ? tB.nome : '?';
  const nomeVencedor = partida.vencedor ? (partida.vencedor === partida.timeA ? nomeA : nomeB) : null;
  const auditStr = gt.auditResultLabel(nomeA, nomeB, scoreA, scoreB, nomeVencedor);
  AppState.addAuditLog(getAuditUser(), 'Registrou resultado: ' + auditStr, { partidaId, scoreA, scoreB, rodada: partida.rodada });
  UI.showToast('Resultado salvo: ' + auditStr, 'success');

  Renderers.classificacao();

  // Check if all matches done — suggest starting playoffs (only if required)
  if (gt.requireAllMatches) {
    const pending = state.faseGrupos.partidas.filter(p => p.status === 'pendente').length;
    if (pending === 0 && state.times.length >= 4) {
      setTimeout(() => {
        UI.showToast('Todos os jogos concluídos! Você pode iniciar os Playoffs.', 'info', 5000);
      }, 500);
    }
  }
}


// ------------------------------------------------------------------
// Playoff Results
// ------------------------------------------------------------------

function savePlayoffResult(matchId, scoreA, scoreB, penaltyWinner, winnerSide) {
  if (!UI.checkAdmin()) { UI.showToast('Voc\u00ea precisa estar logado como admin para editar.', 'error'); return; }

  const gt = getActiveGameType();

  if (gt.scoreType === 'numeric') {
    if (isNaN(scoreA) || isNaN(scoreB) || scoreA < 0 || scoreB < 0) {
      UI.showToast('Informe placar válido.', 'error');
      return;
    }
    if (gt.maxScore && (scoreA > gt.maxScore || scoreB > gt.maxScore)) {
      UI.showToast('Placar máximo permitido: ' + gt.maxScore + '.', 'error');
      return;
    }
  }

  const state = AppState.load();

  const match = state.playoffs.matches ? state.playoffs.matches[matchId] : null;
  const tA = match ? AppState.getTimeById(state, match.timeA) : null;
  const tB = match ? AppState.getTimeById(state, match.timeB) : null;

  let ok;
  if (gt.scoreType !== 'numeric' && winnerSide) {
    // Winner-only: use dummy scores for the registrar function
    ok = AppState.registrarResultadoPlayoff(state, matchId,
      winnerSide === 'A' ? 1 : 0,
      winnerSide === 'B' ? 1 : 0,
      null);
    // Override scores back to null (display only)
    if (ok && match) { match.scoreA = null; match.scoreB = null; }
  } else {
    const effPenalty = gt.penaltyResolution ? penaltyWinner : null;
    ok = AppState.registrarResultadoPlayoff(state, matchId, scoreA, scoreB, effPenalty);
  }

  if (!ok) {
    UI.showToast('Erro ao salvar resultado do playoff.', 'error');
    return;
  }

  AppState.save(state);

  const nomeA = tA ? tA.nome : '?';
  const nomeB = tB ? tB.nome : '?';
  const nomeVencedor = match && match.vencedor ? (match.vencedor === match.timeA ? nomeA : nomeB) : null;
  const auditStr = gt.auditResultLabel(nomeA, nomeB, scoreA, scoreB, nomeVencedor);
  AppState.addAuditLog(getAuditUser(), 'Registrou resultado playoff: ' + auditStr, { matchId });
  UI.showToast('Resultado salvo: ' + auditStr, 'success');
  Renderers.bracket();
  Renderers.home();
}

// ------------------------------------------------------------------
// Reset Match Result
// ------------------------------------------------------------------

function resetMatchResult(matchId) {
  if (!UI.checkAdmin()) { UI.showToast('Você precisa estar logado como admin para editar.', 'error'); return; }
  const state = AppState.loadReadOnly();
  if (matchId.startsWith('rr_') && (state.campeonato.status === 'playoffs' || state.campeonato.status === 'encerrado')) {
    UI.showToast('Não é possível resetar partidas de grupos após o início dos playoffs. Refaça os playoffs primeiro.', 'error');
    return;
  }
  document.getElementById('modalResetPartidaMatchId').value = matchId;
  UI.openModal('modalResetPartida');
}

function executeResetPartida() {
  const matchId = document.getElementById('modalResetPartidaMatchId').value;
  if (!matchId) return;
  UI.closeModal('modalResetPartida');

  const state = AppState.load();

  if (matchId.startsWith('rr_')) {
    const partida = state.faseGrupos.partidas.find(p => p.id === matchId);
    if (!partida) return;
    partida.scoreA = null;
    partida.scoreB = null;
    partida.vencedor = null;
    partida.status = 'pendente';
    AppState.save(state);
    AppState.addAuditLog(getAuditUser(), 'Resetou resultado de partida', { matchId });
    UI.showToast('Resultado resetado.', 'info');
    Renderers.classificacao();
    Renderers.partidas();
  } else {
    const format = PlayoffFormats.getSelected(state);
    const match = state.playoffs.matches && state.playoffs.matches[matchId];
    if (!match) return;
    format.resetDownstream(state.playoffs.matches, matchId);
    match.scoreA = null;
    match.scoreB = null;
    match.vencedor = null;
    match.perdedor = null;
    match.penaltyWinner = null;
    if (state.campeonato.status === 'encerrado') state.campeonato.status = 'playoffs';
    AppState.save(state);
    AppState.addAuditLog(getAuditUser(), 'Resetou resultado de playoff', { matchId });
    UI.showToast('Resultado resetado.', 'info');
    Renderers.bracket();
    Renderers.home();
    Renderers.partidas();
  }
}
window.resetMatchResult = resetMatchResult;
window.executeResetPartida = executeResetPartida;

// ------------------------------------------------------------------
// Reset
// ------------------------------------------------------------------

function confirmReset() {
  UI.openModal('modalReset');
}

async function executeReset() {
  if (!UI.checkAdmin()) { UI.showToast('Você precisa estar logado como admin para editar.', 'error'); return; }
  const current = AppState.load();
  const fresh = AppState.reset();
  fresh.campeonato.nome = current.campeonato.nome;
  fresh.campeonato.gameType = current.campeonato.gameType;
  fresh.campeonato.teamMode = current.campeonato.teamMode;
  await FirestoreService.saveTournament(AppState.convertStateToFirestore(fresh));
  await FirestoreService.clearAllRegistrations();
  UI.closeModal('modalReset');
  UI.showToast('Campeonato reiniciado com sucesso.', 'info');
  location.reload();
}

// ------------------------------------------------------------------
// Export data
// ------------------------------------------------------------------

async function exportData() {
  const state = AppState.load();
  const auditLog = await AppState.loadAuditLog();
  const exportObj = { state, auditLog, exportDate: new Date().toISOString(), version: '2.0' };
  const json = JSON.stringify(exportObj, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `campeonato-amlabs-${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  URL.revokeObjectURL(url);
  UI.showToast('Dados exportados!', 'success');
}

// ------------------------------------------------------------------
// Public Registration
// ------------------------------------------------------------------

async function submitPublicRegistration() {
  const participante = normalizeRegistrationText(UI.getFormValue('inputInscParticipante'));

  if (!participante) {
    UI.showToast('Informe seu nome para identifica\u00e7\u00e3o.', 'error');
    return;
  }
  if (participante.length < 2 || participante.length > 60) {
    UI.showToast('Seu nome deve ter entre 2 e 60 caracteres.', 'error');
    return;
  }

  const state = AppState.load();
  if (state.campeonato.status !== 'configuracao') {
    UI.showToast('Inscricoes encerradas. O campeonato ja comecou.', 'error');
    return;
  }

  const isDuplas = state.campeonato.teamMode === 'duplas';
  const spamBlockReason = getRegistrationSpamBlockReason();
  if (spamBlockReason) {
    UI.showToast(spamBlockReason, 'error');
    return;
  }

  const submitBtn = document.querySelector('#inscricaoFormCard .btn-primary');
  setLoading(submitBtn, true);

  try {
    const registrations = await FirestoreService.loadRegistrations();

    if (isDuplas) {
      // Duplas: inscrição individual — só verifica nome do participante
      const allParticipantes = registrations
        .filter(r => r.status === 'pendente' || r.status === 'aprovado')
        .map(r => normalizeLookupKey(r.participante));
      if (allParticipantes.includes(normalizeLookupKey(participante))) {
        UI.showToast('Ja existe uma inscricao com esse nome.', 'error');
        return;
      }
      await FirestoreService.submitRegistration({
        participante,
        nome: null,
        abreviacao: null,
        cor: null
      });
      AppState.addAuditLog(getAuditUser(), 'Solicitou inscri\u00e7\u00e3o: ' + participante, { participante });
      UI.clearForm('inputInscParticipante', 'inputInscWebsite');
    } else {
      // Individual: fluxo completo com nome de time, abreviação e cor
      const nome = normalizeRegistrationText(UI.getFormValue('inputInscNome'));
      let abrev = normalizeRegistrationText(UI.getFormValue('inputInscAbrev')).replace(/[^A-Za-z]/g, '');
      const cor = document.getElementById('inputInscCor')
        ? document.getElementById('inputInscCor').value
        : UI.getRandomColor();

      if (!nome) {
        UI.showToast('Informe o nome do time.', 'error');
        return;
      }
      if (nome.length < 2 || nome.length > 80) {
        UI.showToast('O nome do time deve ter entre 2 e 80 caracteres.', 'error');
        return;
      }
      if (!abrev) {
        abrev = nome.replace(/[aeiouAEIOU\s]/g, '').slice(0, 3).toUpperCase()
          || nome.slice(0, 3).toUpperCase();
      }
      if (!/^#[0-9A-Fa-f]{6}$/.test(cor)) {
        UI.showToast('Cor do time inválida.', 'error');
        return;
      }

      const allNames = [
        ...state.times.map(t => normalizeLookupKey(t.nome)),
        ...registrations
          .filter(r => r.status === 'pendente')
          .map(r => normalizeLookupKey(r.nome || ''))
      ];
      if (allNames.includes(normalizeLookupKey(nome))) {
        UI.showToast('Ja existe um time ou solicitacao com esse nome.', 'error');
        return;
      }

      await FirestoreService.submitRegistration({
        participante,
        nome,
        abreviacao: abrev.toUpperCase().slice(0, 3),
        cor
      });
      AppState.addAuditLog(getAuditUser(), 'Solicitou inscri\u00e7\u00e3o: ' + nome + ' (' + participante + ')', { abreviacao: abrev, participante });
      UI.clearForm('inputInscParticipante', 'inputInscNome', 'inputInscAbrev', 'inputInscWebsite');
      const colorInput = document.getElementById('inputInscCor');
      if (colorInput) colorInput.value = UI.getRandomColor();
    }

    markRegistrationSubmitted();
    UI.showToast('Solicita\u00e7\u00e3o enviada! Aguarde aprova\u00e7\u00e3o do administrador.', 'success');
    Renderers.inscricoes();
  } finally {
    setLoading(submitBtn, false);
  }
}

async function approveRegistration(id) {
  if (!UI.checkAdmin()) {
    UI.showToast('Apenas o admin pode aprovar.', 'error');
    return;
  }

  const actionBtns = document.querySelectorAll('.btn-approve, .btn-reject');
  actionBtns.forEach(b => setLoading(b, true));

  try {
    const registrations = await FirestoreService.loadRegistrations();
    const reg = registrations.find(r => r.id === id);
    if (!reg) return;

    const state = AppState.load();
    const isDuplas = state.campeonato.teamMode === 'duplas';

    if (isDuplas) {
      // Duplas: apenas admite o jogador ao pool — time será criado no pairing
      await FirestoreService.updateRegistration(id, {
        status: 'aprovado',
        resolvidoEm: new Date().toISOString(),
        resolvidoPor: currentUser ? currentUser.email : 'admin'
      });
      AppState.addAuditLog(getAuditUser(), 'Aprovou jogador: ' + reg.participante);
      UI.showToast('Jogador "' + reg.participante + '" aprovado e adicionado ao pool!', 'success');
    } else {
      AppState.addTime(state, { nome: reg.nome, abreviacao: reg.abreviacao, cor: reg.cor, participante: reg.participante || '' });
      if (state.campeonato.status === 'grupos') AppState.regenerarFaseGrupos(state);
      AppState.save(state);
      await FirestoreService.updateRegistration(id, {
        status: 'aprovado',
        resolvidoEm: new Date().toISOString(),
        resolvidoPor: currentUser ? currentUser.email : 'admin'
      });
      AppState.addAuditLog(getAuditUser(), 'Aprovou inscri\u00e7\u00e3o: ' + reg.nome);
      UI.showToast('Time "' + reg.nome + '" aprovado e adicionado!', 'success');
    }

    Renderers.inscricoes();
    Renderers.times();
  } finally {
    actionBtns.forEach(b => setLoading(b, false));
  }
}

async function rejectRegistration(id) {
  if (!UI.checkAdmin()) {
    UI.showToast('Apenas o admin pode rejeitar.', 'error');
    return;
  }

  const actionBtns = document.querySelectorAll('.btn-approve, .btn-reject');
  actionBtns.forEach(b => setLoading(b, true));

  try {
    const registrations = await FirestoreService.loadRegistrations();
    const reg = registrations.find(r => r.id === id);
    if (!reg) return;

    await FirestoreService.updateRegistration(id, {
      status: 'rejeitado',
      resolvidoEm: new Date().toISOString(),
      resolvidoPor: currentUser ? currentUser.email : 'admin'
    });

    AppState.addAuditLog(
      currentUser ? currentUser.email : getDeviceId(),
      'Rejeitou inscri\u00e7\u00e3o:' + reg.nome
    );

    UI.showToast('Inscri\u00e7\u00e3o de "' + reg.nome + '" rejeitada.', 'info');
    Renderers.inscricoes();
  } finally {
    actionBtns.forEach(b => setLoading(b, false));
  }
}

// ------------------------------------------------------------------
// Reset Playoffs
// ------------------------------------------------------------------

// ------------------------------------------------------------------
// Pairing Board — Duplas
// ------------------------------------------------------------------

function updatePairingSelection() { /* no-op: selection now managed by selectPlayerForPairing */ }

function selectPlayerForPairing(inscId) {
  const card = document.querySelector(`.player-selectable[data-insc-id="${inscId}"]`);
  if (!card) return;

  if (card.classList.contains('selected')) {
    card.classList.remove('selected');
    _refreshPairingBadges();
    return;
  }

  const already = document.querySelectorAll('.player-selectable.selected');
  if (already.length >= 2) return;

  card.classList.add('selected');
  _refreshPairingBadges();

  if (document.querySelectorAll('.player-selectable.selected').length === 2) {
    document.querySelectorAll('.player-selectable').forEach(c => c.classList.add('pairing'));
    setTimeout(() => pairSelectedPlayers(), 380);
  }
}

function _refreshPairingBadges() {
  const selected = [...document.querySelectorAll('.player-selectable.selected')];
  document.querySelectorAll('.player-select-badge').forEach(b => { b.textContent = ''; });
  selected.forEach((card, i) => {
    const badge = card.querySelector('.player-select-badge');
    if (badge) badge.textContent = i + 1;
  });
}

async function pairSelectedPlayers() {
  if (!UI.checkAdmin()) return;
  const selected = [...document.querySelectorAll('.player-selectable.selected')];
  if (selected.length !== 2) {
    UI.showToast('Selecione exatamente 2 jogadores.', 'error');
    return;
  }
  const [p1, p2] = selected.map(c => c.dataset.participante);
  const [id1, id2] = selected.map(c => c.dataset.inscId);

  const state = AppState.load();
  const novoTime = AppState.pairPlayers(state, p1, p2);
  AppState.save(state);

  await Promise.all([
    FirestoreService.updateRegistration(id1, { status: 'pareado', timeId: novoTime.id }),
    FirestoreService.updateRegistration(id2, { status: 'pareado', timeId: novoTime.id })
  ]);

  AppState.addAuditLog(getAuditUser(), `Dupla criada: ${novoTime.nome}`, { participante: p1, participante2: p2 });
  UI.showToast(`Dupla "${novoTime.nome}" criada!`, 'success');
  Renderers.inscricoes();
  Renderers.times();
}

async function shuffleAllPairs() {
  if (!UI.checkAdmin()) return;
  const registrations = await FirestoreService.loadRegistrations();
  const pending = registrations.filter(r => r.status === 'aprovado');

  if (pending.length === 0) {
    UI.showToast('Nenhum jogador dispon\u00edvel para sortear.', 'error');
    return;
  }
  if (pending.length % 2 !== 0) {
    UI.showToast('N\u00famero \u00edmpar de jogadores. Adicione ou remova um participante antes de sortear.', 'error');
    return;
  }

  const shuffled = [...pending];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const state = AppState.load();
  const updates = [];
  for (let i = 0; i < shuffled.length; i += 2) {
    const p1 = shuffled[i];
    const p2 = shuffled[i + 1];
    const novoTime = AppState.pairPlayers(state, p1.participante, p2.participante);
    updates.push({ id: p1.id, timeId: novoTime.id });
    updates.push({ id: p2.id, timeId: novoTime.id });
  }
  AppState.save(state);

  await Promise.all(updates.map(u =>
    FirestoreService.updateRegistration(u.id, { status: 'pareado', timeId: u.timeId })
  ));

  AppState.addAuditLog(getAuditUser(), `Sorteio de duplas: ${updates.length / 2} duplas criadas`);
  UI.showToast(`${updates.length / 2} duplas sorteadas!`, 'success');
  Renderers.inscricoes();
  Renderers.times();
}

async function unpairTeam(teamId) {
  if (!UI.checkAdmin()) return;
  const state = AppState.load();
  const time = AppState.getTimeById(state, teamId);
  if (!time) return;

  if (state.campeonato.status !== 'configuracao') {
    UI.showToast('N\u00e3o \u00e9 poss\u00edvel desfazer duplas ap\u00f3s o in\u00edcio do campeonato.', 'error');
    return;
  }

  const registrations = await FirestoreService.loadRegistrations();
  const paired = registrations.filter(r => r.timeId === teamId);

  AppState.removeTime(state, teamId);
  AppState.save(state);

  await Promise.all(paired.map(r =>
    FirestoreService.updateRegistration(r.id, { status: 'aprovado', timeId: null })
  ));

  AppState.addAuditLog(getAuditUser(), `Dupla desfeita: ${time.nome}`);
  UI.showToast(`Dupla "${time.nome}" desfeita.`, 'info');
  Renderers.inscricoes();
  Renderers.times();
}

window.updatePairingSelection = updatePairingSelection;
window.selectPlayerForPairing = selectPlayerForPairing;
window.pairSelectedPlayers = pairSelectedPlayers;
window.shuffleAllPairs = shuffleAllPairs;
window.unpairTeam = unpairTeam;

function resetPlayoffs() {
  if (!UI.checkAdmin()) {
    UI.showToast('Apenas o admin pode resetar.', 'error');
    return;
  }
  UI.openModal('modalResetPlayoffs');
}

function executeResetPlayoffs() {
  UI.closeModal('modalResetPlayoffs');
  const state = AppState.load();
  state.playoffs = JSON.parse(JSON.stringify(AppState.getDefaultPlayoffs()));
  state.campeonato.status = 'grupos';
  AppState.save(state);
  AppState.addAuditLog(getAuditUser(), 'Resetou os playoffs');
  UI.showToast('Playoffs resetados!', 'success');
  Renderers.bracket();
  Renderers.home();
  Renderers.partidas();
}
window.resetPlayoffs = resetPlayoffs;

// ------------------------------------------------------------------
// Import / Export
// ------------------------------------------------------------------

async function importData(event) {
  if (!UI.checkAdmin()) return;
  const file = event.target.files[0];
  if (!file) return;

  if (file.size > 5 * 1024 * 1024) {
    UI.showToast('Arquivo muito grande. Limite: 5MB.', 'error');
    return;
  }

  try {
    const text = await file.text();
    const data = JSON.parse(text);

    const stateObj = data.state || data;
    if (!stateObj || typeof stateObj !== 'object' ||
        !stateObj.campeonato || typeof stateObj.campeonato !== 'object' ||
        !Array.isArray(stateObj.times) ||
        !stateObj.faseGrupos || typeof stateObj.faseGrupos !== 'object') {
      UI.showToast('Arquivo inválido: estrutura não reconhecida.', 'error');
      return;
    }

    // Save to Firestore via AppState
    AppState.save(stateObj);
    UI.showToast('Dados importados com sucesso!', 'success');
    location.reload();
  } catch (err) {
    console.error('Import error:', err);
    UI.showToast('Erro ao importar: ' + err.message, 'error');
  }
}
