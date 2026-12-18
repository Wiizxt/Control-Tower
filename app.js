// ===========================================================
// CONTROL TOWER SSP34 - app.js (GitHub Pages + 2 JSONs)
// ===========================================================
const STORAGE_DADOS = 'ct_ssp34_dados_v2';
const STORAGE_HIST  = 'ct_ssp34_historico_v2';
const STATUS = ['Planejada', 'Em rota', 'Finalizada', 'Atrasada', 'Cancelada'];
const NUMERICOS = ['orh_planejado', 'orh_real'];

const MAPA = {
  rota_original:  ['rota original', 'rota', 'rota planejada', 'route'],
  rota_otimizada: ['rota otimizada', 'otimizada'],
  cluster:        ['cluster'],
  transportadora: ['transportadora', 'carrier'],
  motorista:      ['motorista', 'driver'],
  placa:          ['placa', 'plate'],
  veiculo:        ['veiculo', 'tipo veiculo', 'vehicle'],
  orh_planejado:  ['orh planejado', 'orh plan', 'orh plan.'],
  orh_real:       ['orh real'],
  eta:            ['eta'],
  status:         ['status'],
  observacao:     ['observacao', 'obs', 'obs.'],
};

const ALIAS = Object.fromEntries(Object.entries(MAPA).map(([k, v]) => [k, v.map(norm)]));

let todasRotas = [];
let eventosHist = [];
let rotasDataAtual = [];
let rotaModalId = null;

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoje = () => new Date().toLocaleDateString('sv-SE');
const agoraHHMM = () => new Date().toTimeString().slice(0, 5);
const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function norm(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

const fmtNum = (n) => (n === null || n === undefined || n === '' || Number.isNaN(Number(n)))
  ? ''
  : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

function fmtDataHora(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString('pt-BR');
}

function toast(texto, erro = false) {
  const el = $('#toast');
  el.textContent = texto;
  el.classList.toggle('erro', erro);
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 3500);
}

// ===========================================================
// NORMALIZAÇÃO E CARGA DOS 2 JSONS
// ===========================================================
function normalizarComentarios(r) {
  const lista = Array.isArray(r.comentarios) ? [...r.comentarios] : [];
  if (!lista.length && r.observacao) {
    lista.push({
      id: uid('cmt'),
      criadoEm: r.atualizadoEm || new Date().toISOString(),
      texto: String(r.observacao).trim(),
    });
  }
  return lista.filter((c) => c && String(c.texto || '').trim());
}

function normalizarRota(r, dataPadrao = hoje()) {
  const data = r.data || r.dt || dataPadrao;
  const rota_original = String(r.rota_original || r.rota || '').trim();
  if (!rota_original) return null;

  const orhPlanRaw = r.orh_planejado ?? r.orhPlan ?? (typeof r.orh === 'number' ? r.orh : null);
  const orhRealRaw = r.orh_real ?? r.orhReal ?? null;
  const stRaw = String(r.status || 'Planejada').trim();
  const status = STATUS.find((s) => norm(s) === norm(stRaw)) || stRaw || 'Planejada';
  const comentarios = normalizarComentarios(r);
  const ultimaObs = comentarios.length ? comentarios[comentarios.length - 1].texto : (r.observacao || null);

  return {
    id: r.id || `${data}__${rota_original}`,
    data,
    rota_original,
    rota_otimizada: r.rota_otimizada ?? r.spr ?? null,
    cluster: r.cluster ?? null,
    transportadora: r.transportadora ?? r.carrier ?? null,
    motorista: r.motorista ?? r.driver ?? null,
    placa: r.placa ?? null,
    veiculo: r.veiculo ?? null,
    orh_planejado: orhPlanRaw === '' || orhPlanRaw == null ? null : Number(orhPlanRaw),
    orh_real: orhRealRaw === '' || orhRealRaw == null ? null : Number(orhRealRaw),
    eta: r.eta ?? null,
    status,
    observacao: ultimaObs,
    comentarios,
  };
}

function normalizarEvento(ev) {
  return {
    id: ev.id || uid('evt'),
    criadoEm: ev.criadoEm || new Date().toISOString(),
    tipo: ev.tipo || 'ALTERACAO',
    data_rota: ev.data_rota || '',
    rota_original: ev.rota_original || '',
    status: ev.status || '',
    detalhe: ev.detalhe || '',
  };
}

async function fetchJSONSeguro(caminho) {
  const res = await fetch(caminho, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Falha ao ler ${caminho} (${res.status})`);
  return res.json();
}

async function carregarArquivosRepo() {
  const [dadosJson, histJson] = await Promise.all([
    fetchJSONSeguro('./dados.json'),
    fetchJSONSeguro('./historico.json').catch(() => ({ eventos: [] })),
  ]);
  const listaRotas = Array.isArray(dadosJson) ? dadosJson : (dadosJson.rotas || []);
  const listaEventos = Array.isArray(histJson) ? histJson : (histJson.eventos || []);
  return {
    rotas: listaRotas.map((r) => normalizarRota(r)).filter(Boolean),
    eventos: listaEventos.map(normalizarEvento),
  };
}

function salvarTudo(origemTexto = 'Salvo no navegador') {
  localStorage.setItem(STORAGE_DADOS, JSON.stringify({
    atualizadoEm: new Date().toISOString(),
    sc: 'SSP34',
    rotas: todasRotas,
  }));
  localStorage.setItem(STORAGE_HIST, JSON.stringify({
    atualizadoEm: new Date().toISOString(),
    sc: 'SSP34',
    eventos: eventosHist,
  }));
  $('#fonte-info').textContent = origemTexto;
}

function registrarEvento(tipo, rotaObj, detalhe) {
  eventosHist.unshift({
    id: uid('evt'),
    criadoEm: new Date().toISOString(),
    tipo,
    data_rota: rotaObj?.data || '',
    rota_original: rotaObj?.rota_original || '',
    status: rotaObj?.status || '',
    detalhe,
  });
}

async function iniciarApp() {
  $('#f-status').innerHTML += STATUS.map((s) => `<option>${s}</option>`).join('');
  if (!$('#f-data').value) $('#f-data').value = hoje();
  if (!$('#imp-data').value) $('#imp-data').value = hoje();

  const salvoDados = localStorage.getItem(STORAGE_DADOS);
  const salvoHist = localStorage.getItem(STORAGE_HIST);

  if (salvoDados) {
    try {
      const d = JSON.parse(salvoDados);
      const h = salvoHist ? JSON.parse(salvoHist) : { eventos: [] };
      todasRotas = (d.rotas || []).map((r) => normalizarRota(r)).filter(Boolean);
      eventosHist = (h.eventos || []).map(normalizarEvento);
      $('#fonte-info').textContent = 'Salvo no navegador';
    } catch {
      const repo = await carregarArquivosRepo();
      todasRotas = repo.rotas;
      eventosHist = repo.eventos;
      $('#fonte-info').textContent = 'dados.json + historico.json';
    }
  } else {
    try {
      const repo = await carregarArquivosRepo();
      todasRotas = repo.rotas;
      eventosHist = repo.eventos;
      $('#fonte-info').textContent = 'dados.json + historico.json';
    } catch (e) {
      todasRotas = [];
      eventosHist = [];
      $('#fonte-info').textContent = 'Sem JSON base';
      toast('Aviso: ' + e.message, true);
    }
  }

  aplicarDataFiltro();
  renderHistorico();
}

function aplicarDataFiltro() {
  const dataSel = $('#f-data').value || hoje();
  rotasDataAtual = todasRotas
    .filter((r) => r.data === dataSel)
    .sort((a, b) =>
      String(a.transportadora || '').localeCompare(String(b.transportadora || '')) ||
      String(a.rota_original || '').localeCompare(String(b.rota_original || ''), 'pt-BR', { numeric: true })
    );
  preencherTransportadoras();
  render();
}

// ===========================================================
// ABAS E DOWNLOAD DOS 2 JSONS
// ===========================================================
$$('#tabs button').forEach((b) => b.addEventListener('click', () => {
  const tab = b.dataset.tab;
  $$('#tabs button').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tab));
  $$('.tab').forEach((sec) => sec.classList.toggle('hidden', sec.id !== 'tab-' + tab));
  if (tab === 'historico') renderHistorico();
}));

function baixarJSON(nomeArquivo, conteudo) {
  const blob = new Blob([JSON.stringify(conteudo, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('#btn-baixar-dados').addEventListener('click', () => {
  baixarJSON('dados.json', {
    atualizadoEm: new Date().toISOString(),
    sc: 'SSP34',
    rotas: todasRotas,
  });
  toast('Baixado dados.json');
});

$('#btn-baixar-hist').addEventListener('click', () => {
  baixarJSON('historico.json', {
    atualizadoEm: new Date().toISOString(),
    sc: 'SSP34',
    eventos: eventosHist,
  });
  toast('Baixado historico.json');
});

$('#btn-reset-base').addEventListener('click', async () => {
  if (!confirm('Descartar alterações locais e recarregar dados.json e historico.json do repositório?')) return;
  localStorage.removeItem(STORAGE_DADOS);
  localStorage.removeItem(STORAGE_HIST);
  const repo = await carregarArquivosRepo();
  todasRotas = repo.rotas;
  eventosHist = repo.eventos;
  $('#fonte-info').textContent = 'dados.json + historico.json';
  aplicarDataFiltro();
  renderHistorico();
  toast('Base restaurada a partir dos arquivos JSON.');
});

// ===========================================================
// PAINEL
// ===========================================================
$('#f-data').addEventListener('change', aplicarDataFiltro);
['#f-transp', '#f-status'].forEach((s) => $(s).addEventListener('change', render));
$('#f-busca').addEventListener('input', render);

function preencherTransportadoras() {
  const sel = $('#f-transp');
  const atual = sel.value;
  const lista = [...new Set(rotasDataAtual.map((r) => r.transportadora).filter(Boolean))].sort();
  sel.innerHTML = '<option value="">Todas as transportadoras</option>' +
    lista.map((t) => `<option>${esc(t)}</option>`).join('');
  if (lista.includes(atual)) sel.value = atual;
}

function statusEfetivo(r) {
  const s = r.status || 'Planejada';
  if (['Finalizada', 'Cancelada', 'Atrasada'].includes(s)) return s;
  if (r.eta && r.data === hoje() && /^\d{1,2}:\d{2}/.test(r.eta)) {
    if (r.eta.padStart(5, '0').slice(0, 5) < agoraHHMM()) return 'Atrasada';
  }
  return s;
}

function textoComentarios(r) {
  return (r.comentarios || []).map((c) => c.texto).join(' | ') || r.observacao || '';
}

function filtradas() {
  const t = $('#f-transp').value;
  const s = $('#f-status').value;
  const q = norm($('#f-busca').value);
  return rotasDataAtual.filter((r) => {
    if (t && r.transportadora !== t) return false;
    if (s && statusEfetivo(r) !== s) return false;
    if (q) {
      const alvo = norm([
        r.rota_original, r.rota_otimizada, r.cluster, r.motorista,
        r.placa, r.transportadora, textoComentarios(r)
      ].join(' '));
      if (!alvo.includes(q)) return false;
    }
    return true;
  });
}

function render() {
  const lista = filtradas();
  renderKpis(lista);
  renderResumo(lista);
  renderTabela(lista);
  $('#contador').textContent = `(${lista.length} de ${rotasDataAtual.length} rotas · ${todasRotas.length} no total)`;
}

function renderKpis(lista) {
  const cont = (st) => lista.filter((r) => statusEfetivo(r) === st).length;
  const soma = (c) => lista.reduce((a, r) => a + (Number(r[c]) || 0), 0);
  const atrasadas = cont('Atrasada');
  const kpis = [
    ['Rotas', lista.length],
    ['Planejadas', cont('Planejada')],
    ['Em rota', cont('Em rota')],
    ['Finalizadas', cont('Finalizada')],
    ['Atrasadas', atrasadas, atrasadas > 0],
    ['ORH planejado', fmtNum(soma('orh_planejado'))],
    ['ORH real', fmtNum(soma('orh_real'))],
  ];
  $('#kpis').innerHTML = kpis.map(([l, v, alerta]) =>
    `<div class="kpi ${alerta ? 'alerta' : ''}"><div class="v">${v}</div><div class="l">${l}</div></div>`
  ).join('');
}

function renderResumo(lista) {
  const grupos = {};
  lista.forEach((r) => {
    const k = r.transportadora || '(sem transportadora)';
    grupos[k] ??= { total: 0, rota: 0, fin: 0, atr: 0, plan: 0, real: 0 };
    const g = grupos[k];
    const st = statusEfetivo(r);
    g.total++;
    if (st === 'Em rota') g.rota++;
    if (st === 'Finalizada') g.fin++;
    if (st === 'Atrasada') g.atr++;
    g.plan += Number(r.orh_planejado) || 0;
    g.real += Number(r.orh_real) || 0;
  });
  const linhas = Object.entries(grupos).sort((a, b) => b[1].atr - a[1].atr);
  $('#tbl-resumo').innerHTML = `
    <thead><tr><th>Transportadora</th><th>Rotas</th><th>Em rota</th><th>Finalizadas</th>
    <th>Atrasadas</th><th>% atraso</th><th>ORH plan.</th><th>ORH real</th></tr></thead>
    <tbody>${linhas.map(([t, g]) => `
      <tr>
        <td><b>${esc(t)}</b></td>
        <td class="num">${g.total}</td>
        <td class="num">${g.rota}</td>
        <td class="num">${g.fin}</td>
        <td class="num ${g.atr ? 'pos' : ''}">${g.atr}</td>
        <td class="num">${g.total ? Math.round((g.atr / g.total) * 100) : 0}%</td>
        <td class="num">${fmtNum(g.plan)}</td>
        <td class="num">${fmtNum(g.real)}</td>
      </tr>`).join('') || '<tr><td colspan="8">Nenhuma rota.</td></tr>'}
    </tbody>`;
}

function renderTabela(lista) {
  $('#tbl-rotas tbody').innerHTML = lista.map((r) => {
    const st = statusEfetivo(r);
    const delta = (r.orh_real != null && r.orh_planejado != null)
      ? Number(r.orh_real) - Number(r.orh_planejado) : null;
    const qtdCmt = (r.comentarios || []).length;
    const resumoCmt = qtdCmt ? `[${qtdCmt}] ${r.comentarios[qtdCmt - 1].texto}` : (r.observacao || '');

    return `
      <tr class="${st === 'Atrasada' ? 'atrasada' : ''}">
        <td><b>${esc(r.rota_original)}</b></td>
        <td>${esc(r.rota_otimizada)}</td>
        <td>${esc(r.cluster)}</td>
        <td>${esc(r.transportadora)}</td>
        <td>${esc(r.motorista)}</td>
        <td>${esc(r.placa)}</td>
        <td>${esc(r.veiculo)}</td>
        <td class="num">${fmtNum(r.orh_planejado)}</td>
        <td class="num">${fmtNum(r.orh_real)}</td>
        <td class="num ${delta > 0 ? 'pos' : ''}">${delta === null ? '' : (delta > 0 ? '+' : '') + fmtNum(delta)}</td>
        <td>${esc(r.eta)}</td>
        <td>
          <select data-status="${esc(r.id)}">${STATUS.map((s) =>
            `<option ${s === (r.status || 'Planejada') ? 'selected' : ''}>${s}</option>`).join('')}</select>
          ${st !== (r.status || 'Planejada') ? `<span class="st st-${st}">${st}</span>` : ''}
        </td>
        <td class="obs ${resumoCmt ? '' : 'vazio'}" data-cmt="${esc(r.id)}"
            title="${esc(textoComentarios(r))}">${resumoCmt ? esc(resumoCmt) : '+ comentário'}</td>
        <td><button class="btn-sec btn-mini" data-del="${esc(r.id)}">✕</button></td>
      </tr>`;
  }).join('') || '<tr><td colspan="14">Nenhuma rota para esta data/filtro.</td></tr>';
}

$('#tbl-rotas').addEventListener('change', (e) => {
  const id = e.target.dataset.status;
  if (!id) return;
  const r = todasRotas.find((x) => String(x.id) === id);
  if (!r) return;
  const anterior = r.status || 'Planejada';
  const novoStatus = e.target.value;
  if (anterior === novoStatus) return;

  r.status = novoStatus;
  registrarEvento('STATUS', r, `Status alterado de "${anterior}" para "${novoStatus}"`);
  salvarTudo();
  aplicarDataFiltro();
  toast('Status atualizado e salvo no histórico.');
});

$('#tbl-rotas').addEventListener('click', (e) => {
  const cmtId = e.target.dataset.cmt;
  const delId = e.target.dataset.del;

  if (cmtId) {
    abrirModalComentarios(cmtId);
    return;
  }

  if (delId) {
    const r = todasRotas.find((x) => String(x.id) === delId);
    if (!r) return;
    if (!confirm(`Apagar a rota ${r.rota_original} (${r.data})?`)) return;
    registrarEvento('EXCLUIDA', r, `Rota removida da lista ativa`);
    todasRotas = todasRotas.filter((x) => String(x.id) !== delId);
    salvarTudo();
    aplicarDataFiltro();
    toast('Rota removida e registrada no histórico.');
  }
});

// ===========================================================
// COMENTÁRIOS POR ROTA
// ===========================================================
function abrirModalComentarios(rotaId) {
  const r = todasRotas.find((x) => String(x.id) === String(rotaId));
  if (!r) return;
  rotaModalId = r.id;
  $('#cmt-titulo').textContent = `Comentários · ${r.rota_original} (${r.data})`;
  renderListaComentarios(r);
  $('#modal-cmt').classList.remove('hidden');
  $('#cmt-texto').focus();
}

function renderListaComentarios(r) {
  const lista = r.comentarios || [];
  $('#cmt-lista').innerHTML = lista.length
    ? lista.map((c) => `
      <div class="cmt-item">
        <div class="cmt-meta"><span>${esc(fmtDataHora(c.criadoEm))}</span></div>
        <div>${esc(c.texto)}</div>
      </div>`).join('')
    : '<p class="hint">Nenhum comentário registrado nesta rota ainda.</p>';
}

$('#form-cmt').addEventListener('submit', (e) => {
  e.preventDefault();
  const texto = $('#cmt-texto').value.trim();
  if (!texto || !rotaModalId) return;
  const r = todasRotas.find((x) => String(x.id) === String(rotaModalId));
  if (!r) return;

  r.comentarios ??= [];
  r.comentarios.push({
    id: uid('cmt'),
    criadoEm: new Date().toISOString(),
    texto,
  });
  r.observacao = texto;

  registrarEvento('COMENTARIO', r, texto);
  salvarTudo();
  $('#cmt-texto').value = '';
  renderListaComentarios(r);
  aplicarDataFiltro();
  toast('Comentário salvo.');
});

$('#cmt-fechar').addEventListener('click', () => {
  rotaModalId = null;
  $('#modal-cmt').classList.add('hidden');
});

$('#modal-cmt').addEventListener('click', (e) => {
  if (e.target.id === 'modal-cmt') {
    rotaModalId = null;
    $('#modal-cmt').classList.add('hidden');
  }
});

// ===========================================================
// COPIAR TABELA
// ===========================================================
$('#btn-copiar').addEventListener('click', async () => {
  const cab = ['Data', 'Rota original', 'Rota otimizada', 'Cluster', 'Transportadora', 'Motorista',
    'Placa', 'Veículo', 'ORH planejado', 'ORH real', 'ETA', 'Status', 'Comentários'];
  const linhas = filtradas().map((r) => [
    r.data, r.rota_original, r.rota_otimizada, r.cluster, r.transportadora, r.motorista,
    r.placa, r.veiculo, fmtNum(r.orh_planejado), fmtNum(r.orh_real), r.eta, statusEfetivo(r), textoComentarios(r)
  ].map((v) => String(v ?? '').replace(/[\t\n]/g, ' ')).join('\t'));
  try {
    await navigator.clipboard.writeText([cab.join('\t'), ...linhas].join('\n'));
    toast(`${linhas.length} linhas copiadas. Cole no Sheets com Ctrl+V.`);
  } catch {
    toast('Não consegui copiar. Verifique a permissão da área de transferência.', true);
  }
});

// ===========================================================
// IMPORTAÇÃO (PLANILHA/TSV/CSV OU JSON DO COLETOR)
// ===========================================================
function paraNumero(v) {
  if (v === '' || v == null) return null;
  if (/^\d{1,3}:\d{2}/.test(String(v))) {
    const [h, m] = String(v).split(':').map(Number);
    return +(h + m / 60).toFixed(2);
  }
  const n = Number(String(v).replace(/\./g, '').replace(',', '.'));
  if (!Number.isNaN(n) && String(v).includes(',')) return n;
  const n2 = Number(v);
  return Number.isNaN(n2) ? null : n2;
}

function parseJSONColetor(texto, dataPadrao) {
  const obj = JSON.parse(texto);
  const data = obj.data || dataPadrao;
  const mapa = new Map();

  if (Array.isArray(obj.plan)) {
    for (const p of obj.plan) {
      if (!p.rota) continue;
      mapa.set(p.rota, normalizarRota({
        data,
        rota_original: p.rota,
        cluster: p.ciclo || p.grupo || null,
        orh_planejado: p.orh != null ? +(Number(p.orh) / 60).toFixed(2) : null,
        status: 'Planejada',
      }, data));
    }
  }

  if (Array.isArray(obj.mon)) {
    for (const m of obj.mon) {
      const rotaOrig = m.rota_original || m.rota || m.id;
      if (!rotaOrig) continue;
      const atual = mapa.get(rotaOrig) || {};
      mapa.set(rotaOrig, normalizarRota({
        ...atual,
        data: m.dt || data,
        rota_original: rotaOrig,
        rota_otimizada: m.spr || atual.rota_otimizada || null,
        cluster: m.cluster || m.ciclo || atual.cluster || null,
        transportadora: m.carrier || atual.transportadora || null,
        motorista: m.driver || atual.motorista || null,
        placa: m.placa || atual.placa || null,
        veiculo: m.veiculo || atual.veiculo || null,
        orh_planejado: m.orh != null ? +(Number(m.orh) / 60).toFixed(2) : atual.orh_planejado ?? null,
        status: m.status || atual.status || 'Em rota',
      }, data));
    }
  }

  if (Array.isArray(obj.rotas)) {
    for (const r of obj.rotas) {
      const normR = normalizarRota(r, data);
      if (normR) mapa.set(normR.rota_original, normR);
    }
  }

  const rows = [...mapa.values()].filter(Boolean);
  if (!rows.length) throw new Error('JSON válido, mas não encontrei rotas em plan, mon ou rotas.');
  return { rows, colunas: Object.keys(rows[0]) };
}

function parseColado(texto) {
  const limpo = texto.trim();
  const dataPadrao = $('#imp-data').value || hoje();
  if (!limpo) throw new Error('Cole o cabeçalho e os dados ou o JSON.');

  if (limpo.startsWith('{') || limpo.startsWith('[')) {
    return parseJSONColetor(limpo, dataPadrao);
  }

  const linhas = limpo.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (linhas.length < 2) throw new Error('Cole o cabeçalho e pelo menos uma linha de dados.');

  const sep = linhas[0].includes('\t') ? '\t' : (linhas[0].includes(';') ? ';' : ',');
  const cab = linhas[0].split(sep).map(norm);

  const idx = {};
  for (const [campo, aliases] of Object.entries(ALIAS)) {
    const i = cab.findIndex((h) => aliases.includes(h));
    if (i >= 0) idx[campo] = i;
  }
  if (idx.rota_original === undefined) {
    throw new Error('Não achei a coluna "Rota original" (ou "Rota") no cabeçalho.');
  }

  const porRota = new Map();
  for (const l of linhas.slice(1)) {
    const cols = l.split(sep);
    const r = { data: dataPadrao };
    for (const [campo, i] of Object.entries(idx)) {
      const v = (cols[i] ?? '').trim();
      r[campo] = NUMERICOS.includes(campo) ? paraNumero(v) : (v || null);
    }
    if (r.status) {
      const ok = STATUS.find((s) => norm(s) === norm(r.status));
      r.status = ok || r.status;
    }
    const normR = normalizarRota(r, dataPadrao);
    if (normR) porRota.set(normR.rota_original, normR);
  }
  return { rows: [...porRota.values()], colunas: Object.keys(idx) };
}

$('#imp-arquivo').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  $('#imp-texto').value = await file.text();
  $('#btn-preview').click();
});

$('#btn-preview').addEventListener('click', () => {
  try {
    const { rows, colunas } = parseColado($('#imp-texto').value);
    const amostra = rows.slice(0, 10);
    $('#imp-preview').innerHTML = `
      <p class="hint"><b>${rows.length}</b> rotas prontas. Colunas: <b>${colunas.join(', ')}</b></p>
      <div class="table-wrap"><table>
        <thead><tr><th>data</th>${colunas.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
        <tbody>${amostra.map((r) => `<tr><td>${esc(r.data)}</td>${colunas.map((c) =>
          `<td>${esc(r[c])}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
      ${rows.length > 10 ? `<p class="hint">Mostrando 10 de ${rows.length}.</p>` : ''}`;
  } catch (err) {
    $('#imp-preview').innerHTML = `<p class="msg erro">${esc(err.message)}</p>`;
  }
});

$('#btn-importar').addEventListener('click', () => {
  let rows;
  try { ({ rows } = parseColado($('#imp-texto').value)); }
  catch (err) { return toast(err.message, true); }

  const indiceExistente = new Map(todasRotas.map((r) => [r.id, r]));
  let criadas = 0;
  let atualizadas = 0;

  for (const novo of rows) {
    const anterior = indiceExistente.get(novo.id);
    if (!anterior) {
      criadas++;
      indiceExistente.set(novo.id, novo);
      continue;
    }
    atualizadas++;
    const comentariosMesclados = [...(anterior.comentarios || [])];
    for (const c of (novo.comentarios || [])) {
      if (!comentariosMesclados.some((x) => x.texto === c.texto && x.criadoEm === c.criadoEm)) {
        comentariosMesclados.push(c);
      }
    }
    const mesclado = { ...anterior, comentarios: comentariosMesclados };
    for (const [k, v] of Object.entries(novo)) {
      if (k !== 'comentarios' && v !== null && v !== undefined && v !== '') {
        mesclado[k] = v;
      }
    }
    if (comentariosMesclados.length) {
      mesclado.observacao = comentariosMesclados[comentariosMesclados.length - 1].texto;
    }
    indiceExistente.set(novo.id, mesclado);
  }

  todasRotas = [...indiceExistente.values()];
  const dataRef = rows[0]?.data || $('#imp-data').value || hoje();
  registrarEvento('IMPORTACAO', { data: dataRef, rota_original: 'LOTE', status: '' },
    `${rows.length} rota(s) processada(s) (${criadas} nova(s), ${atualizadas} atualizada(s))`);

  salvarTudo();
  $('#f-data').value = dataRef;
  aplicarDataFiltro();
  renderHistorico();
  $('#imp-texto').value = '';
  $('#imp-preview').innerHTML = '';
  toast(`${rows.length} rotas salvas e registradas no histórico!`);
});

// ===========================================================
// HISTÓRICO
// ===========================================================
$('#h-data').addEventListener('change', renderHistorico);
$('#h-busca').addEventListener('input', renderHistorico);
$('#btn-limpar-filtro-hist').addEventListener('click', () => {
  $('#h-data').value = '';
  $('#h-busca').value = '';
  renderHistorico();
});

function renderHistorico() {
  const dataFiltro = $('#h-data')?.value || '';
  const q = norm($('#h-busca')?.value || '');

  const lista = eventosHist.filter((ev) => {
    if (dataFiltro && ev.data_rota !== dataFiltro) return false;
    if (q) {
      const alvo = norm([ev.tipo, ev.data_rota, ev.rota_original, ev.status, ev.detalhe].join(' '));
      if (!alvo.includes(q)) return false;
    }
    return true;
  });

  if ($('#hist-contador')) {
    $('#hist-contador').textContent = `(${lista.length} de ${eventosHist.length})`;
  }

  $('#tbl-historico').innerHTML = `
    <thead>
      <tr>
        <th>Quando</th><th>Tipo</th><th>Data rota</th><th>Rota</th><th>Status</th><th>Detalhe</th>
      </tr>
    </thead>
    <tbody>
      ${lista.map((ev) => `
        <tr>
          <td>${esc(fmtDataHora(ev.criadoEm))}</td>
          <td><b>${esc(ev.tipo)}</b></td>
          <td>${esc(ev.data_rota)}</td>
          <td><b>${esc(ev.rota_original)}</b></td>
          <td>${esc(ev.status)}</td>
          <td>${esc(ev.detalhe)}</td>
        </tr>`).join('') || '<tr><td colspan="6">Nenhum registro no histórico.</td></tr>'}
    </tbody>`;
}

iniciarApp();
