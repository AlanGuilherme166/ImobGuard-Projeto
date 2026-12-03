const $ = id => document.getElementById(id);

// w = consumo típico (W); t = [temp normal, temp com falha, rótulo]
const APPS = [
  {id:'ac',     nome:'Ar-condicionado',   valor:3200, w:850, t:[14,24,'Temp. do ar']},
  {id:'fridge', nome:'Frigobar',          valor:1500, w:80,  t:[4,11,'Temp. interna']},
  {id:'coffee', nome:'Cafeteira',         valor:400,  w:12,  t:[28,85,'Temp. da resistência']},
  {id:'tv',     nome:'Televisão',        valor:2800, w:90,  t:[36,64,'Temp. da fonte']},
  {id:'dryer',  nome:'Secador de cabelo', valor:250,  w:6,   t:[30,78,'Temp. do motor']}
];
const TIPOS = {
  warn:   {nome:'Falha natural', sev:'atencao', perda:.25},
  off:    {nome:'Desconectado',  sev:'aviso',   perda:0},
  broken: {nome:'Quebrado',      sev:'crit',    perda:.6},
  stolen: {nome:'Furtado',       sev:'crit',    perda:1}
};
const SEV = {crit:'Crítico', aviso:'Aviso', atencao:'Atenção', ok:'Resolvido', info:'Resumo'};
const STATUS = {ok:'Normal', warn:'Falha natural', off:'Desconectado', broken:'Quebrado', stolen:'Sem sinal'};
const MSG = {
  warn: {
    ac:'Ar menos frio e consumo alto. Filtro ou gás com desgaste.',
    fridge:'Temperatura interna subindo. Compressor perdendo eficiência.',
    tv:'Consumo e temperatura da fonte acima do normal. Desgaste natural.',
    coffee:'Resistência fora do padrão de consumo. Desgaste natural.',
    dryer:'Motor superaquecendo. Desgaste natural.'
  },
  off:'Sem consumo de energia. O aparelho foi desconectado da tomada.',
  broken:'Parou de repente após pico de consumo. Provável quebra.',
  stolen:'Sensor sem sinal. O aparelho foi removido do quarto (provável furto).'
};

const POLL_MIN = 15;       // leitura dos sensores a cada 15 min simulados
const TICK_MS = 250;       // 10 min reais = 24 h simuladas → 0,6 min simulado por tick
const EVENTS_PER_DAY = 7;  // média de eventos aleatórios por dia simulado

let t = 8 * 60, speed = 1, paused = false, n = 0;
const real = {}, known = {}, cur = {}, reads = {}, inc = [], log = [];
APPS.forEach(a => { real[a.id] = 'ok'; known[a.id] = 'ok'; cur[a.id] = null; });

const dia = m => Math.floor(m / 1440) + 1;
const hh = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0');
const stamp = m => `Dia ${dia(m)} ${hh(m)}`;
const R = v => 'R$ ' + v.toLocaleString('pt-BR');
const app = id => APPS.find(a => a.id === id);

/* ---------- Quarto (realidade) ---------- */
function paintScene() {
  APPS.forEach(a => {
    const st = real[a.id], r = $('rs-' + a.id);
    document.querySelector(`[data-id="${a.id}"]`).setAttribute('class', 'app s-' + st);
    r.textContent = st === 'ok' ? 'Normal' : TIPOS[st].nome; r.dataset.s = st;
    document.querySelector(`[data-fix="${a.id}"]`).hidden = st === 'ok';
    document.querySelector(`[data-sim="${a.id}"]`).disabled = st !== 'ok';
  });
}

function evento(id, tipo) {
  if (real[id] !== 'ok') return;
  const a = app(id);
  let p = a.valor * TIPOS[tipo].perda;
  if (tipo === 'off' && id === 'fridge') p = 120; // bebidas e alimentos estragados
  real[id] = tipo;
  const i = {n: ++n, id, nome: a.nome, tipo, ocorrido: t, detectado: null, resolvido: null, prejuizo: Math.round(p)};
  inc.push(i); cur[id] = i;
  paintScene();
}

function sortear() {
  const livres = APPS.filter(a => real[a.id] === 'ok');
  if (!livres.length) return;
  const a = livres[Math.random() * livres.length | 0];
  const r = Math.random();
  let tipo = r < .4 ? 'warn' : r < .65 ? 'off' : r < .85 ? 'broken' : 'stolen';
  if (tipo === 'stolen' && (a.id === 'ac' || a.id === 'fridge')) tipo = 'broken'; // fixos, difíceis de levar
  evento(a.id, tipo);
}

/* ---------- Sensores (o que o sistema sabe) ---------- */
function poll(ids = APPS.map(a => a.id)) {
  ids.forEach(id => {
    const a = app(id), s = real[id];
    known[id] = s;
    const w = s === 'stolen' ? null
      : (s === 'off' || s === 'broken') ? 0
      : a.w * (s === 'warn' ? 1.6 : 1) * (1 + (Math.random() - .5) * .12);
    const tp = s === 'stolen' ? null
      : s === 'ok' ? a.t[0]
      : s === 'warn' ? a.t[1]
      : (id === 'fridge' && s === 'off') ? 9 : 22;
    reads[id] = {w, tp, at: t};
    const i = cur[id];
    if (i && !i.detectado && s !== 'ok') { i.detectado = t; alerta(i); }
    updateCard(id);
  });
  refresh();
}

function alerta(i) {
  const tp = TIPOS[i.tipo];
  const base = i.tipo === 'warn' ? MSG.warn[i.id] : MSG[i.tipo];
  const msg = `${base} Ocorreu às ${hh(i.ocorrido)}, detectado às ${hh(i.detectado)}.`;
  feed(tp.sev, `${i.nome}: ${tp.nome.toLowerCase()}`, msg, i.prejuizo ? `Prejuízo estimado ${R(i.prejuizo)}` : '', i, `Sensor ${sn(i.id)} ${SHORT[i.tipo]}`);
}

function resolver(id) {
  const i = cur[id];
  real[id] = 'ok';
  if (i) { i.resolvido = t; cur[id] = null; }
  paintScene();
  poll([id]);
  feed('ok', `${app(id).nome}: normalizado`, 'Aparelho reparado, reposto ou religado.', '', i, `Sensor ${sn(id)} normalizado`);
}

/* ---------- Painel ---------- */
$('cards').innerHTML = APPS.map(a => `
  <article class="card" id="c-${a.id}" data-s="ok">
    <header><h3>${a.nome}</h3><span class="tag" id="st-${a.id}">Normal</span></header>
    <dl>
      <div><dt>Consumo</dt><dd id="w-${a.id}">—</dd></div>
      <div><dt>${a.t[2]}</dt><dd id="tp-${a.id}">—</dd></div>
      <div><dt>Leitura</dt><dd id="at-${a.id}">—</dd></div>
    </dl>
  </article>`).join('');

$('sim').innerHTML = APPS.map(a => `
  <div class="srow"><div><b>${a.nome}</b><span id="rs-${a.id}">Normal</span></div>
    <select data-sim="${a.id}" aria-label="Simular evento em ${a.nome}">
      <option value="">Simular…</option><option value="warn">Falha natural</option>
      <option value="off">Desconectar</option><option value="broken">Quebrar</option><option value="stolen">Furtar</option>
    </select><button type="button" data-fix="${a.id}" hidden>Resolver</button></div>`).join('');

function updateCard(id) {
  const s = known[id], r = reads[id];
  $('c-' + id).dataset.s = s;
  $('st-' + id).textContent = STATUS[s];
  $('w-' + id).textContent = !r ? '—' : r.w === null ? 'sem sinal' : Math.round(r.w) + ' W';
  $('tp-' + id).textContent = !r || r.tp === null ? '—' : Math.round(r.tp) + ' °C';
  $('at-' + id).textContent = r ? hh(r.at) : '—';
}

let logId = 0;
const SHORT = {warn: 'apresenta anomalias', off: 'não recebe energia', broken: 'parou de funcionar', stolen: 'detectou furto'};
const sn = id => APPS.findIndex(a => a.id === id) + 1;

function feed(sev, titulo, msg, extra, i, short) {
  log.unshift({id: ++logId, sev, at: t, titulo, msg, extra, i, short: short || titulo});
  if (log.length > 60) log.pop();
  drawAlerts();
}

function drawAlerts() {
  $('alerts').innerHTML = log.length
    ? log.map(l => `<li class="${l.sev}"><button type="button" data-al="${l.id}">${l.short} ${hh(l.at)}</button></li>`).join('')
    : '<li class="vazio">sem alertas no momento.</li>';
  more($('sAl'));
}

function clock() {
  $('day').textContent = 'Dia ' + dia(t);
  $('time').textContent = hh(t);
  sky();
  $('dayBar').style.width = ((t % 1440) / 1440 * 100) + '%';
}

/* ---------- Relatórios ---------- */
const REL_NOME = {hora: 'por Hora', manual: 'Manual', dia: 'Diário'};
const reports = []; let repId = 0;

function addReport(kind, from, to, at = t) {
  reports.unshift({id: ++repId, kind, at, from, to, snap: {...known}});
  if (reports.length > 60) reports.pop();
  drawReports();
}

function drawReports() {
  $('reports').innerHTML = reports.length
    ? reports.map(r => `<li><button type="button" data-rp="${r.id}">${hh(r.at)} Relatório ${REL_NOME[r.kind]}</button></li>`).join('')
    : '<li class="vazio">nenhum relatório ainda.</li>';
  more($('sRp'));
}

const lista = all => {
  const f = all ? 'all' : $('repDay').value;
  return inc.filter(i => f === 'all' || dia(i.ocorrido) === +f);
};

function repHtml(L) {
  const total = L.reduce((s, i) => s + i.prejuizo, 0);
  const por = {};
  L.forEach(i => por[i.tipo] = (por[i.tipo] || 0) + 1);
  const cards = `<div class="sum"><div><b>${L.length}</b><span>ocorrências</span></div>`
    + Object.keys(TIPOS).map(k => `<div><b>${por[k] || 0}</b><span>${TIPOS[k].nome}</span></div>`).join('')
    + `<div><b>${R(total)}</b><span>prejuízo estimado</span></div></div>`;
  const tabela = L.length ? `<div class="tw"><table>
    <thead><tr><th>Aparelho</th><th>Ocorrência</th><th>Aconteceu</th><th>Detectado</th><th>Situação</th><th>Prejuízo</th></tr></thead>
    <tbody>${L.map(i => `<tr><td>${i.nome}</td><td>${TIPOS[i.tipo].nome}</td><td>${stamp(i.ocorrido)}</td>
      <td>${i.detectado ? stamp(i.detectado) : 'ainda não'}</td>
      <td>${i.resolvido ? 'Resolvido ' + stamp(i.resolvido) : 'Em aberto'}</td><td>${R(i.prejuizo)}</td></tr>`).join('')}</tbody>
    </table></div>` : '<p class="empty">Nenhuma ocorrência neste período.</p>';
  return cards + tabela;
}

function renderRep() { $('repBody').innerHTML = repHtml(lista()); }

function abrirRel() {
  let o = '<option value="all">Todos os dias</option>';
  for (let d = 1; d <= dia(t); d++) o += `<option value="${d}">Dia ${d}</option>`;
  $('repDay').innerHTML = o;
  renderRep();
  $('rep').showModal();
  addReport('manual', 0, t + 1);
}

function csv(L, file) {
  const rows = [['Aconteceu','Aparelho','Tipo','Detectado em','Resolvido em','Prejuizo estimado (R$)']]
    .concat(L.map(i => [stamp(i.ocorrido), i.nome, TIPOS[i.tipo].nome,
      i.detectado ? stamp(i.detectado) : '', i.resolvido ? stamp(i.resolvido) : '', i.prejuizo]));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.join(';')).join('\n')], {type: 'text/csv'}));
  a.download = file;
  a.click();
}

function baixarCsv(all) {
  const L = lista(all);
  if (all && !L.length) return toast('Nenhuma ocorrência para exportar ainda.');
  csv(L, all ? 'relatorios-imobguard.csv' : 'relatorio-quarto-204.csv');
}

// detalhes de um relatório gerado (aba aberta ao clicar na lista da lateral)
function relDetalhe(r) {
  const L = inc.filter(i => i.ocorrido >= r.from && i.ocorrido < r.to);
  const periodo = r.kind === 'manual' ? `Tudo até ${stamp(r.at)}` : `${stamp(r.from)} até ${stamp(r.to)}`;
  const snap = `<h3 class="sub">Sensores na hora do relatório</h3><div class="snap">${APPS.map(a =>
    `<span data-s="${r.snap[a.id]}"><b>Sensor ${sn(a.id)}</b> · ${a.nome}<br>${STATUS[r.snap[a.id]]}</span>`).join('')}</div>`;
  modal(`Relatório ${REL_NOME[r.kind]} · ${stamp(r.at)}`,
    `<p class="mut">Quarto 204 · período: ${periodo}</p>` + repHtml(L) + snap,
    [{txt: 'Baixar CSV', fn: () => { csv(L, 'relatorio-quarto-204.csv'); return false; }}], {largo: true});
}

// detalhes de um alerta
function alertaDetalhe(l) {
  const i = l.i, r = i && reads[i.id];
  const linhas = [
    ['Aparelho', i ? `${i.nome} · Sensor ${sn(i.id)}` : '—'],
    ['Local', `Quarto 204 · ${IMOVEIS[0].tipo}`],
    ['Gravidade', `<span class="chip" data-sev="${l.sev}">${SEV[l.sev]}</span>`],
    ['Registrado', stamp(l.at)]
  ];
  if (i) linhas.push(['Ocorreu', stamp(i.ocorrido)], ['Detectado', i.detectado ? stamp(i.detectado) : 'ainda não'],
    ['Situação', i.resolvido ? 'Resolvido ' + stamp(i.resolvido) : 'Em aberto']);
  if (r) linhas.push(['Última leitura', `${r.w === null ? 'sem sinal' : Math.round(r.w) + ' W'} · ${r.tp === null ? '—' : Math.round(r.tp) + ' °C'} (${hh(r.at)})`]);
  if (i && i.prejuizo) linhas.push(['Prejuízo estimado', R(i.prejuizo)]);
  modal(l.titulo, `<dl class="det">${linhas.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl><p class="msg">${l.msg}</p>`);
}

/* ---------- Controles ---------- */
$('sim').addEventListener('change', e => {
  const id = e.target.dataset.sim;
  if (id && e.target.value) { evento(id, e.target.value); e.target.value = ''; }
});
$('sim').addEventListener('click', e => {
  const id = e.target.dataset.fix;
  if (id) resolver(id);
});
$('pp').onclick = () => { paused = !paused; $('pp').textContent = paused ? 'Continuar' : 'Pausar'; };
$('speed').onchange = e => speed = +e.target.value;
$('rnd').onclick = sortear;
$('openRep').onclick = abrirRel;
$('repDay').onchange = renderRep;
$('csv').onclick = () => baixarCsv(false);
$('print').onclick = () => window.print();
$('close').onclick = () => $('rep').close();

/* ---------- Janela do simulador de eventos ---------- */
const winEv = $('winEv');
let zTop = 10;
function evAbrir(on = winEv.classList.contains('closed')) {
  winEv.classList.toggle('closed', !on);
  $('openEv').setAttribute('aria-pressed', on);
  if (on) winEv.style.zIndex = ++zTop;
}
winEv.addEventListener('pointerdown', () => winEv.style.zIndex = ++zTop);
winEv.querySelector('[data-w=min]').onclick = () => evAbrir(false);
winEv.querySelector('[data-w=max]').onclick = () => winEv.classList.toggle('max');
winEv.querySelector('[data-w=close]').onclick = () => evAbrir(false);
$('openEv').onclick = () => evAbrir();
{
  const bar = winEv.querySelector('.titlebar');
  bar.addEventListener('dblclick', e => { if (!e.target.closest('button')) winEv.classList.toggle('max'); });
  bar.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || winEv.classList.contains('max')) return;
    const r = winEv.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mv = ev => {
      winEv.style.left = Math.max(0, Math.min(innerWidth - 90, ev.clientX - dx)) + 'px';
      winEv.style.top = Math.max(0, Math.min(innerHeight - 80, ev.clientY - dy)) + 'px';
      winEv.style.right = winEv.style.bottom = 'auto';
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
}

/* ---------- Utilitários de interface ---------- */
const esc = s => s.replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const ic = n => `<svg class="ic"><use href="#i-${n}"/></svg>`;

// "…" no rodapé das listas que ainda têm conteúdo para rolar
const more = s => { if (s) s.parentElement.classList.toggle('more', s.scrollHeight - s.clientHeight - s.scrollTop > 4); };
document.querySelectorAll('.scroll').forEach(s => s.addEventListener('scroll', () => more(s)));
addEventListener('resize', () => document.querySelectorAll('.scroll').forEach(more));

let toastT;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 3200);
}
const semPerm = acao => toast(`🔒 Você não tem permissão para ${acao}.`);

const md = $('md');
function modal(titulo, corpo, botoes = [], op = {}) {
  $('mdT').textContent = titulo;
  $('mdB').innerHTML = corpo;
  md.classList.toggle('largo', !!op.largo);
  const f = $('mdF'); f.innerHTML = '';
  botoes.forEach(b => {
    const e = document.createElement('button');
    e.type = 'button'; e.textContent = b.txt; e.className = b.cls || '';
    e.onclick = () => { if (b.fn && b.fn() === false) return; md.close(); };
    f.append(e);
  });
  const x = document.createElement('button');
  x.type = 'button'; x.textContent = op.fechar || 'Fechar'; x.className = botoes.length ? '' : 'main';
  x.onclick = () => md.close();
  f.append(x);
  md.showModal();
}
$('mdX').onclick = () => md.close();
[md, $('rep')].forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

/* ---------- Imóveis, usuários e telas ---------- */
const IMOVEIS = [
  {tipo: 'Hotel',  quarto: '204',  cep: '88062-990', end: 'Rua das Dunas Douradas, 412 – Lagoa da Conceição, Florianópolis - SC, CEP 88062-990'},
  {tipo: 'AirBNB', quarto: '101',  cep: '88063-991', end: 'Servidão do Pescador Antigo, 88 – Campeche, Florianópolis - SC, CEP 88063-991'},
  {tipo: 'Hotel',  quarto: '1204', cep: '88015-992', end: 'Avenida Beira-Mar Norte, 9999, Apto 1204 – Centro, Florianópolis - SC, CEP 88015-992'}
];
const ROLES = {
  adm: {nome: 'Administrador', desc: 'Acesso total ao sistema', ico: 'crown'},
  op:  {nome: 'Operador',      desc: 'Visualizar relatórios, gerenciar alertas', ico: 'user'},
  vis: {nome: 'Visualizador',  desc: 'Apenas visualização', ico: 'eye'}
};
const users = [{id: 1, nome: 'admin', papel: 'adm'}, {id: 2, nome: 'usuário1', papel: 'op'}, {id: 3, nome: 'usuário2', papel: 'vis'}];
let uid = 3, view = 'Home', selIdx = 0;

const DOT = {ok: 'ok', warn: 'warn', off: 'off', broken: 'bad', stolen: 'bad'};
// cor do imóvel monitorado = pior estado entre os sensores
const dotImovel = () => {
  const s = Object.values(known);
  return s.some(x => x === 'broken' || x === 'stolen') ? 'bad' : s.some(x => x !== 'ok') ? 'warn' : 'ok';
};
const btn = (act, id, icone, rot) =>
  `<button type="button" class="ib" data-act="${act}" data-id="${id}" aria-label="${rot}">${ic(icone)}</button>`;

function viewPerm() {
  $('permRows').innerHTML = users.map(u => {
    const r = ROLES[u.papel];
    return `<div class="row g-perm"><i class="dot ok"></i>
      <div class="who"><span class="av">${ic('user')}</span><span><b>${esc(u.nome)}</b><small>${r.nome}</small></span></div>
      <div><span class="role ${u.papel}">${ic(r.ico)}${r.nome}</span></div>
      <div class="mut">${r.desc}</div>
      <div class="acts">${btn('perm-edit', u.id, 'pencil', 'Editar ' + esc(u.nome))}${btn('perm-del', u.id, 'trash', 'Remover ' + esc(u.nome))}</div></div>`;
  }).join('');
}

function viewImov() {
  $('imovRows').innerHTML = IMOVEIS.map((p, i) => `<div class="row g-imov"><i class="dot ${i === 0 ? dotImovel() : 'ok'}"></i>
    <div class="who"><span class="big">${ic(p.tipo === 'AirBNB' ? 'house' : 'hotel')}</span><b>${p.tipo}</b></div>
    <div class="mut">${p.end}</div>
    <div class="acts">${btn('imov-edit', i, 'pencil', 'Editar imóvel')}${btn('imov-del', i, 'trash', 'Apagar imóvel')}</div></div>`).join('');
}

function viewEle() {
  const p = IMOVEIS[selIdx];
  $('eleTipo').textContent = p.tipo;
  $('eleEnd').textContent = p.end;
  $('eleRows').innerHTML = APPS.map((a, k) => `<div class="row g-ele"><i class="dot ${selIdx === 0 ? DOT[known[a.id]] : 'ok'}"></i>
    <div class="who"><span class="big">${ic('plug')}</span><b>Sensor ${k + 1}</b></div>
    <div>${a.nome}</div><div>${p.quarto}</div>
    <div class="acts">${btn('ele-edit', a.id, 'pencil', 'Editar eletrodoméstico')}${btn('ele-del', a.id, 'trash', 'Apagar eletrodoméstico')}</div></div>`).join('');
  more($('eleRows'));
}

function refresh() { if (view === 'Imov') viewImov(); else if (view === 'Ele') viewEle(); }

function go(v, i) {
  if (i !== undefined) selIdx = i;
  view = v;
  ['Home', 'Perm', 'Imov', 'Ele'].forEach(n => $('v' + n).hidden = n !== v);
  document.querySelectorAll('.nav').forEach(b => b.classList.toggle('on', b.dataset.go === (v === 'Ele' ? 'Imov' : v)));
  $('cep').textContent = 'CEP ' + IMOVEIS[selIdx].cep;
  if (v === 'Perm') viewPerm(); else if (v === 'Imov') viewImov(); else if (v === 'Ele') viewEle();
  $('main').scrollTop = 0;
}

/* usuários: adicionar, editar e remover (permitido) */
function formUser(u) {
  const novo = !u;
  modal(novo ? 'Adicionar usuário' : 'Editar usuário', `<div class="form">
    <label>Nome de usuário<input id="fNome" maxlength="24" autocomplete="off" value="${novo ? '' : esc(u.nome)}"></label>
    <label>Função<select id="fPapel">${Object.entries(ROLES).map(([k, r]) =>
      `<option value="${k}"${!novo && u.papel === k ? ' selected' : ''}>${r.nome}</option>`).join('')}</select></label>
    <p class="err" id="fErr"></p></div>`,
    [{txt: 'Salvar', cls: 'main', fn: () => salvarUser(u)}], {fechar: 'Cancelar'});
  $('fNome').onkeydown = e => { if (e.key === 'Enter') document.querySelector('#mdF .main').click(); };
  $('fNome').focus();
}
function salvarUser(u) {
  const nome = $('fNome').value.trim(), papel = $('fPapel').value, err = $('fErr');
  if (!nome) { err.textContent = 'Informe o nome do usuário.'; return false; }
  if (users.some(x => x !== u && x.nome.toLowerCase() === nome.toLowerCase())) { err.textContent = 'Já existe um usuário com esse nome.'; return false; }
  if (u) {
    if (u.papel === 'adm' && papel !== 'adm' && users.filter(x => x.papel === 'adm').length === 1) {
      err.textContent = 'O sistema precisa de ao menos um administrador.'; return false;
    }
    u.nome = nome; u.papel = papel;
  } else users.push({id: ++uid, nome, papel});
  viewPerm();
}
function removerUser(u) {
  if (!u) return;
  if (u.papel === 'adm' && users.filter(x => x.papel === 'adm').length === 1) return toast('O sistema precisa de ao menos um administrador.');
  modal('Remover usuário', `<p>Remover <b>${esc(u.nome)}</b> do sistema?</p>`,
    [{txt: 'Remover', cls: 'danger', fn: () => { users.splice(users.indexOf(u), 1); viewPerm(); }}], {fechar: 'Cancelar'});
}

const ACT = {
  'perm-add':  () => formUser(),
  'perm-edit': d => formUser(users.find(u => u.id === +d.id)),
  'perm-del':  d => removerUser(users.find(u => u.id === +d.id)),
  'imov-add':  () => semPerm('adicionar imóveis'),
  'imov-del':  () => semPerm('apagar imóveis'),
  'imov-edit': d => go('Ele', +d.id),
  'ele-add':   () => semPerm('adicionar eletrodomésticos'),
  'ele-edit':  () => semPerm('editar eletrodomésticos'),
  'ele-del':   () => semPerm('apagar eletrodomésticos'),
  'csv-all':   () => baixarCsv(true)
};

document.addEventListener('click', e => {
  const a = e.target.closest('[data-al]');
  if (a) { const l = log.find(x => x.id === +a.dataset.al); if (l) alertaDetalhe(l); return; }
  const r = e.target.closest('[data-rp]');
  if (r) { const x = reports.find(y => y.id === +r.dataset.rp); if (x) relDetalhe(x); return; }
  const g = e.target.closest('[data-go]');
  if (g) return go(g.dataset.go);
  const c = e.target.closest('[data-act]');
  if (c && ACT[c.dataset.act]) ACT[c.dataset.act](c.dataset);
});
$('clearAl').onclick = () => { log.length = 0; drawAlerts(); };
drawAlerts(); drawReports(); go('Home');

/* ---------- Céu: hora do dia, clima, sol, lua e raios de luz ---------- */
const NS = 'http://www.w3.org/2000/svg';
const GL = {x: 287, y: 32, w: 106, h: 86};   // vidraça da janela (coordenadas do SVG)
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mixc = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const rgb = c => `rgb(${c.map(v => Math.round(clamp(v, 0, 255))).join(',')})`;
const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// interpola uma tabela [[hora, valor], ...] (valor numérico ou lista de cores)
function curva(T, h) {
  for (let i = 1; i < T.length; i++) if (h <= T[i][0]) {
    const [h0, a] = T[i - 1], [h1, b] = T[i], k = (h - h0) / (h1 - h0);
    return typeof a === 'number' ? lerp(a, b, k) : a.map((c, j) => mixc(c, b[j], k));
  }
  return T[T.length - 1][1];
}

// 4 cores por horário: topo, alto, meio, horizonte
const PAL = {
  noite: ['#04071c', '#080e2e', '#101845', '#1a2352'],
  alvor: ['#0f0b34', '#241a58', '#4a2c78', '#74408a'],   // 5:00 roxo escuro
  nasce: ['#2a2872', '#6b4592', '#d8687c', '#ff9f58'],   // 5:30 laranja chegando
  manha: ['#4767b8', '#8a8ec6', '#f2b184', '#ffcf8c'],   // 6:00 laranja → azul
  azul1: ['#4a8ad6', '#7fb2e4', '#c3d4e6', '#ffe3b0'],   // 6:30
  dia:   ['#3d84d6', '#68acea', '#9bd0f3', '#cfeaf8'],   // 7:00 – 17:00
  tarde: ['#3d82d2', '#67a8e4', '#a4d0ee', '#dbe9ea'],
  dour:  ['#4a7ccb', '#86a8d8', '#eab793', '#ffd699'],   // 17:30
  laran: ['#4659ae', '#a07ba9', '#ff9a62', '#ffc878'],   // 18:00 azul → laranja
  rosa:  ['#383a88', '#8a4a98', '#e8607c', '#ff8a5a'],   // 18:30 rosado
  roxo:  ['#1e1d58', '#4a2a7a', '#a8447e', '#e0607a'],   // 19:00
  anoit: ['#0f1240', '#241a5a', '#4a2a6e', '#7a3a7e']    // 19:30
};
const SKY = [[0, 'noite'], [4, 'noite'], [5, 'alvor'], [5.5, 'nasce'], [6, 'manha'], [6.5, 'azul1'], [7, 'dia'],
  [17, 'tarde'], [17.5, 'dour'], [18, 'laran'], [18.5, 'rosa'], [19, 'roxo'], [19.5, 'anoit'], [20, 'noite'], [24, 'noite']]
  .map(([h, k]) => [h, PAL[k].map(hex)]);
// quanta luz natural existe em cada hora (0 = noite, 1 = dia pleno)
const LUZ = [[0, 0], [4, 0], [5, .12], [5.5, .3], [6, .55], [6.5, .8], [7, 1], [17, 1], [17.5, .85], [18, .6],
  [18.5, .38], [19, .18], [19.5, .07], [20, 0], [24, 0]];

/* clima */
const CLIMAS = {
  limpo:      {nome: 'Céu limpo',            icone: '☀️', nuvens: .04, chuva: 0},
  parcial:    {nome: 'Parcialmente nublado', icone: '🌤️', nuvens: .45, chuva: 0},
  nublado:    {nome: 'Nublado',              icone: '☁️', nuvens: .92, chuva: 0},
  chuva:      {nome: 'Chuva',                icone: '🌧️', nuvens: 1,   chuva: .7},
  tempestade: {nome: 'Tempestade',           icone: '⛈️', nuvens: 1,   chuva: 1}
};
const PROX = { // chance relativa do próximo clima
  limpo:      {parcial: 6, nublado: 2, chuva: 1},
  parcial:    {limpo: 4, nublado: 4, chuva: 2},
  nublado:    {parcial: 3.5, limpo: 1.5, chuva: 4, tempestade: 1},
  chuva:      {nublado: 5, parcial: 3, tempestade: 2},
  tempestade: {chuva: 6, nublado: 4}
};
const clima = {estado: 'limpo', n: .04, r: 0, fim: t + 240 + Math.random() * 300, manual: false};

function sorteioClima() {
  const o = PROX[clima.estado];
  let s = Math.random() * Object.values(o).reduce((a, b) => a + b, 0);
  for (const k in o) if ((s -= o[k]) < 0) return k;
  return 'limpo';
}
function climaTick(dt) {
  if (!clima.manual && t >= clima.fim) { clima.estado = sorteioClima(); clima.fim = t + 180 + Math.random() * 420; }
  const c = CLIMAS[clima.estado], k = 1 - Math.exp(-dt / 45);
  clima.n += (c.nuvens - clima.n) * k;
  clima.r += (c.chuva - clima.r) * k;
  if (clima.estado === 'tempestade' && clima.r > .6 && Math.random() < .03) raio();
}
$('climaSel').onchange = e => {
  const v = e.target.value;
  clima.manual = v !== 'auto';
  if (clima.manual) clima.estado = v; else clima.fim = t + 60;
};

/* nuvens: y, escala, velocidade relativa, cobertura mínima para aparecer, posição inicial */
const NUV = [
  {y: 44, s: 1.0, v: 1.0,  th: 0,   x: 20},  {y: 62, s: 1.3, v: .7,  th: .12, x: 110},
  {y: 38, s: .8,  v: 1.3,  th: .25, x: 170}, {y: 78, s: 1.5, v: .55, th: .35, x: 60},
  {y: 52, s: 1.7, v: .85,  th: .5,  x: 200}, {y: 70, s: 1.9, v: .6,  th: .62, x: 130},
  {y: 40, s: 2.1, v: .9,   th: .74, x: 0},   {y: 86, s: 2.4, v: .5,  th: .82, x: 90},
  {y: 56, s: 2.6, v: .75,  th: .9,  x: 150}
].map(c => ({...c, pos: 0}));
const NUV_P = GL.w + 140;   // largura do ciclo de uma nuvem
const BEAMS = 9;

const S = {};   // referências dos elementos do céu
let skyT = t;

function skyline(seed, minW, maxW, minH, maxH, wins) {
  const r = rng(seed);
  let x = GL.x - 4, d = '', w = '';
  while (x < GL.x + GL.w + 4) {
    const bw = minW + r() * (maxW - minW), bh = minH + r() * (maxH - minH), y = GL.y + GL.h - bh;
    d += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw + .4).toFixed(1)}" height="${bh.toFixed(1)}"/>`;
    if (wins) for (let wy = y + 3; wy < GL.y + GL.h - 2; wy += 3.2)
      for (let wx = x + 1.2; wx < x + bw - 1.4; wx += 2.4)
        if (r() < .32) w += `<rect x="${wx.toFixed(1)}" y="${wy.toFixed(1)}" width="1.1" height="1.5"/>`;
    x += bw;
  }
  return {d, w};
}

// camada de chuva que se repete a cada "period" px na vertical (loop sem emenda)
function camadaChuva(period, seed, per) {
  const r = rng(seed), dx = 4 / 22 * period, rows = Math.ceil((GL.h + 2 * period) / period) + 1;
  const xs = Array.from({length: per}, () => GL.x + r() * (GL.w + dx * rows));
  let d = '';
  for (let k = 0; k < rows; k++) xs.forEach(x => {
    d += `M${(x - dx * k).toFixed(1)} ${(GL.y - period + period * k).toFixed(1)}l-1.6 9`;
  });
  return d;
}

function skyInit() {
  const svg = $('scene');
  svg.querySelector('polygon[fill="url(#gShaft)"]').remove();   // feixe antigo, que ficava embaixo da janela
  const vidro = svg.querySelector('rect[fill="url(#gSky)"]');
  const mk = (tag, html, attrs = {}) => {
    const e = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
    e.innerHTML = html; return e;
  };

  const defs = mk('defs', `
    <linearGradient id="skyG" gradientUnits="userSpaceOnUse" x1="0" y1="${GL.y}" x2="0" y2="${GL.y + GL.h}">
      <stop offset="0"/><stop offset=".4"/><stop offset=".72"/><stop offset="1"/></linearGradient>
    <radialGradient id="sunGl"><stop offset="0" stop-opacity=".95"/><stop offset=".3" stop-opacity=".45"/><stop offset="1" stop-opacity="0"/></radialGradient>
    <radialGradient id="moonGl"><stop offset="0" stop-color="#cfe0ff" stop-opacity=".5"/><stop offset=".35" stop-color="#9fb8ff" stop-opacity=".22"/><stop offset="1" stop-color="#9fb8ff" stop-opacity="0"/></radialGradient>
    <linearGradient id="hazeG" x2="0" y2="1"><stop offset="0" stop-opacity="0"/><stop offset="1" stop-opacity=".55"/></linearGradient>
    <linearGradient id="rayG" gradientUnits="userSpaceOnUse" x1="0" y1="${GL.y}" x2="0" y2="324">
      <stop offset="0" stop-opacity=".55"/><stop offset=".3" stop-opacity=".4"/><stop offset=".7" stop-opacity=".14"/><stop offset="1" stop-opacity="0"/></linearGradient>
    <clipPath id="skyClip"><rect x="${GL.x}" y="${GL.y}" width="${GL.w}" height="${GL.h}"/></clipPath>
    <clipPath id="rayClip"><path d="M${GL.x} ${GL.y}H${GL.x + GL.w}V${GL.y + GL.h}H${GL.x}Z M0 130H640V324H0Z"/></clipPath>
    <filter id="rayBlur" x="-20%" y="-5%" width="140%" height="110%"><feGaussianBlur stdDeviation="2"/></filter>
    <filter id="cloudBlur" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation=".5"/></filter>
    <mask id="moonM" maskUnits="userSpaceOnUse" x="-12" y="-12" width="24" height="24">
      <rect x="-12" y="-12" width="24" height="24" fill="#fff"/><circle id="moonSh" r="6.4" fill="#000"/></mask>`);
  svg.prepend(defs);

  const re = rng(7);
  let estrelas = '';
  for (let i = 0; i < 34; i++)
    estrelas += `<circle class="star" cx="${(GL.x + 3 + re() * (GL.w - 6)).toFixed(1)}" cy="${(GL.y + 3 + re() * 46).toFixed(1)}" r="${(.35 + re() * .45).toFixed(2)}" fill="#fff" style="animation-delay:-${(re() * 4).toFixed(1)}s"/>`;

  const nuvens = NUV.map(() => `<g opacity="0" style="display:none"><ellipse class="cd" cx="0" cy="2.2" rx="17" ry="2.6"/><ellipse class="cu" cx="0" cy="0" rx="16" ry="4.2"/><ellipse class="cu" cx="-9" cy="-2.4" rx="9" ry="4.6"/><ellipse class="cu" cx="4" cy="-4" rx="11" ry="5.6"/><ellipse class="cu" cx="13" cy="-1.4" rx="8" ry="3.8"/></g>`).join('');
  const longe = skyline(21, 7, 13, 10, 30, false), perto = skyline(5, 9, 16, 6, 20, true);

  const ceu = mk('g', `
    <rect x="${GL.x}" y="${GL.y}" width="${GL.w}" height="${GL.h}" fill="url(#skyG)"/>
    <g id="skyStars">${estrelas}</g>
    <g id="skySun"><circle id="skySunGl" r="26" fill="url(#sunGl)"/><circle id="skySunD" r="7.5"/></g>
    <g id="skyMoon"><circle r="22" fill="url(#moonGl)"/><g mask="url(#moonM)"><circle r="6.2" fill="#f3f0dc"/>
      <circle cx="-2.2" cy="-1.4" r="1.4" fill="#d3d0b8" opacity=".7"/><circle cx="2" cy="2.2" r="1.8" fill="#d3d0b8" opacity=".6"/><circle cx="1.6" cy="-3" r=".9" fill="#d3d0b8" opacity=".6"/></g></g>
    <g id="skyClouds" filter="url(#cloudBlur)">${nuvens}</g>
    <g id="skyFar">${longe.d}</g>
    <rect x="${GL.x}" y="${GL.y + GL.h - 34}" width="${GL.w}" height="34" fill="url(#hazeG)"/>
    <g id="skyNear">${perto.d}</g>
    <g id="skyWins" fill="#ffd98a">${perto.w}</g>
    <g id="skyRain" style="display:none">
      <g class="rain-a"><path d="${camadaChuva(22, 3, 9)}" stroke="#d5e5ff" stroke-width=".7" stroke-linecap="round" fill="none" opacity=".6"/></g>
      <g class="rain-b" id="skyRainB"><path d="${camadaChuva(31, 9, 7)}" stroke="#d5e5ff" stroke-width=".5" stroke-linecap="round" fill="none" opacity=".4"/></g>
    </g>
    <rect id="skyFlash" x="${GL.x}" y="${GL.y}" width="${GL.w}" height="${GL.h}" fill="#e3ecff" opacity="0"/>
    <path id="skyBolt" d="M0 0" stroke="#f6f9ff" stroke-width="1.2" stroke-linejoin="round" fill="none" opacity="0"/>`,
    {'clip-path': 'url(#skyClip)'});
  vidro.after(ceu);

  // god rays e clarão do relâmpago ficam por cima de tudo (iluminam cama e móveis)
  const rr = rng(31);
  let feixes = '';
  for (let i = 0; i < BEAMS; i++)
    feixes += `<polygon class="rb" fill="url(#rayG)" data-w="${(.7 + rr() * .6).toFixed(2)}" style="animation-duration:${(5 + rr() * 4).toFixed(1)}s;animation-delay:-${(rr() * 6).toFixed(1)}s"/>`;
  const rays = mk('g', feixes, {'clip-path': 'url(#rayClip)', filter: 'url(#rayBlur)', 'pointer-events': 'none'});
  rays.style.mixBlendMode = 'screen';
  rays.setAttribute('class', 'rays');
  rays.style.display = 'none';
  const clarao = mk('rect', '', {id: 'roomFlash', width: 640, height: 380, fill: '#bcd0ff', opacity: 0, 'pointer-events': 'none'});
  clarao.style.mixBlendMode = 'screen';
  svg.append(rays, clarao);

  const q = (s, r = svg) => r.querySelector(s), qa = (s, r = svg) => [...r.querySelectorAll(s)];
  Object.assign(S, {
    sky: qa('#skyG stop'), sunStops: qa('#sunGl stop'), hazeStops: qa('#hazeG stop'), rayStops: qa('#rayG stop'),
    stars: q('#skyStars'), sun: q('#skySun'), sunD: q('#skySunD'), sunGl: q('#skySunGl'),
    moon: q('#skyMoon'), moonSh: q('#moonSh'), clouds: q('#skyClouds'), nuv: qa('#skyClouds > g'),
    far: q('#skyFar'), near: q('#skyNear'), wins: q('#skyWins'), rain: q('#skyRain'), rainB: q('#skyRainB'),
    rays, beams: qa('polygon', rays), lastTxt: ''
  });
}

// relâmpago: clarão na janela, no quarto e um raio desenhado no céu
function raio() {
  const x = GL.x + 15 + Math.random() * (GL.w - 30);
  let d = `M${x.toFixed(1)} ${GL.y}`, px = x, py = GL.y;
  while (py < 92) { px += (Math.random() - .5) * 14; py += 8 + Math.random() * 8; d += ` L${px.toFixed(1)} ${py.toFixed(1)}`; }
  $('skyBolt').setAttribute('d', d);
  const seq = (pico, dur) => [{opacity: pico}, {opacity: pico * .12, offset: .12}, {opacity: pico * .8, offset: .22}, {opacity: 0}];
  $('skyBolt').animate(seq(1), {duration: 520});
  $('skyFlash').animate(seq(.85), {duration: 700});
  $('roomFlash').animate(seq(.22), {duration: 700});
}

function sky() {
  const h = (t % 1440) / 60, dtm = Math.max(0, t - skyT);
  skyT = t;
  const cl = clima.n, rn = clima.r;
  const luz = curva(LUZ, h);

  // cores do céu: paleta da hora, acinzentada e escurecida pelo clima
  const cores = curva(SKY, h).map(c => {
    const l = .3 * c[0] + .59 * c[1] + .11 * c[2];
    return mixc(c, [l * .9 + 14, l * .93 + 17, l + 22], clamp(cl * .75 + rn * .1)).map(v => v * (1 - .2 * cl - .22 * rn));
  });
  S.sky.forEach((s, i) => s.setAttribute('stop-color', rgb(cores[i])));

  // sol: nasce à esquerda às 5:30, passa pelo topo ao meio-dia e se põe à direita às 18:30
  const ts = (h - 5.5) / 13, es = clamp(Math.sin(Math.PI * clamp(ts)));
  const sx = 296 + ts * 88, sy = 110 - Math.sin(Math.PI * ts) * 66;
  const sunOn = ts > -.12 && ts < 1.12;
  S.sun.style.display = sunOn ? '' : 'none';
  if (sunOn) {
    const cor = mixc([255, 140, 70], [255, 246, 214], clamp(es * 2.2));
    S.sun.setAttribute('transform', `translate(${sx.toFixed(1)} ${sy.toFixed(1)})`);
    S.sunD.setAttribute('fill', rgb(cor));
    S.sunD.setAttribute('r', (7 + (1 - clamp(es * 2)) * 2.5).toFixed(1));
    S.sunGl.setAttribute('r', (20 + (1 - es) * 12).toFixed(1));
    S.sunStops.forEach(s => s.setAttribute('stop-color', rgb(cor)));
    S.sunD.style.opacity = 1 - clamp((cl - .25) * 1.6);
    S.sunGl.style.opacity = (1 - cl * .5) * (1 - rn * .6);
  }

  // lua: nasce 18:30, se põe 5:30; fase muda a cada dia simulado (ciclo de 8 dias)
  const hm = (h - 18.5 + 24) % 24, tm = hm / 11, moonOn = tm <= 1.12;
  const em = clamp(Math.sin(Math.PI * clamp(tm)));
  S.moon.style.display = moonOn ? '' : 'none';
  if (moonOn) {
    const mx = 296 + tm * 88, my = 110 - Math.sin(Math.PI * tm) * 58;
    S.moon.setAttribute('transform', `translate(${mx.toFixed(1)} ${my.toFixed(1)}) rotate(${((tm - .5) * 50).toFixed(1)})`);
    const p = (.3 + t / 1440 / 8) % 1, k = (1 - Math.cos(2 * Math.PI * p)) / 2;
    S.moonSh.setAttribute('cx', ((p < .5 ? -1 : 1) * 12.8 * k).toFixed(2));
    S.moon.style.opacity = (1 - clamp(luz * 1.3, 0, .85)) * (1 - clamp((cl - .2) * 1.4));
  }

  // estrelas
  S.stars.setAttribute('opacity', (clamp((.5 - luz) / .45) * (1 - clamp(cl * 1.1)) * (1 - rn)).toFixed(2));

  // nuvens: cor segue a luz do horizonte; aparecem conforme a cobertura
  const claras = mixc(cores[3], [255, 255, 255], .12 + .5 * luz);
  const c1 = mixc(claras, [105, 113, 132], clamp(cl * .5)).map(v => v * (1 - .22 * rn));
  S.clouds.style.setProperty('--c1', rgb(c1));
  S.clouds.style.setProperty('--c2', rgb(c1.map(v => v * (.8 - .12 * cl))));
  const vento = 1.2 * (.9 + cl * .6 + rn * .8);
  NUV.forEach((c, i) => {
    c.pos += dtm * vento * c.v;
    const o = clamp((cl - c.th) * 4) * .96, el = S.nuv[i];
    el.style.display = o < .01 ? 'none' : '';
    if (o >= .01) {
      const x = GL.x - 70 + (((c.x + c.pos) % NUV_P) + NUV_P) % NUV_P;
      el.setAttribute('transform', `translate(${x.toFixed(1)} ${c.y}) scale(${c.s})`);
      el.setAttribute('opacity', o.toFixed(2));
    }
  });

  // cidade
  S.far.setAttribute('fill', rgb(mixc(cores[2], [18, 16, 44], .35 + .45 * (1 - luz))));
  S.near.setAttribute('fill', rgb(mixc(cores[1], [8, 8, 22], .72 + .2 * (1 - luz))));
  S.hazeStops.forEach(s => s.setAttribute('stop-color', rgb(cores[3])));
  S.wins.setAttribute('opacity', (clamp((.55 - luz) / .45) * .95).toFixed(2));

  // chuva
  const ro = clamp(rn * 1.4);
  S.rain.style.display = ro < .02 ? 'none' : '';
  S.rain.setAttribute('opacity', (ro * .75).toFixed(2));
  S.rainB.style.display = rn < .45 ? 'none' : '';

  // god rays: saem da janela na direção oposta à do sol (ou da lua, bem fraquinhos)
  const cobertura = 1 - clamp((cl - .3) / .55);
  const solI = clamp(es * 3.2) * cobertura * (1 - rn);
  const luaI = .3 * clamp(em * 3) * cobertura * (1 - rn) * (1 - clamp(luz * 1.5));
  const useSol = solI > .005, I = useSol ? solI : luaI;
  if (I < .01) S.rays.style.display = 'none';
  else {
    S.rays.style.display = '';
    S.rays.style.opacity = I.toFixed(3);
    const fx = useSol ? sx : 296 + tm * 88, ee = useSol ? es : .55;
    const cor = useSol ? mixc([255, 150, 80], [255, 244, 205], clamp(es * 2)) : [175, 200, 255];
    S.rayStops.forEach(s => s.setAttribute('stop-color', rgb(cor)));
    const s0 = clamp((340 - fx) / 53, -1.4, 1.4) * (1.2 - .5 * ee);   // quanto o feixe anda de lado a cada px que desce
    S.beams.forEach((b, i) => {
      const xi = GL.x + 8 + i * (GL.w - 16) / (BEAMS - 1), si = s0 + (xi - 340) * .0032, f = +b.dataset.w;
      const xs = xi + si * (GL.y - 120), xe = xi + si * 204, w0 = .9 * f, w1 = 5.5 * f;
      b.setAttribute('points', `${(xs - w0).toFixed(1)},${GL.y} ${(xs + w0).toFixed(1)},${GL.y} ${(xe + w1).toFixed(1)},324 ${(xe - w1).toFixed(1)},324`);
    });
  }

  // luz do quarto acompanha o céu (e fica mais sombria com nuvens e chuva)
  const dk = clamp(1 - luz * (1 - .35 * cl - .2 * rn)).toFixed(3);
  $('scene').style.setProperty('--dk', dk);
  $('scene').parentElement.style.setProperty('--dk', dk); // camada de luz sobre a cena

  const icone = clima.estado === 'limpo' && luz < .1 ? '🌙' : CLIMAS[clima.estado].icone;
  const txt = `${icone} ${CLIMAS[clima.estado].nome}`;
  if (txt !== S.lastTxt) { $('climaTxt').textContent = txt; S.lastTxt = txt; }
}

skyInit();

/* ---------- Loop principal ---------- */
setInterval(() => {
  if (paused) return;
  const dt = .6 * speed;
  const antes = t;
  t += dt;
  climaTick(dt);
  if (Math.random() < dt * EVENTS_PER_DAY / 1440) sortear();
  if (Math.floor(t / POLL_MIN) > Math.floor(antes / POLL_MIN)) poll();
  // relatório por hora; à meia-noite sai o diário
  for (let h = Math.floor(antes / 60) + 1; h <= Math.floor(t / 60); h++)
    h % 24 === 0 ? addReport('dia', (h - 24) * 60, h * 60, h * 60) : addReport('hora', (h - 1) * 60, h * 60, h * 60);
  clock();
}, TICK_MS);

paintScene();
poll();
clock();

/* ---------- Cortina ---------- */
function cortina(fechar) {
  const s = fechar ?? !$('scene').classList.contains('shut');
  $('scene').classList.toggle('shut', s);
  $('curt').textContent = s ? 'Abrir cortina' : 'Fechar cortina';
  $('curt').setAttribute('aria-pressed', s);
}
$('curt').onclick = () => cortina();
document.querySelectorAll('.curt').forEach(c => c.onclick = () => cortina());