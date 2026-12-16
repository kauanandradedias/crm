'use strict';
// ---------- utilidades ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NAO_CONTATAR = 'Pediu para não ser contatado';
const ABERTAS = ['Novo lead', 'Contatado', 'Respondeu', 'Proposta'];
const PARADO_DIAS = { Contatado: 3, Respondeu: 2, Proposta: 4 }; // dias sem atividade até o cartão ficar parado
const SLUG = { 'Novo lead': 'novo', Contatado: 'contatado', Respondeu: 'respondeu', Proposta: 'proposta', Fechado: 'fechado', Perdido: 'perdido' };
const TITULOS = { inicio: 'Início', conversas: 'Conversas', funil: 'Funil', relatorio: 'Análise', ajustes: 'Ajustes' };
const SETA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>';

const agora = () => Date.now() / 1000;
const hojeISO = () => new Date().toLocaleDateString('sv');
const hora = (ts) => new Date(ts * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dataBR = (ts) => new Date(ts * 1000).toLocaleDateString('pt-BR');
const quando = (ts) => (dataBR(ts) === dataBR(agora()) ? hora(ts) : new Date(ts * 1000).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }));
const dataCurta = (iso) => iso.split('-').reverse().slice(0, 2).join('/');
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const reais = (v) => (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const iniciais = (n) => (n || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '#';
function haQuanto(ts) {
  const s = Math.max(0, agora() - ts);
  if (s < 3600) return `há ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  return `há ${plural(Math.round(s / 86400), 'dia', 'dias')}`;
}
function diasUteis(n) {
  const d = new Date();
  while (n > 0) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) n--; }
  return d.toLocaleDateString('sv');
}
function diasEntre(isoA, isoB) { return Math.round((Date.parse(isoB) - Date.parse(isoA)) / 86400000); }
const pilula = (etapa) => `<span class="pilula et-${SLUG[etapa]}">${esc(etapa)}</span>`;
// CSP sem estilos inline: medidas vão em data-* e são aplicadas aqui.
function medir(raiz) {
  $$('[data-altura]', raiz).forEach((el) => { el.style.height = el.dataset.altura + '%'; });
  $$('[data-largura]', raiz).forEach((el) => { el.style.width = el.dataset.largura + '%'; });
}

// ---------- estado ----------
const E = { conversas: [], funil: { etapas: [], origens: [], motivos: [], contatos: {} }, atividade: [], respostas: [],
  prefs: { tetoDiario: 20 }, aba: 'inicio', aberta: null, filtro: 'todas', modoFunil: 'quadro', msgs: [], etiqueta: '', assinatura: '' };
const lead = (jid) => E.funil.contatos[jid];
const conversa = (jid) => E.conversas.find((c) => c.jid === jid);
const nomeDe = (jid) => lead(jid)?.nome || conversa(jid)?.nome || (conversa(jid)?.numero ? '+' + conversa(jid).numero : 'Sem nome');
const etiquetasDe = (f) => f?.etiquetas || [];
const todasEtiquetas = () => [...new Set(Object.values(E.funil.contatos).flatMap(etiquetasDe))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
const pilulaEtiqueta = (e) => `<span class="pilula etiqueta">#${esc(e)}</span>`;
const aberto = (f) => !!f && ABERTAS.includes(f.etapa);
const esperando = (c) => !!c && c.ts > 0 && !c.ultimaMinha;
const pendente = (f) => aberto(f) && !!f.retomar && f.retomar <= hojeISO();
const semAcao = (f) => aberto(f) && f.etapa !== 'Novo lead' && !f.retomar;
function ultimaAtividade(jid) { return Math.max(conversa(jid)?.ts || 0, Date.parse(lead(jid)?.atualizado || 0) / 1000 || 0); }
function diasParado(jid) {
  const f = lead(jid);
  if (!f || !PARADO_DIAS[f.etapa]) return 0;
  const d = Math.floor((agora() - ultimaAtividade(jid)) / 86400);
  return d >= PARADO_DIAS[f.etapa] ? d : 0;
}
function chegouEm(f, etapa) { // passou pela etapa ou está além dela
  const ordem = ['Novo lead', 'Contatado', 'Respondeu', 'Proposta', 'Fechado'];
  return (f.historico || []).some((h) => h.etapa === etapa) || ordem.indexOf(f.etapa) >= ordem.indexOf(etapa);
}

async function api(rota, corpo) {
  const r = await fetch('api/' + rota, corpo === undefined ? {} :
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  if (r.status === 401) { location.href = 'login'; throw new Error('Sua sessão expirou. Entre de novo.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.erro || `Erro ${r.status}. Veja o terminal do CRM.`);
  return d;
}

let avisoTimer;
function avisar(msg) {
  const a = $('#aviso');
  a.textContent = msg;
  a.hidden = false;
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => { a.hidden = true; }, 5000);
}

// ---------- navegação ----------
function mostrar(aba) {
  E.aba = aba;
  $$('.aba').forEach((b) => {
    const ativa = b.dataset.aba === aba;
    b.classList.toggle('ativa', ativa);
    if (ativa) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $$('main > .painel').forEach((p) => { p.hidden = p.id !== aba; });
  $('#titulo').textContent = TITULOS[aba];
  desenharAba();
}
function desenharAba() {
  ({ inicio: desenharInicio, conversas: desenharLista, funil: desenharFunil, relatorio: desenharAnalise, ajustes: () => {} })[E.aba]();
}
$$('.aba').forEach((b) => b.addEventListener('click', () => mostrar(b.dataset.aba)));
document.addEventListener('click', (e) => {
  const ir = e.target.closest('[data-ir]');
  if (ir) {
    if (ir.dataset.filtro) escolherFiltro(ir.dataset.filtro);
    mostrar(ir.dataset.ir);
  }
  const acao = e.target.closest('[data-acao]')?.dataset.acao;
  if (acao === 'novo-lead') abrirNovoLead();
  if (acao === 'importar') abrirImportar();
  const abrir = e.target.closest('[data-abrir]');
  if (abrir) abrirConversa(abrir.dataset.abrir);
  // "Cancelar" é type=button para que Enter acione a ação principal do diálogo
  if (e.target.closest('[data-fechar]')) e.target.closest('dialog').close('cancelar');
});

// ---------- dados ----------
async function carregar() {
  try {
    [E.conversas, E.funil] = await Promise.all([api('conversas'), api('funil')]);
    atualizarContadores();
    desenharAba();
    if (E.aberta && !$('#ficha').contains(document.activeElement)) desenharFicha();
  } catch (e) { avisar(e.message); }
}
async function carregarAtividade() {
  try { E.atividade = await api('atividade'); if (E.aba === 'inicio') desenharInicio(); } catch (e) { avisar(e.message); }
}
function filaEspera() {
  return E.conversas.filter((c) => aberto(lead(c.jid)) && esperando(c)).sort((a, b) => a.ts - b.ts);
}
function atualizarContadores() {
  const n = filaEspera().length;
  const selo = $('#selo-menu');
  selo.hidden = !n;
  selo.textContent = n;
  document.title = n ? `(${n}) CRM · WhatsApp` : 'CRM · WhatsApp';
}
async function status() {
  const s = $('#status');
  let txt, cls;
  try {
    const { estado } = await api('status');
    [txt, cls] = estado === 'open' ? ['WhatsApp conectado', 'ok'] : [`WhatsApp desconectado (${estado}). Leia o QR Code no painel da Evolution.`, 'erro'];
  } catch {
    [txt, cls] = ['Sem conexão com a Evolution. Confira se o túnel está aberto com crm/iniciar.sh.', 'erro'];
  }
  s.className = 'status ' + cls;
  s.title = txt;
  $('.sr', s).textContent = txt;
}

// ---------- início ----------
function desenharInicio() {
  const h = new Date().getHours();
  $('#saudacao').textContent = `${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}${E.nome ? `, ${E.nome}` : ''}`;
  const leads = Object.entries(E.funil.contatos);
  const fila = filaEspera();
  const retomar = leads.filter(([, f]) => pendente(f));
  const atrasadas = retomar.filter(([, f]) => f.retomar < hojeISO());
  const partes = [];
  if (fila.length) partes.push(plural(fila.length, 'resposta pendente', 'respostas pendentes'));
  if (retomar.length) partes.push(plural(retomar.length, 'retomada para hoje', 'retomadas para hoje'));
  $('#resumo').textContent = partes.length ? `Você tem ${partes.join(' e ')}.` : 'Tudo em dia. Nenhuma resposta pendente e nenhuma retomada para hoje.';

  // assinatura: fila de respostas
  const mais = fila[0];
  $('#fila').innerHTML = `
    <span class="fila-rotulo">Fila de respostas</span>
    <span class="fila-numero">${fila.length}</span>
    <span class="fila-texto">${fila.length === 1 ? 'lead esperando sua resposta' : 'leads esperando sua resposta'}</span>
    <div class="fila-rodape">
      ${fila.length ? `<span class="pilha" aria-hidden="true">${fila.slice(0, 4).map((c) => `<span>${esc(iniciais(nomeDe(c.jid)))}</span>`).join('')}</span>
        <span class="fila-espera">A mais antiga espera ${haQuanto(mais.ts)}</span>
        <button class="botao-branco" data-abrir="${esc(mais.jid)}">Responder agora ${SETA}</button>`
      : `<span class="fila-espera">Tudo respondido. Bom momento para prospectar.</span><button class="botao-branco" data-acao="novo-lead">Adicionar lead ${SETA}</button>`}
    </div>`;

  const abertos = leads.filter(([, f]) => aberto(f));
  const mes = hojeISO().slice(0, 7);
  const fechadosMes = leads.filter(([, f]) => f.etapa === 'Fechado' && (f.historico || []).some((x) => x.etapa === 'Fechado' && x.em.slice(0, 7) === mes));
  const contatosHoje = leads.filter(([, f]) => (f.historico || []).some((x) => x.etapa === 'Contatado' && new Date(x.em).toLocaleDateString('sv') === hojeISO())).length;
  const teto = E.prefs.tetoDiario;
  const kpi = (id, rotulo, valor, sub, ir, destino, filtro) => {
    $('#' + id).innerHTML = `<div class="kpi-topo">${rotulo}<button class="kpi-ir" data-ir="${ir}" ${filtro ? `data-filtro="${filtro}"` : ''} aria-label="${destino}" title="${destino}">${SETA}</button></div>
      <span class="kpi-valor">${valor}</span><span class="kpi-sub">${sub}</span>`;
  };
  kpi('kpi-retomar', 'Retomar hoje', retomar.length, atrasadas.length ? `${plural(atrasadas.length, 'atrasada', 'atrasadas')} de outros dias` : 'Nenhuma atrasada', 'conversas', 'Ver conversas para retomar', 'retomar');
  kpi('kpi-negociacao', 'Em negociação', reais(abertos.reduce((t, [, f]) => t + (f.valor || 0), 0)), plural(abertos.length, 'lead aberto', 'leads abertos'), 'funil', 'Abrir funil');
  kpi('kpi-ritmo', 'Primeiros contatos hoje', `${contatosHoje}<small class="kpi-de"> de ${teto}</small>`,
    contatosHoje >= teto ? 'Limite do dia atingido. Pare por hoje para proteger o número.' : `Faltam ${teto - contatosHoje} até o seu limite diário`, 'ajustes', 'Mudar o limite diário');
  $('#kpi-ritmo').classList.toggle('alerta', contatosHoje >= teto);
  kpi('kpi-fechados', 'Fechados no mês', reais(fechadosMes.reduce((t, [, f]) => t + (f.valor || 0), 0)), plural(fechadosMes.length, 'negócio', 'negócios'), 'funil', 'Abrir funil');

  // gráfico
  const max = Math.max(1, ...E.atividade.flatMap((d) => [d.enviadas, d.recebidas]));
  const tot = E.atividade.reduce((t, d) => [t[0] + d.recebidas, t[1] + d.enviadas], [0, 0]);
  const g = $('#grafico');
  g.setAttribute('aria-label', E.atividade.length ? `Últimos 14 dias: ${tot[0]} mensagens recebidas e ${tot[1]} enviadas` : 'Contando mensagens');
  $('#grafico-total').textContent = E.atividade.length ? `${tot[0]} recebidas · ${tot[1]} enviadas` : '';
  g.innerHTML = E.atividade.length ? E.atividade.map((d) => `
    <div class="dia${d.dia === hojeISO() ? ' hoje' : ''}" title="${dataCurta(d.dia)}: ${d.recebidas} recebidas, ${d.enviadas} enviadas">
      <div class="par"><i class="r" data-altura="${(d.recebidas / max) * 100}"></i><i class="e" data-altura="${(d.enviadas / max) * 100}"></i></div>
      <small>${d.dia.slice(8)}</small></div>`).join('') : '<p class="dica">Contando as mensagens dos últimos 14 dias…</p>';
  medir(g);

  // funil por etapa
  const porEtapa = E.funil.etapas.map((et) => { const l = leads.filter(([, f]) => f.etapa === et); return [et, l.length, l.reduce((t, [, f]) => t + (f.valor || 0), 0)]; });
  const maxEt = Math.max(1, ...porEtapa.map((x) => x[1]));
  $('#etapas-resumo').innerHTML = leads.length ? porEtapa.map(([et, n, v]) => `
    <div class="etapa-linha"><i class="etapa-cor et-${SLUG[et]}"></i><span class="etapa-nome">${esc(et)}</span><span class="etapa-num">${n}</span>
      <span class="etapa-barra"><i class="et-${SLUG[et]}" data-largura="${(n / maxEt) * 100}"></i></span>
      ${v ? `<span class="etapa-valor">${reais(v)}</span>` : ''}</div>`).join('')
    : '<div class="vazio-cartao"><b>Funil vazio</b>Adicione um lead ou importe a planilha da prospecção.<br><br><button class="secundario" data-acao="importar">Importar planilha</button></div>';
  medir($('#etapas-resumo'));

  // precisa de você: respostas, retomadas, parados, sem ação, prontos para o 1º contato
  const itens = new Map();
  const por = (jid, motivo, urgente) => { if (!itens.has(jid)) itens.set(jid, { jid, motivo, urgente }); };
  fila.forEach((c) => por(c.jid, `Espera sua resposta ${haQuanto(c.ts)}`, true));
  retomar.sort(([, a], [, b]) => a.retomar.localeCompare(b.retomar)).forEach(([jid, f]) => {
    const d = diasEntre(f.retomar, hojeISO());
    por(jid, d > 0 ? `Retomada atrasada ${plural(d, 'dia', 'dias')}` : 'Retomar hoje', d > 0);
  });
  leads.filter(([jid]) => diasParado(jid)).forEach(([jid, f]) => por(jid, `Parado em ${f.etapa} há ${plural(diasParado(jid), 'dia', 'dias')}`, false));
  leads.filter(([, f]) => semAcao(f)).forEach(([jid]) => por(jid, 'Sem próxima ação marcada', false));
  leads.filter(([jid, f]) => f.etapa === 'Novo lead' && !conversa(jid)?.ts).slice(0, 5).forEach(([jid]) => por(jid, 'Pronto para o primeiro contato', false));
  const lista = [...itens.values()];
  $('#pendencias').innerHTML = lista.length ? lista.slice(0, 8).map((i) => `
    <li class="pendencia"><span class="avatar" aria-hidden="true">${esc(iniciais(nomeDe(i.jid)))}</span>
      <span><b>${esc(nomeDe(i.jid))}</b><span class="motivo${i.urgente ? ' urgente' : ''}">${esc(i.motivo)}</span></span>
      ${pilula(lead(i.jid).etapa)}
      <button class="secundario" data-abrir="${esc(i.jid)}">Abrir conversa</button></li>`).join('')
    + (lista.length > 8 ? `<li class="dica">E mais ${lista.length - 8} no funil.</li>` : '')
    : '<li class="vazio-cartao"><b>Tudo em dia</b>Nenhuma resposta pendente, retomada vencida ou lead parado.</li>';
  const fora = E.conversas.filter((c) => !lead(c.jid) && c.naoLidas > 0).length;
  $('#fora-funil').innerHTML = fora ? `Fora do funil: ${plural(fora, 'conversa com mensagens não lidas', 'conversas com mensagens não lidas')}. <button class="link" data-ir="conversas" data-filtro="naolidas">Ver não lidas</button>` : '';
}

// ---------- conversas: lista ----------
const FILTROS = {
  todas: () => true,
  esperando: (c) => esperando(c),
  naolidas: (c) => c.naoLidas > 0,
  funil: (c) => !!lead(c.jid),
  retomar: (c) => pendente(lead(c.jid)),
};
function escolherFiltro(f) {
  E.filtro = f;
  $$('.filtro').forEach((x) => { x.classList.toggle('ativo', x.dataset.filtro === f); x.setAttribute('aria-pressed', x.dataset.filtro === f); });
  if (E.aba === 'conversas') desenharLista();
}
$('#filtros').addEventListener('click', (e) => { const b = e.target.closest('.filtro'); if (b) escolherFiltro(b.dataset.filtro); });
function filtradas() {
  const q = $('#busca').value.trim().toLowerCase();
  const qn = q.replace(/\D/g, '');
  return E.conversas.filter(FILTROS[E.filtro])
    .filter((c) => !q || nomeDe(c.jid).toLowerCase().includes(q) || (qn && c.numero.includes(qn))
      || etiquetasDe(lead(c.jid)).some((e) => e.toLowerCase().includes(q.replace(/^#/, ''))));
}
function desenharLista() {
  const l = filtradas();
  const q = $('#busca').value.trim();
  $('#lista-conversas').innerHTML = l.slice(0, 300).map((c) => {
    const f = lead(c.jid);
    const espera = aberto(f) && esperando(c);
    return `<li><button class="item${c.jid === E.aberta ? ' ativo' : ''}" data-jid="${esc(c.jid)}">
      <span class="avatar" aria-hidden="true">${esc(iniciais(nomeDe(c.jid)))}</span>
      <span class="item-corpo">
        <span class="item-linha"><span class="item-nome">${esc(nomeDe(c.jid))}</span>
          <span class="item-hora${espera ? ' urgente' : ''}">${espera ? haQuanto(c.ts) : c.ts ? quando(c.ts) : 'novo'}</span></span>
        <span class="item-linha"><span class="item-ultima">${c.ts ? (c.ultimaMinha ? 'Você: ' : '') + esc(c.ultima) : 'Ainda sem mensagens'}</span>
          <span class="item-selos">${f ? pilula(f.etapa) : ''}${pendente(f) ? '<span class="pilula contorno">Retomar</span>' : ''}${c.naoLidas ? `<span class="contador">${c.naoLidas}</span>` : ''}</span></span>
      </span></button></li>`;
  }).join('') || `<li class="lista-vazia">${q ? `Nenhum contato encontrado para “${esc(q)}”.` : 'Nenhuma conversa neste filtro.'}</li>`;
}
$('#lista-conversas').addEventListener('click', (e) => { const b = e.target.closest('.item'); if (b) abrirConversa(b.dataset.jid); });
$('#busca').addEventListener('input', () => { if (E.aba !== 'conversas') mostrar('conversas'); else desenharLista(); });

// ---------- conversas: chat ----------
async function abrirConversa(jid) {
  E.aberta = jid;
  E.msgs = [];
  if (E.aba !== 'conversas') mostrar('conversas'); else desenharLista();
  const sec = $('#conversas');
  sec.classList.add('aberta', 'com-ficha');
  sec.classList.remove('ficha-aberta');
  const c = conversa(jid);
  const bloqueado = lead(jid)?.motivoPerda === NAO_CONTATAR;
  $('#chat').innerHTML = `
    <div class="chat-topo">
      <button class="secundario voltar" aria-label="Voltar para a lista">←</button>
      <span class="avatar" aria-hidden="true">${esc(iniciais(nomeDe(jid)))}</span>
      <div><h2 id="chat-nome">${esc(nomeDe(jid))}</h2><span class="mono">+${esc(c?.numero || jid.split('@')[0])}</span></div>
      <div class="acoes-topo"><button class="secundario so-estreito" id="ver-ficha" aria-controls="ficha">Ficha</button></div>
    </div>
    <div class="mensagens" id="mensagens" aria-live="polite"><div class="vazio">Carregando mensagens…</div></div>
    <form class="compor" id="compor">
      <div id="faixas"></div>
      <div class="caixa-texto">
        <ul id="rapidas" class="rapidas" role="listbox" aria-label="Respostas rápidas" hidden></ul>
        <textarea id="texto" placeholder="Escreva a mensagem. Digite / para usar uma resposta rápida." aria-label="Mensagem" ${bloqueado ? 'disabled' : ''}></textarea>
      </div>
      <div class="acoes">
        <input id="pedido" class="campo pedido" placeholder="Orientação para a IA (opcional), ex.: mandar o preço" aria-label="Orientação para a IA">
        <button type="button" id="sugerir" class="secundario">Sugerir resposta</button>
        <button class="primario" id="enviar" ${bloqueado ? 'disabled' : ''}>Enviar</button>
      </div>
      <span class="atalho"><kbd>Ctrl</kbd> + <kbd>Enter</kbd> envia · <kbd>/</kbd> no início abre as respostas rápidas · <kbd>J</kbd> <kbd>K</kbd> trocam de conversa</span>
    </form>`;
  $('.voltar').addEventListener('click', () => { E.aberta = null; sec.classList.remove('aberta', 'com-ficha', 'ficha-aberta'); $('#ficha').hidden = true; desenharLista(); });
  $('#ver-ficha').addEventListener('click', () => sec.classList.toggle('ficha-aberta'));
  $('#compor').addEventListener('submit', (e) => { e.preventDefault(); enviar(); });
  $('#texto').addEventListener('keydown', teclaTexto);
  $('#texto').addEventListener('input', atualizarRapidas);
  $('#sugerir').addEventListener('click', () => usarIA('resposta'));
  desenharFicha();
  await carregarMensagens(true);
}

function desenharFaixas() {
  const f = lead(E.aberta);
  const t = $('#texto');
  const faixas = [];
  if (f?.motivoPerda === NAO_CONTATAR) faixas.push('<div class="faixa">Este lead pediu para não ser contatado. O envio e a IA estão bloqueados.</div>');
  else {
    if (f?.rascunho && !E.msgs.length) {
      if (!t.value) t.value = f.rascunho;
      faixas.push('<div class="faixa">Mensagem da prospecção carregada. Ajuste a saudação ao horário antes de enviar.</div>');
    }
    if (f?.etapa === 'Contatado' && esperando(conversa(E.aberta))) faixas.push('<div class="faixa">O lead respondeu. Se não foi resposta automática, <button type="button" class="link" id="marcar-respondeu">mover para Respondeu</button>.</div>');
    if (pendente(f) && f.retomadaTexto && E.msgs.length) faixas.push('<div class="faixa">Está na hora de retomar este lead. <button type="button" class="link" id="usar-retomada">Usar texto da retomada</button></div>');
  }
  $('#faixas').innerHTML = faixas.join('');
  $('#usar-retomada')?.addEventListener('click', () => { t.value = f.retomadaTexto; t.focus(); });
  $('#marcar-respondeu')?.addEventListener('click', () => moverEtapa(E.aberta, 'Respondeu'));
  const b = $('#sugerir');
  b.disabled = !f || f.motivoPerda === NAO_CONTATAR;
  b.title = f ? 'A IA lê a conversa e escreve uma sugestão para você revisar' : 'Adicione o contato ao funil para usar a IA';
}

function midia(m, jid) {
  const src = `api/midia?jid=${encodeURIComponent(jid)}&id=${encodeURIComponent(m.id)}`;
  const de = m.eu ? 'enviada' : 'recebida';
  const corpo = {
    imagem: `<a href="${src}" target="_blank" rel="noopener"><img class="midia-img" src="${src}" loading="lazy" alt="Imagem ${de}"></a>`,
    figurinha: `<img class="midia-figurinha" src="${src}" loading="lazy" alt="Figurinha ${de}">`,
    audio: `<audio controls preload="none" src="${src}" aria-label="Áudio ${de}"></audio>`,
    video: `<video class="midia-video" controls preload="none" src="${src}" aria-label="Vídeo ${de}"></video>`,
    documento: `<a class="midia-doc" href="${src}&baixar=1&nome=${encodeURIComponent(m.arquivo)}">Baixar ${esc(m.arquivo || 'documento')}</a>`,
  }[m.midia];
  return corpo + (m.legenda ? `<span class="legenda">${esc(m.legenda)}</span>` : '');
}

async function carregarMensagens(rolar) {
  const jid = E.aberta;
  try {
    const msgs = await api('mensagens?jid=' + encodeURIComponent(jid));
    if (jid !== E.aberta) return;
    E.msgs = msgs;
    // Só redesenha quando muda: senão o áudio ou vídeo que está tocando para a cada 10 s.
    const assinatura = jid + msgs.map((m) => m.id).join();
    if (!rolar && assinatura === E.assinatura) return;
    E.assinatura = assinatura;
    const box = $('#mensagens');
    const noFim = rolar || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    let dia = '';
    box.innerHTML = msgs.map((m) => {
      const d = dataBR(m.ts);
      const sep = d !== dia ? `<div class="dia-sep">${(dia = d)}</div>` : '';
      return `${sep}<div class="bolha${m.eu ? ' eu' : ''}${m.midia ? ' com-midia' : ''}">${m.midia ? midia(m, jid) : esc(m.texto)}<time>${hora(m.ts)}</time></div>`;
    }).join('') || '<div class="vazio"><b>Nenhuma mensagem ainda</b><span>Escreva abaixo para fazer o primeiro contato.</span></div>';
    if (noFim) box.scrollTop = box.scrollHeight;
    if (rolar) desenharFaixas();
  } catch (e) { avisar(e.message); }
}

async function enviar() {
  const t = $('#texto');
  if (!t.value.trim()) return avisar('Escreva a mensagem antes de enviar.');
  if (t.value.includes('{link_demo}')) return avisar('Troque {link_demo} pelo link da demonstração antes de enviar.');
  const b = $('#enviar');
  b.disabled = true;
  b.textContent = 'Enviando…';
  try {
    const f = lead(E.aberta);
    const r = await api('enviar', { jid: E.aberta, texto: t.value });
    t.value = '';
    const primeira = f?.etapa === 'Novo lead';
    const retomou = !primeira && pendente(f); // a retomada foi feita: marca a próxima
    E.aberta = r.jid;
    if (primeira) await api('funil', { jid: E.aberta, etapa: 'Contatado', siteConferido: true });
    else if (retomou) await api('funil', { jid: E.aberta, retomar: diasUteis(2) });
    avisar(primeira ? 'Mensagem enviada. O lead foi para Contatado, com retomada em 2 dias úteis.'
      : retomou ? `Mensagem enviada. Próxima retomada em ${dataCurta(diasUteis(2))}.` : 'Mensagem enviada.');
    await carregar();
    await carregarMensagens(true);
  } catch (e) { avisar('Não foi possível enviar. ' + e.message); }
  b.disabled = false;
  b.textContent = 'Enviar';
}

async function usarIA(modo) {
  const b = modo === 'resumo' ? $('#resumir') : $('#sugerir');
  const txt = b.textContent;
  b.disabled = true;
  b.textContent = modo === 'resumo' ? 'Resumindo…' : 'Escrevendo…';
  try {
    const { texto } = await api('ia/sugerir', { jid: E.aberta, pedido: $('#pedido')?.value || '', modo });
    if (modo === 'resumo') {
      const n = $('#f-nota');
      n.value = (n.value ? n.value + '\n\n' : '') + texto;
      n.focus();
      avisar('Resumo inserido na anotação. Revise e clique fora do campo para salvar.');
    } else {
      $('#texto').value = texto;
      $('#texto').focus();
    }
  } catch (e) { avisar(e.message); }
  b.textContent = txt;
  b.disabled = false;
  if (modo !== 'resumo') desenharFaixas();
}

// respostas rápidas com "/"
let rapidaSel = 0;
function preencher(t) {
  const f = lead(E.aberta) || {};
  return t.replaceAll('{nome}', f.nome || conversa(E.aberta)?.nome || '').replaceAll('{link_demo}', f.linkDemo || '{link_demo}');
}
function atualizarRapidas() {
  const t = $('#texto');
  const ul = $('#rapidas');
  const m = t.value.match(/^\/(.*)$/s);
  if (!m || !E.respostas.length) { ul.hidden = true; return; }
  const q = m[1].toLowerCase();
  const op = E.respostas.map((r, i) => [r, i]).filter(([r]) => r.toLowerCase().includes(q)).slice(0, 6);
  rapidaSel = Math.min(rapidaSel, Math.max(0, op.length - 1));
  ul.hidden = !op.length;
  ul.innerHTML = op.map(([r, i], k) => `<li role="option" data-i="${i}" aria-selected="${k === rapidaSel}">${esc(preencher(r).slice(0, 140))}</li>`).join('');
}
function inserirRapida(i) {
  const t = $('#texto');
  t.value = preencher(E.respostas[i]);
  $('#rapidas').hidden = true;
  t.focus();
  if (t.value.includes('{link_demo}')) avisar('Este lead ainda não tem link da demonstração na ficha. Troque {link_demo} antes de enviar.');
}
document.addEventListener('mousedown', (e) => { const li = e.target.closest('#rapidas li'); if (li) { e.preventDefault(); inserirRapida(Number(li.dataset.i)); } });
function teclaTexto(e) {
  const ul = $('#rapidas');
  if (!ul.hidden) {
    const itens = $$('li', ul);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); rapidaSel = (rapidaSel + (e.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length; atualizarRapidas(); return; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); inserirRapida(Number(itens[rapidaSel].dataset.i)); return; }
    if (e.key === 'Escape') { ul.hidden = true; return; }
  }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enviar(); }
}

// ---------- ficha ----------
function desenharFicha() {
  const fi = $('#ficha');
  const jid = E.aberta;
  if (!jid) { fi.hidden = true; return; }
  fi.hidden = false;
  const f = lead(jid);
  if (!f) {
    fi.innerHTML = `<div class="ficha-vazia"><h3>Fora do funil</h3>
      <p class="dica">Adicione ao funil para acompanhar etapa, valor e retomada. A IA também passa a funcionar para este contato.</p>
      <button class="primario" id="add-funil">Adicionar ao funil</button></div>`;
    $('#add-funil').addEventListener('click', () => moverEtapa(jid, 'Novo lead'));
    return;
  }
  const ordem = E.funil.etapas.filter((e) => e !== 'Perdido');
  const idx = ordem.indexOf(f.etapa);
  const linkSite = f.linkSite || `https://www.google.com/search?q=${encodeURIComponent((f.nome || '') + ' site')}`;
  fi.innerHTML = `
    <section><h3>Etapa</h3>
      <div class="trilha-etapas">${ordem.map((e, i) => `<button class="passo${e === f.etapa ? ' atual' : i < idx ? ' feito' : ''}" data-etapa="${esc(e)}" ${e === f.etapa ? 'aria-current="step"' : ''}><i class="et-${SLUG[e]}"></i>${esc(e)}</button>`).join('')}</div>
      ${f.etapa === 'Perdido' ? `<p class="perdido">Perdido: ${esc(f.motivoPerda || 'sem motivo')}. Clique numa etapa para reabrir.</p>`
        : '<button class="link" data-etapa="Perdido">Marcar como perdido</button>'}
    </section>
    <section><h3>Próxima ação</h3>
      <label>Retomar em<input type="date" id="f-retomar" class="campo" value="${esc(f.retomar)}"></label>
      <div class="rapidos" aria-label="Atalhos de data">
        <button data-data="${hojeISO()}">Hoje</button><button data-data="${diasUteis(1)}">+1 dia útil</button>
        <button data-data="${diasUteis(2)}">+2 dias úteis</button><button data-data="${diasUteis(5)}">+1 semana</button><button data-data="">Limpar</button></div>
      ${semAcao(f) ? '<p class="motivo urgente">Sem próxima ação. Marque uma data para não esquecer este lead.</p>' : ''}
    </section>
    <section><h3>Etiquetas</h3>
      ${etiquetasDe(f).length ? `<div class="etiquetas">${etiquetasDe(f).map((e) => `<button class="etiqueta" data-tirar-etiqueta="${esc(e)}" aria-label="Tirar a etiqueta ${esc(e)}">#${esc(e)} <span aria-hidden="true">×</span></button>`).join('')}</div>` : ''}
      <input id="f-etiqueta" class="campo" list="lista-etiquetas" maxlength="30" placeholder="Digite uma etiqueta e aperte Enter" aria-label="Nova etiqueta">
      <datalist id="lista-etiquetas">${todasEtiquetas().filter((e) => !etiquetasDe(f).includes(e)).map((e) => `<option value="${esc(e)}">`).join('')}</datalist>
    </section>
    <section><h3>Negócio</h3>
      <label>Nome<input id="f-nome" class="campo" value="${esc(f.nome || conversa(jid)?.nome || '')}" maxlength="120"></label>
      <div class="dois"><label>Valor (R$)<input id="f-valor" class="campo" type="number" min="0" step="any" value="${f.valor ?? ''}"></label>
        <label>Sinal (R$)<input id="f-sinal" class="campo" type="number" min="0" step="any" value="${f.sinal ?? ''}"></label></div>
      <label>Origem<select id="f-origem" class="campo"><option value="">Não informada</option>${E.funil.origens.map((o) => `<option${o === f.origem ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
      <label>Link da demonstração<input id="f-demo" class="campo" type="url" placeholder="https://…" value="${esc(f.linkDemo)}"></label>
      <label class="marcar"><input type="checkbox" id="f-site" ${f.siteConferido ? 'checked' : ''}> Conferi que não tem site</label>
      <a class="link" href="${esc(linkSite)}" target="_blank" rel="noopener noreferrer">Conferir no Google ↗</a>
    </section>
    <section><h3>Anotação</h3>
      <textarea id="f-nota" rows="4" aria-label="Anotação" placeholder="Objeções, combinados, detalhes do negócio">${esc(f.nota)}</textarea>
      <button class="link" id="resumir">Resumir conversa com IA</button>
    </section>
    <section><h3>Histórico</h3>
      <ol class="historico">${(f.historico || []).slice().reverse().map((h) => `<li class="hist-${SLUG[h.etapa]}">${esc(h.etapa)}<small>${new Date(h.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small></li>`).join('') || '<li>Sem registros</li>'}</ol>
    </section>
    <button class="link tirar" id="tirar">Tirar do funil</button>`;
  $$('[data-etapa]', fi).forEach((b) => b.addEventListener('click', () => { if (b.dataset.etapa !== f.etapa) moverEtapa(jid, b.dataset.etapa); }));
  $$('[data-data]', fi).forEach((b) => b.addEventListener('click', () => { $('#f-retomar').value = b.dataset.data; salvarLead({ retomar: b.dataset.data }); }));
  $('#f-retomar').addEventListener('change', (e) => salvarLead({ retomar: e.target.value }));
  $('#f-nome').addEventListener('change', (e) => salvarLead({ nome: e.target.value.trim() }));
  $('#f-valor').addEventListener('change', (e) => salvarLead({ valor: e.target.value }));
  $('#f-sinal').addEventListener('change', (e) => salvarLead({ sinal: e.target.value }));
  $('#f-origem').addEventListener('change', (e) => salvarLead({ origem: e.target.value }));
  $('#f-demo').addEventListener('change', (e) => salvarLead({ linkDemo: e.target.value.trim() }));
  $('#f-site').addEventListener('change', (e) => salvarLead({ siteConferido: e.target.checked }));
  $('#f-nota').addEventListener('blur', (e) => { if (e.target.value !== (lead(jid)?.nota || '')) salvarLead({ nota: e.target.value }); });
  $('#resumir').addEventListener('click', () => usarIA('resumo'));
  $('#f-etiqueta').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const nova = e.target.value.trim().replace(/^#/, '');
    if (!nova) return;
    if (etiquetasDe(f).some((x) => x.toLowerCase() === nova.toLowerCase())) return avisar('Este lead já tem essa etiqueta.');
    salvarLead({ etiquetas: [...etiquetasDe(f), nova] }, `Etiqueta #${nova} adicionada.`).then(() => $('#f-etiqueta')?.focus());
  });
  $$('[data-tirar-etiqueta]', fi).forEach((b) => b.addEventListener('click', () =>
    salvarLead({ etiquetas: etiquetasDe(f).filter((x) => x !== b.dataset.tirarEtiqueta) }, `Etiqueta #${b.dataset.tirarEtiqueta} removida.`)));
  $('#tirar').addEventListener('click', () => confirmar('#dlg-tirar', () => salvarLead({ etapa: null }, 'Lead tirado do funil.')));
}

async function salvarLead(campos, msg = 'Ficha salva.') {
  const jid = E.aberta;
  try {
    await api('funil', { jid, ...campos });
    E.funil = await api('funil');
    if (campos.nome !== undefined) { const h = $('#chat-nome'); if (h) h.textContent = nomeDe(jid); }
    atualizarContadores();
    desenharFicha();
    desenharLista();
    if (E.aberta === jid && $('#faixas')) desenharFaixas();
    avisar(msg);
  } catch (e) { avisar(e.message); }
}

// Muda a etapa com os requisitos de cada uma (lições da análise).
async function moverEtapa(jid, etapa) {
  const f = lead(jid) || {};
  const extra = {};
  if (etapa === 'Perdido') {
    const motivo = await escolherMotivo();
    if (!motivo) return;
    extra.motivoPerda = motivo;
  }
  if (etapa === 'Contatado' && !f.siteConferido) {
    const link = f.linkSite || `https://www.google.com/search?q=${encodeURIComponent((f.nome || nomeDe(jid)) + ' site')}`;
    const ok = await requisito('Este negócio já tem site?',
      `<p>Parte dos leads perdidos já tinha site. Confira antes do primeiro contato.</p><p><a class="link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Conferir no Google ↗</a></p>`,
      'Não tem site, continuar');
    if (!ok) return;
    extra.siteConferido = true;
  }
  if (etapa === 'Fechado' && !(f.sinal > 0)) {
    const ok = await requisito('Você já recebeu o sinal?',
      '<p>Sem sinal, sem trabalho: marque como fechado só depois de receber.</p><label>Valor do sinal (R$)<input type="number" min="1" step="any" id="req-sinal" class="campo" required></label>',
      'Sinal recebido, fechar');
    if (!ok) return;
    extra.sinal = Number($('#req-sinal').value);
  }
  try {
    await api('funil', { jid, etapa, ...extra, ...(lead(jid) ? {} : { nome: nomeDe(jid) }) });
    E.funil = await api('funil');
    atualizarContadores();
    desenharAba();
    if (E.aberta === jid) { desenharFicha(); if ($('#faixas')) desenharFaixas(); }
    avisar(etapa === 'Perdido' ? 'Lead marcado como perdido.' : etapa === 'Fechado' ? `Negócio fechado. Sinal de ${reais(extra.sinal || f.sinal)} registrado.` : `Lead movido para ${etapa}.`);
  } catch (e) { avisar(e.message); }
}

// ---------- diálogos ----------
function confirmar(sel, aoConfirmar) {
  const d = $(sel);
  d.returnValue = '';
  d.showModal();
  d.addEventListener('close', () => { if (d.returnValue === 'ok') aoConfirmar(); }, { once: true });
}
function escolherMotivo() {
  return new Promise((ok) => {
    const d = $('#dlg-perda');
    $('#motivos').innerHTML = E.funil.motivos.map((m, i) => `<label><input type="radio" name="motivo" value="${esc(m)}" ${i === 0 ? 'checked' : ''}>${esc(m)}</label>`).join('');
    d.returnValue = '';
    d.showModal();
    d.addEventListener('close', () => ok(d.returnValue === 'ok' ? $('#form-perda').motivo.value : null), { once: true });
  });
}
function requisito(titulo, corpo, botao) {
  return new Promise((ok) => {
    const d = $('#dlg-requisito');
    $('#req-titulo').textContent = titulo;
    $('#req-corpo').innerHTML = corpo;
    $('#req-ok').textContent = botao;
    d.returnValue = '';
    d.showModal();
    d.addEventListener('close', () => ok(d.returnValue === 'ok'), { once: true });
  });
}
function abrirNovoLead() {
  const form = $('#form-novo');
  form.reset();
  form.origem.innerHTML = '<option value="">Não informada</option>' + E.funil.origens.map((o) => `<option>${esc(o)}</option>`).join('');
  $('#dlg-novo').returnValue = '';
  $('#dlg-novo').showModal();
}
$('#form-novo').addEventListener('submit', async (e) => {
  if (e.submitter?.value !== 'ok') return;
  e.preventDefault();
  const form = e.target;
  try {
    const r = await api('funil/novo', { nome: form.nome.value.trim(), numero: form.numero.value, origem: form.origem.value });
    $('#dlg-novo').close();
    await carregar();
    avisar('Lead adicionado em Novo lead.');
    abrirConversa(r.jid);
  } catch (err) { avisar(err.message); }
});

// importar CSV de leads (colunas reconhecidas: Nome, Celular/Telefone, Conferir site, Observações, Mensagem, Retomada)
function lerCSV(texto) {
  const linhas = [];
  let campo = '', linha = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (aspas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; } else if (ch === '"') aspas = false; else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === ',') { linha.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = '';
    } else campo += ch;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.filter((l) => l.some((c) => c.trim()));
}
function leadsDoCSV(texto) {
  const [cab = [], ...corpo] = lerCSV(texto.replace(/^﻿/, ''));
  const col = (...nomes) => cab.findIndex((c) => nomes.includes(c.trim().toLowerCase()));
  const i = { nome: col('nome do negócio', 'nome', 'title'), numero: col('celular', 'telefone', 'número', 'numero', 'phone'),
    site: col('conferir site'), obs: col('observações', 'observacoes'), msg: col('mensagem'), ret: col('retomada') };
  if (i.numero < 0) throw new Error('A planilha precisa de uma coluna "Celular" ou "Telefone".');
  const v = (l, k) => (i[k] >= 0 ? (l[i[k]] || '').trim() : '');
  return corpo.map((l) => ({ nome: v(l, 'nome'), numero: v(l, 'numero'), linkSite: v(l, 'site'), nota: v(l, 'obs'), mensagem: v(l, 'msg'), retomada: v(l, 'ret') }));
}
let paraImportar = [];
function abrirImportar() {
  $('#form-importar').reset();
  paraImportar = [];
  $('#importar-previa').textContent = '';
  $('#importar-ok').disabled = true;
  $('#dlg-importar').returnValue = '';
  $('#dlg-importar').showModal();
}
$('#form-importar').arquivo.addEventListener('change', async (e) => {
  const arq = e.target.files[0];
  $('#importar-ok').disabled = true;
  if (!arq) return;
  try {
    paraImportar = leadsDoCSV(await arq.text());
    const semNumero = paraImportar.filter((l) => l.numero.replace(/\D/g, '').length < 10).length;
    $('#importar-previa').textContent = `${plural(paraImportar.length, 'lead encontrado', 'leads encontrados')}${semNumero ? `; ${plural(semNumero, 'linha sem número válido será ignorada', 'linhas sem número válido serão ignoradas')}` : ''}.`;
    $('#importar-ok').disabled = !paraImportar.length;
  } catch (err) { $('#importar-previa').textContent = err.message; }
});
$('#form-importar').addEventListener('submit', async (e) => {
  if (e.submitter?.value !== 'ok') return;
  e.preventDefault();
  try {
    const r = await api('funil/importar', { leads: paraImportar });
    $('#dlg-importar').close();
    await carregar();
    const partes = [plural(r.novos, 'lead importado', 'leads importados')];
    if (r.repetidos) partes.push(`${r.repetidos} já ${r.repetidos === 1 ? 'estava' : 'estavam'} no funil`);
    if (r.invalidos) partes.push(plural(r.invalidos, 'número inválido ignorado', 'números inválidos ignorados'));
    avisar(partes.join(', ') + '.');
  } catch (err) { avisar(err.message); }
});

// ---------- funil ----------
$$('.alternar button').forEach((b) => b.addEventListener('click', () => {
  E.modoFunil = b.dataset.modo;
  $$('.alternar button').forEach((x) => { x.classList.toggle('ativo', x === b); x.setAttribute('aria-pressed', x === b); });
  desenharFunil();
}));
function selosLead(jid, f) {
  const c = conversa(jid);
  const s = [];
  if (f.valor) s.push(`<span class="pilula neutra mono">${reais(f.valor)}</span>`);
  s.push(...etiquetasDe(f).map(pilulaEtiqueta));
  if (aberto(f) && esperando(c)) s.push(`<span class="pilula contorno">Espera você ${haQuanto(c.ts)}</span>`);
  if (aberto(f) && f.retomar) s.push(`<span class="pilula ${pendente(f) ? 'contorno' : 'neutra'}">Retomar ${f.retomar === hojeISO() ? 'hoje' : dataCurta(f.retomar)}</span>`);
  if (semAcao(f)) s.push('<span class="pilula contorno">Sem próxima ação</span>');
  if (diasParado(jid)) s.push(`<span class="pilula contorno">Parado há ${plural(diasParado(jid), 'dia', 'dias')}</span>`);
  if (f.etapa === 'Perdido' && f.motivoPerda) s.push(`<span class="pilula neutra">${esc(f.motivoPerda)}</span>`);
  return s.join('');
}
const ordemPrioridade = ([ja, a], [jb, b]) => Number(pendente(b)) - Number(pendente(a)) || (a.retomar || '9').localeCompare(b.retomar || '9') || ultimaAtividade(jb) - ultimaAtividade(ja);
function desenharFunil() {
  const etiquetas = todasEtiquetas();
  if (!etiquetas.includes(E.etiqueta)) E.etiqueta = '';
  const sel = $('#filtro-etiqueta');
  sel.hidden = !etiquetas.length;
  sel.innerHTML = '<option value="">Todas as etiquetas</option>' + etiquetas.map((e) => `<option${e === E.etiqueta ? ' selected' : ''} value="${esc(e)}">#${esc(e)}</option>`).join('');
  const leads = Object.entries(E.funil.contatos).filter(([, f]) => !E.etiqueta || etiquetasDe(f).includes(E.etiqueta));
  const vazio = !Object.keys(E.funil.contatos).length;
  $('#estagios').hidden = vazio;
  $('#quadro').hidden = vazio || E.modoFunil !== 'quadro';
  $('#tabela').hidden = vazio || E.modoFunil !== 'lista';
  $('#funil-vazio').hidden = !vazio;
  if (vazio) return;
  const daEtapa = (et) => leads.filter(([, f]) => f.etapa === et);
  $('#estagios').innerHTML = E.funil.etapas.map((et) => {
    const l = daEtapa(et);
    const v = l.reduce((t, [, f]) => t + (f.valor || 0), 0);
    return `<div class="estagio et-${SLUG[et]}"><span class="estagio-nome">${esc(et)}</span><span class="estagio-num">${l.length}</span><span class="estagio-valor">${v ? reais(v) : 'R$ —'}</span></div>`;
  }).join('');
  if (E.modoFunil === 'quadro') {
    $('#quadro').innerHTML = E.funil.etapas.map((et) => `<div class="coluna" data-coluna="${esc(et)}" aria-label="${esc(et)}">${daEtapa(et).sort(ordemPrioridade).map(([jid, f]) => `
        <div class="lead${pendente(f) || diasParado(jid) ? ' atrasado' : ''}" draggable="true" data-jid="${esc(jid)}">
          <button class="abrir" data-abrir="${esc(jid)}">${esc(nomeDe(jid))}</button>
          <p>${esc(f.nota || conversa(jid)?.ultima || 'Sem anotação')}</p>
          <div class="lead-rodape">${selosLead(jid, f)}</div>
          <select class="mover" data-jid="${esc(jid)}" aria-label="Mover ${esc(nomeDe(jid))} para outra etapa">
            ${E.funil.etapas.map((e) => `<option${e === et ? ' selected' : ''}>${esc(e)}</option>`).join('')}</select>
        </div>`).join('') || '<p class="coluna-vazia">Nenhum lead nesta etapa. Arraste um cartão para cá.</p>'}</div>`).join('');
  } else {
    $('#tabela').innerHTML = `<table><thead><tr><th scope="col">Lead</th><th scope="col">Etapa</th><th scope="col">Valor</th><th scope="col">Próxima ação</th><th scope="col">Origem</th><th scope="col">Última mensagem</th></tr></thead><tbody>
      ${leads.slice().sort(ordemPrioridade).map(([jid, f]) => { const c = conversa(jid); return `<tr data-abrir="${esc(jid)}" tabindex="0">
        <td><span class="contato"><span class="avatar" aria-hidden="true">${esc(iniciais(nomeDe(jid)))}</span><span><b>${esc(nomeDe(jid))}</b><small>+${esc(jid.split('@')[0])}</small>${etiquetasDe(f).length ? `<span class="etiquetas">${etiquetasDe(f).map(pilulaEtiqueta).join('')}</span>` : ''}</span></span></td>
        <td>${pilula(f.etapa)}</td><td class="mono">${f.valor ? reais(f.valor) : '—'}</td>
        <td>${aberto(f) && f.retomar ? `<span class="pilula ${pendente(f) ? 'contorno' : 'neutra'}">${f.retomar === hojeISO() ? 'Hoje' : dataCurta(f.retomar)}</span>` : semAcao(f) ? '<span class="pilula contorno">Sem data</span>' : '—'}</td>
        <td>${esc(f.origem || '—')}</td>
        <td class="dica">${c?.ts ? `${c.ultimaMinha ? 'Você' : 'Lead'}, ${quando(c.ts)}` : 'Sem mensagens'}</td></tr>`; }).join('')}</tbody></table>`;
  }
}
$('#filtro-etiqueta').addEventListener('change', (e) => { E.etiqueta = e.target.value; desenharFunil(); });
$('#quadro').addEventListener('change', (e) => { if (e.target.matches('.mover')) moverEtapa(e.target.dataset.jid, e.target.value).then(desenharFunil); });
$('#tabela').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.abrir) abrirConversa(e.target.dataset.abrir); });
// arrastar e soltar entre colunas
$('#quadro').addEventListener('dragstart', (e) => {
  const c = e.target.closest('.lead');
  if (!c) return;
  e.dataTransfer.setData('text/plain', c.dataset.jid);
  c.classList.add('arrastando');
});
$('#quadro').addEventListener('dragend', (e) => e.target.closest('.lead')?.classList.remove('arrastando'));
$('#quadro').addEventListener('dragover', (e) => {
  const col = e.target.closest('.coluna');
  if (!col) return;
  e.preventDefault();
  $$('.coluna.alvo').forEach((x) => x !== col && x.classList.remove('alvo'));
  col.classList.add('alvo');
});
$('#quadro').addEventListener('drop', (e) => {
  const col = e.target.closest('.coluna');
  $$('.coluna.alvo').forEach((x) => x.classList.remove('alvo'));
  const jid = e.dataTransfer.getData('text/plain');
  if (col && jid && lead(jid)?.etapa !== col.dataset.coluna) { e.preventDefault(); moverEtapa(jid, col.dataset.coluna); }
});

// ---------- análise ----------
function markdown(md) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const out = [];
  const L = md.split('\n');
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    let m;
    if ((m = l.match(/^(#{1,4})\s+(.*)/))) out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);
    else if (/^---+\s*$/.test(l)) out.push('<hr>');
    else if (l.startsWith('|')) {
      const cel = (x) => x.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const cab = cel(l);
      const corpo = [];
      i++;
      while (i + 1 < L.length && L[i + 1].startsWith('|')) corpo.push(cel(L[++i]));
      out.push(`<table><thead><tr>${cab.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${corpo.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
    } else if ((m = l.match(/^\s*([-*]|\d+\.)\s+(.*)/))) {
      const tag = /\d/.test(m[1]) ? 'ol' : 'ul';
      const itens = [m[2]];
      while (i + 1 < L.length && /^\s*([-*]|\d+\.)\s+/.test(L[i + 1])) itens.push(L[++i].replace(/^\s*([-*]|\d+\.)\s+/, ''));
      out.push(`<${tag}>${itens.map((x) => `<li>${inline(x)}</li>`).join('')}</${tag}>`);
    } else if (l.startsWith('>')) out.push(`<blockquote>${inline(l.replace(/^>\s?/, ''))}</blockquote>`);
    else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  return out.join('\n');
}
let relatorioCarregado = false;
async function desenharAnalise() {
  const leads = Object.values(E.funil.contatos);
  const taxa = (de, para) => {
    const base = leads.filter((f) => chegouEm(f, de)).length;
    const n = leads.filter((f) => chegouEm(f, para)).length;
    return base ? [Math.round((n / base) * 100) + '%', `${n} de ${base}`] : ['—', 'sem dados ainda'];
  };
  const perdas = {};
  leads.filter((f) => f.etapa === 'Perdido').forEach((f) => { const m = f.motivoPerda || 'Sem motivo'; perdas[m] = (perdas[m] || 0) + 1; });
  const maxP = Math.max(1, ...Object.values(perdas));
  $('#metricas').innerHTML = leads.length ? `
    <h2>Funil em números</h2>
    <div class="conversao">${[['Contatado', 'Respondeu', 'Taxa de resposta'], ['Respondeu', 'Proposta', 'Viraram proposta'], ['Proposta', 'Fechado', 'Propostas fechadas']]
      .map(([a, b, r]) => { const [p, s] = taxa(a, b); return `<div class="taxa"><span>${r}</span><b>${p}</b><small>${s}</small></div>`; }).join('')}</div>
    <h3>Motivos de perda</h3>
    ${Object.keys(perdas).length ? Object.entries(perdas).sort((a, b) => b[1] - a[1]).map(([m, n]) => `
      <div class="etapa-linha"><i class="etapa-cor et-perdido"></i><span class="etapa-nome">${esc(m)}</span><span class="etapa-num">${n}</span>
        <span class="etapa-barra"><i class="et-proposta" data-largura="${(n / maxP) * 100}"></i></span></div>`).join('')
      : '<p class="dica">Nenhum lead perdido ainda. O motivo é pedido quando você marca um lead como perdido.</p>'}`
    : '<h2>Funil em números</h2><p class="dica">As taxas de resposta e de fechamento aparecem quando houver leads no funil.</p>';
  medir($('#metricas'));
  if (relatorioCarregado) return;
  try {
    const r = await api('relatorio');
    $('#relatorio-texto').innerHTML = r.arquivo ? markdown(r.texto)
      : '<h2>Nenhuma análise ainda</h2><p>Siga o roteiro em <code>analise/ROTEIRO.md</code> para gerar o primeiro relatório das conversas.</p>';
    relatorioCarregado = true;
  } catch (e) { avisar(e.message); }
}

// ---------- ajustes ----------
const formIA = $('#form-ia');
function ajustarCamposIA() {
  const p = formIA.provedor.value;
  $$('.so-api', formIA).forEach((el) => { el.hidden = p === 'claude-code'; });
  $$('.so-openai', formIA).forEach((el) => { el.hidden = p !== 'openai'; });
}
async function carregarAjustes() {
  try {
    const [c, r, p] = await Promise.all([api('ia'), api('respostas'), api('preferencias')]);
    formIA.querySelector('[value="claude-code"]').closest('.opcao').hidden = !c.claudeCode;
    formIA.provedor.value = c.provedor;
    formIA.modelo.value = c.modelo;
    formIA.url.value = c.url;
    formIA.chave.value = '';
    $('#tem-chave').textContent = c.temChave ? 'Já tem uma chave salva. Deixe em branco para manter.' : 'Nenhuma chave salva.';
    ajustarCamposIA();
    E.respostas = r;
    $('#respostas').value = r.join('\n---\n');
    E.prefs = p;
    $('#form-ritmo').teto.value = p.tetoDiario;
  } catch (e) { avisar(e.message); }
}
formIA.addEventListener('change', ajustarCamposIA);
async function salvarIA(apagarChave) {
  try {
    await api('ia', { provedor: formIA.provedor.value, modelo: formIA.modelo.value, url: formIA.url.value, chave: formIA.chave.value, apagarChave });
    await carregarAjustes();
    avisar(apagarChave ? 'Chave apagada.' : 'Configuração da IA salva.');
  } catch (e) { avisar(e.message); }
}
formIA.addEventListener('submit', (e) => { e.preventDefault(); salvarIA(false); });
$('#apagar-chave').addEventListener('click', () => salvarIA(true));
$('#form-respostas').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    E.respostas = await api('respostas', { respostas: $('#respostas').value.split(/^\s*---\s*$/m) });
    avisar(`${plural(E.respostas.length, 'resposta rápida salva', 'respostas rápidas salvas')}.`);
  } catch (err) { avisar(err.message); }
});
$('#form-ritmo').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    E.prefs = await api('preferencias', { tetoDiario: Number(e.target.teto.value) });
    avisar(`Limite salvo: ${plural(E.prefs.tetoDiario, 'primeiro contato', 'primeiros contatos')} por dia.`);
  } catch (err) { avisar(err.message); }
});

api('ambiente').then((a) => { $('#sessao').hidden = !a.login; E.nome = a.nome || ''; if (E.aba === 'inicio') desenharInicio(); }).catch(() => {});
$('#sair').addEventListener('click', async () => {
  try { await api('sair', {}); location.href = 'login'; } catch (e) { avisar(e.message); }
});

// ---------- atalhos ----------
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && e.target.id === 'busca') { e.target.value = ''; desenharLista(); e.target.blur(); return; }
  if (e.target.closest('input, textarea, select, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey || $('dialog[open]')) return;
  if (e.key === '/') { e.preventDefault(); $('#busca').focus(); }
  if ((e.key === 'j' || e.key === 'k') && E.aba === 'conversas') {
    const l = filtradas();
    if (!l.length) return;
    const i = l.findIndex((c) => c.jid === E.aberta);
    const prox = l[Math.min(l.length - 1, Math.max(0, i + (e.key === 'j' ? 1 : -1)))];
    if (prox && prox.jid !== E.aberta) abrirConversa(prox.jid);
  }
});

// ---------- início ----------
$('#hoje').textContent = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase());
status();
carregarAjustes().then(carregar);
carregarAtividade();
setInterval(status, 60000);
setInterval(carregar, 20000);
setInterval(carregarAtividade, 300000);
setInterval(() => { if (E.aberta && !document.hidden) carregarMensagens(false); }, 10000);
