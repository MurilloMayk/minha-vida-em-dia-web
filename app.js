/* Minha vida em dia — app Android (Capacitor). Todos os dados ficam no aparelho. */
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
// idioma e moeda (definidos antes de tudo; trocar exige recarregar)
const CFG0 = (() => { try { return JSON.parse(localStorage.getItem('vidaEmDia.cfg') || '{}'); } catch (e) { return {}; } })();
const LANG = window.LANG;
const MOEDA = ['BRL', 'PHP', 'USD'].includes(CFG0.moeda) ? CFG0.moeda : (LANG === 'pt' ? 'BRL' : 'PHP');
const LOC = LANG === 'pt' ? 'pt-BR' : MOEDA === 'PHP' ? 'en-PH' : 'en-US';
const tr = window.tr || (x => x);
const brl = v => v.toLocaleString(LOC, {style: 'currency', currency: MOEDA});
const CATS = ['Alimentação','Moradia','Transporte','Saúde','Lazer','Educação','Contas','Compras','Salário','Transferências','Outros'];
const MESES = LANG === 'pt' ? ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'] : ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/* ---------- Capacitor ---------- */
const Cap = window.capacitorExports;
const native = !!Cap && Cap.Capacitor.isNativePlatform();
const LN0 = native ? Cap.registerPlugin('LocalNotifications') : null;
// traduz título e texto das notificações
const LN = LN0 && new Proxy(LN0, {get: (t, k) => k === 'schedule' ? (o => t.schedule({...o, notifications: o.notifications.map(n => ({...n, title: tr(n.title), body: tr(n.body)}))})) : k === 'createChannel' ? (c => t.createChannel({...c, name: tr(c.name), description: tr(c.description || '')})) : k === 'registerActionTypes' ? (o => t.registerActionTypes({types: o.types.map(x => ({...x, actions: x.actions.map(a => ({...a, title: tr(a.title)}))}))})) : t[k]});
let BN = native ? Cap.registerPlugin('BankNotifs') : null;
const AppP = native ? Cap.registerPlugin('App') : null;
const ShareP = native ? Cap.registerPlugin('Share') : null;
const FS = native ? Cap.registerPlugin('Filesystem') : null;

/* ---------- armazenamento local ---------- */
const LS = 'vidaEmDia.v1', CFG = 'vidaEmDia.cfg';
let catSel = null, items = new Map(), cfg = {auto: false}, mesSel = ymd(new Date()).slice(0, 7);
try { items = new Map(Object.entries(JSON.parse(localStorage.getItem(LS) || '{}'))); } catch (e) {}
try { cfg = {...cfg, ...JSON.parse(localStorage.getItem(CFG) || '{}')}; } catch (e) {}
// salário passa a valer só para o mês em que foi informado
if (cfg.salario > 0 && !cfg.salMes) { cfg.salMes = {[ymd(new Date()).slice(0, 7)]: cfg.salario}; delete cfg.salario; try { localStorage.setItem(CFG, JSON.stringify(cfg)); } catch (e) {} }
cfg.cats = cfg.cats || []; cfg.regras = cfg.regras || {}; cfg.salMes = cfg.salMes || {};
const HUE_BASE = {'Alimentação': 25, 'Moradia': 200, 'Transporte': 220, 'Saúde': 350, 'Lazer': 280, 'Educação': 45, 'Contas': 190, 'Compras': 320, 'Salário': 150, 'Transferências': 170, 'Outros': 230};
const ESS_BASE = new Set(['Moradia', 'Contas', 'Saúde', 'Transporte', 'Educação']);
const allCats = () => [...CATS, ...cfg.cats.map(c => c.nome)];
const hueDe = c => HUE_BASE[c] ?? cfg.cats.find(x => x.nome === c)?.h ?? 230;
const isEss = c => ESS_BASE.has(c) || !!cfg.cats.find(x => x.nome === c)?.ess;
const BANCOS = ['Inter', 'Nubank', 'Outro'];
let dadosVer = 0, limT = 0;
const persist = () => { dadosVer++; clearTimeout(limT); limT = setTimeout(() => { try { checarLimites(); salvarCopiaBg(); } catch (e) {} }, 800); try { localStorage.setItem(LS, JSON.stringify(Object.fromEntries(items))); } catch (e) { toast('Erro ao salvar'); } };
const saveCfg = () => { try { localStorage.setItem(CFG, JSON.stringify(cfg)); } catch (e) {} };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function save(id, obj) { items.set(id, obj); persist(); render(); if (obj.kind === 'm') agendarRemedios(); }
function saveMany(list) { list.forEach(([id, o]) => items.set(id, o)); persist(); render(); }
function remove(id) { const k = items.get(id)?.kind; items.delete(id); persist(); render(); if (k === 'm') agendarRemedios(); }
const of = k => [...items.entries()].filter(([, o]) => o.kind === k);

let toastT;
function toast(t) { const el = $('toast'); el.textContent = tr(t); el.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => el.style.display = 'none', 3200); }

/* ---------- navegação ---------- */
let tabAtual = 'inicio';
function go(t) {
  tabAtual = t; document.body.dataset.tab = t;
  document.querySelectorAll('section[data-tab]').forEach(s => s.classList.toggle('on', s.dataset.tab === t));
  document.querySelectorAll('nav button').forEach(b => { const on = b.dataset.go === (t === 'investir' ? 'analise' : t); b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
  scrollTo(0, 0);
  if (t === 'ajustes') { verPermissoes(); ajMostra(null); } else tabAntesAj = t;
  if (t === 'analise') requestAnimationFrame(() => mostraPane(anPane));
  if (t === 'gastos') puxarNotificacoes();
  if (t === 'investir') renderInvest();
  if (t === 'analise') { anMes = anMes || ymd(new Date()).slice(0, 7); renderAnalise(); }
  requestAnimationFrame(centrarMeses);
}
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { if (b.dataset.open === 'fGasto') return abrirRapido(); if (b.dataset.open === 'fRem') return abrirRem(); const d = $(b.dataset.open); d.querySelector('form')?.reset(); d.showModal(); });
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());

AppP?.addListener('backButton', () => {
  const open = document.querySelector('dialog[open]');
  if (open) open.close(); else if (tabAtual !== 'inicio') go('inicio'); else AppP.exitApp();
});
AppP?.addListener('resume', () => { render(); puxarNotificacoes(); verPermissoes(); });

/* ---------- formulários ---------- */
const numBR = s => {
  s = String(s).trim().replace(/[R$\s]/g, '');
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  return parseFloat(s);
};
let editId = null, gCat = 'Outros';
$('gParc').innerHTML = '<option value="1">À vista</option>' + Array.from({length: 23}, (_, i) => `<option value="${i + 2}">${i + 2}x</option>`).join('');
function infoParc() {
  const n = +$('gParc').value, v = numBR($('gValor').value) || 0;
  $('gParcModo').hidden = n < 2; $('gParcInfo').hidden = n < 2;
  if (n >= 2) { const parc = $('gParcModo').value === 'total' ? v / n : v; $('gParcInfo').textContent = `${n}x de ${brl(parc)} (total ${brl(parc * n)}). A 1ª parcela entra nesta data e as outras ${n - 1} ficam pré-lançadas nos próximos meses.`; }
}
['gParc', 'gParcModo', 'gValor'].forEach(i => $(i).addEventListener('input', infoParc));
$('gPagar').onclick = () => { if (editId) { const o = items.get(editId); save(editId, {...o, prev: undefined}); toast('Parcela marcada como paga'); } $('fGasto').close(); };
const setCatBtn = () => { $('gCatBtn').innerHTML = icone(gCat) + `<span>${esc(gCat)}</span>`; };
function abrirGasto(id) {
  const o = id ? items.get(id) : null; editId = o ? id : null;
  $('formGasto').reset();
  $('gTitulo').textContent = o ? 'Editar lançamento' : 'Novo lançamento';
  $('gExcluir').hidden = !o;
  $('gDesc').value = o?.desc || ''; $('gValor').value = o ? fmt2(o.valor) : ''; $('gData').value = o?.data || ymd(new Date());
  $(o?.tipo === 'entrada' ? 'gTipoE' : 'gTipoS').checked = true;
  $('gBanco').innerHTML = opcoesConta(contaVal(o));
  $('gPessoa').innerHTML = opcoesPessoa(o?.pessoa || ''); $('gPessoa').dataset.ant = o?.pessoa || ''; $('gPessoaLembrar').checked = false; $('gPessoaLembrarRow').hidden = !o?.pessoa;
  gCat = o?.cat || 'Outros'; setCatBtn();
  $('gParcBox').hidden = !!o; $('gParc').value = '1'; $('gParcModo').value = 'total'; infoParc();
  $('gPagar').hidden = !o?.prev;
  const v = o ? conciliar().get(id) : null;
  $('gVincRow').hidden = !(v || o?.semVinc);
  $('gVinc').checked = !!v;
  $('gVincTxt').textContent = v ? `Conciliado: ${TXT_VINC[v.tipo].replace(/^\S+\s/, '')}. Desligue para contar normalmente.` : 'Conciliação desfeita por você. Ligue para o app voltar a conciliar.';
  $('fGasto').showModal();
}
$('gCatBtn').onclick = () => escolherCat(gCat, $('gDesc').value, c => { gCat = c; setCatBtn(); });
$('gDesc').addEventListener('change', () => { if (!editId) { gCat = adivinharCat($('gDesc').value, $('gTipoE').checked ? 'entrada' : 'saida'); setCatBtn(); } });
$('gExcluir').onclick = () => { if (editId) { remove(editId); toast('Lançamento excluído'); } $('fGasto').close(); };
$('formGasto').onsubmit = e => {
  e.preventDefault();
  const v = numBR($('gValor').value);
  if (!(v > 0)) { $('gValor').focus(); return; }
  const base = editId ? items.get(editId) : {kind: 'g', ts: Date.now()};
  const semVinc = !$('gVincRow').hidden ? !$('gVinc').checked : base.semVinc;
  const nParc = editId ? 1 : +$('gParc').value;
  if (nParc >= 2 && !$('gTipoE').checked) {
    const parc = +($('gParcModo').value === 'total' ? v / nParc : v).toFixed(2);
    const o = {kind: 'g', ts: Date.now(), tipo: 'saida', desc: $('gDesc').value.trim(), valor: parc, cat: gCat, data: $('gData').value, ...contaDe($('gBanco').value), pessoa: $('gPessoa').value && $('gPessoa').value !== '__nova' ? $('gPessoa').value : undefined, parc: {n: 1, total: nParc}};
    const id = newId(); items.set(id, o); saveMany(preverParcelas(o));
    $('fGasto').close(); toast(`Parcelado em ${nParc}x: ${nParc - 1} parcela(s) pré-lançada(s)`); return;
  }
  const pessoa = $('gPessoa').value && $('gPessoa').value !== '__nova' ? $('gPessoa').value : undefined;
  if ($('gPessoaLembrar').checked && normLoja($('gDesc').value)) { cfg.regrasPessoa = {...(cfg.regrasPessoa || {}), [normLoja($('gDesc').value)]: pessoa}; saveCfg(); }
  save(editId || newId(), {...base, pessoa, semVinc: semVinc || undefined, tipo: $('gTipoE').checked ? 'entrada' : 'saida', desc: $('gDesc').value.trim(), valor: v, cat: gCat, data: $('gData').value, banco: undefined, cartaoId: undefined, ...contaDe($('gBanco').value)});
  $('fGasto').close(); toast(editId ? 'Lançamento atualizado' : 'Lançamento salvo');
};
function primeiroNome() { return (cfg.nome || '').trim().split(/\s+/)[0] || ''; }
function salvarNome(v) { cfg.nome = v.trim().replace(/\s+/g, ' ') || undefined; cfg.nomePerg = true; saveCfg(); $('cfgNome').value = cfg.nome || ''; render(); }
$('cfgNome').value = cfg.nome || '';
$('cfgNome').addEventListener('change', () => { salvarNome($('cfgNome').value); toast(cfg.nome ? 'Nome salvo' : 'Nome removido'); });
$('formNome').onsubmit = e => { e.preventDefault(); salvarNome($('nNome').value); $('fNome').close(); toast(`Prazer, ${primeiroNome()}!`); };
$('nDepois').onclick = () => { cfg.nomePerg = true; saveCfg(); $('fNome').close(); };
let remEdit = null;
$('mDias').innerHTML = (LANG === 'pt' ? ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S']).map((d, i) => `<label><input type="checkbox" id="md${i}" value="${i}" checked>${d}</label>`).join('');
function horasIntervalo(prim, int) { const [h, m] = (prim || '08:00').split(':').map(Number); const out = []; for (let k = 0; k < 24 / int; k++) out.push(pad((h + k * int) % 24) + ':' + pad(m || 0)); return [...new Set(out)].sort(); }
function lerHorasFixas() { return [...new Set($('mHoras').value.split(/[,;\s]+/).map(h => { const m = h.match(/^(\d{1,2})(?:[:h](\d{2}))?h?$/i); return m && +m[1] < 24 && (+(m[2] || 0)) < 60 ? pad(+m[1]) + ':' + (m[2] || '00') : null; }).filter(Boolean))].sort(); }
function modoRem() { return document.querySelector('#mModo input:checked').value; }
function previaRem() {
  const int = modoRem() === 'int';
  $('mIntBox').hidden = !int; $('mFixoBox').hidden = int;
  const hs = int ? horasIntervalo($('mPrim').value, +$('mInt').value) : lerHorasFixas();
  $('mPrevia').textContent = hs.length ? `Lembretes todo dia às ${hs.join(', ')}` : 'Digite os horários, por exemplo 08:00, 20:00';
}
['mInt', 'mPrim', 'mHoras'].forEach(k => $(k).addEventListener('input', previaRem));
document.querySelectorAll('#mModo input').forEach(i => i.onchange = () => { if (modoRem() === 'fixo' && !$('mHoras').value) $('mHoras').value = horasIntervalo($('mPrim').value, +$('mInt').value).join(', '); previaRem(); });
function abrirRem(id) {
  const o = id ? items.get(id) : null; remEdit = o ? id : null;
  $('formRem').reset(); $('remTitulo').textContent = o ? 'Editar remédio' : 'Novo remédio';
  $('mNome').value = o?.nome || ''; $('mDose').value = o?.dose || ''; $('mHoras').value = (o?.horarios || []).join(', ');
  const dias = o?.dias || [0, 1, 2, 3, 4, 5, 6]; $('mDias').querySelectorAll('input').forEach(i => i.checked = dias.includes(+i.value));
  $('mIni').value = o?.inicio || (o ? criadoEm(o) : ymd(new Date())); $('mFim').value = o?.fim || ''; $('mReceita').value = o?.receitaAte || '';
  $('mEst').value = o?.estoque ?? ''; $('mPor').value = String(o?.porDose ?? 1).replace('.', ',');
  const int = o ? !!o.intervalo : true;
  document.querySelectorAll('#mModo input').forEach(i => i.checked = i.value === (int ? 'int' : 'fixo'));
  $('mInt').value = String(o?.intervalo || 12); $('mPrim').value = o?.intervalo ? (o.primeira || o.horarios?.[0] || '08:00') : '08:00';
  previaRem();
  $('mExcluir').hidden = !o; $('fRem').showModal();
}
$('mExcluir').onclick = () => { if ($('mExcluir').dataset.ok !== '1') { $('mExcluir').dataset.ok = '1'; $('mExcluir').textContent = 'Confirmar?'; setTimeout(() => { $('mExcluir').dataset.ok = ''; $('mExcluir').textContent = 'Excluir'; }, 3000); return; } remove(remEdit); $('fRem').close(); toast('Remédio excluído'); };
$('formRem').onsubmit = async e => {
  e.preventDefault();
  const int = modoRem() === 'int';
  const hs = int ? horasIntervalo($('mPrim').value, +$('mInt').value) : lerHorasFixas();
  if (!hs.length) { (int ? $('mPrim') : $('mHoras')).focus(); toast('Use horários como 08:00, 20:00'); return; }
  const dias = [...$('mDias').querySelectorAll('input:checked')].map(i => +i.value);
  if (!dias.length) { toast('Escolha pelo menos um dia da semana'); return; }
  if ($('mFim').value && $('mIni').value && $('mFim').value < $('mIni').value) { toast('A data de fim é antes do início'); return; }
  const est = $('mEst').value.trim() === '' ? undefined : Math.max(0, Math.round(numBR($('mEst').value)) || 0);
  const base = remEdit ? items.get(remEdit) : {kind: 'm', tomados: {}, ts: Date.now()};
  $('fRem').close();
  if (!remEdit) await pedirPermissaoNotif();
  save(remEdit || newId(), {...base, nome: $('mNome').value.trim(), dose: $('mDose').value.trim(), horarios: hs, intervalo: int ? +$('mInt').value : undefined, primeira: int ? $('mPrim').value : undefined, dias: dias.length === 7 ? undefined : dias, inicio: $('mIni').value || undefined, fim: $('mFim').value || undefined, receitaAte: $('mReceita').value || undefined, estoque: est, porDose: numBR($('mPor').value) > 0 ? numBR($('mPor').value) : 1});
  toast(remEdit ? 'Remédio atualizado' : 'Remédio salvo');
};

/* ---------- ações nas listas ---------- */
function marcarDose(id, h, forcar) {
  if (forcar) return registrarDose(id, ymd(new Date()), h, 'ok');
  const o = items.get(id); if (!o) return;
  const t = {...(o.tomados || {})}, k = ymd(new Date()) + '|' + h;
  if (t[k] && !forcar) delete t[k]; else t[k] = Date.now();
  items.set(id, {...o, tomados: t}); persist(); render();
}
document.addEventListener('click', e => {
  const m = e.target.closest('[data-mes]'); if (m) { mesSel = m.dataset.mes; render(); return; }
  const cf = e.target.closest('[data-cf]'); if (cf) { catSel = cf.dataset.cf || null; render(); return; }
  const pc = e.target.closest('[data-pcat]'); if (pc) { const p = pendentes.find(x => x.nid === pc.dataset.pcat); if (p) escolherCat(p.cat, p.desc, c => { p.cat = c; salvarPend(); render(); }); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.dataset.id, o = items.get(id), hoje = ymd(new Date());
  if (b.dataset.act === 'pOk') return aceitarPendente(id);
  if (b.dataset.act === 'pNo') return ignorarPendente(id);
  if (!o) return;
  if (b.dataset.act === 'del') { remove(id); toast('Excluído'); return; }
  if (b.dataset.act === 'dose') marcarDose(id, b.dataset.h);
  if (b.dataset.act === 'edit') { if (selModo) { selIds.has(id) ? selIds.delete(id) : selIds.add(id); b.classList.toggle('sel'); atualizaSel(); } else abrirGasto(id); }
  if (b.dataset.act === 'sim') registrarDose(id, b.dataset.d, b.dataset.h, 'ok');
  if (b.dataset.act === 'nao') registrarDose(id, b.dataset.d, b.dataset.h, 'pul');
  if (b.dataset.act === 'desf') registrarDose(id, b.dataset.d, b.dataset.h, null);
});

const brlCurto = v => Math.abs(v) >= 1000 ? brl(Math.round(v)).replace(/[,.]00$/, '') : brl(v);
function abrirRenda(ym) {
  anMes = ym || ymd(new Date()).slice(0, 7); renderAnalise();
  $('rdTitulo').textContent = `Renda de ${MESES[+anMes.slice(5) - 1]}`;
  $('fRenda').showModal();
}
$('hSal').onclick = () => { abrirRenda(); setTimeout(() => $('inSal').focus(), 50); };
$('hExt').onclick = () => { abrirRenda(); setTimeout(() => $('inExtra').focus(), 50); };
$('anRendaLinha').onclick = () => abrirRenda(anMes);
// avisos dispensáveis
const dispensado = k => !!cfg.disp?.[k];
if (cfg.disp) { const lim = ymd(new Date(Date.now() - 60 * 864e5)); for (const k in cfg.disp) if (cfg.disp[k] < lim) delete cfg.disp[k]; }
function dispensar(k) { cfg.disp = {...(cfg.disp || {}), [k]: ymd(new Date())}; saveCfg(); render(); }
document.addEventListener('click', e => { const b = e.target.closest('[data-disp]'); if (b) { e.stopPropagation(); dispensar(b.dataset.disp); } });
function atualizaAvisos() { const box = $('avisos'); box.classList.toggle('vazio', ![...box.children].some(c => c.innerHTML.trim())); }
// abas da análise
let anPane = 'resumo';
function mostraPane(p) { anPane = p; document.querySelectorAll('[data-pane]').forEach(x => x.hidden = x.dataset.pane !== p); document.querySelectorAll('section[data-tab=analise] [data-anpane]').forEach(b => b.classList.toggle('on', b.dataset.anpane === p)); $('anParcVazio').hidden = !$('anParcBox').hidden; }
document.addEventListener('click', e => { const b = e.target.closest('[data-anpane]'); if (!b) return; if (document.body.dataset.tab !== 'analise') go('analise'); mostraPane(b.dataset.anpane); });
// remédios: menu
$('remMaisBtn').onclick = () => $('fMaisR').showModal();
$('fMaisR').onclick = e => { const b = e.target.closest('[data-mr]'); if (!b) return; $('fMaisR').close(); ({novo: () => abrirRem(), cons: () => abrirCons(), pdf: () => $('btnPdfRem').click(), semana: () => $('semana').scrollIntoView({behavior: 'smooth', block: 'center'})})[b.dataset.mr]?.(); };
// ajustes em grupos
const AJ_TIT = {perfil: 'Perfil', financas: 'Finanças', bancos: 'Bancos e notificações', seguranca: 'Segurança', backup: 'Backup e Google', sobre: 'Sobre e atualizações'};
let ajGrupo = null, tabAntesAj = 'inicio';
function ajMostra(g) {
  ajGrupo = g; const sec = document.querySelector('section[data-tab=ajustes]');
  sec.classList.toggle('menu', !g); $('ajTitulo').textContent = g ? tr(AJ_TIT[g]) : tr('Ajustes');
  sec.querySelectorAll('[data-grupo]').forEach(x => x.style.display = g && x.dataset.grupo === g ? '' : 'none');
  const pn = (cfg.nome || '').trim();
  $('ajAvatar').innerHTML = pn ? esc(pn[0].toUpperCase()) : '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
  $('ajNome').textContent = pn || tr('Seu nome'); $('ajLang').textContent = `${LANG === 'pt' ? 'Português' : 'English'} · ${({BRL: 'Real (R$)', PHP: 'Peso (₱)', USD: 'Dólar (US$)'})[MOEDA] || MOEDA}`;
  $('ajSobreSub').textContent = $('otaInfo')?.textContent && $('otaInfo').textContent !== '—' ? $('otaInfo').textContent : tr('Versão do app');
  window.scrollTo(0, 0);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-aj]'); if (b) ajMostra(b.dataset.aj); });
$('ajVoltar').onclick = () => { if (ajGrupo) ajMostra(null); else go(tabAntesAj || 'inicio'); };

/* ---------- feriados nacionais ---------- */
function pascoa(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1; return new Date(y, mes - 1, dia, 12); }
const feriadosCache = {};
function feriadosAno(y) {
  if (feriadosCache[y]) return feriadosCache[y];
  const p = pascoa(y), rel = n => { const d = new Date(p); d.setDate(d.getDate() + n); return ymd(d); }, f = (md, nome) => ({data: `${y}-${md}`, nome, tipo: 'nac'});
  const l = [f('01-01', 'Confraternização Universal'), {data: rel(-2), nome: 'Sexta-feira Santa', tipo: 'nac'}, f('04-21', 'Tiradentes'), f('05-01', 'Dia do Trabalho'), f('09-07', 'Independência do Brasil'), f('10-12', 'Nossa Senhora Aparecida'), f('11-02', 'Finados'), f('11-15', 'Proclamação da República'), f('11-20', 'Dia de Zumbi e da Consciência Negra'), f('12-25', 'Natal'),
    {data: rel(-48), nome: 'Carnaval', tipo: 'fac'}, {data: rel(-47), nome: 'Carnaval', tipo: 'fac'}, {data: rel(-46), nome: 'Quarta-feira de Cinzas (até 14h)', tipo: 'fac'}, {data: rel(60), nome: 'Corpus Christi', tipo: 'fac'}, {data: `${y}-12-24`, nome: 'Véspera de Natal', tipo: 'fac'}, {data: `${y}-12-31`, nome: 'Véspera de Ano-Novo', tipo: 'fac'}];
  return (feriadosCache[y] = l.sort((a, b) => a.data.localeCompare(b.data)));
}
function feriadoEm(d) { const usaFac = cfg.alFac !== false; return feriadosAno(+d.slice(0, 4)).find(x => x.data === d && (x.tipo === 'nac' || usaFac)) || null; }

/* ---------- despertador ---------- */
const DS = window.Capacitor?.isNativePlatform?.() && window.Capacitor.isPluginAvailable?.('Despertador') ? window.Capacitor.Plugins.Despertador : null;
const DS_VELHO = !!window.Capacitor?.isNativePlatform?.() && !DS;
const alarmes = () => of('alarme').sort((a, b) => a[1].hora.localeCompare(b[1].hora));
const alIdNum = id => hashId('al|' + id) % 90000 + 1;
const DSEM1 = LANG === 'pt' ? ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
function proxAlarme(o, desde = Date.now(), ignorarPular = false) {
  if (o.ativo === false) return null;
  const [h, m] = o.hora.split(':').map(Number);
  for (let d = 0; d < 400; d++) {
    const t = new Date(desde); t.setDate(t.getDate() + d); t.setHours(h, m, 0, 0);
    if (t.getTime() <= desde + 1000) continue;
    if (o.dias?.length && !o.dias.includes(t.getDay())) continue;
    if (!ignorarPular && (o.pular || []).includes(ymd(t))) continue;
    return t;
  }
  return null;
}
function rotuloProx(t) {
  if (!t) return 'Desligado';
  const hj = ymd(new Date()), d = ymd(t), am = diaStr(1);
  const dd = d === hj ? 'hoje' : d === am ? 'amanhã' : `${DIAS_SEM[t.getDay()]}, ${t.getDate()}/${pad(t.getMonth() + 1)}`;
  const ms = t - Date.now(), hs = Math.floor(ms / 36e5), mi = Math.round((ms % 36e5) / 6e4);
  return `Toca ${dd} às ${hm(t)}` + (ms < 864e5 ? ` · em ${hs ? hs + 'h ' : ''}${mi}min` : '');
}
function descDias(o) {
  const d = o.dias || []; if (!d.length) return 'Uma vez';
  if (d.length === 7) return 'Todo dia';
  if (d.length === 5 && [1, 2, 3, 4, 5].every(x => d.includes(x))) return 'Dias úteis';
  if (d.length === 2 && d.includes(0) && d.includes(6)) return 'Fim de semana';
  return [...d].sort().map(x => DIAS_SEM[x]).join(', ');
}
async function sincAlarmes() {
  if (!DS) return;
  const hoje = ymd(new Date());
  const lista = alarmes().map(([id, o]) => ({id: alIdNum(id), hora: o.hora, dias: o.dias || [], nome: o.nome || '', ativo: o.ativo !== false, pular: (o.pular || []).filter(d => d >= hoje)}));
  try { await DS.salvar({alarmes: lista}); } catch (e) {}
  agendarFeriadosLN();
}
// pergunta de feriado: próximos 7 dias
function perguntasFeriado() {
  if (cfg.alFer === false) return [];
  const out = [], lim = Date.now() + 7 * 864e5;
  for (const [id, o] of alarmes()) {
    if (o.ativo === false || o.perguntar === false) continue;
    let t = Date.now();
    for (let k = 0; k < 10; k++) {
      const p = proxAlarme(o, t, true); if (!p || p.getTime() > lim) break;
      const d = ymd(p), fer = feriadoEm(d);
      if (fer && !(o.pular || []).includes(d) && !(o.manter || []).includes(d)) out.push({id, o, d, fer, t: p});
      t = p.getTime() + 60000;
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
function htmlPergunta(q, curto) {
  const dt = new Date(q.d + 'T12:00:00'), quando = q.d === diaStr(1) ? 'Amanhã' : q.d === ymd(new Date()) ? 'Hoje' : `${DIAS_SEM[dt.getDay()].replace(/^./, c => c.toUpperCase())}, ${dt.getDate()}/${pad(dt.getMonth() + 1)},`;
  const tipo = q.fer.tipo === 'nac' ? 'feriado nacional' : 'ponto facultativo';
  const a = `data-al="${esc(q.id)}" data-d="${q.d}"`;
  if (curto) return `<div class="alerta at">${svgI('cal')}<div style="flex:1"><b>${quando} é ${esc(q.fer.nome)} (${tipo})</b><p>O alarme${q.o.nome ? ' “' + esc(q.o.nome) + '”' : ''} das ${esc(q.o.hora)} vai tocar. Desligar só nesse dia?</p><div class="mini"><button ${a} data-fer="pular">Desligar nesse dia</button> <button ${a} data-fer="manter">Manter</button></div></div></div>`;
  return `<div class="ferQ"><b>🎉 ${quando} é ${esc(q.fer.nome)}</b><p>É ${tipo}. O alarme${q.o.nome ? ' “' + esc(q.o.nome) + '”' : ''} das <b style="display:inline;font-size:inherit">${esc(q.o.hora)}</b> vai tocar nesse dia. Quer desligar só nesse dia?</p><div class="mini2"><button class="yes" ${a} data-fer="pular">Desligar nesse dia</button><button ${a} data-fer="manter">Manter o alarme</button></div></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fer]'); if (!b) return;
  const id = b.dataset.al, d = b.dataset.d, o = items.get(id); if (!o) return;
  const k = b.dataset.fer === 'pular' ? 'pular' : 'manter';
  save(id, {...o, [k]: [...new Set([...(o[k] || []), d])].filter(x => x >= diaStr(-7))});
  toast(k === 'pular' ? `Alarme desligado em ${d.split('-').reverse().slice(0, 2).join('/')}. Volta a tocar normal depois.` : 'Alarme mantido'); sincAlarmes();
});
async function agendarFeriadosLN() {
  if (!LN) return;
  try {
    const pend = await LN.getPending(); const nossos = pend.notifications.filter(n => n.extra?.tipo === 'feriado');
    if (nossos.length) await LN.cancel({notifications: nossos.map(n => ({id: n.id}))});
    const list = perguntasFeriado().map(q => { const v = new Date(q.d + 'T19:00:00'); v.setDate(v.getDate() - 1); return {q, v}; }).filter(x => x.v > new Date())
      .map(({q, v}) => ({id: hashId('feriado|' + q.id + '|' + q.d), title: `Amanhã é ${q.fer.nome}`, body: `Seu alarme das ${q.o.hora} vai tocar. Toque para desligar só amanhã.`, channelId: 'contas', smallIcon: 'ic_stat_pill', schedule: {at: v, allowWhileIdle: true}, extra: {tipo: 'feriado'}}));
    if (list.length) await LN.schedule({notifications: list});
  } catch (e) {}
}
function renderAlarmes() {
  const qs = perguntasFeriado();
  $('alFer').innerHTML = qs.map(q => htmlPergunta(q)).join('');
  $('iniFer').innerHTML = qs.filter(q => (q.t - Date.now()) < 3 * 864e5).map(q => htmlPergunta(q, true)).join('');
  $('alLista').innerHTML = alarmes().map(([id, o]) => { const p = proxAlarme(o), pul = (o.pular || []).filter(d => d >= ymd(new Date())).sort();
    return `<div class="alCard ${o.ativo === false ? 'off' : ''}"><button class="tx" data-aledit="${esc(id)}"><b class="hh">${esc(o.hora)}</b><span>${esc(o.nome ? o.nome + ' · ' : '')}${descDias(o)}</span>${o.ativo !== false ? `<em>${rotuloProx(p)}</em>` : ''}${pul.length && o.ativo !== false ? `<span>Desligado em ${pul.map(d => { const f = feriadoEm(d); return d.split('-').reverse().slice(0, 2).join('/') + (f ? ' (' + esc(f.nome) + ')' : ''); }).join(', ')} · <a href="#" data-alvolta="${esc(id)}">desfazer</a></span>` : ''}</button><input type="checkbox" class="switch" data-alon="${esc(id)}" ${o.ativo !== false ? 'checked' : ''} aria-label="Ligar alarme das ${esc(o.hora)}"></div>`; }).join('')
    || `<div class="empty">Nenhum alarme ainda. Toque em <b>+</b> para criar o primeiro.</div>`;
  const hoje = ymd(new Date()), y = +hoje.slice(0, 4);
  const fs = [...feriadosAno(y), ...feriadosAno(y + 1)].filter(x => x.data >= hoje && (x.tipo === 'nac' || cfg.alFac !== false)).slice(0, 8);
  $('ferLista').innerHTML = fs.map(x => { const dt = new Date(x.data + 'T12:00:00'), n = diasAte(x.data);
    return `<div class="li"><span class="dt ${n === 0 ? 'hj' : ''}"><b>${dt.getDate()}</b><small>${MESES[dt.getMonth()]}</small></span><span class="tx"><b>${esc(x.nome)}</b><span>${DIAS_SEM[dt.getDay()]}${n === 0 ? ' · hoje' : n === 1 ? ' · amanhã' : ` · em ${n} dias`}</span></span><span class="ferTag ${x.tipo === 'nac' ? 'nac' : ''}">${x.tipo === 'nac' ? 'Nacional' : 'Facultativo'}</span></div>`; }).join('');
  $('alFerOn').checked = cfg.alFer !== false; $('alFacOn').checked = cfg.alFac !== false;
}
$('alFerOn').onchange = () => { cfg.alFer = $('alFerOn').checked; saveCfg(); render(); agendarFeriadosLN(); };
$('alFacOn').onchange = () => { cfg.alFac = $('alFacOn').checked; saveCfg(); render(); agendarFeriadosLN(); };
document.addEventListener('change', e => { const s = e.target.closest('[data-alon]'); if (!s) return; const o = items.get(s.dataset.alon); if (o) { save(s.dataset.alon, {...o, ativo: s.checked}); sincAlarmes(); toast(s.checked ? rotuloProx(proxAlarme({...o, ativo: true})) : 'Alarme desligado'); } });
document.addEventListener('click', e => {
  const v = e.target.closest('[data-alvolta]'); if (v) { e.preventDefault(); e.stopPropagation(); const o = items.get(v.dataset.alvolta); if (o) { save(v.dataset.alvolta, {...o, pular: [], manter: []}); sincAlarmes(); toast('Alarme volta a tocar nesses dias'); } return; }
  const ed = e.target.closest('[data-aledit]'); if (ed) abrirDespertador(ed.dataset.aledit);
});
let alEdit = null, alDiasSel = [1, 2, 3, 4, 5];
function pintaDias() { $('alDias').innerHTML = DSEM1.map((l, i) => `<button type="button" data-dsem="${i}" class="${alDiasSel.includes(i) ? 'on' : ''}" aria-pressed="${alDiasSel.includes(i)}" aria-label="${DIAS_SEM[i]}">${l}</button>`).join(''); }
$('alDias').onclick = e => { const b = e.target.closest('[data-dsem]'); if (!b) return; const i = +b.dataset.dsem; alDiasSel = alDiasSel.includes(i) ? alDiasSel.filter(x => x !== i) : [...alDiasSel, i]; pintaDias(); };
document.querySelectorAll('[data-pre]').forEach(b => b.onclick = () => { alDiasSel = ({uteis: [1, 2, 3, 4, 5], todos: [0, 1, 2, 3, 4, 5, 6], fds: [0, 6], uma: []})[b.dataset.pre]; pintaDias(); });
function abrirDespertador(id) {
  alEdit = id || null; const o = id ? items.get(id) : null;
  $('formAlarme').reset(); $('alTitulo').textContent = o ? 'Editar alarme' : 'Novo alarme';
  $('alHora').value = o?.hora || '06:30'; $('alNome').value = o?.nome || ''; alDiasSel = o ? [...(o.dias || [])] : [1, 2, 3, 4, 5]; pintaDias();
  $('alPerg').checked = o?.perguntar !== false; $('alExcluir').hidden = !o; $('alExcluir').dataset.ok = ''; $('alTestar').hidden = !DS;
  $('fAlarme').showModal();
}
$('alNovo').onclick = () => abrirDespertador();
$('formAlarme').onsubmit = e => {
  e.preventDefault();
  const o = {...(alEdit ? items.get(alEdit) : {kind: 'alarme', ts: Date.now()}), hora: $('alHora').value, nome: $('alNome').value.trim() || undefined, dias: [...alDiasSel].sort(), ativo: true, perguntar: $('alPerg').checked};
  if (alEdit && items.get(alEdit)?.hora !== o.hora) { o.pular = []; o.manter = []; }
  save(alEdit || newId(), o); $('fAlarme').close(); sincAlarmes(); toast(rotuloProx(proxAlarme(o)));
  if (!DS) toast(DS_VELHO ? 'Salvo. Instale o APK novo para o alarme tocar.' : 'Salvo. O alarme só toca no app instalado no celular.');
};
$('alExcluir').onclick = () => { if ($('alExcluir').dataset.ok !== '1') { $('alExcluir').dataset.ok = '1'; $('alExcluir').textContent = 'Excluir?'; setTimeout(() => { $('alExcluir').dataset.ok = ''; $('alExcluir').textContent = 'Excluir'; }, 3000); return; } items.delete(alEdit); persist(); $('fAlarme').close(); render(); sincAlarmes(); toast('Alarme excluído'); };
$('alTestar').onclick = async () => { if (!DS) return; await sincAlarmes(); try { await DS.testar({id: alEdit ? alIdNum(alEdit) : 0}); toast('O alarme vai tocar em 10 segundos. Pode bloquear a tela.'); } catch (e) { toast('Não foi possível testar'); } };
async function verPermAlarme() {
  if (!DS) { $('alPerm').innerHTML = DS_VELHO ? `<div class="avisosBox"><div class="alerta no">${svgI('warn')}<div style="flex:1"><b>Instale a versão nova do app</b><p>Para o despertador tocar, instale o APK 1.0.28 ou mais novo. Seus dados continuam.</p></div></div></div>` : ''; return; }
  try {
    const s = await DS.status(); const avisos = [];
    if (!s.notificacoes) avisos.push(['Notificações desligadas', 'Sem elas o alarme não toca.', 'notif']);
    if (!s.exato) avisos.push(['Alarme no horário exato', 'Permita para o alarme não atrasar.', 'exato']);
    if (!s.telaCheia) avisos.push(['Tela cheia', 'Permita para o alarme aparecer por cima da tela bloqueada.', 'tela']);
    $('alPerm').innerHTML = avisos.length && of('alarme').length ? `<div class="avisosBox">${avisos.map(([t, p, k]) => `<div class="alerta no">${svgI('warn')}<div style="flex:1"><b>${t}</b><p>${p}</p><div class="mini"><button data-alperm="${k}">Permitir</button></div></div></div>`).join('')}</div>` : '';
  } catch (e) {}
}
document.addEventListener('click', e => { const b = e.target.closest('[data-alperm]'); if (!b) return; const k = b.dataset.alperm; (k === 'tela' ? DS.abrirTelaCheia() : k === 'exato' ? DS.abrirAlarmesExatos() : (window.Capacitor?.Plugins?.LocalNotifications?.requestPermissions?.() || Promise.resolve())).catch(() => {}); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) verPermAlarme(); });
setTimeout(() => { sincAlarmes(); verPermAlarme(); }, 2500);

/* ---------- receitas ---------- */
const diasAte = d => Math.round((Date.parse(d + 'T12:00:00') - Date.parse(ymd(new Date()) + 'T12:00:00')) / 864e5);
function renderReceitas(ms) {
  const hoje = ymd(new Date());
  $('iniRec').innerHTML = ms.filter(([, o]) => o.receitaAte && !(o.fim && o.fim < hoje) && diasAte(o.receitaAte) <= 10).map(([id, o]) => {
    const n = diasAte(o.receitaAte), dk = `rec|${id}|${o.receitaAte}`; if (dispensado(dk)) return '';
    return `<div class="alerta ${n <= 3 ? 'no' : 'at'}">${svgI('doc')}<div style="flex:1"><b>${n < 0 ? `Receita de ${esc(o.nome)} venceu` : n === 0 ? `Receita de ${esc(o.nome)} vence hoje` : `Receita de ${esc(o.nome)} vence em ${n} dia(s)`}</b><p>Marque consulta para renovar antes de acabar o remédio.</p><div class="mini"><button data-remedit="${esc(id)}">Já renovei</button></div></div><button class="dispX" data-disp="${dk}" aria-label="Dispensar aviso">✕</button></div>`;
  }).join('');
}

/* ---------- consultas e exames ---------- */
let consEdit = null;
function abrirCons(id) {
  consEdit = id || null; const o = id ? items.get(id) : null;
  $('formCons').reset(); $('consTitulo').textContent = o ? 'Editar' : 'Agendar';
  document.querySelectorAll('[name=ctipo]').forEach(i => i.checked = i.value === (o?.tipo || 'consulta'));
  $('cTit').value = o?.titulo || ''; $('cData').value = o?.data || ''; $('cHora').value = o?.hora || '09:00'; $('cLocal').value = o?.local || '';
  $('cAviso').value = o?.lembrete || 'ambos'; $('cNotas').value = o?.notas || ''; $('cExcluir').hidden = !o; $('cExcluir').dataset.ok = '';
  $('fCons').showModal();
}
$('consNova').onclick = () => abrirCons();
$('formCons').onsubmit = e => {
  e.preventDefault();
  const o = {...(consEdit ? items.get(consEdit) : {kind: 'cons', ts: Date.now()}), tipo: document.querySelector('[name=ctipo]:checked').value, titulo: $('cTit').value.trim(), data: $('cData').value, hora: $('cHora').value || '09:00', local: $('cLocal').value.trim() || undefined, lembrete: $('cAviso').value, notas: $('cNotas').value.trim() || undefined};
  save(consEdit || newId(), o); $('fCons').close(); toast(o.tipo === 'exame' ? 'Exame salvo' : 'Consulta salva'); agendarSaude();
};
$('cExcluir').onclick = () => { if ($('cExcluir').dataset.ok !== '1') { $('cExcluir').dataset.ok = '1'; $('cExcluir').textContent = 'Excluir?'; setTimeout(() => { $('cExcluir').dataset.ok = ''; $('cExcluir').textContent = 'Excluir'; }, 3000); return; } items.delete(consEdit); persist(); $('fCons').close(); render(); agendarSaude(); toast('Excluído'); };
document.addEventListener('click', e => { const b = e.target.closest('[data-cons]'); if (b) abrirCons(b.dataset.cons); });
function linhaCons(id, o) {
  const dt = new Date(o.data + 'T12:00:00'), hj = o.data === ymd(new Date());
  return `<button class="li" data-cons="${esc(id)}"><span class="dt ${hj ? 'hj' : ''}"><b>${dt.getDate()}</b><small>${MESES[dt.getMonth()]}</small></span><span class="tx"><b>${esc(o.titulo)}</b><span>${o.tipo === 'exame' ? 'Exame' : 'Consulta'} · ${hj ? 'hoje' : DIAS_SEM[dt.getDay()]} às ${esc(o.hora || '')}${o.local ? ' · ' + esc(o.local) : ''}</span>${o.notas ? `<em>${esc(o.notas)}</em>` : ''}</span></button>`;
}
function renderConsultas() {
  const hoje = ymd(new Date()), cs = of('cons').sort((a, b) => (a[1].data + a[1].hora).localeCompare(b[1].data + b[1].hora));
  const prox = cs.filter(([, o]) => o.data >= hoje), pas = cs.filter(([, o]) => o.data < hoje).reverse().slice(0, 10);
  $('consLista').innerHTML = prox.map(([id, o]) => linhaCons(id, o)).join('') + (pas.length ? `<details class="passadas"><summary>Anteriores (${pas.length})</summary>${pas.map(([id, o]) => linhaCons(id, o)).join('')}</details>` : '')
    || '';
  if (!cs.length) $('consLista').innerHTML = `<p class="note" style="padding:12px 0;margin:0">Agende consultas e exames para receber lembrete e guardar as anotações.</p>`;
  $('iniCons').innerHTML = prox.filter(([, o]) => diasAte(o.data) <= 2).map(([id, o]) => { const n = diasAte(o.data);
    return `<div class="alerta at" data-cons="${esc(id)}" role="button">${svgI('cal')}<div style="flex:1"><b>${o.tipo === 'exame' ? 'Exame' : 'Consulta'}: ${esc(o.titulo)}</b><p>${n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : 'Depois de amanhã'} às ${esc(o.hora || '')}${o.local ? ' · ' + esc(o.local) : ''}${o.notas ? ' · ' + esc(o.notas.slice(0, 60)) : ''}</p></div></div>`; }).join('');
}
async function agendarSaude() {
  if (!LN) return;
  try {
    const pend = await LN.getPending(); const nossos = pend.notifications.filter(n => ['cons', 'receita', 'divida'].includes(n.extra?.tipo));
    if (nossos.length) await LN.cancel({notifications: nossos.map(n => ({id: n.id}))});
    const agora = Date.now(), lim = agora + 60 * 864e5, list = [];
    const add = (chave, quando, title, body, tipo) => { if (quando > agora && quando < lim) list.push({id: hashId(tipo + '|' + chave), title, body, channelId: 'contas', smallIcon: 'ic_stat_pill', schedule: {at: new Date(quando), allowWhileIdle: true}, extra: {tipo}}); };
    for (const [id, o] of of('cons')) {
      const t = new Date(o.data + 'T' + (o.hora || '09:00') + ':00').getTime(), nm = (o.tipo === 'exame' ? 'Exame: ' : 'Consulta: ') + o.titulo, onde = o.local ? ' · ' + o.local : '';
      if (o.lembrete === 'ambos' || o.lembrete === 'dia') add(id + '|d', t - 864e5, 'Amanhã: ' + nm, `Às ${o.hora}${onde}${o.notas ? ' · ' + o.notas.slice(0, 80) : ''}`, 'cons');
      if (o.lembrete === 'ambos' || o.lembrete === 'horas') add(id + '|h', t - 2 * 36e5, 'Daqui a 2 horas: ' + nm, `Às ${o.hora}${onde}`, 'cons');
    }
    for (const [id, o] of of('m')) if (o.receitaAte) { const t = new Date(o.receitaAte + 'T09:00:00').getTime(); add(id + '|10|' + o.receitaAte, t - 10 * 864e5, 'Receita vence em 10 dias', `${o.nome}: marque consulta para renovar.`, 'receita'); add(id + '|0|' + o.receitaAte, t, 'Receita vence hoje', o.nome, 'receita'); }
    for (const [id, o] of of('div')) { const v = vencDivida(o); if (v) add(id + '|' + v, new Date(v + 'T09:00:00').getTime() - 2 * 864e5, 'Parcela vence em 2 dias', `${o.nome}: ${brl(o.parcela)}`, 'divida'); }
    if (list.length) await LN.schedule({notifications: list});
  } catch (e) {}
}

/* ---------- dívidas e empréstimos ---------- */
const restDiv = o => Math.max(0, (o.total || 0) - (o.pagas || 0));
function vencDivida(o) {
  if (!restDiv(o)) return null;
  const now = new Date(); let y = now.getFullYear(), m = now.getMonth();
  if (o.pagoMes === ymd(now).slice(0, 7)) m++;
  const d = new Date(y, m, 1); const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(Math.min(o.dia || 1, dim))}`;
}
function fimDivida(o) { const v = vencDivida(o); if (!v) return null; const d = new Date(v + 'T12:00:00'); d.setMonth(d.getMonth() + restDiv(o) - 1); return d; }
let divEdit = null;
function abrirDividas() { listarDividas(); $('fDividas').showModal(); }
function listarDividas() {
  const ds = of('div').sort((a, b) => restDiv(b[1]) - restDiv(a[1]) || a[1].nome.localeCompare(b[1].nome));
  const ativas = ds.filter(([, o]) => restDiv(o)), deve = ativas.reduce((s, [, o]) => s + restDiv(o) * o.parcela, 0), mes = ativas.reduce((s, [, o]) => s + o.parcela, 0);
  $('divResumo').innerHTML = ativas.length ? `<div class="divres"><small>Você ainda deve</small><b>${brl(deve)}</b><p>${brl(mes)} por mês em ${ativas.length} dívida(s)</p></div>` : '';
  $('divLista').innerHTML = ds.map(([id, o]) => { const r = restDiv(o), p = o.total ? (o.pagas || 0) / o.total : 0, v = vencDivida(o), f = fimDivida(o), pagoAgora = o.pagoMes === ymd(new Date()).slice(0, 7);
    const juros = o.original > 0 ? o.parcela * o.total - o.original : 0;
    return `<div class="li" style="display:block"><div style="display:flex;justify-content:space-between;gap:10px"><span class="tx"><b>${esc(o.nome)}</b><span>${o.credor ? esc(o.credor) + ' · ' : ''}${r ? `${o.pagas || 0} de ${o.total} pagas · faltam ${brl(r * o.parcela)}` : 'Quitada ✓'}</span>${r ? `<span>Próxima: ${v.split('-').reverse().slice(0, 2).join('/')} · termina em ${f.toLocaleDateString(LOC, {month: 'short', year: 'numeric'})}</span>` : ''}${juros > 0 ? `<span>Juros no total: ${brl(juros)}${o.juros ? ` (${String(o.juros).replace('.', ',')}% ao mês)` : ''}</span>` : ''}</span><b style="flex:none">${brl(o.parcela)}</b></div>
      <div class="divbar"><i style="width:${Math.round(p * 100)}%"></i></div>
      <div class="mini2">${r ? `<button class="yes" data-divpag="${esc(id)}" ${pagoAgora ? 'disabled' : ''}>${pagoAgora ? 'Paga este mês ✓' : 'Paguei a parcela'}</button>` : ''}<button data-divedit="${esc(id)}">Editar</button></div></div>`; }).join('') || `<p class="note" style="padding:12px 0;margin:0">Cadastre empréstimos, financiamentos ou dinheiro que você deve a alguém para acompanhar quanto falta e quando termina.</p>`;
}
function abrirDivida(id) {
  divEdit = id || null; const o = id ? items.get(id) : null;
  $('formDiv').reset(); $('dvTitulo').textContent = o ? 'Editar dívida' : 'Nova dívida';
  $('dvNome').value = o?.nome || ''; $('dvCred').value = o?.credor || ''; $('dvParc').value = o ? fmt(o.parcela) : ''; $('dvDia').value = o?.dia || '';
  $('dvTot').value = o?.total || ''; $('dvPagas').value = o?.pagas || 0; $('dvOrig').value = o?.original ? fmt(o.original) : ''; $('dvJuros').value = o?.juros ? String(o.juros).replace('.', ',') : '';
  $('dvExcluir').hidden = !o; $('dvExcluir').dataset.ok = ''; calcDiv(); $('fDivida').showModal();
}
function calcDiv() {
  const pc = numBR($('dvParc').value), t = +$('dvTot').value || 0, pg = +$('dvPagas').value || 0, org = numBR($('dvOrig').value);
  $('dvCalc').textContent = pc && t ? `Total a pagar: ${brl(pc * t)} · falta ${brl(pc * Math.max(0, t - pg))}${org > 0 ? ` · juros no total: ${brl(pc * t - org)}` : ''}` : '';
}
['dvParc', 'dvTot', 'dvPagas', 'dvOrig'].forEach(k => $(k).addEventListener('input', calcDiv));
$('divNova').onclick = () => abrirDivida();
$('formDiv').onsubmit = e => {
  e.preventDefault();
  const o = {...(divEdit ? items.get(divEdit) : {kind: 'div', ts: Date.now()}), nome: $('dvNome').value.trim(), credor: $('dvCred').value.trim() || undefined, parcela: numBR($('dvParc').value), dia: Math.min(31, Math.max(1, +$('dvDia').value || 1)), total: +$('dvTot').value || 1, pagas: Math.min(+$('dvTot').value || 1, +$('dvPagas').value || 0), original: numBR($('dvOrig').value) || undefined, juros: numBR($('dvJuros').value) || undefined};
  if (!(o.parcela > 0)) { toast('Informe o valor da parcela'); return; }
  save(divEdit || newId(), o); $('fDivida').close(); listarDividas(); agendarSaude(); toast('Dívida salva');
};
$('dvExcluir').onclick = () => { if ($('dvExcluir').dataset.ok !== '1') { $('dvExcluir').dataset.ok = '1'; $('dvExcluir').textContent = 'Excluir?'; setTimeout(() => { $('dvExcluir').dataset.ok = ''; $('dvExcluir').textContent = 'Excluir'; }, 3000); return; } items.delete(divEdit); persist(); $('fDivida').close(); listarDividas(); render(); toast('Dívida excluída'); };
document.addEventListener('click', e => {
  const ed = e.target.closest('[data-divedit]'); if (ed) { abrirDivida(ed.dataset.divedit); return; }
  const pg = e.target.closest('[data-divpag]'); if (!pg) return;
  const id = pg.dataset.divpag, o = items.get(id); if (!o || !restDiv(o)) return;
  const n = (o.pagas || 0) + 1;
  save(newId(), {kind: 'g', ts: Date.now(), tipo: 'saida', desc: `${o.nome} · pagamento ${n} de ${o.total}`, valor: o.parcela, cat: allCats().includes('Dívidas') ? 'Dívidas' : 'Contas', data: ymd(new Date()), divida: id});
  save(id, {...o, pagas: n, pagoMes: ymd(new Date()).slice(0, 7)});
  listarDividas(); agendarSaude(); toast(n >= o.total ? `${o.nome} quitada! 🎉` : `Parcela ${n} de ${o.total} registrada nos gastos`);
});
function renderDividasAviso() {
  const ate = diaStr(5);
  $('iniDiv').innerHTML = of('div').filter(([, o]) => { const v = vencDivida(o); return v && v <= ate && o.pagoMes !== ymd(new Date()).slice(0, 7); }).map(([id, o]) => { const v = vencDivida(o), n = diasAte(v), dk = `div|${id}|${v}`; if (dispensado(dk)) return '';
    return `<div class="alerta ${n <= 1 ? 'no' : 'at'}">${svgI('card')}<div style="flex:1"><b>Parcela de ${esc(o.nome)} ${n < 0 ? 'atrasada' : n === 0 ? 'vence hoje' : `vence em ${n} dia(s)`}</b><p>${brl(o.parcela)} · parcela ${(o.pagas || 0) + 1} de ${o.total}</p><div class="mini"><button data-divpag="${esc(id)}">Paguei</button></div></div><button class="dispX" data-disp="${dk}" aria-label="Dispensar aviso">✕</button></div>`; }).join('');
}

/* ---------- relatório de imposto de renda ---------- */
$('anPdfBtn').onclick = () => { $('pdfIrBtn').hidden = MOEDA !== 'BRL'; $('fPdfs').showModal(); };
$('fPdfs').onclick = e => { const b = e.target.closest('[data-pdf]'); if (!b) return; $('fPdfs').close(); if (b.dataset.pdf === 'mes') pdfMes(); else abrirIR(); };
function dadosIR(ano) {
  const gs = of('g').filter(([, o]) => !o.prev && o.data.startsWith(ano + '-')), conc = conciliar();
  const real = gs.filter(([id]) => { const v = conc.get(id); return !v || v.tipo === 'estornado'; });
  const saude = real.filter(([, o]) => o.tipo !== 'entrada' && o.cat === 'Saúde' && !o.pessoa), edu = real.filter(([, o]) => o.tipo !== 'entrada' && o.cat === 'Educação' && !o.pessoa);
  const recebidoPessoas = real.filter(([, o]) => o.tipo === 'entrada' && o.pessoa);
  const meses = Array.from({length: 12}, (_, i) => `${ano}-${pad(i + 1)}`);
  const renda = meses.map(m => [m, +(cfg.salMes?.[m]) || 0, +(cfg.extras?.[m]) || 0]);
  const soma = l => l.reduce((s, [id, o]) => s + efetivo(id, o), 0);
  const dv = of('div').map(([, o]) => o).filter(o => restDiv(o)).map(o => [o.nome, o.credor || '', restDiv(o) * o.parcela]);
  return {saude, edu, recebidoPessoas, renda, tSaude: soma(saude), tEdu: soma(edu), tPessoas: soma(recebidoPessoas), tSal: renda.reduce((s, r) => s + r[1], 0), tExt: renda.reduce((s, r) => s + r[2], 0), dv, tDv: dv.reduce((s, x) => s + x[2], 0)};
}
function abrirIR() {
  const anos = [...new Set([new Date().getFullYear() - 1, new Date().getFullYear(), ...of('g').map(([, o]) => +o.data.slice(0, 4))])].sort((a, b) => b - a);
  $('irAno').innerHTML = anos.map(a => `<option value="${a}">${a}</option>`).join(''); $('irAno').value = String(new Date().getFullYear() - (new Date().getMonth() < 3 ? 1 : 0));
  previaIR(); $('fIR').showModal();
}
function previaIR() {
  const d = dadosIR($('irAno').value);
  $('irPrev').innerHTML = `<table class="irtab"><tr><td>Despesas médicas (Saúde)</td><td>${brl(d.tSaude)}</td></tr><tr><td>Educação</td><td>${brl(d.tEdu)}</td></tr><tr><td>Salário informado no ano</td><td>${brl(d.tSal)}</td></tr><tr><td>Extras informados</td><td>${brl(d.tExt)}</td></tr><tr><td>Recebido de outras pessoas</td><td>${brl(d.tPessoas)}</td></tr>${d.dv.length ? `<tr><td>Dívidas em aberto hoje</td><td>${brl(d.tDv)}</td></tr>` : ''}</table>`;
}
$('irAno').onchange = previaIR;
$('irGerar').onclick = async () => {
  const ano = $('irAno').value, d = dadosIR(ano);
  try {
    toast('Gerando PDF…');
    const JsPDF = await carregarPdf(), doc = new JsPDF({unit: 'mm', format: 'a4'});
    cabecalho(doc, `Imposto de Renda · ano ${ano}`, `Resumo para a declaração · gerado em ${new Date().toLocaleDateString(LOC)}${cfg.nome ? ' · ' + semEmoji(cfg.nome) : ''}`);
    const H = {fillColor: [27, 29, 34]}, M = {left: 14, right: 14}, E = {fontSize: 9, cellPadding: 2};
    doc.autoTable({startY: 38, head: [['Resumo', 'Valor']], body: [['Despesas médicas (categoria Saúde)', brl(d.tSaude)], ['Educação', brl(d.tEdu)], ['Salário informado no app', brl(d.tSal)], ['Extras informados no app', brl(d.tExt)], ['Recebido de outras pessoas', brl(d.tPessoas)], ...(d.dv.length ? [['Dívidas em aberto (hoje)', brl(d.tDv)]] : [])], styles: E, headStyles: H, margin: M, columnStyles: {1: {halign: 'right'}}});
    const lin = l => l.map(([id, o]) => [o.data.split('-').reverse().join('/'), semEmoji(o.desc), o.banco || '', brl(efetivo(id, o))]);
    const sec = (t, l) => { if (l.length) doc.autoTable({startY: doc.lastAutoTable.finalY + 8, head: [[t, '', '', '']], body: lin(l), styles: E, headStyles: H, margin: M, columnStyles: {3: {halign: 'right'}}}); };
    sec('Despesas médicas · data · descrição · banco · valor', d.saude);
    sec('Educação · data · descrição · banco · valor', d.edu);
    sec('Recebido de outras pessoas', d.recebidoPessoas);
    doc.autoTable({startY: doc.lastAutoTable.finalY + 8, head: [['Mês', 'Salário', 'Extras']], body: d.renda.map(([m, s, x]) => [`${MESES[+m.slice(5) - 1]}/${ano}`, brl(s), brl(x)]), styles: E, headStyles: H, margin: M, columnStyles: {1: {halign: 'right'}, 2: {halign: 'right'}}});
    if (d.dv.length) doc.autoTable({startY: doc.lastAutoTable.finalY + 8, head: [['Dívida', 'Com quem', 'Saldo devedor']], body: d.dv.map(([n, c, v]) => [semEmoji(n), semEmoji(c), brl(v)]), styles: E, headStyles: H, margin: M, columnStyles: {2: {halign: 'right'}}});
    const y = Math.min(doc.lastAutoTable.finalY + 10, 280); doc.setFontSize(8.5); doc.setTextColor(110);
    doc.text(doc.splitTextToSize('Este relatório organiza os dados do app para ajudar na declaração. Despesas médicas e de educação só são dedutíveis com recibo ou nota fiscal com CPF/CNPJ do prestador, e educação tem limite anual. Os valores de salário são os informados por você. Confira com um contador ou com o programa da Receita.', 182), 14, y);
    await entregarPdf(doc, `imposto-de-renda-${ano}.pdf`); $('fIR').close();
  } catch (e) { if (!/cancel/i.test(String(e?.message || e))) toast('Não foi possível gerar o PDF'); }
};

/* ---------- Open Finance (MeuPluggy) ---------- */
const PG = 'https://api.pluggy.ai';
function ofCfg() { try { return JSON.parse(localStorage.getItem('vidaEmDia.of') || '{}'); } catch (e) { return {}; } }
function ofSave(c) { try { localStorage.setItem('vidaEmDia.of', JSON.stringify(c)); } catch (e) {} }
async function httpJson(method, url, headers, data) {
  const H = window.capacitorExports?.CapacitorHttp;
  if (window.Capacitor?.isNativePlatform?.() && H) {
    const r = await H.request({method, url, headers: {'Content-Type': 'application/json', ...headers}, data, connectTimeout: 20000, readTimeout: 30000});
    const body = typeof r.data === 'string' ? (() => { try { return JSON.parse(r.data); } catch (e) { return {}; } })() : r.data;
    if (r.status >= 400) { const e = new Error(body?.message || 'HTTP ' + r.status); e.status = r.status; throw e; }
    return body;
  }
  const r = await fetch(url, {method, headers: {'Content-Type': 'application/json', ...headers}, body: data ? JSON.stringify(data) : undefined});
  const body = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(body?.message || 'HTTP ' + r.status); e.status = r.status; throw e; }
  return body;
}
function ofRender() {
  const c = ofCfg();
  $('ofId').value = c.id || ''; $('ofSecret').value = c.secret || ''; $('ofItems').value = (c.items || []).join('\n');
  const ok = c.id && c.secret && (c.items || []).length;
  $('ofStatus').textContent = ok ? (c.erro ? 'Precisa de atenção' : 'Conectado') : 'Não conectado';
  $('ofInfo').textContent = c.erro ? c.erro : c.ultimo ? `Última sincronização: ${new Date(c.ultimo).toLocaleString(LOC, {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'})}${c.bancos ? ' · ' + c.bancos : ''}` : ok ? 'Toque em Sincronizar agora.' : 'Siga os passos abaixo uma vez.';
  $('ofTag').textContent = ok ? (c.erro ? 'erro' : 'ativo') : '—'; $('ofTag').className = 'tag' + (ok && !c.erro ? ' ok' : c.erro ? ' no' : '');
  $('ofSync').disabled = !ok;
}
let ofRodando = false;
async function ofSincronizar(manual) {
  const c = ofCfg(); if (!c.id || !c.secret || !(c.items || []).length || ofRodando) return;
  ofRodando = true; if (manual) toast('Buscando lançamentos nos bancos…');
  try {
    const {apiKey} = await httpJson('POST', PG + '/auth', {}, {clientId: c.id, clientSecret: c.secret});
    const K = {'X-API-KEY': apiKey}, desde = ymd(new Date(Math.max(Date.now() - 120 * 864e5, (c.ultimo || 0) - 10 * 864e5)));
    const fids = new Set(of('g').map(([, o]) => o.fid).filter(Boolean));
    const novos = [], atualiza = [], remover = [], bancos = new Set();
    for (const itemId of c.items) {
      let banco = 'Banco';
      try { const it = await httpJson('GET', `${PG}/items/${encodeURIComponent(itemId)}`, K); const n = it?.connector?.name || ''; banco = /nubank|nu pagamentos/i.test(n) ? 'Nubank' : /inter/i.test(n) ? 'Inter' : (n.split(' ')[0] || 'Banco'); } catch (e) { if (e.status === 404) throw new Error(`Conexão não encontrada: ${itemId.slice(0, 8)}… Confira o ID.`); throw e; }
      bancos.add(banco);
      const contas = (await httpJson('GET', `${PG}/accounts?itemId=${encodeURIComponent(itemId)}`, K)).results || [];
      for (const ac of contas) {
        let cartaoId;
        if (ac.type === 'CREDIT') {
          let card = cartoes().find(x => x.banco === banco || x.nome.toLowerCase() === banco.toLowerCase());
          if (!card) { const cid = newId(), cd = ac.creditData || {}; const dd = s => s ? +String(s).slice(8, 10) : null;
            items.set(cid, {kind: 'card', ts: Date.now(), nome: banco, banco, limite: cd.creditLimit || 0, fecha: dd(cd.balanceCloseDate) || 1, vence: dd(cd.balanceDueDate) || 10, h: banco === 'Nubank' ? 275 : 25}); card = {id: cid}; }
          cartaoId = card.id;
        }
        let url = `${PG}/v2/transactions?accountId=${encodeURIComponent(ac.id)}&from=${desde}`, voltas = 0;
        while (url && voltas++ < 30) {
          const pg = await httpJson('GET', url, K);
          for (const t of pg.results || []) {
            const fid = 'pg:' + t.id; if (fids.has(fid)) continue; fids.add(fid);
            const tipo = t.type === 'CREDIT' ? 'entrada' : 'saida', valor = Math.abs(+t.amount || 0), data = String(t.date || '').slice(0, 10);
            if (!valor || !data) continue;
            const cm = t.creditCardMetadata || {}, parc = cm.totalInstallments > 1 ? {n: cm.installmentNumber || 1, total: cm.totalInstallments} : undefined;
            const desc = (limparDesc(semParcela(t.description || '') || t.description || '', banco) || 'Lançamento').slice(0, 60);
            const final = cm.cardNumber ? String(cm.cardNumber).replace(/\D/g, '').slice(-4) : undefined;
            // mesmo lançamento já veio por extrato, notificação ou à mão
            const ja = of('g').find(([id, o]) => !o.fid && !o.prev && o.tipo === tipo && o.data === data && Math.abs(o.valor - valor) < .005 && (!o.banco || o.banco === banco) && !atualiza.some(a => a[0] === id));
            if (ja) { atualiza.push([ja[0], {...ja[1], fid, banco, cartaoId: ja[1].cartaoId || cartaoId, parc: ja[1].parc || parc}]); continue; }
            if (parc && tipo === 'saida') { const k = chaveParc({desc, valor, parc}); const pv = of('g').find(([, o]) => o.prev && o.parc && o.parc.n === parc.n && chaveParc(o) === k); if (pv) remover.push(pv[0]); }
            novos.push([newId(), {kind: 'g', tipo, desc, valor, cat: adivinharCat(desc, tipo), data, ts: Date.now(), src: 'openfinance', banco, fid, parc, cartao: !!cartaoId || undefined, cartaoId, pessoa: tipo !== 'entrada' ? ((final && cfg.finalPessoa?.[final]) || pessoaDaLoja(desc)) : undefined, final}]);
          }
          url = pg.next ? (pg.next.startsWith('http') ? pg.next : `${PG}/v2/transactions${pg.next}`) : null;
        }
      }
    }
    remover.forEach(id => items.delete(id));
    if (atualiza.length) saveMany(atualiza);
    if (novos.length) { saveMany(novos); revisarAntigos(); } else persist();
    ofSave({...ofCfg(), ultimo: Date.now(), erro: undefined, bancos: [...bancos].join(', ')});
    if (manual || novos.length) toast(novos.length ? `Open Finance: ${novos.length} lançamento(s) novo(s)` : 'Tudo em dia com os bancos');
    render();
  } catch (e) {
    const msg = e.status === 401 || e.status === 403 ? 'Client ID ou Client Secret inválidos.' : e.message && /Conexão não encontrada/.test(e.message) ? e.message : !navigator.onLine ? 'Sem internet no momento.' : 'Não foi possível falar com a Pluggy agora.';
    ofSave({...ofCfg(), erro: msg}); if (manual) toast(msg);
  } finally { ofRodando = false; ofRender(); }
}
$('ofSalvar').onclick = () => {
  const items2 = $('ofItems').value.split(/[\s,;]+/).map(x => x.trim()).filter(x => /^[0-9a-f-]{20,}$/i.test(x));
  if (!$('ofId').value.trim() || !$('ofSecret').value.trim() || !items2.length) { toast('Preencha o Client ID, o Client Secret e pelo menos um ID de conexão'); return; }
  ofSave({...ofCfg(), id: $('ofId').value.trim(), secret: $('ofSecret').value.trim(), items: items2, erro: undefined}); ofRender(); ofSincronizar(true);
};
$('ofSync').onclick = () => ofSincronizar(true);
ofRender();
setTimeout(() => { const c = ofCfg(); if (c.id && (!c.ultimo || Date.now() - c.ultimo > 3 * 36e5)) ofSincronizar(false); }, 4000);
setTimeout(agendarSaude, 3000);

/* ---------- Modelo B: atalhos, próximo remédio, estoque, previsão ---------- */
const IC = {
  plus: '<path d="M12 5v14M5 12h14"/>', down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.6M18 19a5 5 0 0 0-2.5-4.3"/>',
  card: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h3"/>',
  pill: '<rect x="3" y="9" width="18" height="7" rx="3.5" transform="rotate(-35 12 12.5)"/><path d="M9.3 8.6l4.1 5.8"/>',
  chart: '<path d="M5 20V10M12 20V4M19 20v-7"/>', in: '<path d="M12 20V6M6 12l6-6 6 6"/>',
  repeat: '<path d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4"/>',
  plant: '<path d="M12 20V10M12 10c0-3 2-6 6-6 0 4-3 6-6 6zM12 13c0-2.5-1.8-5-5-5 0 3.3 2.5 5 5 5zM8 20h8"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".5"/>',
  doc: '<path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6"/>', warn: '<path d="M12 3l9.5 17h-19zM12 10v4M12 17.5v.5"/>',
  ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>', trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>'
};
const svgI = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
const ATALHOS = [
  ['lancar', 'Lançar gasto', 18, 'plus', () => abrirRapido()],
  ['importar', 'Importar extrato', 150, 'down', () => $('arqExtrato').click()],
  ['contas', 'Contas do mês', 228, 'cal', () => $('btnRecs').click()],
  ['pessoas', 'Pessoas', 330, 'people', () => $('btnPessoas').click()],
  ['entrada', 'Lançar entrada', 140, 'in', () => abrirRapido('entrada')],
  ['cartoes', 'Cartões', 262, 'card', () => $('btnCards').click()],
  ['remedio', 'Novo remédio', 40, 'pill', () => abrirRem()],
  ['calendario', 'Calendário', 200, 'cal', () => { go('gastos'); document.querySelector('[data-vista=cal]')?.click(); }],
  ['analise', 'Análise do mês', 280, 'chart', () => go('analise')],
  ['investir', 'Investir a sobra', 160, 'plant', () => go('investir')],
  ['relatorio', 'Relatório em PDF', 10, 'doc', () => pdfMes()],
  ['dividas', 'Dívidas', 0, 'card', () => abrirDividas()],
  ['consulta', 'Agendar consulta', 190, 'cal', () => abrirCons()]
];
const atalhosEsc = () => (cfg.atalhos?.length ? cfg.atalhos : ['lancar', 'importar', 'contas', 'pessoas']).filter(k => ATALHOS.some(a => a[0] === k));
function renderAtalhos() {
  $('atalhosIni').innerHTML = atalhosEsc().map(k => { const a = ATALHOS.find(x => x[0] === k); return `<button class="tile" data-atalho="${k}" style="--h:${a[2]}"><i>${svgI(a[3])}</i><b>${esc(tr(a[1]))}</b></button>`; }).join('');
}
$('atalhosIni').onclick = e => { const b = e.target.closest('[data-atalho]'); if (b) ATALHOS.find(a => a[0] === b.dataset.atalho)?.[4](); };
$('btnEditAtalhos').onclick = () => {
  const sel = new Set(atalhosEsc());
  $('ataLista').innerHTML = ATALHOS.map(a => `<label><input type="checkbox" value="${a[0]}" ${sel.has(a[0]) ? 'checked' : ''}>${esc(tr(a[1]))}</label>`).join('');
  $('fAtalhos').showModal();
};
$('ataLista').onchange = e => { const n = $('ataLista').querySelectorAll('input:checked').length; if (n > 6) { e.target.checked = false; toast('Escolha no máximo 6 atalhos'); } };
$('ataOk').onclick = () => { const ks = [...$('ataLista').querySelectorAll('input:checked')].map(i => i.value); if (!ks.length) { toast('Escolha pelo menos 1 atalho'); return; } cfg.atalhos = ks; saveCfg(); renderAtalhos(); $('fAtalhos').close(); toast('Atalhos salvos'); };
$('fabLancar').onclick = () => abrirRapido();

function renderProxDose(ms) {
  const hoje = ymd(new Date()), agora = hm(new Date());
  const ds = dosesDoDia(ms, hoje).filter(d => !d.st);
  const atrasada = ds.filter(d => d.h < agora).pop(), prox = ds.find(d => d.h >= agora), d = atrasada || prox;
  const todas = dosesDoDia(ms, hoje);
  $('iniProx').innerHTML = d ? `<div class="card"><span class="ico">${svgI('pill')}</span><div class="tx"><small class="${atrasada ? 'late' : ''}">${atrasada ? 'Atrasado' : 'Próximo remédio'} · ${esc(d.h)} · <a href="#" data-go="remedios">ver todos</a></small><b>${esc(d.o.nome)}</b></div><button class="go" data-act="sim" data-id="${esc(d.id)}" data-d="${hoje}" data-h="${esc(d.h)}">Tomei</button></div>`
    : todas.length ? `<div class="card"><span class="ico" style="background:light-dark(#ddf3e8,#14301f)">${svgI('ok')}</span><div class="tx"><small>Remédios de hoje · <a href="#" data-go="remedios">ver todos</a></small><b>Tudo marcado ✓</b></div></div>` : '';
}
function renderEstoqueBaixo(ms) {
  const hoje = ymd(new Date());
  const baixos = ms.filter(([, o]) => o.estoque != null && !(o.fim && o.fim < hoje) && restante(o) <= 5).sort((a, b) => restante(a[1]) - restante(b[1]));
  $('iniEst').innerHTML = baixos.map(([id, o]) => { const r = Math.floor(restante(o)), acabou = o.estoque <= 0;
    const dk = `est|${id}|${o.estoque}`; if (dispensado(dk)) return '';
    return `<div class="alerta ${acabou || r <= 2 ? 'no' : 'at'}">${svgI('pill')}<div style="flex:1"><b>${acabou ? `${esc(o.nome)} acabou` : r < 1 ? `${esc(o.nome)} acaba hoje` : `Faltam ${r} dia(s) de ${esc(o.nome)}`}</b><p>${acabou ? 'Compre mais para não pular doses.' : `Restam ${String(o.estoque).replace('.', ',')} unidade(s). Compre mais antes de acabar.`}</p><div class="mini"><button data-repor="${esc(id)}">Já comprei · repor</button></div></div><button class="dispX" data-disp="${dk}" aria-label="Dispensar aviso">✕</button></div>`; }).join('');
}
function previsaoMes(an) {
  const now = new Date(), hoje = ymd(now), ym = hoje.slice(0, 7), dia = now.getDate(), diasMes = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  // gasto do dia a dia: saídas reais até hoje, sem previstas, contas fixas ou parcelas
  const varAte = an.saidas.filter(o => !o.prev && !o.rec && !o.parc && o.data <= hoje).reduce((s, o) => s + o.valor, 0);
  const porDia = varAte / dia, rest = diasMes - dia;
  const fim = an.gastos + porDia * rest;
  return {dia, diasMes, rest, porDia, fim, saldoFim: an.renda - fim, podeDia: rest > 0 ? (an.renda - an.gastos) / rest : 0};
}
function renderPrevisao(an) {
  const el = $('iniPrev'); el.innerHTML = ''; renderPrevisao2(an);
  const nivel = el.querySelector('.alerta')?.classList.contains('no') ? 'no' : el.querySelector('.alerta')?.classList.contains('at') ? 'at' : 'ok';
  const dk = `prev|${ymd(new Date()).slice(0, 7)}|${nivel}`;
  if (dispensado(dk)) { el.innerHTML = ''; return; }
  const a = el.querySelector('.alerta'); if (a) a.insertAdjacentHTML('beforeend', `<button class="dispX" data-disp="${dk}" aria-label="Dispensar aviso">✕</button>`);
}
function renderPrevisao2(an) {
  const el = $('iniPrev');
  if (!(an.renda > 0)) return;
  const p = previsaoMes(an);
  if (p.dia < 5 || p.rest <= 0) return;
  const ym = ymd(new Date()).slice(0, 7);
  if (p.saldoFim < 0) {
    el.innerHTML = `<div class="alerta no">${svgI('warn')}<div><b>No ritmo atual, vai faltar ${brl(-p.saldoFim)} até o dia ${p.diasMes}.</b><p><span>${p.podeDia > 0 ? `Para fechar no zero, gaste até ${brl(p.podeDia)} por dia daqui para frente.` : 'Você já gastou mais do que entrou este mês.'}</span> <span>Hoje a média é ${brl(p.porDia)} por dia.</span></p></div></div>`;
    cfg.prevAlert = cfg.prevAlert || {};
    if (!cfg.prevAlert[ym]) { cfg.prevAlert[ym] = 1; saveCfg(); const msg = `No ritmo atual, vai faltar ${brl(-p.saldoFim)} até o fim do mês.`;
      try { LN?.schedule({notifications: [{id: hashId('prev|' + ym), title: tr('Atenção com o mês'), body: tr(msg), channelId: 'contas', smallIcon: 'ic_stat_pill', schedule: {at: new Date(Date.now() + 1500)}, extra: {tipo: 'previsao'}}]}); } catch (e) {} }
  } else if (p.saldoFim < an.renda * .1) {
    el.innerHTML = `<div class="alerta at">${svgI('trend')}<div><b>No ritmo atual, deve sobrar só ${brl(p.saldoFim)} no fim do mês.</b><p>Dá para gastar até ${brl(p.podeDia)} por dia e ainda fechar no azul.</p></div></div>`;
  } else {
    el.innerHTML = `<div class="alerta ok">${svgI('ok')}<div><b>No ritmo atual, deve sobrar ${brl(p.saldoFim)} no fim do mês.</b><p>Média de ${brl(p.porDia)} por dia no dia a dia.</p></div></div>`;
  }
}

/* ---------- lançamento rápido ---------- */
let rpCent = 0, rpTipo = 'saida', rpCat = null;
function rpMostra() { $('rpValor').textContent = (rpTipo === 'entrada' ? '+ ' : '') + brl(rpCent / 100); $('rpValor').classList.toggle('e', rpTipo === 'entrada'); $('rpCont').disabled = !rpCent; }
function abrirRapido(tipo) {
  rpCent = 0; rpCat = null; rpTipo = tipo || 'saida';
  document.querySelectorAll('[name=rtipo]').forEach(i => i.checked = i.value === rpTipo);
  $('rpP1').hidden = false; $('rpP2').hidden = true; $('rpDesc').value = ''; rpMostra(); $('fRapido').showModal();
}
document.querySelectorAll('[name=rtipo]').forEach(i => i.onchange = () => { rpTipo = i.value; rpMostra(); });
$('rpTeclas').onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k;
  if (k === 'del') rpCent = Math.floor(rpCent / 10); else if (String(rpCent).length < 9) rpCent = rpCent * (k === '00' ? 100 : 10) + (k === '00' ? 0 : +k);
  rpMostra(); };
function rpCatsHtml() {
  const uso = {}; const lim = ymd(new Date(Date.now() - 120 * 864e5));
  of('g').forEach(([, o]) => { if (o.data >= lim && (o.tipo === 'entrada') === (rpTipo === 'entrada')) uso[o.cat] = (uso[o.cat] || 0) + 1; });
  const base = rpTipo === 'entrada' ? ['Salário', 'Transferências', 'Outros'] : [];
  const cs = allCats().filter(c => rpTipo === 'entrada' || c !== 'Salário').sort((a, b) => (base.indexOf(b) - base.indexOf(a)) || (uso[b] || 0) - (uso[a] || 0) || allCats().indexOf(a) - allCats().indexOf(b));
  $('rpCats').innerHTML = cs.map(c => `<button type="button" data-rc="${esc(c)}" class="${c === rpCat ? 'on' : ''}">${icone(c)}<span>${esc(c)}</span></button>`).join('');
}
$('rpCont').onclick = () => { rpCat = null; $('rpResumo').textContent = (rpTipo === 'entrada' ? '+ ' : '') + brl(rpCent / 100); rpCatsHtml(); $('rpSalvar').disabled = true; $('rpP1').hidden = true; $('rpP2').hidden = false; };
$('rpVoltar').onclick = () => { $('rpP1').hidden = false; $('rpP2').hidden = true; };
$('rpCats').onclick = e => { const b = e.target.closest('[data-rc]'); if (!b) return; rpCat = b.dataset.rc; $('rpCats').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); $('rpSalvar').disabled = false; };
$('rpDesc').addEventListener('change', () => { if (!rpCat && $('rpDesc').value.trim()) { const c = adivinharCat($('rpDesc').value, rpTipo); if (c !== 'Outros') { rpCat = c; rpCatsHtml(); $('rpSalvar').disabled = false; } } });
$('rpSalvar').onclick = () => {
  if (!rpCent || !rpCat) return;
  const desc = $('rpDesc').value.trim() || rpCat;
  const pessoa = cfg.regrasPessoa?.[normLoja(desc)] || undefined;
  save(newId(), {kind: 'g', ts: Date.now(), tipo: rpTipo, desc, valor: rpCent / 100, cat: rpCat, data: ymd(new Date()), pessoa});
  $('fRapido').close(); toast(rpTipo === 'entrada' ? 'Entrada salva' : 'Gasto salvo');
};
$('rpMais').onclick = () => {
  const v = rpCent, t = rpTipo, c = rpCat, d = $('rpDesc').value;
  $('fRapido').close(); abrirGasto();
  if (v) $('gValor').value = fmt2(v / 100); $(t === 'entrada' ? 'gTipoE' : 'gTipoS').checked = true; $('gDesc').value = d;
  if (c) { gCat = c; setCatBtn(); }
};

/* ---------- render ---------- */
function render() {
  const now = new Date(), hoje = ymd(now), dow = now.getDay(), agora = hm(now), mesAtual = hoje.slice(0, 7);
  const dt = now.toLocaleDateString(LOC, {weekday: 'long', day: 'numeric', month: 'long'}); $('hoje').textContent = dt[0].toUpperCase() + dt.slice(1);
  const hr = now.getHours(); $('saud').textContent = hr < 5 ? 'Boa noite' : hr < 12 ? 'Bom dia' : hr < 18 ? 'Boa tarde' : 'Boa noite';
  const pn = primeiroNome(); $('saudNome').textContent = pn || tr('Bem-vindo'); $('saudLinha').classList.toggle('virg', !!pn);
  $('avatar').innerHTML = pn ? esc(pn[0].toUpperCase()) : '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';

  // gastos
  const gs = of('g').sort((a, b) => (b[1].data + b[1].ts).localeCompare(a[1].data + a[1].ts));
  const doMes = m => gs.filter(([, o]) => o.data?.slice(0, 7) === m);
  const an = calcular(mesAtual);
  $('kSaldo').textContent = (an.sobra < 0 ? '−' : '') + brl(Math.abs(an.sobra));
  $('kSaldoLbl').textContent = an.sobra < 0 ? 'Você gastou mais do que entrou' : 'Você ainda tem para gastar';
  $('hero').classList.toggle('neg', an.sobra < 0);
  const salA = +(cfg.salMes?.[mesAtual]) || 0, extA = +(cfg.extras?.[mesAtual]) || 0;
  $('kSal').textContent = salA ? brlCurto(salA) : tr('Informar'); $('kSal').classList.toggle('vazio', !salA);
  $('kExt').textContent = extA ? brlCurto(extA) : brlCurto(0); $('kSai').textContent = brlCurto(an.gastos);
  $('kUsoBar').style.width = an.renda ? Math.min(100, an.gastos / an.renda * 100) + '%' : '0';
  renderAtalhos(); renderPrevisao(an);
  const meses = [...new Set([mesAtual, ...gs.map(([, o]) => o.data.slice(0, 7))])].sort().slice(-24);
  $('mesFiltro').innerHTML = meses.map(m => `<button data-mes="${m}" class="${m === mesSel ? 'on' : ''}">${MESES[+m.slice(5) - 1]} ${m.slice(2, 4)}</button>`).join('');
  renderLancamentos(gs, doMes, meses); renderCalendario();

  const porCat = {}; doMes(mesAtual).forEach(([, o]) => { if (o.tipo !== 'entrada') porCat[o.cat] = (porCat[o.cat] || 0) + o.valor; });
  const cs = Object.entries(porCat).sort((a, b) => b[1] - a[1]), max = cs[0]?.[1] || 1;
  $('hojeCat').innerHTML = cs.map(([c, v]) => `<div class="bar"><span>${esc(c)}</span><i style="width:${Math.max(4, v / max * 100)}%"></i><b class="val">${brl(v)}</b></div>`).join('') || `<div class="empty">Sem gastos lançados este mês.</div>`;


  // remédios
  const ms = of('m').sort((a, b) => a[1].nome.localeCompare(b[1].nome));
  renderDoses(ms);
  const mItemOld = ([id, o]) => `<li class="item"><div class="tx"><b>${esc(o.nome)}</b><span>${esc(o.dose || '')}</span><div class="dose">${(o.horarios || []).map(h => { const ok = o.tomados?.[hoje + '|' + h]; return `<button data-act="dose" data-id="${esc(id)}" data-h="${esc(h)}" class="${ok ? 'ok' : h < agora ? 'late' : ''}">${ok ? '✓ ' : ''}${esc(h)}</button>`; }).join('')}</div></div><button class="del" data-act="del" data-id="${esc(id)}" aria-label="Excluir">×</button></li>`;
  $('listaRem').innerHTML = ms.map(([id, o]) => { const r = restante(o); const acabou = o.fim && o.fim < hoje;
    const badge = o.estoque != null ? `<button class="badge ${r <= 5 ? 'baixo' : ''}" data-repor="${esc(id)}" aria-label="Repor estoque de ${esc(o.nome)}">${o.estoque <= 0 ? 'Acabou' : isFinite(r) ? `${Math.floor(r)} dia(s)` : `${String(o.estoque).replace('.', ',')} un.`}</button>` : '';
    return `<li class="item rz" data-remedit="${esc(id)}" role="button" tabindex="0"><div class="tx"><b>${esc(o.nome)}</b><span>${esc(o.dose ? o.dose + ' · ' : '')}${o.intervalo ? (o.intervalo === 24 ? '1x ao dia' : `de ${o.intervalo} em ${o.intervalo}h`) + ' (' + (o.horarios || []).map(esc).join(', ') + ')' : (o.horarios || []).map(esc).join(', ')}${o.dias ? ' · ' + o.dias.map(d => DIAS_SEM[d]).join(', ') : ''}${acabou ? ' · tratamento terminado' : o.fim ? ' · até ' + o.fim.split('-').reverse().slice(0, 2).join('/') : ''}</span>${o.receitaAte ? `<span style="display:block;${o.receitaAte <= diaStr(10) ? 'color:var(--red);font-weight:600' : ''}">Receita até ${o.receitaAte.split('-').reverse().slice(0, 2).join('/')}${o.receitaAte < hoje ? ' · vencida' : ''}</span>` : ''}</div>${badge}</li>`; }).join('') || `<li class="empty">Cadastre seus remédios e horários. O celular vai avisar na hora certa, mesmo com o app fechado.</li>`;
  const prox = ms.flatMap(([, o]) => (o.horarios || []).filter(h => h >= agora && !o.tomados?.[hoje + '|' + h] && !o.pulados?.[hoje + '|' + h])).sort()[0];
  renderProxDose(ms); renderEstoqueBaixo(ms); renderReceitas(ms); renderAlarmes(); renderConsultas(); renderDividasAviso();

  renderPendentes();
  renderVencimentos(); renderLimites(); listarRecs(); listarCards(); listarPessoas(); atualizaAvisos();
  if (tabAtual === 'analise') renderAnalise();
  requestAnimationFrame(centrarMeses);
  if (tabAtual === 'investir') renderInvest();
}

/* ---------- alarmes de remédio (notificações do Android) ---------- */
const hashId = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h % 2000000000) + 1; };
async function pedirPermissaoNotif() {
  if (!LN) return;
  try {
    let p = await LN.checkPermissions();
    if (p.display !== 'granted') p = await LN.requestPermissions();
    if (p.display !== 'granted') toast('Sem permissão de notificação, o alarme não vai tocar.');
    const ex = await LN.checkExactNotificationSetting?.();
    if (ex && ex.exact_alarm !== 'granted') { toast('Ative “Alarmes e lembretes” para o aviso tocar na hora exata.'); await LN.changeExactNotificationSetting(); }
  } catch (e) {}
}
let agendando = Promise.resolve();
function agendarRemedios() { agendando = agendando.then(_agendar, _agendar); return agendando; }
async function _agendar() {
  if (!LN) return;
  try {
    const pend = await LN.getPending();
    const nossos = pend.notifications.filter(n => n.extra?.tipo === 'remedio');
    if (nossos.length) await LN.cancel({notifications: nossos.map(n => ({id: n.id}))});
    const list = [];
    const hoje = ymd(new Date());
    for (const [id, o] of of('m')) {
      if (o.fim && o.fim < hoje) continue; // tratamento terminou
      for (const h of o.horarios || []) {
        const [H, M] = h.split(':').map(Number);
        const base = {title: '💊 Hora do remédio: ' + o.nome, body: (o.dose ? o.dose + ' · ' : '') + h, channelId: 'remedios', smallIcon: 'ic_stat_pill', actionTypeId: 'DOSE', autoCancel: true, extra: {tipo: 'remedio', id, h}};
        if (!o.dias || o.dias.length === 7) list.push({...base, id: hashId(id + '|' + h), schedule: {on: {hour: H, minute: M}, allowWhileIdle: true}});
        else for (const d of o.dias) list.push({...base, id: hashId(id + '|' + h + '|' + d), schedule: {on: {weekday: d + 1, hour: H, minute: M}, allowWhileIdle: true}});
      }
    }
    if (list.length) await LN.schedule({notifications: list});
  } catch (e) { toast('Não foi possível agendar os alarmes'); }
}
async function adiarDose(id, h) {
  const o = items.get(id); if (!o) return;
  if (LN) {
    try {
      await LN.schedule({notifications: [{id: hashId('adiar|' + id + '|' + h + Date.now()), title: '💊 Lembrete: ' + o.nome, body: 'Adiado das ' + h, channelId: 'remedios', smallIcon: 'ic_stat_pill', actionTypeId: 'DOSE', schedule: {at: new Date(Date.now() + 600000), allowWhileIdle: true}, extra: {tipo: 'adiado', id, h}}]});
      toast('Vou lembrar de novo em 10 minutos');
    } catch (e) {}
  } else adiadosWeb[id + '|' + h] = Date.now() + 600000;
}
async function initNotif() {
  if (!LN) return;
  try {
    await LN.createChannel({id: 'remedios', name: 'Alarmes de remédio', description: 'Avisa na hora de cada dose', importance: 5, visibility: 1, vibration: true, lights: true, lightColor: '#1D2BD8'});
    await LN.createChannel({id: 'contas', name: 'Contas e limites', description: 'Vencimentos de contas, faturas e alertas de limite', importance: 4, visibility: 1, vibration: true});
    await LN.registerActionTypes({types: [{id: 'DOSE', actions: [{id: 'tomei', title: 'Tomei'}, {id: 'adiar', title: 'Adiar 10 min'}]}]});
    LN.addListener('localNotificationActionPerformed', a => {
      const x = a.notification?.extra || {}; if (!x.id) return;
      if (a.actionId === 'tomei') { marcarDose(x.id, x.h, true); toast('Dose registrada ✓'); }
      else if (a.actionId === 'adiar') adiarDose(x.id, x.h);
      else { go('remedios'); abrirAlarme(x.id, x.h); }
    });
    LN.addListener('localNotificationReceived', n => { const x = n.extra || {}; if (x.id) abrirAlarme(x.id, x.h); });
    if (of('m').length) await agendarRemedios();
  } catch (e) {}
}

/* alarme dentro do app */
let atual = null;
function abrirAlarme(id, h) {
  const o = items.get(id); if (!o || o.tomados?.[ymd(new Date()) + '|' + h]) return;
  atual = {id, h}; $('aHora').textContent = h; $('aNome').textContent = o.nome; $('aDose').textContent = o.dose || '';
  if (!$('alarme').open) $('alarme').showModal();
  try { navigator.vibrate?.([400, 200, 400]); } catch (e) {}
}
$('aEditar').onclick = () => { const a = atual; $('alarme').close(); atual = null; if (a) abrirRem(a.id); };
$('aTomei').onclick = () => { if (atual) marcarDose(atual.id, atual.h, true); $('alarme').close(); atual = null; };
$('aAdiar').onclick = () => { if (atual) adiarDose(atual.id, atual.h); $('alarme').close(); atual = null; };
/* no navegador (sem Android), confere a cada 20 s */
const adiadosWeb = {}, avisados = new Set();
if (!native) setInterval(() => {
  if (atual) return; const now = new Date(), hoje = ymd(now), agora = hm(now);
  for (const [id, o] of of('m')) for (const h of o.horarios || []) {
    const k = id + '|' + h; if (o.tomados?.[hoje + '|' + h]) continue;
    if (adiadosWeb[k] && Date.now() >= adiadosWeb[k]) { delete adiadosWeb[k]; return abrirAlarme(id, h); }
    if (h === agora && !avisados.has(hoje + k)) { avisados.add(hoje + k); return abrirAlarme(id, h); }
  }
}, 20000);
setInterval(render, 60000);

/* ---------- categorias automáticas ---------- */
const REGRAS_EN = [
  ['Alimentação', /grocery|supermarket|puregold|savemore|robinsons|sm market|7-eleven|restaurant|coffee|starbucks|jollibee|mcdo|kfc|chowking|foodpanda|grabfood|bakery|food/i],
  ['Transporte', /grab(?!food)|angkas|joyride|uber|gas station|fuel|petron|shell|caltex|parking|toll|autosweep|easytrip|beep|lrt|mrt|taxi/i],
  ['Saúde', /pharmacy|mercury drug|watsons|southstar|hospital|clinic|medical|dental|philhealth/i],
  ['Contas', /meralco|maynilad|manila water|pldt|globe|smart|converge|sky ?cable|electric|water bill|internet|phone bill|insurance/i],
  ['Moradia', /\brent\b|condo|association dues|hoa/i],
  ['Educação', /tuition|school|university|course/i],
  ['Compras', /lazada|shopee|zalora|amazon|uniqlo|sm store|mall/i],
  ['Salário', /salary|payroll/i],
  ['Transferências', /transfer|instapay|pesonet|gcash|maya|wise|zelle|venmo/i]
];
const REGRAS = [
  ['Alimentação', /mercad|supermerc|atacad|assa[ií]|carrefour|p[aã]o de a[cç]|padaria|ifood|rappi|restaur|lanch|pizz|burger|mc ?donald|bk |a[cç]ougue|hortifr|caf[eé]|bar |sushi|food/i],
  ['Transporte', /uber|99 ?(pop|app|taxi)?\b|cabify|posto|combust|shell|ipiranga|petrobr|br mania|estacion|ped[aá]gio|sem parar|conectcar|metr[oô]|bilhete|[oô]nibus|recarga transp/i],
  ['Saúde', /farm[aá]c|drog|raia|pacheco|panvel|pague menos|hospital|cl[ií]nica|laborat|unimed|amil|hapvida|sulam[eé]rica|odonto|m[eé]dic/i],
  ['Lazer', /netflix|spotify|disney|prime video|hbo|max\b|globoplay|youtube|deezer|cinema|ingresso|steam|playstation|xbox|show|teatro/i],
  ['Contas', /energia|enel|cemig|copel|light|celesc|coelba|sabesp|[aá]gua|saneam|internet|claro|vivo|tim\b|oi\b|net\b|g[aá]s|condom[ií]n|iptu|ipva|boleto|fatura/i],
  ['Moradia', /aluguel|imobili|quinto andar|leroy|telhanorte|constru/i],
  ['Educação', /escola|faculd|curso|udemy|alura|livrar|mensalidade/i],
  ['Compras', /amazon|mercado ?livre|shopee|magalu|magazine|americanas|casas bahia|shein|aliexpress|renner|riachuelo|c&a|zara|centauro|netshoes/i],
  ['Salário', /sal[aá]rio|pagamento de sal|folha|proventos/i],
  ['Transferências', /\bpix\b|transfer[eê]ncia|\bted\b|\bdoc\b/i]
];
const HUE = new Proxy({}, {get: (_, c) => hueDe(c)});
const icone = c => `<span class="ic" style="--h:${hueDe(c)}" aria-hidden="true">${esc((tr(c) || '?')[0].toUpperCase())}</span>`;
const normPal = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
function catPorPalavra(desc) { const d = normPal(desc); if (!d) return null; for (const [c, ps] of Object.entries(cfg.palavras || {})) if (allCats().includes(c) && ps.some(p => { const n = normPal(p); return n.length >= 2 && d.includes(n); })) return c; return null; }
const adivinharCat = (desc, tipo) => { const pal = catPorPalavra(desc); if (pal) return pal; const lem = cfg.regras[normLoja(desc)]; if (lem && allCats().includes(lem)) return lem; for (const [c, r] of [...REGRAS, ...REGRAS_EN]) if (r.test(desc)) return (c === 'Salário' && tipo !== 'entrada') ? 'Outros' : c; return 'Outros'; };

/* ---------- gastos pelas notificações ---------- */
let pendentes = [];
const RE_ENT = /(you received|received|credited|deposit|refund|cash in|incoming|recebe(u|ido|mos)|voc[eê] recebeu|pix recebido|caiu na conta|cr[eé]dito (em|na) conta|dep[oó]sito|estorno|reembolso|devolu[cç][aã]o|transfer[eê]ncia recebida|rendimento|sal[aá]rio)/i;
const RE_SAI = /(purchase|paid|payment|you sent|sent|debited|withdrawal|cash out|charged|spent|compra|pagamento|pagou|pago|pix (enviado|realizado|feito)|voc[eê] (enviou|pagou|transferiu)|transfer[eê]ncia (enviada|realizada)|d[eé]bito|saque|aprovad|boleto pago|assinatura)/i;
const RE_IGN = /(available balance|credit limit|statement is ready|due date|one-time|otp|declined|limite (dispon|de cr)|fatura (fechou|fechada|vence|dispon|est[aá])|saldo (dispon|atual|em conta)|oferta|empr[eé]stimo (pr[eé]|dispon)|cashback dispon|seu c[oó]digo|token|negad|recusad|n[aã]o autorizad|cancelad|agendad)/i;
function interpretar(n) {
  const txt = (n.title + ' ' + n.text).replace(/\s+/g, ' ');
  const m = txt.match(/(?:R\$|US\$|₱|PHP|USD|\$)\s?(-?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?)/);
  if (!m) return null;
  const valor = Math.abs(numBR(m[1])); if (!(valor > 0)) return null;
  const ent = RE_ENT.test(txt), sai = RE_SAI.test(txt);
  if (RE_IGN.test(txt) && !(ent || sai)) return null;
  if (/negad|recusad|n[aã]o autorizad|cancelad/i.test(txt)) return null;
  const tipo = ent && !/compra/i.test(txt) ? 'entrada' : 'saida';
  const certeza = ent || sai;
  let desc = '';
  const fim = '(?=\\s+(?:(?:para (?:o|a|seu|sua)|no cart|com (?:o|seu) cart|foi|no dia|aprovad|realizad|pelo|via|final)\\b|em \\d|[àa]s \\d)|[.;!,]|$)';
  const ruim = /^(o |a |seu |sua )?(cart[aã]o|conta|valor|r\$|\d)/i;
  for (const prep of ['em|no|na', 'para|de|com']) {
    const re = new RegExp('\\b(?:' + prep + ')\\s+([^\\s.,;!][^.;!,]{1,40}?)' + fim, 'gi');
    for (const mm of txt.matchAll(re)) { if (!ruim.test(mm[1])) { desc = mm[1].trim(); break; } }
    if (desc) break;
  }
  if (!desc || /^(r\$|\d)/i.test(desc)) desc = n.title || n.app;
  desc = desc.replace(/\s+/g, ' ').slice(0, 48);
  const dt = new Date(n.time || Date.now());
  return {nid: n.id, app: n.app, original: txt.slice(0, 160), tipo, valor, desc, cat: adivinharCat(desc + ' ' + txt, tipo), data: ymd(dt), certeza};
}
async function puxarNotificacoes() {
  if (!BN) return;
  try {
    const r = await BN.getPending();
    const lidos = r.items || []; if (!lidos.length) return;
    const ids = lidos.map(n => n.id);
    const novos = lidos.map(interpretar).filter(Boolean);
    const auto = [], fila = [];
    novos.forEach(p => (cfg.auto && p.certeza ? auto : fila).push(p));
    if (auto.length) { saveMany(auto.map(p => [newId(), {kind: 'g', tipo: p.tipo, desc: p.desc, valor: p.valor, cat: p.cat, data: p.data, ts: Date.now(), src: 'notif'}])); toast(auto.length + ' lançamento(s) pelas notificações'); }
    if (fila.length) {
      const atuais = new Set(pendentes.map(p => p.nid));
      pendentes = pendentes.concat(fila.filter(p => !atuais.has(p.nid)));
      try { localStorage.setItem('vidaEmDia.pend', JSON.stringify(pendentes)); } catch (e) {}
    }
    await BN.ack({ids});
    render();
  } catch (e) {}
}
try { pendentes = JSON.parse(localStorage.getItem('vidaEmDia.pend') || '[]'); } catch (e) {}
{ const lim = ymd(new Date(Date.now() - 30 * 864e5)); const n0 = pendentes.length; pendentes = pendentes.filter(p => !p.data || p.data >= lim); if (pendentes.length !== n0) try { localStorage.setItem('vidaEmDia.pend', JSON.stringify(pendentes)); } catch (e) {} }
const salvarPend = () => { try { localStorage.setItem('vidaEmDia.pend', JSON.stringify(pendentes)); } catch (e) {} };
function aceitarPendente(nid) {
  const p = pendentes.find(x => x.nid === nid); if (!p) return;
  pendentes = pendentes.filter(x => x.nid !== nid); salvarPend();
  save(newId(), {kind: 'g', tipo: p.tipo, desc: p.desc, valor: p.valor, cat: p.cat, data: p.data, ts: Date.now(), src: 'notif'});
}
function ignorarPendente(nid) { pendentes = pendentes.filter(x => x.nid !== nid); salvarPend(); render(); }
function renderPendentes() {
  const el = $('pendentes');
  if (!pendentes.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="box pend"><h3>Encontrados nas notificações (${pendentes.length})</h3><p>Confira e toque em Lançar.</p><ul class="list">` +
    pendentes.map(p => `<li class="item">${icone(p.cat)}<div class="tx"><b>${esc(p.desc)}</b><span>${esc(p.app)} · <button class="catmini" data-pcat="${esc(p.nid)}">${esc(p.cat)} ▾</button> · ${esc(p.data.split('-').reverse().slice(0, 2).join('/'))}</span><strong style="display:block" class="val ${p.tipo === 'entrada' ? 'pos' : 'neg'}">${p.tipo === 'entrada' ? '+' : '−'} ${brl(p.valor)}</strong></div><div class="mini"><button data-act="pNo" data-id="${esc(p.nid)}">Ignorar</button><button class="yes" data-act="pOk" data-id="${esc(p.nid)}">Lançar</button></div></li>`).join('') +
    `</ul>${pendentes.length > 1 ? '<div class="acts"><button id="pTodos" class="yes">Lançar todos</button></div>' : ''}</div>`;
  const t = $('pTodos'); if (t) t.onclick = () => { const l = pendentes; pendentes = []; salvarPend(); saveMany(l.map(p => [newId(), {kind: 'g', tipo: p.tipo, desc: p.desc, valor: p.valor, cat: p.cat, data: p.data, ts: Date.now(), src: 'notif'}])); toast(l.length + ' lançamentos adicionados'); };
}

/* ---------- fatura em PDF (Inter) ---------- */
let pdfjsLib = null;
function carregarPdfJs() {
  if (pdfjsLib) return pdfjsLib;
  pdfjsLib = new Promise((ok, erro) => { const s = document.createElement('script'); s.src = 'libs/pdf.min.js'; s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'libs/pdf.worker.min.js'; ok(window.pdfjsLib); }; s.onerror = erro; document.head.appendChild(s); });
  return pdfjsLib;
}
// linhas do PDF, cada uma como lista de "células" (blocos de texto separados por espaço grande)
async function linhasPdf(buf) {
  const lib = await carregarPdfJs();
  const doc = await lib.getDocument({data: new Uint8Array(buf)}).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    const its = tc.items.filter(i => i.str.trim()).map(i => ({s: i.str, x: i.transform[4], y: Math.round(i.transform[5]), w: i.width}));
    const porY = new Map();
    its.forEach(i => { const k = [...porY.keys()].find(y => Math.abs(y - i.y) <= 2) ?? i.y; if (!porY.has(k)) porY.set(k, []); porY.get(k).push(i); });
    [...porY.entries()].sort((a, b) => b[0] - a[0]).forEach(([, l]) => {
      l.sort((a, b) => a.x - b.x);
      const cel = []; let fim = -1e9;
      l.forEach(i => { if (cel.length && i.x - fim < 12) cel[cel.length - 1] += (i.x - fim > 1.5 ? ' ' : '') + i.s; else cel.push(i.s); fim = i.x + i.w; });
      out.push(cel.map(c => c.replace(/\s+/g, ' ').trim()).filter(Boolean));
    });
  }
  return out;
}
const MES_PDF = {jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12};
function lerFaturaInter(linhas) {
  const txt = linhas.map(l => l.join(' | ')).join('\n');
  if (!/Despesas da fatura/i.test(txt) || !/CART[ÃA]O \d{4}\*{4}\d{4}/.test(txt)) return null;
  const venc = (txt.match(/Data de Vencimento[\s\S]{0,80}?(\d{2})\/(\d{2})\/(\d{4})/) || txt.match(/\d{4}\*{4}\d{4} \| (\d{2})\/(\d{2})\/(\d{4})/));
  const corteProx = txt.match(/Data de corte: (\d{2})\/(\d{2})\/(\d{4})/);
  const total = numBR((txt.match(/\d{4}\*{4}\d{4} \| \d{2}\/\d{2}\/\d{4} \| R\$ ?([\d.]+,\d{2})/) || txt.match(/Fatura atual \| R\$ ?([\d.]+,\d{2})/i) || [])[1] || '0');
  const limite = numBR((txt.match(/Limite de cr[ée]dito total[\s\S]{0,40}?R\$ ?([\d.]+,\d{2})/) || [])[1] || '0');
  const vencData = venc ? `${venc[3]}-${venc[2]}-${venc[1]}` : null;
  const fecha = corteProx ? +corteProx[1] : null;
  // ciclo desta fatura: do corte anterior (exclusive) ao corte desta (inclusive)
  let corteAtual = null, corteAnt = null;
  if (corteProx) { const d = `${corteProx[3]}-${corteProx[2]}-${corteProx[1]}`; corteAtual = dataMais(d, -1); corteAnt = dataMais(d, -2); }
  const itens = [], totaisCartao = {}; let final = null;
  for (const l of linhas) {
    const j = l.join(' ');
    let m = j.match(/^CART[ÃA]O \d{4}\*{4}(\d{4})$/); if (m) { final = m[1]; continue; }
    m = j.match(/^Total CART[ÃA]O \d{4}\*{4}(\d{4}) R\$ ?([\d.]+,\d{2})$/); if (m) { totaisCartao[m[1]] = numBR(m[2]); continue; }
    m = l[0]?.match(/^(\d{2}) de (jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\.? (\d{4})$/i);
    if (!m || !final) continue;
    const valCel = l[l.length - 1], vm = valCel.match(/^(\+ ?)?R\$ ?([\d.]+,\d{2})$/); if (!vm) continue;
    const mov = l[1] || '', benef = l.length > 3 ? l[2] : '-';
    const credito = !!vm[1], valor = numBR(vm[2]);
    let data = `${m[3]}-${pad(MES_PDF[m[2].toLowerCase()])}-${m[1]}`;
    const parc = lerParcela(mov);
    if (parc && parc.n > 1) data = dataMais(data, parc.n - 1); // parcela cobrada agora, não na data da compra
    if (corteAnt && data <= corteAnt) data = dataMais(corteAnt, 0).slice(0, 8) + pad(Math.min(+corteAnt.slice(8) + 1, 28)); // traz para dentro do ciclo
    if (corteAtual && data > corteAtual) data = corteAtual;
    let desc = semParcela(mov).replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').trim();
    if (/^PIX CRED (PARCELADO|A VISTA|PARC)/i.test(desc)) desc = 'Pix no crédito' + (benef && benef !== '-' ? ' · ' + benef : '');
    else if (/^IFD\*/i.test(desc)) desc = desc.replace(/^IFD\*\s*(\d+\s*)?/i, 'iFood · ');
    else if (/^PARC FAT/i.test(desc)) desc = 'Parcelamento de fatura';
    const taxa = /^(IOF|JUROS|ENCARGOS|MULTA|EST |AJUSTE)/i.test(mov);
    itens.push({data, valor: credito ? valor : -valor, desc, bruto: mov, parc, final, credito, cat: taxa ? 'Outros' : /^Parcelamento de fatura/.test(desc) ? 'Contas' : undefined});
  }
  // conferência: a soma das compras de cada cartão deve bater com o total impresso (créditos não entram no total)
  const soma = {}; itens.filter(x => !x.credito).forEach(x => soma[x.final] = +((soma[x.final] || 0) - x.valor).toFixed(2));
  const confere = Object.keys(totaisCartao).length && Object.entries(totaisCartao).every(([f, t]) => Math.abs((soma[f] || 0) - t) < .02);
  const somaTotal = +Object.values(soma).reduce((s, v) => s + v, 0).toFixed(2);
  return {banco: 'Inter', itens, venc: vencData, fecha, vence: vencData ? +vencData.slice(8) : null, limite, total, totaisCartao, soma, somaTotal, confere: confere && Math.abs(somaTotal - total) < .02, finais: [...new Set(itens.map(x => x.final))]};
}

function lerFaturaNubank(linhas) {
  const txt = linhas.map(l => l.join(' | ')).join('\n');
  if (!/nubank|nu pagamentos/i.test(txt) || !/transa[çc][õo]es|total a pagar|resumo da fatura/i.test(txt)) return null;
  const MES = 'JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ';
  const num = s => numBR(String(s).replace(/R\$|\s/g, '').replace(/^[−–-]/, ''));
  let vm = txt.match(new RegExp(`vencimento:?[^\\d]{0,20}(\\d{2})[ /](${MES}|\\d{2})[ /](\\d{4})`, 'i'));
  const mesN = m => /^\d+$/.test(m) ? +m : MES_PDF[m.toLowerCase()];
  const venc = vm ? `${vm[3]}-${pad(mesN(vm[2]))}-${vm[1]}` : null;
  const per = txt.match(new RegExp(`(\\d{2}) (${MES})\\s*(?:a|at[ée])\\s*(\\d{2}) (${MES})`, 'i'));
  const fecha = per ? +per[3] : null;
  const total = num((txt.match(/total a pagar[^\d]{0,15}([\d.]+,\d{2})/i) || txt.match(/no valor de[^\d]{0,10}([\d.]+,\d{2})/i) || [])[1] || '0');
  const totCompras = num((txt.match(/total de compras[^\n\d]{0,40}([\d.]+,\d{2})/i) || [])[1] || '0');
  const limite = num((txt.match(/limite total[^\d]{0,15}([\d.]+,\d{2})/i) || [])[1] || '0');
  const vy = venc ? +venc.slice(0, 4) : new Date().getFullYear(), vmo = venc ? +venc.slice(5, 7) : new Date().getMonth() + 1;
  const re = new RegExp(`^(\\d{2}) (${MES})\\b\\s*(?:(?:[•*·]{2,4}|final)\\s?(\\d{4})\\s+)?(.+?)\\s+([−–-]?\\s?(?:R\\$\\s?)?[−–-]?[\\d.]+,\\d{2})$`, 'i');
  const itens = []; let final = null;
  for (const l of linhas) {
    const j = l.join('  ').replace(/\s+/g, ' ').trim();
    const fc = j.match(/(?:cart[ãa]o|final)\s*[•*·]{0,4}\s?(\d{4})\b/i); if (fc && !re.test(j)) { final = fc[1]; continue; }
    const m = j.match(re); if (!m) continue;
    let desc = m[4].trim(); const valS = m[5];
    if (/^(total|saldo|fatura anterior|limite|pagamento m[íi]nimo|valor)/i.test(desc)) continue;
    const credito = /[−–-]/.test(valS) || /^(pagamento (recebido|em)|estorno|cr[ée]dito|desconto)/i.test(desc), valor = num(valS);
    if (!valor) continue;
    const mo = MES_PDF[m[2].toLowerCase()], ano = mo > vmo ? vy - 1 : vy;
    const data = `${ano}-${pad(mo)}-${m[1]}`;
    const parc = lerParcela(desc);
    desc = semParcela(desc).replace(/\s*[-–]\s*$/, '').replace(/\s+/g, ' ').trim() || desc;
    if (/^Ifd\*/i.test(desc)) desc = desc.replace(/^Ifd\*\s*/i, 'iFood · ');
    const taxa = /^(iof|juros|multa|encargos)/i.test(desc);
    itens.push({data, valor: credito ? valor : -valor, desc, bruto: m[4], parc, final: m[3] || final || '0000', credito, cat: taxa ? 'Outros' : undefined});
  }
  const soma = {}; itens.filter(x => !x.credito).forEach(x => soma[x.final] = +((soma[x.final] || 0) - x.valor).toFixed(2));
  const somaTotal = +Object.values(soma).reduce((s, v) => s + v, 0).toFixed(2);
  const compras = +itens.filter(x => !x.credito && x.cat !== 'Outros').reduce((s, x) => s - x.valor, 0).toFixed(2);
  const confere = totCompras ? (Math.abs(compras - totCompras) < .02 || Math.abs(somaTotal - totCompras) < .02) : null;
  const finais = [...new Set(itens.map(x => x.final))].filter(f => f !== '0000' || itens.every(x => x.final === '0000'));
  return {banco: 'Nubank', itens, venc, fecha, vence: venc ? +venc.slice(8) : null, limite, total, totCompras, totaisCartao: {}, soma, somaTotal: totCompras ? (Math.abs(compras - totCompras) < .02 ? compras : somaTotal) : somaTotal, confere, finais};
}

/* ---------- importar extrato (OFX / CSV) ---------- */
let imp = [], impCartao = false, impPdf = null;
async function importarPdf(buf) {
  toast('Lendo o PDF…');
  let fat;
  try { const ls = await linhasPdf(buf); fat = lerFaturaInter(ls) || lerFaturaNubank(ls); } catch (e) { toast('Não consegui ler este PDF. Se ele tiver senha, abra e salve uma cópia sem senha.'); return; }
  if (!fat || !fat.itens.length) { toast('Por enquanto o app lê faturas do Inter e do Nubank em PDF. Para outros bancos, use OFX ou CSV.'); return; }
  impPdf = fat; impCartao = true;
  imp = fat.itens.map(x => ({...x, desc0: x.desc, cat0: x.cat, pdf: true}));
  $('impInverter').checked = false;
  const BK = fat.banco || 'Inter';
  document.querySelectorAll('#impBanco input').forEach(i => i.checked = i.value === BK);
  $('impDetect').textContent = `Fatura do ${BK} com vencimento em ${fat.venc ? fat.venc.split('-').reverse().join('/') : '—'}.`;
  const card = cartoes().find(c => c.banco === BK);
  $('impConta').innerHTML = cartoes().map(c => `<option value="c:${c.id}">💳 Fatura do ${esc(c.nome)}</option>`).join('') + `<option value="__novo">💳 Criar cartão ${BK}${fat.fecha ? ` (fecha dia ${fat.fecha}, vence dia ${fat.vence})` : ''}</option>`;
  $('impConta').value = card ? 'c:' + card.id : '__novo'; $('impContaRow').hidden = false;
  $('impPdfBox').hidden = false;
  $('impConfere').innerHTML = fat.confere === null ? `As compras lidas somam ${brl(fat.somaTotal)}. Confira com a fatura antes de importar.` : fat.confere ? `<b>✓ Conferido:</b> as compras somam ${brl(fat.somaTotal)}, igual ao total ${fat.totCompras ? 'de compras ' : ''}da fatura.` : `<b>⚠ Atenção:</b> as compras lidas somam ${brl(fat.somaTotal)} e a fatura diz ${brl(fat.totCompras || fat.total)}. Confira antes de importar.`;
  $('impConfere').className = 'conf ' + (fat.confere === null ? '' : fat.confere ? 'ok' : 'no');
  const fp = cfg.finalPessoa || {};
  $('impFinais').innerHTML = fat.finais.length > 1 || pessoas().length ? fat.finais.map(f => `<div class="lf"><span class="ic" style="--h:260">💳</span><b>Final ${f}<small style="display:block;font-weight:500;color:var(--mut)">${brl(fat.soma[f] || 0)}</small></b><select data-final="${f}">${opcoesPessoa(fp[f] || '').replace(/<option value="__nova">.*?<\/option>/, '')}</select></div>`).join('') : '';
  $('impFinaisRow').hidden = !$('impFinais').innerHTML;
  mostrarImport(); $('fImport').showModal();
}
function detectarBanco(t) {
  const org = ((t.match(/<ORG>([^<\r\n]*)/i) || [])[1] || '') + ' ' + ((t.match(/<BANKID>([^<\r\n]*)/i) || [])[1] || '');
  if (/nu ?pagamentos|nubank|\b0?260\b/i.test(org) || /nubank|nu pagamentos/i.test(t.slice(0, 3000))) return 'Nubank';
  if (/inter\b|banco inter|\b0?77\b/i.test(org) || /banco inter/i.test(t.slice(0, 3000))) return 'Inter';
  return '';
}
const bancoImp = () => document.querySelector('#impBanco input:checked')?.value || '';
// deixa a descrição legível conforme o padrão de cada banco
function limparDesc(d, banco) {
  let x = String(d || '').replace(/\s+/g, ' ').trim(), pre = '';
  const pix = x.match(/^(?:transfer[eê]ncia\s+)?(enviad[ao]|recebid[ao])\s+pelo\s+pix\s*-?\s*/i) || x.match(/^pix\s+(enviado|recebido)\s*[:\-]?\s*/i);
  if (pix) { pre = /envia/i.test(pix[1]) ? 'Pix enviado · ' : 'Pix recebido · '; x = x.slice(pix[0].length); }
  if (banco === 'Nubank') {
    x = x.replace(/^compra no d[eé]bito\s*-\s*/i, '').replace(/^compra (no cr[eé]dito|via nupay)\s*-\s*/i, '');
    x = x.split(/\s+-\s+/)[0];
  }
  if (banco === 'Inter') {
    x = x.replace(/^"?cp\s*:\s*\d+-/i, '').replace(/^compra cart[aã]o\s*-?\s*/i, '').replace(/^no estabelecimento\s+/i, '').replace(/\s+(BRA|BR)$/, '').replace(/"$/, '');
  }
  x = x.replace(/[•*.\d]{3,}[\-.][•*\d]{2,}.*$/, '').replace(/\s*ag[eê]ncia:.*$/i, '').replace(/\s*\(\d{3,4}\).*$/, '').trim();
  return (pre + (x || d)).slice(0, 60);
}
// "Parcela 3/10", "PARC 03/10", "3 de 10" etc.
function lerParcela(d) {
  const m = String(d).match(/\b(?:parc(?:ela)?|prest(?:a[cç][aã]o)?)\.?\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/i);
  if (!m) return null;
  const n = +m[1], total = +m[2];
  return n >= 1 && total >= 2 && n <= total && total <= 48 ? {n, total} : null;
}
const semParcela = d => String(d).replace(/\s*[-–]?\s*\b(?:parc(?:ela)?|prest(?:a[cç][aã]o)?)\.?\s*\d{1,2}\s*(?:\/|de)\s*\d{1,2}\b/i, '').trim();
const mesesDepois = (ym, n) => mesAnterior(ym, -n);
// mesma data k meses depois (dia 31 vira o último dia do mês)
function dataMais(d, k) { const [y, m, dd] = d.split('-').map(Number), b = new Date(y, m - 1 + k, 1), ult = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate(); return ymd(new Date(b.getFullYear(), b.getMonth(), Math.min(dd, ult))); }
const chaveParc = o => normLoja(o.desc) + '|' + o.parc.total + '|' + Math.round(o.valor);
// cria as parcelas que faltam como "previstas" nos meses seguintes
function preverParcelas(o) {
  if (!o.parc || o.tipo === 'entrada' || o.parc.n >= o.parc.total) return [];
  const k = chaveParc(o), ja = new Set(of('g').filter(([, x]) => x.parc && chaveParc(x) === k).map(([, x]) => x.parc.n));
  const out = [];
  for (let n = o.parc.n + 1; n <= o.parc.total; n++) if (!ja.has(n))
    out.push([newId(), {kind: 'g', tipo: 'saida', desc: o.desc, valor: o.valor, cat: o.cat, data: dataMais(o.data, n - o.parc.n), ts: Date.now(), banco: o.banco, cartao: o.cartao, cartaoId: o.cartaoId, pessoa: o.pessoa, parc: {n, total: o.parc.total}, prev: true}]);
  return out;
}
$('btnImport').onclick = () => $('arqExtrato').click();
$('arqExtrato').onchange = async e => {
  const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
  try {
    const buf = await f.arrayBuffer();
    if (new TextDecoder().decode(new Uint8Array(buf.slice(0, 5))) === '%PDF-') return importarPdf(buf);
    impPdf = null; $('impPdfBox').hidden = true;
    let txt; try { txt = new TextDecoder('utf-8', {fatal: true}).decode(buf); } catch (er) { txt = new TextDecoder('windows-1252').decode(buf); }
    const ofx = /<OFX>|<STMTTRN>/i.test(txt);
    const lista = ofx ? lerOFX(txt) : lerCSV(txt);
    if (!lista.length) { toast('Não encontrei lançamentos nesse arquivo. Use OFX ou CSV do seu banco.'); return; }
    lista.forEach(x => x.bruto = x.desc);
    imp = lista; $('impInverter').checked = false;
    const det = detectarBanco(txt);
    document.querySelectorAll('#impBanco input').forEach(i => i.checked = i.value === det);
    $('impDetect').textContent = det ? `Detectamos ${det} pelo arquivo. Troque se estiver errado.` : 'Selecione o banco para organizar as descrições.';
    impCartao = ofx && /<CCSTMTRS>|<CREDITCARDMSGSRSV1>/i.test(txt);
    const cardDoBanco = cartoes().find(c => c.banco === det);
    $('impConta').innerHTML = '<option value="">Conta corrente</option>' + cartoes().map(c => `<option value="c:${c.id}">💳 Fatura do ${esc(c.nome)}</option>`).join('');
    $('impConta').value = impCartao && cardDoBanco ? 'c:' + cardDoBanco.id : '';
    $('impContaRow').hidden = !cartoes().length;
    mostrarImport();
    $('fImport').showModal();
  } catch (er) { toast('Não consegui ler o arquivo'); }
};
function lerOFX(t) {
  const out = [];
  for (const b of t.split(/<STMTTRN>/i).slice(1)) {
    const g = tag => (b.match(new RegExp('<' + tag + '>([^<\\r\\n]*)', 'i')) || [])[1]?.trim() || '';
    const d = g('DTPOSTED'), v = g('TRNAMT').replace(',', '.');
    if (!/^\d{8}/.test(d) || isNaN(parseFloat(v))) continue;
    out.push({data: d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8), valor: parseFloat(v), desc: (g('MEMO') || g('NAME') || 'Lançamento').replace(/\s+/g, ' '), fid: g('FITID')});
  }
  return out;
}
function splitCSV(line, sep) {
  const r = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) { const c = line[i]; if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === sep && !q) { r.push(cur); cur = ''; } else cur += c; }
  r.push(cur); return r.map(s => s.trim());
}
function lerData(s) {
  s = s.trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[1] + '-' + m[2] + '-' + m[3];
  if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + pad(m[2]) + '-' + pad(m[1]); }
  return null;
}
function lerCSV(t) {
  const linhas = t.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (linhas.length < 2) return [];
  const sep = (linhas[0].match(/;/g) || []).length >= (linhas[0].match(/,/g) || []).length ? ';' : ',';
  // procura a linha de cabeçalho nas primeiras 15
  let hi = -1, cD = -1, cV = -1, cX = -1, cE = -1, cS = -1;
  for (let i = 0; i < Math.min(15, linhas.length) && hi < 0; i++) {
    const h = splitCSV(linhas[i], sep).map(s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    const fi = re => h.findIndex(x => re.test(x));
    const d = fi(/^data|date/), v = fi(/^valor|amount|^value|quantia/), x = fi(/descri|hist|title|lancamento|estabelec|detalhe|memo/);
    const en = fi(/entrada|credito/), sa = fi(/saida|debito/);
    if (d >= 0 && (v >= 0 || (en >= 0 && sa >= 0))) { hi = i; cD = d; cV = v; cX = x; cE = en; cS = sa; }
  }
  if (hi < 0) return [];
  const out = [];
  for (const l of linhas.slice(hi + 1)) {
    const c = splitCSV(l, sep), data = lerData(c[cD] || ''); if (!data) continue;
    let v;
    if (cV >= 0) v = numBR(c[cV] || '');
    else { const e = numBR(c[cE] || '0') || 0, s = numBR(c[cS] || '0') || 0; v = e ? Math.abs(e) : -Math.abs(s); }
    if (isNaN(v) || v === 0) continue;
    out.push({data, valor: v, desc: (cX >= 0 ? c[cX] : 'Lançamento') || 'Lançamento'});
  }
  return out;
}
function mostrarImport() {
  const inv = $('impInverter').checked, banco = bancoImp();
  const existentes = new Set(of('g').filter(([, o]) => !o.prev).map(([, o]) => o.data + '|' + o.tipo + '|' + o.valor.toFixed(2)));
  const fids = new Set(of('g').map(([, o]) => o.fid && (o.banco + '|' + o.fid)).filter(Boolean));
  imp.forEach(x => {
    const v = inv ? -x.valor : x.valor; x.tipo = v < 0 ? 'saida' : 'entrada'; x.abs = Math.abs(v);
    x.parc = x.pdf ? x.parc : lerParcela(x.bruto);
    x.desc = x.pdf ? x.desc0 : limparDesc(x.parc ? semParcela(x.bruto) : x.bruto, banco);
    x.dup = (x.fid && fids.has(banco + '|' + x.fid)) || existentes.has(x.data + '|' + x.tipo + '|' + x.abs.toFixed(2)) || (x.pdf && x.credito);
    x.subst = null; x.atualiza = null;
    if (x.dup && !(x.fid && fids.has(banco + '|' + x.fid))) {
      const velho = of('g').find(([, o]) => !o.prev && !o.banco && o.data === x.data && o.tipo === x.tipo && Math.abs(o.valor - x.abs) < .005);
      if (velho) { x.atualiza = velho[0]; x.dup = false; }
    }
    if (x.parc && x.tipo === 'saida') { const k = chaveParc({desc: x.desc, valor: x.abs, parc: x.parc}); const pv = of('g').find(([, o]) => o.prev && o.parc && o.parc.n === x.parc.n && chaveParc(o) === k); if (pv) x.subst = pv[0]; }
    if (!x.subst) { const sx = normLoja(x.desc).normalize('NFD').replace(/[\u0300-\u036f]/g, ''); const pv = of('g').find(([, o]) => o.prev && o.rec && o.tipo === x.tipo && o.data.slice(0, 7) === x.data.slice(0, 7) && Math.abs(o.valor - x.abs) <= o.valor * .1 && (sx.includes(normLoja(o.desc).normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, 6)) || adivinharCat(x.desc, x.tipo) === o.cat)); if (pv && !imp.some(y => y !== x && y.subst === pv[0])) { x.subst = pv[0]; x.substRec = true; } }
    if (!x.catManual) {
      x.cat = x.pdf && x.cat0 ? x.cat0 : adivinharCat(x.desc, x.tipo);
      // entrada com o mesmo valor do salário informado para o mês vira "Salário" (evita contar duas vezes)
      const sal = +(cfg.salMes?.[x.data.slice(0, 7)]) || 0;
      if (x.tipo === 'entrada' && sal && Math.abs(x.abs - sal) <= sal * .02) x.cat = 'Salário';
    }
  });
  const ent = imp.filter(x => x.tipo === 'entrada').reduce((s, x) => s + x.abs, 0), sai = imp.filter(x => x.tipo === 'saida').reduce((s, x) => s + x.abs, 0), dups = imp.filter(x => x.dup).length;
  $('impResumo').textContent = `${imp.length} lançamentos · entradas ${brl(ent)} · saídas ${brl(sai)}` + (dups ? ` · ${dups} parecem já lançados (desmarcados)` : '');
  const parcs = imp.filter(x => x.parc && x.tipo === 'saida');
  if (parcs.length) { const rest = parcs.reduce((s, x) => s + (x.parc.total - x.parc.n) * x.abs, 0); $('impResumo').textContent += ` · ${parcs.length} parcelada(s), faltam ${brl(rest)} para quitar`; }
  $('impLista').innerHTML = imp.map((x, i) => `<label><input type="checkbox" data-i="${i}" ${x.dup ? '' : 'checked'}><span class="tx">${esc(x.desc)}<small>${esc(x.data.split('-').reverse().join('/'))} · <button type="button" class="catmini" data-icat="${i}">${esc(x.cat)} ▾</button></small>${x.parc ? `<small class="parc">Parcela ${x.parc.n} de ${x.parc.total} · ${x.parc.total - x.parc.n ? `faltam ${x.parc.total - x.parc.n} (${brl((x.parc.total - x.parc.n) * x.abs)}), serão pré-lançadas` : 'última parcela'}${x.subst && !x.substRec ? ' · substitui a prevista' : ''}</small>` : ''}${x.substRec ? '<small class="parc" style="color:#2563eb!important">Paga a conta fixa prevista deste mês</small>' : ''}${x.pdf && x.credito ? '<small class="parc" style="color:var(--mut)!important">Crédito ou ajuste do banco: não muda o total da fatura</small>' : ''}${x.atualiza ? '<small class="parc" style="color:#2563eb!important">Já existe: vai só completar banco e parcelas</small>' : ''}</span><span class="val ${x.tipo === 'entrada' ? 'pos' : 'neg'}">${x.tipo === 'entrada' ? '+' : '−'} ${brl(x.abs)}</span></label>`).join('');
}
$('impInverter').onchange = mostrarImport;
document.querySelectorAll('#impBanco input').forEach(i => i.onchange = () => { $('impDetect').textContent = ''; mostrarImport(); });
$('impLista').addEventListener('click', e => { const b = e.target.closest('[data-icat]'); if (!b) return; e.preventDefault(); const x = imp[+b.dataset.icat]; escolherCat(x.cat, x.desc, c => { x.cat = c; x.catManual = true; imp.forEach(y => { if (!y.catManual && normLoja(y.desc) === normLoja(x.desc)) { y.cat = c; } }); mostrarImport(); }); });
$('impOk').onclick = () => {
  const banco = bancoImp();
  if (!banco) { toast('Selecione o banco do extrato'); return; }
  const sel = [...$('impLista').querySelectorAll('input:checked')].map(i => imp[+i.dataset.i]);
  const atual = sel.filter(x => x.atualiza).map(x => { const o = items.get(x.atualiza); return [x.atualiza, {...o, desc: (o.desc === x.bruto.replace(/\s+/g, ' ') || o.desc === semParcela(x.bruto)) ? x.desc : o.desc, banco, fid: x.fid || o.fid, parc: x.parc || o.parc, cartao: impCartao || o.cartao, src: o.src || 'extrato'}]; });
  if (atual.length) saveMany(atual);
  if (impPdf && $('impConta').value === '__novo') {
    const bk = impPdf.banco || 'Inter', id = newId(); items.set(id, {kind: 'card', ts: Date.now(), nome: bk, banco: bk, limite: impPdf.limite || 0, fecha: impPdf.fecha || 8, vence: impPdf.vence || 15, h: bk === 'Nubank' ? 275 : 25});
    $('impConta').innerHTML += `<option value="c:${id}"></option>`; $('impConta').value = 'c:' + id;
  } else if (impPdf && $('impConta').value.startsWith('c:')) {
    const cid = $('impConta').value.slice(2), c = items.get(cid);
    if (c) items.set(cid, {...c, fecha: impPdf.fecha || c.fecha, vence: impPdf.vence || c.vence, limite: impPdf.limite || c.limite});
  }
  const pessoaFinal = {}; document.querySelectorAll('#impFinais [data-final]').forEach(s2 => { pessoaFinal[s2.dataset.final] = s2.value || undefined; });
  if (impPdf) { cfg.finalPessoa = {...(cfg.finalPessoa || {}), ...pessoaFinal}; saveCfg(); }
  const destino = contaDe($('impConta').value), recDe = id => items.get(id)?.rec;
  const novos = sel.filter(x => !x.atualiza).map(x => [newId(), {kind: 'g', tipo: x.tipo, desc: x.desc.slice(0, 60), valor: x.abs, cat: x.substRec ? (items.get(x.subst)?.cat || x.cat) : x.cat, data: x.data, ts: Date.now(), src: 'extrato', banco, fid: x.fid || undefined, parc: x.parc || undefined, cartao: impCartao || !!destino.cartaoId || undefined, cartaoId: destino.cartaoId, rec: x.substRec ? recDe(x.subst) : undefined, pessoa: x.final && pessoaFinal[x.final] ? pessoaFinal[x.final] : x.tipo !== 'entrada' ? pessoaDaLoja(x.desc) : undefined, final: x.final}]);
  sel.forEach(x => { if (x.subst) items.delete(x.subst); });
  saveMany(novos);
  const futuras = [...novos, ...atual].flatMap(([, o]) => preverParcelas(o));
  if (futuras.length) saveMany(futuras);
  $('fImport').close(); toast(`${novos.length} importado(s)${atual.length ? ` · ${atual.length} antigo(s) atualizado(s)` : ''}${futuras.length ? ` · ${futuras.length} parcela(s) futura(s)` : ''}`);
  if (sel.length) { mesSel = sel.map(x => x.data.slice(0, 7)).sort().pop(); render(); }
};

/* ---------- análise financeira ---------- */
let anMes = null;
const ESSENCIAIS = {has: c => isEss(c)};
const RE_FORA = /ifood|rappi|99 ?food|uber ?eats|delivery|restaur|lanch|pizz|burger|mc ?donald|bk |sushi|bar |caf[eé]|padaria|aiqfome|z[eé] delivery/i;
const RE_ASSIN = /netflix|spotify|disney|prime video|amazon prime|hbo|\bmax\b|globoplay|youtube|deezer|apple\.com|icloud|google one|google storage|academia|smart ?fit|gympass|wellhub|chatgpt|openai|claude|canva|microsoft|office 365|xbox|playstation|psn|crunchyroll|paramount|star\+|telecine|premiere|kindle|audible|tidal/i;
const RE_TAXA = /juros|tarifa|anuidade|multa|\biof\b|encargo|mora\b|cesta de servi|taxa de manut|rotativo|cheque especial/i;
const RE_APP_TRANSP = /uber(?! ?eats)|\b99\b(?! ?food)|cabify|indriver/i;
const normLoja = d => String(d || '').toLowerCase().replace(/^(compra( no)? (d[eé]bito|cr[eé]dito)|pix (enviado|recebido)|transfer[eê]ncia (enviada|recebida)|pagamento( de boleto)?)\s*[-–:]?\s*/i, '').replace(/[*#]\S*/g, ' ').replace(/\d{2,}/g, ' ').replace(/\s+/g, ' ').trim();
const mesAnterior = (ym, n) => { const d = new Date(+ym.slice(0, 4), +ym.slice(5) - 1 - n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };

function centrarMeses() { for (const id of ['mesFiltro', 'anMeses']) { const c = $(id), b = c?.querySelector('.on'); if (b && c.offsetParent) c.scrollLeft = b.offsetLeft - c.clientWidth / 2 + b.offsetWidth / 2; } }
// cria parcelas futuras para compras parceladas importadas em versões antigas
function revisarAntigos() {
  // extratos antigos guardaram "Parcela 3/10" só na descrição
  const comParc = of('g').filter(([, o]) => !o.parc && !o.divida && o.tipo !== 'entrada' && lerParcela(o.desc)).map(([id, o]) => [id, {...o, parc: lerParcela(o.desc), desc: semParcela(o.desc) || o.desc}]);
  if (comParc.length) saveMany(comParc);
  const grupos = new Map();
  of('g').filter(([, o]) => o.parc && o.tipo !== 'entrada' && !o.prev).forEach(([, o]) => { const k = chaveParc(o), x = grupos.get(k); if (!x || o.parc.n > x.parc.n) grupos.set(k, o); });
  const novas = [...grupos.values()].flatMap(preverParcelas);
  if (novas.length) saveMany(novas);
  return {previstas: novas.length, semBanco: of('g').filter(([, o]) => o.src === 'extrato' && !o.banco).length, conciliados: [...conciliar().keys()].length};
}
const cartoes = () => of('card').map(([id, o]) => ({id, ...o})).sort((a, b) => a.nome.localeCompare(b.nome));
/* ---------- lista de lançamentos organizada ---------- */
let fTipo = '', fBanco = '', fQuem = '', busca = '', verExtras = false, selModo = false; const selIds = new Set();
const DIAS_SEM = LANG === 'pt' ? ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function rotuloDia(d) {
  const hoje = ymd(new Date()), ontem = diaStr(-1), dt = new Date(d + 'T12:00:00');
  const base = LANG === 'pt' ? `${DIAS_SEM[dt.getDay()]}, ${dt.getDate()} ${MESES[dt.getMonth()]}` : dt.toLocaleDateString(LOC, {weekday: 'short', month: 'short', day: 'numeric'});
  return d === hoje ? 'Hoje · ' + base : d === ontem ? 'Ontem · ' + base : d > hoje ? base + ' · futuro' : base;
}
const nomeConta = o => o.cartaoId ? (cartoes().find(c => c.id === o.cartaoId)?.nome || 'Cartão') : (o.banco || '');
function linhaLanc(id, o, v) {
  const conta = nomeConta(o);
  const meta = [esc(o.cat), o.pessoa ? esc(nomePessoa(o.pessoa)) : '', conta ? esc(conta) : '', o.parc ? `parcela ${o.parc.n}/${o.parc.total}` : '', o.rec ? 'conta fixa' : ''].filter(Boolean).join(' · ');
  const val = v && v.tipo === 'estornado' ? efetivo(id, o) : o.valor;
  return `<div class="item${v && v.tipo !== 'estornado' ? ' conc' : ''}${o.prev ? ' prevista' : ''}${selIds.has(id) ? ' sel' : ''}" data-act="edit" data-id="${esc(id)}" role="button" tabindex="0"><span class="chkbox"></span><span class="dot" style="--h:${hueDe(o.cat)}" aria-hidden="true"></span><div class="tx"><b>${esc(o.desc)}</b><span>${meta}</span>${o.prev ? `<em class="prevtag">◷ ${o.rec ? 'Vence' : 'Prevista para'} ${esc(o.data.split('-').reverse().slice(0, 2).join('/'))}</em>` : ''}${v ? `<em class="vinc">${TXT_VINC[v.tipo]}${v.tipo === 'estornado' ? ` (−${brl(v.abate)})` : ''}</em>` : ''}</div><div class="val ${o.tipo === 'entrada' ? 'pos' : ''}">${o.tipo === 'entrada' ? '+ ' : ''}${brl(val)}</div></div>`;
}
function porDia(lista, comMes) {
  const grupos = new Map();
  lista.forEach(e => { const d = e[1].data; if (!grupos.has(d)) grupos.set(d, []); grupos.get(d).push(e); });
  const vinc = conciliar(); let html = '', mesAt = '';
  for (const [d, itens] of grupos) {
    if (comMes && d.slice(0, 7) !== mesAt) { mesAt = d.slice(0, 7); html += `<div class="dia mes">${MESES[+mesAt.slice(5) - 1]} de ${mesAt.slice(0, 4)}</div>`; }
    const tot = itens.reduce((s, [id, o]) => s + (o.tipo === 'entrada' ? 1 : -1) * efetivo(id, o), 0);
    html += `<div class="dia"><span>${rotuloDia(d)}</span>${tot ? `<b class="${tot > 0 ? 'pos' : ''}">${tot > 0 ? '+ ' : ''}${brl(Math.abs(tot))}</b>` : ''}</div><div class="lanc">${itens.map(([id, o]) => linhaLanc(id, o, vinc.get(id))).join('')}</div>`;
  }
  return html;
}
function renderLancamentos(gs, doMes, meses) {
  const vinc = conciliar(), q = busca.trim().toLowerCase();
  let base = q ? gs.filter(([, o]) => (o.desc + ' ' + o.cat + ' ' + (o.banco || '') + ' ' + (o.pessoa ? nomePessoa(o.pessoa) : '') + ' ' + o.valor.toFixed(2).replace('.', ',')).toLowerCase().includes(q)) : doMes(mesSel);
  // filtros
  const catsMes = [...new Set(base.map(([, o]) => o.cat))].sort();
  if (catSel && !catsMes.includes(catSel)) catSel = null;
  const contas = [...new Set(base.map(([, o]) => nomeConta(o)).filter(Boolean))].sort();
  if (fBanco && !contas.includes(fBanco)) fBanco = '';
  $('fTipo').innerHTML = [['', 'Todos'], ['saida', 'Saídas'], ['entrada', 'Entradas']].map(([v, t]) => `<button data-ft="${v}" class="${fTipo === v ? 'on' : ''}">${t}</button>`).join('');
  $('fBanco').innerHTML = `<button data-fb="" class="${fBanco ? '' : 'on'}">Todos</button>` + contas.map(c => `<button data-fb="${esc(c)}" class="${c === fBanco ? 'on' : ''}">${esc(c)}</button>`).join('');
  $('catFiltro').innerHTML = `<button data-cf="" class="${catSel ? '' : 'on'}">Todas</button>` + catsMes.map(c => `<button data-cf="${esc(c)}" class="${c === catSel ? 'on' : ''}">${esc(c)}</button>`).join('');
  const nAv = (fBanco ? 1 : 0) + (catSel ? 1 : 0);
  $('mgFiltTxt').textContent = nAv ? tr('Filtrar por categoria ou banco') + ` (${nAv})` : 'Filtrar por categoria ou banco';
  // chips
  const ps = pessoas(), temCard = base.some(([, o]) => o.cartaoId) || cartoes().length;
  if (fQuem && fQuem !== 'eu' && fQuem !== 'cartao' && !ps.some(p => p.id === fQuem)) fQuem = '';
  const chips = [['', '', 'Todos'], ...(ps.length ? [['eu', '', 'Meus'], ...ps.map(p => [p.id, '', p.nome])] : []), ['', 'saida', 'Saídas'], ['', 'entrada', 'Entradas'], ...(temCard ? [['cartao', '', 'Cartão']] : [])];
  $('gChips').innerHTML = chips.map(([qm, tp, t], i) => `<button data-chip="${i}" class="${fQuem === qm && fTipo === tp ? 'on' : ''}">${esc(t)}</button>`).join('');
  $('gChips').onclick = e => { const b = e.target.closest('[data-chip]'); if (!b) return; const c = chips[+b.dataset.chip]; fQuem = c[0]; fTipo = c[1]; render(); };
  // mês
  const ixM = meses.indexOf(mesSel);
  $('gMesNome').textContent = q ? tr('Busca em todos os meses') : (d => d.charAt(0).toUpperCase() + d.slice(1))(new Date(mesSel + '-15T12:00:00').toLocaleDateString(LOC, {month: 'long', year: 'numeric'}).replace(' de ', ' '));
  $('gMesAnt').disabled = !!q || ixM <= 0; $('gMesProx').disabled = !!q || ixM >= meses.length - 1;
  $('gMesAnt').onclick = () => { if (ixM > 0) { mesSel = meses[ixM - 1]; render(); } };
  $('gMesProx').onclick = () => { if (ixM < meses.length - 1) { mesSel = meses[ixM + 1]; render(); } };
  const nF = nAv + (fTipo ? 1 : 0) + (fQuem ? 1 : 0);
  base = base.filter(([, o]) => (!fTipo || (fTipo === 'entrada') === (o.tipo === 'entrada')) && (!fBanco || nomeConta(o) === fBanco) && (!catSel || o.cat === catSel)
    && (!fQuem || (fQuem === 'eu' ? !o.pessoa : fQuem === 'cartao' ? !!o.cartaoId : o.pessoa === fQuem)));
  // separa: normais, previstos e fora das contas
  const fora = base.filter(([id]) => { const v = vinc.get(id); return v && v.tipo !== 'estornado'; });
  const prev = base.filter(([id, o]) => o.prev && !fora.some(f => f[0] === id));
  const normais = base.filter(([id, o]) => !o.prev && !fora.some(f => f[0] === id));
  const soma = (l, t) => l.filter(([, o]) => (o.tipo === 'entrada') === (t === 'e')).reduce((s, [id, o]) => s + efetivo(id, o), 0);
  const ent = soma(normais, 'e'), sai = soma(normais, 's'), sp = soma(prev, 's');
  if (q) $('gResumo').innerHTML = `<small>${base.length} resultado(s) para “${esc(busca)}”</small><strong>${brl(sai)}</strong>${ent ? `<p>Entrou <b class="pos">${brl(ent)}</b></p>` : ''}`;
  else if (!nF) { const an = calcular(mesSel); $('gResumo').innerHTML = `<small>Gastos do mês</small><strong>${brl(an.gastos)}</strong><p>Entrou <b class="pos">${brl(an.renda)}</b> · ${an.sobra < 0 ? 'faltou' : 'sobra'} <b class="${an.sobra < 0 ? 'neg' : ''}">${brl(Math.abs(an.sobra))}</b></p>`; }
  else $('gResumo').innerHTML = `<small>Com este filtro</small><strong>${brl(sai + sp)}</strong><p>${ent ? `Entrou <b class="pos">${brl(ent)}</b>` : `${normais.length + prev.length} lançamento(s)`}</p>`;
  const vazio = q ? 'Nada encontrado.' : nF ? 'Nenhum lançamento com esses filtros.' : 'Nenhum lançamento neste mês. Toque em “Lançar” ou importe o extrato.';
  const abre = verExtras || !!q || !normais.length;
  const resumoEx = [prev.length ? `${prev.length} previsto(s)` : '', fora.length ? `${fora.length} fora das contas` : ''].filter(Boolean).join(' · ');
  $('listaGastos').innerHTML = (normais.length ? porDia(normais, !!q) : `<div class="empty">${vazio}</div>`) +
    ((prev.length || fora.length) && !abre ? `<button class="extras" id="gExtras">${resumoEx}<b>Ver</b></button>` : '') +
    (prev.length && abre ? `<details class="grupo" open><summary>◷ Previstos <small>${prev.length} · ${brl(sp)}</small></summary>${porDia([...prev].reverse(), !!q)}</details>` : '') +
    (fora.length && abre ? `<details class="grupo" ${q ? '' : 'open'}><summary>↔ Fora das contas <small>${fora.length} conciliado(s)</small></summary><p class="note" style="margin:0 0 6px">Transferências entre suas contas, estornos, investimentos e pagamento de fatura. Não entram em entradas nem saídas.</p>${porDia(fora, !!q)}</details>` : '');
  const ex = $('gExtras'); if (ex) ex.onclick = () => { verExtras = true; render(); };
  document.querySelector('section[data-tab=gastos]').classList.toggle('selmode', selModo);
  renderDuplicados();
}
$('gBusca').addEventListener('input', () => { busca = $('gBusca').value; render(); });
$('gFiltrosBtn').onclick = () => { $('gFiltros').hidden = !$('gFiltros').hidden; };
$('fLimpar').onclick = () => { fTipo = ''; fBanco = ''; fQuem = ''; catSel = null; $('gFiltros').hidden = true; render(); };
$('gBuscaBtn').onclick = () => { const ab = $('gBuscaBox').hidden; $('gBuscaBox').hidden = !ab; $('gBuscaBtn').setAttribute('aria-pressed', ab); if (ab) $('gBusca').focus(); else { $('gBusca').value = ''; busca = ''; render(); } };
$('gBuscaX').onclick = () => { $('gBuscaBox').hidden = true; $('gBuscaBtn').setAttribute('aria-pressed', 'false'); $('gBusca').value = ''; busca = ''; render(); };
$('gCalBtn').onclick = () => { vista = vista === 'cal' ? 'lista' : 'cal'; $('gCalBtn').setAttribute('aria-pressed', vista === 'cal'); document.body.classList.toggle('cal', vista === 'cal'); $('calendario').hidden = vista !== 'cal'; render(); };
$('gMaisBtn').onclick = () => $('fMaisG').showModal();
$('fMaisG').onclick = e => { const b = e.target.closest('[data-mg]'); if (!b) return; $('fMaisG').close();
  ({importar: () => $('arqExtrato').click(), contas: () => $('btnRecs').click(), cartoes: () => $('btnCards').click(), pessoas: () => $('btnPessoas').click(),
    sel: () => { if (!selModo) $('gSelBtn').click(); toast('Toque nos lançamentos para selecionar'); }, filtros: () => { $('gFiltros').hidden = false; $('gFiltros').scrollIntoView({block: 'center', behavior: 'smooth'}); },
    dividas: () => abrirDividas(),
    dup: () => { if (duplicados().length) abrirDup(); else toast('Nenhum lançamento duplicado encontrado'); }, ajustes: () => document.querySelector('.gear')?.click()})[b.dataset.mg]?.(); };
// segurar o dedo num lançamento entra no modo de seleção
let lpT = null, lpFeito = false;
$('listaGastos').addEventListener('pointerdown', e => { const it = e.target.closest('[data-act=edit]'); if (!it || selModo) return; lpFeito = false; lpT = setTimeout(() => { lpFeito = true; selModo = true; selIds.clear(); selIds.add(it.dataset.id); atualizaSel(); render(); navigator.vibrate?.(30); }, 550); });
['pointerup', 'pointercancel', 'pointerleave', 'scroll'].forEach(ev => $('listaGastos').addEventListener(ev, () => clearTimeout(lpT), {passive: true}));
$('listaGastos').addEventListener('click', e => { if (lpFeito) { e.stopPropagation(); e.preventDefault(); lpFeito = false; } }, true);
$('listaGastos').addEventListener('contextmenu', e => { if (e.target.closest('[data-act=edit]')) e.preventDefault(); });
document.addEventListener('click', e => {
  const t = e.target.closest('[data-ft]'); if (t) { fTipo = t.dataset.ft; render(); return; }
  const b = e.target.closest('[data-fb]'); if (b) { fBanco = b.dataset.fb; render(); }
});
// seleção em lote
function atualizaSel() { $('selBar').hidden = !selModo; $('selCont').textContent = String(selIds.size); $('selCont').setAttribute('aria-label', `${selIds.size} selecionado(s)`); $('gSelBtn').classList.toggle('on', selModo); $('gSelBtn').textContent = selModo ? 'Pronto' : 'Selecionar'; }
$('gSelBtn').onclick = () => { selModo = !selModo; selIds.clear(); atualizaSel(); render(); };
$('selSair').onclick = () => { selModo = false; selIds.clear(); atualizaSel(); render(); };
$('selCat').onclick = () => { if (!selIds.size) return toast('Selecione lançamentos'); escolherCat('', '', c => { saveMany([...selIds].filter(id => items.has(id)).map(id => [id, {...items.get(id), cat: c}])); toast(`${selIds.size} lançamento(s) movidos para ${c}`); selModo = false; selIds.clear(); atualizaSel(); render(); }); };
$('selDel').onclick = () => {
  if (!selIds.size) return toast('Selecione lançamentos');
  if ($('selDel').dataset.ok !== '1') { $('selDel').dataset.ok = '1'; $('selDel').textContent = `Excluir ${selIds.size}?`; setTimeout(() => { $('selDel').dataset.ok = ''; $('selDel').textContent = 'Excluir'; }, 3000); return; }
  const n = selIds.size; selIds.forEach(id => items.delete(id)); persist(); selModo = false; selIds.clear(); $('selDel').dataset.ok = ''; $('selDel').textContent = 'Excluir'; atualizaSel(); render(); toast(n + ' lançamento(s) excluído(s)');
};

/* ---------- duplicados ---------- */
function duplicados() {
  const ign = new Set(cfg.dupIgnor || []), pares = [], usado = new Set();
  const gs = of('g').filter(([, o]) => !o.prev);
  const dia = d => Date.parse(d + 'T12:00:00') / 864e5;
  const sa = t => normLoja(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const parecido = (a, b) => { const x = sa(a.desc), y = sa(b.desc); return x === y || (x.length >= 5 && y.length >= 5 && (x.includes(y.slice(0, 8)) || y.includes(x.slice(0, 8)))); };
  const nota = o => (o.fid ? 4 : 0) + (o.banco ? 2 : 0) + (o.src === 'extrato' ? 1 : 0);
  const porValor = new Map();
  gs.forEach(e => { const k = e[1].tipo + '|' + e[1].valor.toFixed(2); if (!porValor.has(k)) porValor.set(k, []); porValor.get(k).push(e); });
  for (const l of porValor.values()) {
    if (l.length < 2) continue;
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const [ia, a] = l[i], [ib, b] = l[j];
      if (usado.has(ia) || usado.has(ib) || ign.has([ia, ib].sort().join('|'))) continue;
      if (a.fid && b.fid && a.banco === b.banco && a.fid !== b.fid) continue; // dois lançamentos reais diferentes do mesmo banco
      const dd = Math.abs(dia(a.data) - dia(b.data));
      const mesmo = (a.fid && a.fid === b.fid && a.banco === b.banco) || (dd === 0 && parecido(a, b)) || (dd <= 1 && parecido(a, b) && (a.src || 'manual') !== (b.src || 'manual'));
      if (!mesmo) continue;
      const [fica, sai] = nota(a) >= nota(b) ? [ia, ib] : [ib, ia];
      pares.push([fica, sai]); usado.add(sai);
    }
  }
  return pares;
}
let dupCache = null, dupVer = -1;
function renderDuplicados() {
  if (dupVer !== dadosVer) { dupCache = duplicados(); dupVer = dadosVer; }
  $('dupAviso').innerHTML = dupCache.length ? `<div class="aviso"><span>⚠</span><b>${dupCache.length} possível(is) lançamento(s) duplicado(s)</b><button id="dupVer">Revisar</button></div>` : '';
  const b = $('dupVer'); if (b) b.onclick = abrirDup;
}
function abrirDup() {
  const l = duplicados();
  $('dupLista').innerHTML = l.map(([a, b]) => { const A = items.get(a), B = items.get(b); const lin = (o, c) => `<div class="lin ${c}">${icone(o.cat)}<div class="tx"><b>${esc(o.desc)}</b><small>${esc(o.data.split('-').reverse().join('/'))} · ${esc(o.src === 'extrato' ? 'extrato' : o.src === 'notif' ? 'notificação' : 'manual')}${o.banco ? ' · ' + esc(o.banco) : ''}</small></div><b class="val">${brl(o.valor)}</b></div>`;
    return `<div class="dupar">${lin(A, '')}${lin(B, 'copia')}<div class="mini"><button data-dupok="${esc(a)}|${esc(b)}">Não é duplicado</button><button class="yes" data-dupdel="${esc(b)}">Excluir a cópia</button></div></div>`; }).join('') || '<div class="empty">Nenhum duplicado encontrado ✓</div>';
  $('dupTodos').hidden = !l.length;
  if (!$('fDup').open) $('fDup').showModal();
}
$('dupLista').addEventListener('click', e => {
  const d = e.target.closest('[data-dupdel]'); if (d) { items.delete(d.dataset.dupdel); persist(); render(); abrirDup(); toast('Cópia excluída'); return; }
  const k = e.target.closest('[data-dupok]'); if (k) { cfg.dupIgnor = [...(cfg.dupIgnor || []), k.dataset.dupok.split('|').sort().join('|')]; saveCfg(); dupVer = -1; render(); abrirDup(); }
});
$('dupTodos').onclick = () => { const l = duplicados(); l.forEach(([, b]) => items.delete(b)); persist(); render(); abrirDup(); toast(l.length + ' cópia(s) excluída(s)'); };

/* ---------- conciliação automática ---------- */
const RE_INV = /\b(time deposit|mp2|investment|savings transfer|money market|aplica[cç][aã]o|resgate|rdb|cdb\b|caixinha|porquinho|cofrinho|dinheiro guardado|guardad[oa] na|poupan[cç]a|tesouro direto|nuconta guardad)/i;
const RE_EST = /refund|reversal|reversed|estorno|estornad|reembolso|devolu[cç]|compra cancelada|cancelamento de compra|chargeback|ressarc/i;
const RE_FAT = /credit card payment|card payment|payment received|statement payment|pagamento (de |da )?fatura|fatura (paga|do cart)|pgto\.? ?fat|pag(amento|to)? (de )?cart[aã]o de cr[eé]dito|pagamento recebido/i;
const RE_TRF = /own account|transfer|instapay|pesonet|entre contas|mesma titularidade|transfer[eê]ncia|\bpix\b|\bted\b/i;
let vincCache = null, vincVer = -1;
function conciliar() {
  if (vincCache && vincVer === dadosVer + (cfg.concOff ? .5 : 0)) return vincCache;
  const m = new Map(); vincCache = m; vincVer = dadosVer + (cfg.concOff ? .5 : 0);
  if (cfg.concOff) return m;
  const gs = of('g').filter(([, o]) => !o.semVinc), dia = d => Date.parse(d + 'T12:00:00') / 864e5;
  // aplicações e resgates de investimento não são gasto nem renda
  gs.forEach(([id, o]) => { if (RE_INV.test(o.desc) && o.cat !== 'Salário') m.set(id, {tipo: 'invest'}); });
  // pagamento da fatura só sai da conta se as compras do cartão também foram importadas
  if (of('g').some(([, o]) => o.cartao)) gs.forEach(([id, o]) => { if (!m.has(id) && RE_FAT.test(o.desc)) m.set(id, {tipo: 'fatura'}); });
  const livre = ([id]) => !m.has(id);
  const ents = gs.filter(([, o]) => o.tipo === 'entrada').filter(livre), sais = gs.filter(([, o]) => o.tipo !== 'entrada').filter(livre);
  // transferência entre suas contas: mesmo valor, bancos diferentes, até 3 dias de diferença
  for (const [eid, e] of ents) {
    if (RE_EST.test(e.desc) || e.cat === 'Salário') continue;
    const c = sais.filter(([sid, x]) => !m.has(sid) && Math.abs(x.valor - e.valor) < .005 && x.banco && e.banco && x.banco !== e.banco && Math.abs(dia(x.data) - dia(e.data)) <= 3)
      .sort((a, b) => (RE_TRF.test(b[1].desc) - RE_TRF.test(a[1].desc)) || Math.abs(dia(a[1].data) - dia(e.data)) - Math.abs(dia(b[1].data) - dia(e.data)))[0];
    if (c) { m.set(eid, {tipo: 'transf', par: c[0]}); m.set(c[0], {tipo: 'transf', par: eid}); }
  }
  // transferência para você mesmo (seu nome na descrição), mesmo sem o outro extrato
  const nome = (cfg.nome || cfg.google?.nome || '').trim().toLowerCase();
  if (nome.split(/\s+/).length >= 2) gs.forEach(([id, o]) => { if (!m.has(id) && o.cat !== 'Salário' && RE_TRF.test(o.desc) && o.desc.toLowerCase().includes(nome)) m.set(id, {tipo: 'transf'}); });
  // estorno / reembolso abate a compra original
  for (const [eid, e] of ents) {
    if (m.has(eid) || !RE_EST.test(e.desc)) continue;
    const loja = normLoja(e.desc.replace(RE_EST, ''));
    const janela = sais.filter(([sid, x]) => { const d = dia(e.data) - dia(x.data); return d >= -2 && d <= 120 && (!m.has(sid) || m.get(sid).tipo === 'estornado'); });
    const mesmaLoja = ([, x]) => loja.length >= 3 && (normLoja(x.desc).includes(loja.slice(0, 12)) || loja.includes(normLoja(x.desc).slice(0, 12)));
    const perto = (a, b) => Math.abs(dia(a[1].data) - dia(e.data)) - Math.abs(dia(b[1].data) - dia(e.data));
    const alvo = janela.filter(x => Math.abs(x[1].valor - e.valor) < .005 && mesmaLoja(x)).sort(perto)[0]
      || janela.filter(x => Math.abs(x[1].valor - e.valor) < .005 && !m.has(x[0])).sort(perto)[0]
      || janela.filter(x => mesmaLoja(x) && x[1].valor > e.valor).sort(perto)[0];
    if (!alvo) continue;
    const ant = m.get(alvo[0]) || {tipo: 'estornado', abate: 0, de: []};
    ant.abate += e.valor; ant.de.push(eid); m.set(alvo[0], ant);
    m.set(eid, {tipo: 'estorno', par: alvo[0]});
  }
  // créditos dentro da fatura do cartão (ajustes, pagamentos) não são renda
  gs.forEach(([id, o]) => { if (!m.has(id) && o.tipo === 'entrada' && o.cartaoId) m.set(id, {tipo: 'fatura'}); });
  return m;
}
// valor que conta nas análises depois da conciliação
function efetivo(id, o) {
  const v = conciliar().get(id); if (!v) return o.valor;
  if (v.tipo === 'estornado') return Math.max(0, +(o.valor - v.abate).toFixed(2));
  return 0;
}
const TXT_VINC = {transf: '↔ Transferência entre suas contas', invest: '⇅ Aplicação/resgate de investimento', fatura: '▣ Pagamento de fatura (compras já contadas)', estorno: '↩ Estorno de uma compra', estornado: '↩ Estornado'};

function calcular(ym) {
  const doMesE = of('g').filter(([, o]) => o.data?.slice(0, 7) === ym);
  const vinc = conciliar();
  const guardado = doMesE.filter(([id]) => vinc.get(id)?.tipo === 'invest').reduce((s, [, o]) => s + (o.tipo === 'entrada' ? -o.valor : o.valor), 0);
  const deOutros = doMesE.filter(([, o]) => o.pessoa && o.tipo !== 'entrada').reduce((s, [, o]) => s + o.valor, 0);
  const gs = doMesE.filter(([, o]) => !o.pessoa).map(([id, o]) => ({...o, valor: efetivo(id, o)})).filter(o => o.valor > 0);
  const saidas = gs.filter(o => o.tipo !== 'entrada');
  const gastos = saidas.reduce((s, o) => s + o.valor, 0);
  const sal = +(cfg.salMes?.[ym]) || 0, extra = +(cfg.extras?.[ym]) || 0;
  // com salário informado, entradas da categoria Salário são ignoradas para não contar duas vezes
  const entradas = gs.filter(o => o.tipo === 'entrada' && !(sal > 0 && o.cat === 'Salário'));
  const entradasLanc = entradas.reduce((s, o) => s + o.valor, 0);
  const renda = sal + extra + entradasLanc;
  const porCat = {}; saidas.forEach(o => porCat[o.cat] = (porCat[o.cat] || 0) + o.valor);
  return {ym, gs, saidas, gastos, sal, extra, entradasLanc, renda, sobra: renda - gastos, porCat, guardado, deOutros, conciliados: doMesE.filter(([id]) => vinc.has(id)).length};
}

function sugestoes(a, medias) {
  const out = [], soma = re => a.saidas.filter(o => re.test(o.desc + ' ' + o.cat)).reduce((s, o) => s + o.valor, 0);
  const fora = a.saidas.filter(o => o.cat === 'Alimentação' && RE_FORA.test(o.desc)).reduce((s, o) => s + o.valor, 0);
  if (fora >= 120 || (a.renda && fora > a.renda * .05))
    out.push({t: 'Delivery e comer fora', p: `Você gastou ${brl(fora)} com delivery, restaurantes e lanches. Cozinhar em casa metade dessas vezes já ajuda bastante.`, eco: fora * .5});
  const assin = new Map();
  a.saidas.forEach(o => { if (RE_ASSIN.test(o.desc)) { const k = normLoja(o.desc).slice(0, 20); assin.set(k, (assin.get(k) || 0) + o.valor); } });
  const ant = new Set(of('g').map(([, o]) => o).filter(o => o.tipo !== 'entrada' && o.data?.slice(0, 7) === mesAnterior(a.ym, 1)).map(o => normLoja(o.desc) + '|' + o.valor.toFixed(2)));
  const vezes = {}; a.saidas.forEach(o => { const k = normLoja(o.desc); vezes[k] = (vezes[k] || 0) + 1; });
  a.saidas.forEach(o => { const k = normLoja(o.desc); if (!RE_ASSIN.test(o.desc) && !RE_TAXA.test(o.desc) && o.cat !== 'Alimentação' && vezes[k] <= 2 && o.valor < 300 && ant.has(k + '|' + o.valor.toFixed(2)) && !ESSENCIAIS.has(o.cat)) assin.set(k.slice(0, 20), (assin.get(k.slice(0, 20)) || 0) + o.valor); });
  if (assin.size) {
    const tot = [...assin.values()].reduce((s, v) => s + v, 0);
    out.push({t: 'Assinaturas e cobranças que se repetem', p: `${assin.size} cobrança(s) recorrente(s) somando ${brl(tot)}: ${[...assin.keys()].slice(0, 5).join(', ')}. Cancele as que você pouco usa.`, eco: tot * .4});
  }
  for (const [c, v] of Object.entries(a.porCat)) {
    const m = medias[c]; if (!m || ESSENCIAIS.has(c) && c !== 'Transporte') continue;
    if (v > m * 1.25 && v - m >= 60) out.push({t: `${c} acima do normal`, p: `Este mês foram ${brl(v)}, contra a média de ${brl(m)} nos meses anteriores (${Math.round((v / m - 1) * 100)}% a mais).`, eco: v - m});
  }
  const peq = a.saidas.filter(o => o.valor <= 40 && !ESSENCIAIS.has(o.cat));
  if (peq.length >= 8) { const t = peq.reduce((s, o) => s + o.valor, 0); out.push({t: 'Gastos pequenos que somam muito', p: `${peq.length} compras de até R$ 40 somaram ${brl(t)}. Café, lanches e apps pesam no fim do mês.`, eco: t * .4}); }
  const taxas = soma(RE_TAXA);
  if (taxas > 0) out.push({t: 'Juros, tarifas e multas', p: `${brl(taxas)} foram para juros, tarifas ou multas. Pagar contas em dia, evitar o rotativo e pedir isenção de tarifas zera esse gasto.`, eco: taxas});
  const appT = soma(RE_APP_TRANSP);
  if (appT >= 150) out.push({t: 'Transporte por aplicativo', p: `${brl(appT)} em Uber/99. Trocar parte das corridas por transporte público ou carona reduz esse valor.`, eco: appT * .3});
  if (a.renda > 0) {
    const estilo = a.gastos - Object.entries(a.porCat).filter(([c]) => ESSENCIAIS.has(c)).reduce((s, [, v]) => s + v, 0) - (a.porCat['Alimentação'] || 0) + fora;
    if (estilo > a.renda * .3) out.push({t: 'Estilo de vida acima de 30% da renda', p: `Lazer, compras, comer fora e outros somam ${brl(estilo)} (${Math.round(estilo / a.renda * 100)}% da renda). O recomendado é até 30%.`, eco: estilo - a.renda * .3});
  }
  return out.sort((x, y) => y.eco - x.eco).slice(0, 6);
}

function renderAnalise() {
  const hoje = new Date(), mesAtual = ymd(hoje).slice(0, 7); anMes = anMes || mesAtual;
  const meses = [...new Set([mesAtual, ...of('g').map(([, o]) => o.data.slice(0, 7))])].sort().slice(-24);
  $('anMeses').innerHTML = meses.map(m => `<button data-an="${m}" class="${m === anMes ? 'on' : ''}">${MESES[+m.slice(5) - 1]} ${m.slice(2, 4)}</button>`).join('');
  const fmt = v => v ? v.toLocaleString(LOC, {minimumFractionDigits: 2, maximumFractionDigits: 2}) : '';
  if (document.activeElement !== $('inSal')) $('inSal').value = fmt(+(cfg.salMes?.[anMes]) || 0);
  $('inSalLbl').textContent = 'Salário de ' + MESES[+anMes.slice(5) - 1];
  { const s = +(cfg.salMes?.[anMes]) || 0, x = +(cfg.extras?.[anMes]) || 0; $('anRendaLinha').innerHTML = s || x ? `<span>Renda de ${MESES[+anMes.slice(5) - 1]}: ${brl(s + x)}${x ? ` <small style="color:var(--mut)">(salário ${brl(s)} + extras ${brl(x)})</small>` : ''}</span><b>Editar</b>` : `<span>Informe o salário de ${MESES[+anMes.slice(5) - 1]}</span><b>Informar</b>`; }
  const pm = mesAnterior(anMes, 1); $('anCopiar').hidden = !!(cfg.salMes?.[anMes]) || !(cfg.salMes?.[pm] || cfg.extras?.[pm]);
  if (document.activeElement !== $('inExtra')) $('inExtra').value = fmt(+(cfg.extras?.[anMes]) || 0);
  $('inExtra').previousElementSibling.textContent = 'Extras de ' + MESES[+anMes.slice(5) - 1];
  const a = calcular(anMes);
  $('anNotaRenda').textContent = (a.entradasLanc ? `Somamos também ${brl(a.entradasLanc)} de entradas lançadas no mês. ` : '') + (a.sal ? 'Entradas da categoria Salário não entram na conta, para não contar o salário duas vezes. ' : 'Informe o salário deste mês para a análise ficar completa. ') + 'Os valores valem só para o mês selecionado.';

  // resultado
  if (!a.renda && !a.gastos) $('anResultado').innerHTML = `<div class="empty" style="margin-bottom:14px">Informe seu salário e lance ou importe seus gastos para ver a análise.</div>`;
  else {
    const pos = a.sobra >= 0, pct = a.renda ? a.gastos / a.renda * 100 : 0;
    let proj = '';
    if (anMes === mesAtual) {
      const dia = hoje.getDate(), dias = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate();
      if (dia < dias && a.gastos > 0 && dia >= 3) {
        // projeta só o gasto do dia a dia (contas fixas e valores altos não se repetem no mês)
        const varia = a.saidas.filter(o => !ESSENCIAIS.has(o.cat) && o.valor < 300).reduce((s, o) => s + o.valor, 0);
        const p = a.renda - (a.gastos + varia / dia * (dias - dia));
        proj = `<p>No ritmo atual, você termina o mês com ${p >= 0 ? 'sobra de <b>' + brl(p) : 'falta de <b>' + brl(-p)}</b>.</p>`;
      }
    }
    $('anResultado').innerHTML = `<div class="res ${pos ? 'pos' : 'neg'}">
      <small>${pos ? 'Sobrou' : 'Faltou'} em ${MESES[+anMes.slice(5) - 1]}</small>
      <div class="big">${brl(Math.abs(a.sobra))}</div>
      <span class="status">${pos ? 'Você está no positivo' : 'Você está no negativo'}</span>
      <div class="kv"><div><span>Renda</span><b>${brl(a.renda)}</b></div><div><span>Gastos</span><b>${brl(a.gastos)}</b></div><div><span>Renda gasta</span><b>${a.renda ? Math.round(pct) + '%' : '—'}</b></div></div>
      ${a.renda ? `<div class="meter"><i style="width:${Math.min(100, pct)}%"></i></div>` : ''}
      ${!pos ? `<p>Para fechar no zero, é preciso cortar <b>${brl(-a.sobra)}</b>.</p>` : a.renda && a.sobra < a.renda * .2 ? `<p>Sobrou menos de 20% da renda. Tente guardar ${brl(a.renda * .2)} por mês.</p>` : ''}
      ${proj}${a.deOutros > 0 ? `<p>Compras de outras pessoas no seu cartão (${brl(a.deOutros)}) não entram nos seus gastos.</p>` : ''}${a.guardado > 0 ? `<p>Você guardou <b>${brl(a.guardado)}</b> em investimentos neste mês (não conta como gasto).</p>` : ''}${a.conciliados ? `<p style="opacity:.8;font-size:13px">${a.conciliados} lançamento(s) conciliado(s) automaticamente: transferências entre contas, estornos e afins não entram na conta.</p>` : ''}</div>`;
  }

  // compras parceladas: guarda a parcela mais recente de cada compra
  const pmap = new Map();
  of('g').map(([, o]) => o).filter(o => o.parc && o.tipo !== 'entrada' && !o.prev).forEach(o => { const k = normLoja(o.desc) + '|' + o.parc.total + '|' + o.valor.toFixed(2); const x = pmap.get(k); if (!x || o.parc.n > x.parc.n) pmap.set(k, o); });
  const pl = [...pmap.values()].map(o => ({o, faltam: o.parc.total - o.parc.n, fim: mesesDepois(o.data.slice(0, 7), o.parc.total - o.parc.n)})).filter(x => x.faltam > 0).sort((x, y) => y.faltam * y.o.valor - x.faltam * x.o.valor);
  $('anParcBox').hidden = !pl.length;
  if (pl.length) {
    const tot = pl.reduce((s, x) => s + x.faltam * x.o.valor, 0), mensal = pl.reduce((s, x) => s + x.o.valor, 0);
    $('anParcTot').textContent = brl(tot) + ' a pagar';
    $('anParc').innerHTML = `<li class="item" style="background:color-mix(in srgb,#d97706 10%,var(--surf))"><div class="tx"><b>${brl(mensal)} por mês já comprometidos</b><span>${pl.length} compra(s) parcelada(s) em andamento</span></div></li>` + pl.map(x => `<li class="item">${icone(x.o.cat)}<div class="tx"><b>${esc(x.o.desc)}</b><span>Parcela ${x.o.parc.n} de ${x.o.parc.total} · faltam ${x.faltam} · termina em ${MESES[+x.fim.slice(5) - 1]}/${x.fim.slice(2, 4)}${x.o.banco ? ` <i class="bank ${esc(x.o.banco)}">${esc(x.o.banco)}</i>` : ''}</span></div><div class="val">${brl(x.faltam * x.o.valor)}<br><small style="color:var(--mut);font-weight:500">${brl(x.o.valor)}/mês</small></div></li>`).join('');
  }

  // categorias com comparação aos 3 meses anteriores
  const medias = {}, ants = [1, 2, 3].map(n => calcular(mesAnterior(anMes, n))).filter(x => x.gastos > 0);
  ants.forEach(x => Object.entries(x.porCat).forEach(([c, v]) => medias[c] = (medias[c] || 0) + v / ants.length));
  const cs = Object.entries(a.porCat).sort((x, y) => y[1] - x[1]);
  $('anCats').innerHTML = cs.map(([c, v]) => {
    const m = medias[c], d = m ? (v / m - 1) * 100 : null;
    const dl = d === null ? (ants.length ? '<span class="up">novo</span>' : '') : Math.abs(d) < 5 ? '<span style="color:var(--mut)">estável</span>' : `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(Math.round(d))}%</span>`;
    return `<div class="catrow">${icone(c)}<div><div class="nm"><span>${esc(c)}</span><small>${brl(v)} · ${Math.round(v / a.gastos * 100)}%</small></div><div class="tr" style="--h:${HUE[c] ?? 230}"><i style="width:${v / cs[0][1] * 100}%"></i></div></div><div class="dl">${dl}</div></div>`;
  }).join('') || '<div class="empty">Nenhum gasto neste mês.</div>';

  // estabelecimentos
  const lojas = new Map();
  a.saidas.forEach(o => { const k = normLoja(o.desc) || 'outros'; const x = lojas.get(k) || {n: 0, v: 0, nome: o.desc, cat: o.cat}; x.n++; x.v += o.valor; lojas.set(k, x); });
  $('anLojas').innerHTML = [...lojas.values()].sort((x, y) => y.v - x.v).slice(0, 6).map(x => `<li class="item">${icone(x.cat)}<div class="tx"><b>${esc(x.nome.replace(/^(compra( no)? (d[eé]bito|cr[eé]dito)|pix enviado)\s*[-–:]?\s*/i, ''))}</b><span>${x.n} ${x.n > 1 ? 'vezes' : 'vez'} · ${esc(x.cat)}</span></div><div class="val">${brl(x.v)}</div></li>`).join('') || '<li class="empty">Sem gastos neste mês.</li>';

  // 50/30/20
  if (a.renda > 0) {
    const fora = a.saidas.filter(o => o.cat === 'Alimentação' && RE_FORA.test(o.desc)).reduce((s, o) => s + o.valor, 0);
    const ess = Object.entries(a.porCat).filter(([c]) => ESSENCIAIS.has(c)).reduce((s, [, v]) => s + v, 0) + (a.porCat['Alimentação'] || 0) - fora;
    const est = a.gastos - ess, sob = Math.max(0, a.sobra);
    const linha = (nome, v, meta, cor, desc, inverso) => { const p = v / a.renda * 100, ok = inverso ? p >= meta : p <= meta; return `<div class="r"><b>${nome}</b><span class="${ok ? 'down' : 'up'}" style="font-weight:700">${Math.round(p)}% <small style="color:var(--mut);font-weight:500">(ideal ${inverso ? 'mín.' : 'até'} ${meta}%)</small></span><div class="tr"><i style="width:${Math.min(100, p)}%;background:${cor}"></i><u style="left:${meta}%"></u></div><em>${desc} · ${brl(v)}</em></div>`; };
    $('anRegra').innerHTML = `<div class="regra">${linha('Essenciais', ess, 50, '#4b3fd1', 'Moradia, contas, mercado, saúde, transporte, educação')}${linha('Estilo de vida', est, 30, '#7c3aed', 'Lazer, compras, comer fora, transferências e outros')}${linha('Sobra / poupança', sob, 20, '#059669', 'O que fica para guardar ou investir', true)}</div><p class="note">Referência da regra 50/30/20, usada como ponto de partida para organizar o orçamento.</p>`;
  } else $('anRegra').innerHTML = '<p class="note" style="margin:0">Informe seu salário acima para ver como sua renda está dividida.</p>';

  // sugestões
  const sg = sugestoes(a, medias);
  if (!sg.length && a.gastos > 0 && !(a.sobra < 0)) $('anSug').innerHTML = `<li class="empty">Nenhum exagero encontrado neste mês. ${a.renda ? 'Que tal separar ' + brl(Math.max(a.sobra, 0) * .5) + ' da sobra para uma reserva?' : ''}</li>`;
  else if (!sg.length && a.sobra < 0) $('anSug').innerHTML = cs.slice(0, 3).filter(([c]) => !ESSENCIAIS.has(c)).map(([c, v]) => `<li class="item">${icone(c)}<div class="tx"><b>Reduzir ${esc(c)}</b><p>Um corte de 20% aqui economiza ${brl(v * .2)}.</p></div><span class="eco">−${brl(v * .2)}</span></li>`).join('') || '<li class="empty">Seus gastos são quase todos essenciais. Vale rever contratos (internet, celular, aluguel) e buscar renda extra.</li>';
  else $('anSug').innerHTML = (a.sobra < 0 ? `<li class="item" style="background:color-mix(in srgb,var(--red) 10%,var(--surf))"><div class="tx"><b>Meta: cortar ${brl(-a.sobra)}</b><p>As sugestões abaixo somam até ${brl(sg.reduce((s, x) => s + x.eco, 0))} por mês (alguns valores podem se sobrepor).</p></div></li>` : '') +
    sg.map(x => `<li class="item"><div class="tx"><b>${esc(x.t)}</b><p>${esc(x.p)}</p></div><span class="eco">−${brl(x.eco)}</span></li>`).join('');
  $('anSug').classList.add('sug');
  renderEvolucao(); renderLimites();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-an]'); if (b) { anMes = b.dataset.an; renderAnalise(); requestAnimationFrame(centrarMeses); } });
$('inSal').addEventListener('change', () => { const v = numBR($('inSal').value); cfg.salMes = {...(cfg.salMes || {})}; if (v > 0) cfg.salMes[anMes] = v; else delete cfg.salMes[anMes]; saveCfg(); render(); renderAnalise(); toast('Salário de ' + MESES[+anMes.slice(5) - 1] + ' salvo'); });
$('anCopiar').onclick = () => { const pm = mesAnterior(anMes, 1); cfg.salMes = {...cfg.salMes}; if (cfg.salMes[pm]) cfg.salMes[anMes] = cfg.salMes[pm]; saveCfg(); render(); renderAnalise(); toast('Salário do mês anterior repetido'); };
$('inExtra').addEventListener('change', () => { const v = numBR($('inExtra').value); cfg.extras = {...(cfg.extras || {})}; if (v > 0) cfg.extras[anMes] = v; else delete cfg.extras[anMes]; saveCfg(); render(); renderAnalise(); toast('Extra salvo'); });

/* ---------- investir a sobra (conteúdo educativo) ---------- */
const fmt2 = v => v ? v.toLocaleString(LOC, {minimumFractionDigits: 2, maximumFractionDigits: 2}) : '';
const essenciaisDe = a => { const fora = a.saidas.filter(o => o.cat === 'Alimentação' && RE_FORA.test(o.desc)).reduce((s, o) => s + o.valor, 0); return Object.entries(a.porCat).filter(([c]) => ESSENCIAIS.has(c)).reduce((s, [, v]) => s + v, 0) + (a.porCat['Alimentação'] || 0) - fora; };
function baseInvest() {
  const mesAtual = ymd(new Date()).slice(0, 7);
  const meses = [0, 1, 2, 3].map(n => calcular(mesAnterior(mesAtual, n))).filter(a => a.gastos > 0 || a.renda > 0);
  const comRenda = meses.filter(a => a.renda > 0 && a.gastos > 0);
  const sobraMedia = comRenda.length ? comRenda.reduce((s, a) => s + a.sobra, 0) / comRenda.length : 0;
  const comGasto = meses.filter(a => a.gastos > 0);
  const essMedio = comGasto.length ? comGasto.reduce((s, a) => s + essenciaisDe(a), 0) / comGasto.length : 0;
  const gastoMedio = comGasto.length ? comGasto.reduce((s, a) => s + a.gastos, 0) / comGasto.length : 0;
  const RE_DIV = /juros|rotativo|cheque especial|mora\b|multa|encargo|\biof\b/i;
  const juros = meses.reduce((s, a) => s + a.saidas.filter(o => RE_DIV.test(o.desc)).reduce((x, o) => x + o.valor, 0), 0);
  const tarifas = meses.reduce((s, a) => s + a.saidas.filter(o => RE_TAXA.test(o.desc) && !RE_DIV.test(o.desc)).reduce((x, o) => x + o.valor, 0), 0);
  return {meses: comRenda.length, sobraMedia, essMedio, gastoMedio, juros, tarifas};
}
function simular(P, A, taxa, anos) {
  const r = Math.pow(1 + taxa / 100, 1 / 12) - 1, n = Math.round(anos * 12);
  const fv = P * Math.pow(1 + r, n) + (r ? A * (Math.pow(1 + r, n) - 1) / r : A * n);
  const inv = P + A * n, rend = fv - inv;
  const ir = LANG !== 'pt' ? (cfg.imposto ?? 20) / 100 : anos <= .5 ? .225 : anos <= 1 ? .2 : anos <= 2 ? .175 : .15;
  return {fv, inv, rend, liq: fv - rend * ir, ir};
}
function renderInvest() {
  renderMetas();
  const b = baseInvest();
  const taxa = cfg.taxa ?? (LANG === 'pt' ? 13.65 : 6), infl = cfg.infl ?? (LANG === 'pt' ? 5.2 : 4), anos = cfg.anos ?? 5;
  if (LANG !== 'pt' && document.activeElement !== $('invImposto')) $('invImposto').value = String(cfg.imposto ?? 20);
  const aporte = cfg.aporte ?? Math.max(0, Math.floor(b.sobraMedia * .5 / 10) * 10);
  const reserva = +cfg.reserva || 0;
  const ativo = document.activeElement;
  if (ativo !== $('invAporte')) $('invAporte').value = fmt2(aporte);
  if (ativo !== $('invReserva')) $('invReserva').value = fmt2(reserva);
  if (ativo !== $('invTaxa')) $('invTaxa').value = String(taxa).replace('.', ',');
  if (ativo !== $('invInfl')) $('invInfl').value = String(infl).replace('.', ',');
  $('invAnos').value = anos; $('invAnosTxt').textContent = anos + (anos > 1 ? ' anos' : ' ano');

  // topo
  let topo;
  if (!b.meses) topo = `<div class="empty" style="margin-bottom:14px">Informe seu salário na aba Análise e lance seus gastos. Assim calculamos quanto sobra por mês para investir.</div>`;
  else if (b.sobraMedia <= 0) topo = `<div class="res neg"><small>Sobra média por mês</small><div class="big">−${brl(-b.sobraMedia)}</div><span class="status">Primeiro, equilibrar as contas</span><p>Hoje os gastos estão maiores que a renda. Antes de investir, veja na aba Análise onde dá para cortar. Investir com dívida no cartão ou no cheque especial costuma sair caro.</p></div>`;
  else topo = `<div class="res pos"><small>Sobra média por mês</small><div class="big">${brl(b.sobraMedia)}</div><span class="status">Você pode começar a investir</span><p>Investindo ${brl(aporte)} por mês, em ${anos} ${anos > 1 ? 'anos' : 'ano'} você teria cerca de <b>${brl(simular(reserva, aporte, taxa, anos).liq)}</b> (estimativa, já descontado o IR).</p></div>`;
  $('invTopo').innerHTML = topo;
  $('invNotaAporte').textContent = b.sobraMedia > 0 ? `Sugestão inicial: metade da sua sobra média (${brl(b.sobraMedia)}). Ajuste como preferir.` : 'Defina um valor que caiba no seu orçamento, mesmo que pequeno.';

  // passos
  const meta = 6 * (b.essMedio || b.gastoMedio);
  const pct = meta ? Math.min(100, reserva / meta * 100) : 0;
  const faltam = Math.max(0, meta - reserva), mesesRes = aporte > 0 ? Math.ceil(faltam / aporte) : null;
  const passos = [
    {done: b.juros === 0, t: 'Saia das dívidas caras', p: b.juros > 0 ? `Encontramos ${brl(b.juros)} em juros, multas ou encargos nos últimos meses. Rotativo do cartão e cheque especial cobram muito mais do que qualquer investimento rende, então quitar essas dívidas vem antes de investir.` : 'Não encontramos juros ou multas nos seus lançamentos recentes. Continue pagando o cartão inteiro e evitando o cheque especial.' + (b.tarifas > 0 ? ` Dica extra: você pagou ${brl(b.tarifas)} em tarifas bancárias; muitos bancos digitais não cobram.` : '')},
    {done: meta > 0 && reserva >= meta, t: 'Monte sua reserva de emergência', p: meta ? `Meta: ${brl(meta)}, cerca de 6 meses dos seus gastos essenciais. Ela cobre imprevistos como perda de emprego ou conserto do carro. Guarde onde dá para resgatar no mesmo dia e com baixo risco: Tesouro Selic, CDB com liquidez diária que pague ao menos 100% do CDI ou conta remunerada.` : 'Lance seus gastos para calcularmos a meta (6 meses dos gastos essenciais).', bar: meta ? `<div class="tr"><i style="width:${pct}%"></i></div><small>${brl(reserva)} de ${brl(meta)} · ${Math.round(pct)}%${faltam > 0 && mesesRes ? ` · faltam cerca de ${mesesRes} ${mesesRes > 1 ? 'meses' : 'mês'} com ${brl(aporte)} por mês` : ''}</small>` : ''},
    {done: false, t: 'Objetivos de 1 a 5 anos', p: 'Para planos com data (viagem, carro, entrada de imóvel), use títulos com vencimento perto da data do objetivo: CDB, LCI/LCA, Tesouro Prefixado ou Tesouro IPCA+ curto. Prazos mais longos costumam pagar um pouco mais.'},
    {done: false, t: 'Longo prazo e aposentadoria', p: 'Para mais de 5 anos, o Tesouro IPCA+ protege seu dinheiro da inflação. Quem aceita oscilações pode, depois de estudar, colocar uma parte em fundos imobiliários, ações ou ETFs, sempre diversificando.'}
  ];
  const passosEN = [
    {done: b.juros === 0, t: 'Pay off expensive debt first', p: b.juros > 0 ? `We found ${brl(b.juros)} in interest, penalties or late fees in recent months. Credit card and overdraft interest costs far more than any investment pays, so clearing that debt comes before investing.` : 'We found no interest or late fees in your recent entries. Keep paying your card in full and avoid overdrafts.' + (b.tarifas > 0 ? ` Extra tip: you paid ${brl(b.tarifas)} in bank fees; many digital banks charge none.` : '')},
    {done: meta > 0 && reserva >= meta, t: 'Build your emergency fund', p: meta ? `Target: ${brl(meta)}, about 6 months of your essential expenses. It covers surprises such as losing your job or a car repair. Keep it somewhere safe that you can withdraw the same day, such as a high-yield savings account or a money market fund, at an insured, regulated bank.` : 'Add your expenses so we can calculate the target (6 months of essential expenses).', bar: meta ? `<div class="tr"><i style="width:${pct}%"></i></div><small>${brl(reserva)} of ${brl(meta)} · ${Math.round(pct)}%${faltam > 0 && mesesRes ? ` · about ${mesesRes} month(s) left at ${brl(aporte)} per month` : ''}</small>` : ''},
    {done: false, t: 'Goals in 1 to 5 years', p: 'For plans with a date (a trip, a car, a down payment), use low-risk options that mature close to that date: time deposits, certificates of deposit or short-term government bonds. Longer terms usually pay a little more.'},
    {done: false, t: 'Long term and retirement', p: 'For 5+ years, consider retirement and long-term programs available where you live, and, after studying the topic, low-cost index funds or ETFs. Prices go up and down along the way, so only use money you will not need for years, and diversify.'}
  ];
  $('invPassos').innerHTML = (LANG === 'pt' ? passos : passosEN).map(x => `<li class="${x.done ? 'done' : ''}"><b>${esc(x.t)}</b><p>${esc(x.p)}</p>${x.bar || ''}</li>`).join('');

  // simulador
  const sm = simular(reserva, aporte, taxa, anos), real = sm.liq / Math.pow(1 + infl / 100, anos);
  const marcos = [...new Set([1, 2, 5, 10, 20, 30].filter(y => y < anos).concat(anos))].slice(-5);
  const max = simular(reserva, aporte, taxa, marcos[marcos.length - 1]).liq || 1;
  $('invSim').innerHTML = `<div class="simg"><div class="hl"><span>Valor estimado em ${anos} ${anos > 1 ? 'anos' : 'ano'} (após IR)</span><b>${brl(sm.liq)}</b></div>
    <div><span>Total investido</span><b>${brl(sm.inv)}</b></div><div><span>Rendimento líquido</span><b class="pos">${brl(sm.liq - sm.inv)}</b></div>
    <div><span>IR estimado (${Math.round(sm.ir * 1000) / 10}%)</span><b>${brl(sm.rend * sm.ir)}</b></div><div><span>Em dinheiro de hoje</span><b>${brl(real)}</b></div></div>
    <div class="marcos">${marcos.map(y => { const x = simular(reserva, aporte, taxa, y); return `<div class="m"><span>${y} ${y > 1 ? 'anos' : 'ano'}</span><i style="width:${x.liq / max * 100}%;--a:${x.liq ? x.inv / x.liq * 100 : 100}%"></i><b class="val">${brl(x.liq)}</b></div>`; }).join('')}</div>
    <p class="note">Na barra, a parte escura é o que você investiu e a clara é o rendimento.</p>`;

  // tipos
  const tipos = [
    ['Tesouro Selic', 'Título do governo que acompanha a taxa básica de juros. Quase não oscila e pode ser resgatado a qualquer dia útil, por isso é muito usado para a reserva de emergência.', ['Risco muito baixo', 'Resgate em 1 dia útil', 'IR 22,5% a 15%', 'Garantia do Tesouro Nacional'], 170],
    ['CDB e RDB', 'Você empresta para um banco. Prefira os que pagam pelo menos 100% do CDI. Os de liquidez diária servem para a reserva; os com vencimento costumam pagar mais.', ['Risco baixo', 'Diária ou no vencimento', 'IR 22,5% a 15%', 'FGC até R$ 250 mil'], 200],
    ['LCI e LCA', 'Parecidas com o CDB, mas sem IR para pessoa física em aplicações feitas até 31/12/2026. Emissões a partir de 2027 terão IR de 5%. Têm prazo mínimo antes do resgate.', ['Risco baixo', 'Carência de meses', 'Isenta até 2026; 5% depois', 'FGC até R$ 250 mil'], 150],
    ['Tesouro IPCA+', 'Paga a inflação mais uma taxa fixa, protegendo seu poder de compra. Bom para objetivos longos. Se vender antes do vencimento, o valor pode subir ou cair.', ['Oscila no caminho', 'Ideal até o vencimento', 'IR 22,5% a 15%', 'Garantia do Tesouro Nacional'], 25],
    ['Tesouro Prefixado', 'Você sabe hoje quanto vai receber no vencimento. Combina com objetivos com data marcada. Também oscila se vendido antes.', ['Oscila no caminho', 'Ideal até o vencimento', 'IR 22,5% a 15%', 'Garantia do Tesouro Nacional'], 45],
    ['Fundos imobiliários, ações e ETFs', 'Renda variável: pode render mais no longo prazo, mas o valor sobe e desce, às vezes muito. Só com dinheiro que não vai precisar por anos e depois de estudar o assunto.', ['Risco alto', 'Venda em dias úteis', 'IR conforme o tipo', 'Sem garantia do FGC'], 280],
    ['Poupança', 'Fácil e isenta de IR, mas quando a Selic está alta rende bem menos que Tesouro Selic ou CDB de 100% do CDI, mesmo descontando o imposto.', ['Risco baixo', 'Resgate imediato', 'Isenta de IR', 'FGC até R$ 250 mil'], 230]
  ];
  const tiposEN = [
    ['High-yield savings / money market', 'Easy to withdraw and very low risk. A good home for your emergency fund. Compare the interest rate and make sure the bank is regulated and deposit-insured.', ['Very low risk', 'Withdraw anytime', 'Interest may be taxed', 'Deposit insurance'], 170],
    ['Time deposits and CDs', 'You leave the money for a fixed term and get a fixed rate. Usually pays more than savings, but there may be a penalty for withdrawing early.', ['Low risk', 'Locked until maturity', 'Interest may be taxed', 'Deposit insurance'], 200],
    ['Government bonds', 'You lend to the government for a set period, for example retail treasury bonds in the Philippines or Treasury bills and bonds in the US. Good for dated goals.', ['Low risk', 'Best held to maturity', 'Check local tax rules', 'Backed by the government'], 25],
    ['Retirement and long-term programs', 'Government or employer programs for retirement or long-term savings, which may have tax advantages or matching contributions. Rules depend on your country and employer.', ['Long term', 'Limited withdrawals', 'Possible tax benefits', 'Check the program rules'], 45],
    ['Index funds and ETFs', 'A basket of many stocks or bonds in one investment, usually with low fees. Can grow more over the long term, but the value goes up and down.', ['Medium to high risk', 'Sell on trading days', 'Gains may be taxed', 'No deposit insurance'], 280],
    ['Individual stocks', 'Owning a piece of a company. Can pay off, but one company can fall a lot. Only after studying, and only with money for the long term.', ['High risk', 'Sell on trading days', 'Gains may be taxed', 'No deposit insurance'], 320],
    ['Regular savings account', 'Simple and safe, but usually pays little interest, often less than inflation. Fine for day-to-day money, not ideal for long-term savings.', ['Very low risk', 'Withdraw anytime', 'Interest may be taxed', 'Deposit insurance'], 230]
  ];
  $('invTipos').innerHTML = (LANG === 'pt' ? tipos : tiposEN).map(([n, p, c, h]) => `<li class="item tipo"><span class="ic" style="--h:${h}" aria-hidden="true">${esc(n[0])}</span><div class="tx"><b>${esc(n)}</b><p>${esc(p)}</p><div class="chips">${c.map(x => `<span>${esc(x)}</span>`).join('')}</div></div></li>`).join('');

  $('invCuidados').innerHTML = (LANG === 'pt' ? [
    '<b>FGC:</b> cobre até R$ 250 mil por CPF em cada banco ou conglomerado (somando aplicação e rendimento), com teto de R$ 1 milhão a cada 4 anos. Divida entre bancos se passar disso.',
    '<b>Rentabilidade alta demais</b> (por exemplo, CDB muito acima do CDI) costuma indicar banco mais arriscado. O FGC é um seguro, não um motivo para escolher.',
    '<b>Desconfie de ganho garantido</b> em criptomoedas, "robôs", pirâmides ou grupos de WhatsApp. Ninguém garante lucro alto sem risco.',
    '<b>Use corretoras e bancos autorizados</b> pelo Banco Central e pela CVM. Prefira as que não cobram taxa de custódia no Tesouro Direto e em renda fixa.',
    '<b>Constância vale mais que valor:</b> investir todo mês, logo que o salário cai, funciona melhor do que esperar sobrar no fim do mês.',
    '<b>Imposto:</b> o IR da renda fixa é descontado automaticamente no resgate. Mesmo assim, investimentos devem ser informados na declaração anual.'
  ] : [
    '<b>Deposit insurance</b> (PDIC in the Philippines, FDIC in the US) protects bank deposits only up to a legal limit per depositor per bank. Split larger amounts across banks.',
    '<b>Rates far above the market</b> usually mean higher risk. Insurance is protection, not a reason to choose.',
    '<b>Be wary of guaranteed returns</b> in crypto, trading bots, pyramid schemes or chat groups. Nobody can guarantee high returns without risk.',
    '<b>Use regulated institutions</b> (in the Philippines, check the BSP and SEC; in the US, the SEC and FINRA) and compare fees before investing.',
    '<b>Consistency beats amount:</b> investing every month, right after payday, works better than waiting to see what is left at the end of the month.',
    '<b>Taxes:</b> interest and gains may be taxed depending on your country and the product. Adjust the tax field in the simulator to your situation.'
  ]).map(x => `<li>${x}</li>`).join('');
}
const numCampo = (id, chave, min) => $(id).addEventListener('change', () => { const v = numBR($(id).value); cfg[chave] = isNaN(v) || v < (min ?? 0) ? undefined : v; saveCfg(); renderInvest(); });
numCampo('invAporte', 'aporte'); numCampo('invImposto', 'imposto'); numCampo('invReserva', 'reserva'); numCampo('invTaxa', 'taxa'); numCampo('invInfl', 'infl');
$('invAnos').addEventListener('input', () => { cfg.anos = +$('invAnos').value; saveCfg(); renderInvest(); });

/* ---------- categorias ---------- */
let catCb = null, catDesc = '', catAtual = '';
function escolherCat(atual, desc, cb) {
  catCb = cb; catDesc = desc || ''; catAtual = atual;
  $('catGrid').innerHTML = allCats().map(c => `<button type="button" data-escolher="${esc(c)}" class="${c === atual ? 'on' : ''}">${icone(c)}<span>${esc(c)}</span></button>`).join('');
  $('catLembrarRow').hidden = !normLoja(catDesc); $('catLembrarNome').textContent = catDesc.slice(0, 30);
  $('fCat').showModal();
}
$('catGrid').addEventListener('click', e => {
  const b = e.target.closest('[data-escolher]'); if (!b) return;
  const c = b.dataset.escolher;
  if ($('catLembrar').checked && normLoja(catDesc)) { cfg.regras[normLoja(catDesc)] = c; saveCfg(); }
  $('fCat').close(); catCb?.(c);
});
let ncEdit = null, ncVoltar = false;
const CORES = [10, 25, 45, 90, 150, 170, 200, 220, 260, 280, 320, 350];
function abrirNovaCat(nome) {
  ncEdit = nome || null; const c = cfg.cats.find(x => x.nome === nome);
  $('formCat').reset(); $('ncTitulo').textContent = c ? 'Editar categoria' : 'Nova categoria';
  $('ncNome').value = c?.nome || ''; $('ncEss').checked = !!c?.ess; $('ncPal').value = (cfg.palavras?.[nome] || []).join(', ');
  const h = c?.h ?? CORES[cfg.cats.length % CORES.length];
  $('ncCores').innerHTML = CORES.map(x => `<label style="--h:${x}"><input type="radio" name="cor" value="${x}" ${x === h ? 'checked' : ''} aria-label="Cor ${x}"></label>`).join('');
  $('fNovaCat').showModal();
}
$('catNovaBtn').onclick = () => { ncVoltar = true; $('fCat').close(); abrirNovaCat(); };
$('formCat').onsubmit = e => {
  e.preventDefault();
  const nome = $('ncNome').value.trim().replace(/\s+/g, ' '); if (!nome) return;
  const existe = allCats().some(c => c.toLowerCase() === nome.toLowerCase() && c !== ncEdit);
  if (existe) { toast('Já existe uma categoria com esse nome'); return; }
  const nova = {nome, h: +(document.querySelector('#ncCores input:checked')?.value || 230), ess: $('ncEss').checked};
  if (ncEdit) {
    cfg.cats = cfg.cats.map(c => c.nome === ncEdit ? nova : c);
    if (ncEdit !== nome) { saveMany(of('g').filter(([, o]) => o.cat === ncEdit).map(([id, o]) => [id, {...o, cat: nome}])); for (const k in cfg.regras) if (cfg.regras[k] === ncEdit) cfg.regras[k] = nome; }
  } else cfg.cats = [...cfg.cats, nova];
  cfg.palavras = cfg.palavras || {}; if (ncEdit && ncEdit !== nome) delete cfg.palavras[ncEdit];
  const pl = lerPalavras($('ncPal').value); if (pl.length) cfg.palavras[nome] = pl; else delete cfg.palavras[nome];
  saveCfg(); $('fNovaCat').close(); toast('Categoria salva'); if (pl.length) aplicarPalavrasAntigos(nome); render(); listarCats();
  if (ncVoltar && !ncEdit) { ncVoltar = false; $('fCat').close(); catCb?.(nome); }
};
function listarCats() {
  const cont = {}; of('g').forEach(([, o]) => cont[o.cat] = (cont[o.cat] || 0) + 1);
  $('catsLista').innerHTML = allCats().map(c => { const custom = !CATS.includes(c), pl = cfg.palavras?.[c] || []; return `<li class="item">${icone(c)}<div class="tx"><b>${esc(c)}</b><span>${cont[c] || 0} lançamento(s)${isEss(c) ? ' · essencial' : ''}${custom ? '' : ' · padrão'}</span>${pl.length ? `<em class="palTag">Automático: ${esc(pl.join(', '))}</em>` : ''}</div><div class="mini">${custom ? `<button data-cedit="${esc(c)}">Editar</button><button data-cdel="${esc(c)}" aria-label="Excluir ${esc(c)}">×</button>` : `<button data-cpal="${esc(c)}">Automático</button>`}</div></li>`; }).join('');
}
$('btnCats').onclick = () => { listarCats(); $('fCats').showModal(); };
$('catsNova').onclick = () => { ncVoltar = false; abrirNovaCat(); };
$('catsLista').addEventListener('click', e => {
  const ed = e.target.closest('[data-cedit]'); if (ed) { ncVoltar = false; abrirNovaCat(ed.dataset.cedit); return; }
  const cp = e.target.closest('[data-cpal]'); if (cp) { abrirPalavras(cp.dataset.cpal); return; }
  const dl = e.target.closest('[data-cdel]'); if (!dl) return;
  const c = dl.dataset.cdel;
  if (dl.dataset.ok !== '1') { dl.dataset.ok = '1'; dl.textContent = 'Excluir?'; setTimeout(() => { dl.dataset.ok = ''; dl.textContent = '×'; }, 3000); return; }
  if (cfg.palavras) delete cfg.palavras[c];
  cfg.cats = cfg.cats.filter(x => x.nome !== c); for (const k in cfg.regras) if (cfg.regras[k] === c) delete cfg.regras[k];
  saveCfg(); saveMany(of('g').filter(([, o]) => o.cat === c).map(([id, o]) => [id, {...o, cat: 'Outros'}]));
  toast(`“${c}” excluída. Lançamentos foram para Outros.`); listarCats();
});

/* ---------- palavras automáticas por categoria ---------- */
const lerPalavras = t => [...new Set(t.split(/[,;\n]+/).map(x => x.trim()).filter(x => normPal(x).length >= 2))].slice(0, 30);
let palCat = null;
function abrirPalavras(c) { palCat = c; $('palCat').textContent = c; $('palTxt').value = (cfg.palavras?.[c] || []).join(', '); $('fPal').showModal(); }
$('palOk').onclick = () => {
  const pl = lerPalavras($('palTxt').value); cfg.palavras = cfg.palavras || {};
  if (pl.length) cfg.palavras[palCat] = pl; else delete cfg.palavras[palCat];
  saveCfg(); $('fPal').close(); toast(pl.length ? 'Regra salva' : 'Regra removida'); listarCats(); if (pl.length) aplicarPalavrasAntigos(palCat);
};
function aplicarPalavrasAntigos(c) {
  const ps = (cfg.palavras?.[c] || []).map(normPal).filter(p => p.length >= 2);
  const alvo = of('g').filter(([, o]) => o.cat !== c && o.tipo !== 'entrada' && ps.some(p => normPal(o.desc).includes(p)));
  if (!alvo.length) return;
  $('palAntTxt').textContent = `${alvo.length} lançamento(s) já feitos combinam com essa regra. Mover para “${c}”?`;
  $('palAntOk').onclick = () => { saveMany(alvo.map(([id, o]) => [id, {...o, cat: c}])); $('fPalAnt').close(); toast(`${alvo.length} lançamento(s) movidos para ${c}`); render(); listarCats(); };
  $('fPalAnt').showModal();
}

/* ---------- estoque de remédios ---------- */
function restante(o) { if (o.estoque == null) return Infinity; const porDia = (o.horarios || []).length * ((o.dias?.length ?? 7) / 7) * (o.porDose || 1); return porDia ? o.estoque / porDia : Infinity; }
async function checarEstoque(id) {
  const o = items.get(id); if (!o || o.estoque == null) return;
  const r = restante(o), hoje = ymd(new Date()); cfg.estAlert = cfg.estAlert || {};
  if (r <= 5 && cfg.estAlert[id] !== hoje && !(o.fim && o.fim <= hoje)) {
    cfg.estAlert[id] = hoje; saveCfg();
    const msg = o.estoque <= 0 ? `${o.nome} acabou. Reponha o estoque.` : `${o.nome}: restam ${String(o.estoque).replace('.', ',')} unidade(s), dá para uns ${Math.floor(r)} dia(s).`;
    toast(msg);
    try { await LN?.schedule({notifications: [{id: hashId('est|' + id + hoje), title: 'Remédio acabando', body: msg, channelId: 'remedios', smallIcon: 'ic_stat_pill', schedule: {at: new Date(Date.now() + 1500)}, extra: {tipo: 'estoque'}}]}); } catch (e) {}
  }
}
let reporId = null;
document.addEventListener('click', e => {
  const rp = e.target.closest('[data-repor]'); if (rp) { e.stopPropagation(); reporId = rp.dataset.repor; $('rpTitulo').textContent = 'Repor ' + items.get(reporId).nome; $('rpQtd').value = ''; $('fRepor').showModal(); return; }
  const ed = e.target.closest('[data-remedit]'); if (ed) abrirRem(ed.dataset.remedit);
}, true);
$('rpOk').onclick = () => { const q = Math.round(numBR($('rpQtd').value)); if (!(q > 0)) { $('rpQtd').focus(); return; } const o = items.get(reporId); save(reporId, {...o, estoque: +((o.estoque || 0) + q).toFixed(2)}); cfg.estAlert = {...(cfg.estAlert || {}), [reporId]: ''}; saveCfg(); $('fRepor').close(); toast(`Estoque de ${o.nome}: ${String(items.get(reporId).estoque).replace('.', ',')} un.`); };

/* ---------- controle de doses ---------- */
let diaSel = 0; // 0 = hoje, -1 = ontem…
const diaStr = off => { const d = new Date(); d.setDate(d.getDate() + off); return ymd(d); };
function registrarDose(id, dia, h, st) {
  const o = items.get(id); if (!o) return;
  const k = dia + '|' + h, t = {...(o.tomados || {})}, p = {...(o.pulados || {})};
  const eraOk = !!t[k]; delete t[k]; delete p[k];
  if (st === 'ok') t[k] = Date.now(); if (st === 'pul') p[k] = Date.now();
  let estoque = o.estoque;
  if (estoque != null) { const pd = o.porDose || 1; if (st === 'ok' && !eraOk) estoque = Math.max(0, +(estoque - pd).toFixed(2)); if (st !== 'ok' && eraOk) estoque = +(estoque + pd).toFixed(2); }
  items.set(id, {...o, tomados: t, pulados: p, estoque}); persist(); render(); checarEstoque(id);
  if (st) toast(st === 'ok' ? 'Dose marcada como tomada ✓' : 'Dose marcada como não tomada');
}
const criadoEm = o => o.ts ? ymd(new Date(o.ts)) : '2000-01-01';
function dosesDoDia(ms, dia) {
  const out = [];
  const wd = new Date(dia + 'T12:00:00').getDay();
  for (const [id, o] of ms) if ((o.inicio || criadoEm(o)) <= dia && (!o.fim || dia <= o.fim) && (!o.dias || o.dias.includes(wd))) for (const h of o.horarios || []) {
    const k = dia + '|' + h; out.push({id, o, h, dia, st: o.tomados?.[k] ? 'ok' : o.pulados?.[k] ? 'pul' : null, ts: o.tomados?.[k]});
  }
  return out.sort((a, b) => a.h.localeCompare(b.h));
}
function itemDose(x, agora, hoje) {
  const atrasada = !x.st && (x.dia < hoje || (x.dia === hoje && x.h < agora));
  const stTxt = x.st === 'ok' ? `<span class="st ok">✓ Tomado${x.ts ? ' às ' + hm(new Date(x.ts)) : ''}</span>` : x.st === 'pul' ? '<span class="st pul">✕ Não tomado</span>' : atrasada ? '<span class="st atr">Atrasado</span>' : '<span class="st pen">Pendente</span>';
  const a = `data-id="${esc(x.id)}" data-d="${x.dia}" data-h="${esc(x.h)}"`;
  const sub = x.st === 'ok' ? `Tomado${x.ts ? ' às ' + hm(new Date(x.ts)) : ''}` : x.st === 'pul' ? 'Não tomado' : (atrasada ? 'Atrasado · ' : '') + (x.o.dose || '');
  const bt = x.st === 'ok' ? `<button class="chk on" data-act="desf" ${a} aria-label="Desmarcar ${esc(x.o.nome)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>`
    : x.st === 'pul' ? `<button class="chk pul" data-act="desf" ${a} aria-label="Desfazer ${esc(x.o.nome)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></button>`
    : `<button class="pular" data-act="nao" ${a}>Pular</button><button class="chk" data-act="sim" ${a} aria-label="Marcar ${esc(x.o.nome)} como tomado"></button>`;
  return `<li class="item dz ${x.st || ''}${atrasada ? ' atr' : ''}"><span class="hr">${esc(x.h)}</span><div class="tx"><b>${esc(x.o.nome)}</b><span class="${atrasada ? 'st atr' : ''}">${esc(sub)}</span></div>${bt}</li>`;
}
function renderDoses(ms) {
  const now = new Date(), hoje = ymd(now), agora = hm(now), dia = diaStr(diaSel);
  const lst = dosesDoDia(ms, dia);
  const dt = new Date(dia + 'T12:00:00');
  $('dTitulo').textContent = diaSel === 0 ? 'Hoje' : diaSel === -1 ? 'Ontem' : dt.toLocaleDateString(LOC, {weekday: 'long'}).replace(/^./, c => c.toUpperCase());
  $('dData').textContent = dt.toLocaleDateString(LOC, {day: 'numeric', month: 'long'});
  $('dProx').disabled = diaSel >= 0; $('dAnt').disabled = diaSel <= -30;
  { const hj = dosesDoDia(ms, hoje), f = hj.filter(x => x.st === 'ok').length, px = hj.find(x => !x.st && x.h >= agora), p = hj.length ? f / hj.length : 0, C = 2 * Math.PI * 23;
    $('remProg').innerHTML = hj.length ? `<svg width="56" height="56" viewBox="0 0 56 56" role="img" aria-label="${f} de ${hj.length} doses"><circle cx="28" cy="28" r="23" fill="none" stroke="var(--surf2)" stroke-width="7"/><circle cx="28" cy="28" r="23" fill="none" stroke="var(--acc)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(C * p).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 28 28)"/></svg><div><b>${f} de ${hj.length} doses hoje</b><span>${px ? `Próxima às ${px.h}` : f === hj.length ? 'Tudo marcado ✓' : 'Sem próximas doses hoje'}</span></div>` : ''; }
  $('doseLista').innerHTML = lst.map(x => itemDose(x, agora, hoje)).join('') || `<li class="empty">${ms.length ? 'Nenhuma dose neste dia.' : 'Cadastre um remédio para controlar as doses.'}</li>`;
  // início: só as doses de hoje que faltam marcar + resumo
  const hj = dosesDoDia(ms, hoje), feitas = hj.filter(x => x.st).length;
  $('hojeRem').innerHTML = hj.length ? hj.filter(x => !x.st).map(x => itemDose(x, agora, hoje)).join('') + `<li class="empty">${feitas} de ${hj.length} doses marcadas hoje${feitas === hj.length ? ' ✓' : ''}</li>` : `<li class="empty">Nenhum remédio cadastrado.</li>`;
  // últimos 7 dias
  let tot = 0, ok = 0;
  const dias = [-6, -5, -4, -3, -2, -1, 0].map(off => {
    const d = diaStr(off), l = dosesDoDia(ms, d).filter(x => d < hoje || x.h <= agora || x.st);
    l.forEach(x => { tot++; if (x.st === 'ok') ok++; });
    const nd = new Date(d + 'T12:00:00');
    return `<div class="d"><span>${(LANG === 'pt' ? 'DSTQQSS' : 'SMTWTFS')[nd.getDay()]}</span><b>${nd.getDate()}</b><div class="dots">${l.map(x => `<i class="${x.st || ''}" title="${esc(x.o.nome)} ${esc(x.h)}"></i>`).join('')}</div></div>`;
  });
  $('semana').innerHTML = ms.length ? dias.join('') + '<div class="leg"><span><i style="background:var(--grn)"></i>Tomado</span><span><i style="background:var(--red)"></i>Não tomado</span><span><i style="background:var(--line)"></i>Sem marcação</span></div>' : '<p class="note" style="grid-column:1/-1;margin:0">O histórico aparece aqui depois que você cadastrar remédios.</p>';
  $('adesao').textContent = tot ? `${Math.round(ok / tot * 100)}% das doses tomadas` : '';
}
$('dAnt').onclick = () => { diaSel--; render(); };
$('dProx').onclick = () => { if (diaSel < 0) { diaSel++; render(); } };

/* ---------- ajustes ---------- */
$('autoLanc').checked = !!cfg.auto;
$('concOn').checked = !cfg.concOff;
$('btnRevisar').onclick = () => { const r = revisarAntigos(); $('revisaoRes').textContent = `${r.conciliados} lançamento(s) conciliado(s) · ${r.previstas} parcela(s) futura(s) criada(s)` + (r.semBanco ? ` · ${r.semBanco} importado(s) sem banco: reimporte os mesmos arquivos OFX para completar (não duplica).` : ' · tudo em dia ✓'); render(); };
if (!cfg.migV11) { setTimeout(() => { const r = revisarAntigos(); cfg.migV11 = true; saveCfg(); if (r.previstas) toast(r.previstas + ' parcela(s) futura(s) criada(s) a partir dos extratos antigos'); render(); }, 1500); }
$('concOn').onchange = () => { cfg.concOff = !$('concOn').checked; saveCfg(); render(); toast(cfg.concOff ? 'Conciliação automática desligada' : 'Conciliação automática ligada'); };
$('autoLanc').onchange = () => { cfg.auto = $('autoLanc').checked; saveCfg(); };
const tag = (el, ok, txtOk = 'Ativo', txtNo = 'Desligado') => { el.className = 'tag ' + (ok ? 'ok' : 'no'); el.textContent = ok ? txtOk : txtNo; };
async function verPermissoes() {
  if (!native) { ['pNotif', 'pExato', 'pLeitor'].forEach(i => { $(i).className = 'tag'; $(i).textContent = 'Só no app'; }); return; }
  let n = false, ex = false, le = false;
  try { n = (await LN.checkPermissions()).display === 'granted'; } catch (e) {}
  try { const r = await LN.checkExactNotificationSetting?.(); ex = !r || r.exact_alarm === 'granted'; } catch (e) { ex = true; }
  try { le = (await BN.isEnabled()).enabled; } catch (e) {}
  tag($('pNotif'), n); tag($('pExato'), ex); tag($('pLeitor'), le);
  $('avisoPerm').innerHTML = (!n && of('m').length) ? `<div class="box pend"><h3>Alarmes desligados</h3><p>Permita as notificações em Ajustes para os lembretes de remédio tocarem.</p></div>` : '';
}
$('btnPerm').onclick = async () => {
  if (!native) return;
  await pedirPermissaoNotif();
  let le = false; try { le = (await BN.isEnabled()).enabled; } catch (e) {}
  if (BN && !le) { toast('Na lista, ative “Minha vida em dia” e volte ao app.'); try { await BN.openSettings(); } catch (e) {} }
  verPermissoes();
};
const backupTxt = () => JSON.stringify({app: 'minha-vida-em-dia', v: 2, criado: new Date().toISOString(), itens: Object.fromEntries(items), cfg: {...cfg, google: undefined}});
$('btnEnviar').onclick = async () => {
  const nome = 'backup-minha-vida-' + ymd(new Date()) + '.json';
  if (!FS || !ShareP) { $('bkTexto').value = backupTxt(); $('fBackup').showModal(); return; }
  try {
    const r = await FS.writeFile({path: nome, data: backupTxt(), directory: 'CACHE', encoding: 'utf8'});
    await ShareP.share({title: 'Backup Minha vida em dia', text: 'Backup do app Minha vida em dia (' + new Date().toLocaleDateString(LOC) + ')', files: [r.uri], dialogTitle: tr('Salvar backup no Gmail ou no Drive')});
    cfg.ultimoBackup = Date.now(); saveCfg(); verBackup();
  } catch (e) { if (!/cancel/i.test(String(e?.message || e))) toast('Não foi possível compartilhar o backup'); }
};
$('btnArquivo').onclick = () => $('arqBackup').click();
$('arqBackup').onchange = async e => {
  const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
  try { restaurar(await f.text()); } catch (er) { toast('Arquivo de backup inválido'); }
};
function restaurar(txt) {
  const o = JSON.parse(String(txt).trim());
  if (o.app !== 'minha-vida-em-dia' || typeof o.itens !== 'object') throw 0;
  items = new Map(Object.entries(o.itens)); persist();
  if (o.cfg) { const g = cfg.google; cfg = {...cfg, ...o.cfg, google: g}; saveCfg(); }
  render(); agendarRemedios(); toast('Backup restaurado ✓');
}
function verBackup() { const t = cfg.ultimoBackup; $('bkUltimo').textContent = t ? 'Último backup enviado em ' + new Date(t).toLocaleDateString(LOC) + '.' : 'Você ainda não enviou nenhum backup.'; }
verBackup();
$('btnCopiar').onclick = async () => {
  const txt = backupTxt();
  try { await navigator.clipboard.writeText(txt); toast('Backup copiado. Cole numa nota ou e-mail para guardar.'); }
  catch (e) { $('bkTexto').value = txt; $('fBackup').showModal(); toast('Copie o texto abaixo manualmente.'); }
};
$('btnRestaurar').onclick = () => { $('bkTexto').value = ''; $('fBackup').showModal(); };
$('bkOk').onclick = () => {
  try {
    restaurar($('bkTexto').value); $('fBackup').close();
  } catch (e) { toast('Texto de backup inválido'); }
};

/* ---------- cartões de crédito ---------- */
// fatura em que uma compra cai: depois do fechamento vai para o mês seguinte
function cicloDe(c, data) { const ym = data.slice(0, 7); return +data.slice(8) > c.fecha ? mesesDepois(ym, 1) : ym; }
const vencDe = (c, ciclo) => dataNoMes(c.vence > c.fecha ? ciclo : mesesDepois(ciclo, 1), c.vence);
function fatura(c, ciclo) {
  const its = of('g').filter(([, o]) => o.cartaoId === c.id && cicloDe(c, o.data) === ciclo);
  const total = its.reduce((s, [id, o]) => s + (o.tipo === 'entrada' ? -1 : 1) * (o.prev ? o.valor : efetivo(id, o) || (conciliar().get(id)?.tipo === 'fatura' ? 0 : 0)), 0);
  return {ciclo, its, total: Math.max(0, +total.toFixed(2)), venc: vencDe(c, ciclo), fechamento: dataNoMes(ciclo, c.fecha), paga: !!cfg.fatPagas?.[c.id + '|' + ciclo]};
}
// próxima fatura a pagar: a fechada ainda não vencida/paga, senão a aberta
function faturaAtual(c) {
  const hoje = ymd(new Date()), aberta = cicloDe(c, hoje), ant = fatura(c, mesAnterior(aberta, 1));
  if (!ant.paga && ant.total > 0 && ant.venc >= diaStr(-5)) return ant;
  return fatura(c, aberta);
}
function usoLimite(c) {
  const hoje = ymd(new Date()), aberta = cicloDe(c, hoje);
  let usado = 0;
  for (let i = -3; i <= 24; i++) { const f = fatura(c, mesesDepois(aberta, i)); if (!f.paga && (i >= 0 || f.venc >= hoje)) usado += f.total; }
  return usado;
}
function cardHtml(c, comBotao) {
  const f = faturaAtual(c), usado = usoLimite(c), hoje = ymd(new Date()), aberta = f.ciclo === cicloDe(c, hoje);
  const melhor = c.fecha >= 28 ? 1 : c.fecha + 1;
  return `<div class="ccard" style="--h:${c.h ?? 260}"><div class="t"><span>💳 ${esc(c.nome)}</span><small>${esc(c.banco || '')}</small></div>
    <div class="f">${f.paga ? 'Fatura paga ✓' : aberta ? `Fatura aberta · fecha ${f.fechamento.split('-').reverse().slice(0, 2).join('/')}` : `Fatura fechada · vence ${f.venc.split('-').reverse().slice(0, 2).join('/')}`}</div>
    <div class="v">${brl(f.total)}</div>
    ${c.limite ? `<div class="lim"><i style="width:${Math.min(100, usado / c.limite * 100)}%"></i></div><div class="row2"><span>Usado ${brl(usado)}</span><span>Disponível ${brl(Math.max(0, c.limite - usado))}</span></div>` : ''}
    <div class="row2" style="margin-top:6px"><span>Vence dia ${c.vence}</span><span>Melhor dia de compra: ${melhor}</span></div>
    ${comBotao ? `<button data-cardver="${esc(c.id)}">Ver faturas</button>` : ''}</div>`;
}
function listarCards() {
  $('cardsLista').innerHTML = cartoes().map(c => cardHtml(c, true)).join('') || '<div class="empty" style="margin-bottom:10px">Cadastre seus cartões para acompanhar fatura, limite e vencimento. Depois, escolha o cartão ao lançar uma compra ou ao importar o OFX da fatura.</div>';
  $('atCards').textContent = cartoes().length ? cartoes().map(c => `${c.nome} ${brl(faturaAtual(c).total)}`).join(' · ') : 'faturas e limites';
}
let cardEdit = null, cardVer = null;
function seletorCores(el, h) { el.innerHTML = CORES.map(x => `<label style="--h:${x}"><input type="radio" name="${el.id}" value="${x}" ${x === h ? 'checked' : ''} aria-label="Cor ${x}"></label>`).join(''); }
const corSel = el => +(el.querySelector('input:checked')?.value || 260);
['cdFecha', 'cdVence'].forEach(i => $(i).innerHTML = Array.from({length: 31}, (_, k) => `<option value="${k + 1}">Dia ${k + 1}</option>`).join(''));
$('cdBanco').innerHTML = BANCOS.map(b => `<option>${b}</option>`).join('');
function abrirCard(id) {
  const c = id ? items.get(id) : null; cardEdit = c ? id : null;
  $('formCard').reset(); $('cardTitulo').textContent = c ? 'Editar cartão' : 'Novo cartão';
  $('cdNome').value = c?.nome || ''; $('cdBanco').value = c?.banco || 'Nubank'; $('cdLimite').value = c?.limite ? fmt2(c.limite) : '';
  $('cdFecha').value = c?.fecha || 3; $('cdVence').value = c?.vence || 10; seletorCores($('cdCores'), c?.h ?? 260);
  $('cdExcluir').hidden = !c; $('fCard').showModal();
}
$('btnCards').onclick = () => { listarCards(); $('fCards').showModal(); };
$('cardNovo').onclick = () => abrirCard();
$('formCard').onsubmit = e => {
  e.preventDefault();
  const c = {...(cardEdit ? items.get(cardEdit) : {kind: 'card', ts: Date.now()}), nome: $('cdNome').value.trim(), banco: $('cdBanco').value, limite: numBR($('cdLimite').value) || 0, fecha: +$('cdFecha').value, vence: +$('cdVence').value, h: corSel($('cdCores'))};
  save(cardEdit || newId(), c); listarCards(); agendarLembretes(); $('fCard').close(); toast('Cartão salvo');
};
$('cdExcluir').onclick = () => {
  if ($('cdExcluir').dataset.ok !== '1') { $('cdExcluir').dataset.ok = '1'; $('cdExcluir').textContent = 'Confirmar?'; setTimeout(() => { $('cdExcluir').dataset.ok = ''; $('cdExcluir').textContent = 'Excluir'; }, 3000); return; }
  of('g').filter(([, o]) => o.cartaoId === cardEdit).forEach(([id, o]) => items.set(id, {...o, cartaoId: undefined}));
  items.delete(cardEdit); persist(); render(); listarCards(); $('fCard').close(); $('fCardVer').close(); toast('Cartão excluído (as compras continuam lançadas)');
};
function verCard(id) {
  const c = cartoes().find(x => x.id === id); if (!c) return; cardVer = id;
  const hoje = ymd(new Date()), aberta = cicloDe(c, hoje), f = faturaAtual(c);
  const prox = [1, 2, 3].map(i => fatura(c, mesesDepois(aberta, i)));
  const vinc = conciliar();
  $('cvConteudo').innerHTML = cardHtml(c, false) +
    `<div class="mini" style="justify-content:flex-start">${f.total > 0 ? `<button class="${f.paga ? '' : 'yes'}" data-fatpaga="${esc(c.id)}|${f.ciclo}">${f.paga ? 'Desmarcar paga' : 'Marcar fatura como paga'}</button>` : ''}</div>` +
    (() => { const partes = {}; f.its.forEach(([gid, o]) => { const k = o.pessoa || ''; partes[k] = (partes[k] || 0) + (o.tipo === 'entrada' ? -1 : 1) * (o.prev ? o.valor : efetivo(gid, o)); }); const ks = Object.keys(partes); return ks.length > 1 || ks[0] ? `<div class="fsplit">${ks.map(k => `<span>${k ? esc(nomePessoa(k)) : tr('Sua parte')}: ${brl(partes[k])}</span>`).join('')}</div>` : ''; })() +
    `<div class="cvsec"><h3>Próximas faturas</h3><div class="fats">${prox.map(p => `<div><span>${MESES[+p.venc.slice(5, 7) - 1]} (vence ${p.venc.slice(8)})</span><b>${brl(p.total)}</b></div>`).join('')}</div><p class="note">Inclui parcelas já pré-lançadas.</p></div>` +
    `<div class="cvsec"><h3>Compras desta fatura (${f.its.length})</h3><div class="lanc">${f.its.sort((a, b) => b[1].data.localeCompare(a[1].data)).map(([gid, o]) => linhaLanc(gid, o, vinc.get(gid))).join('') || '<div class="empty">Nenhuma compra nesta fatura.</div>'}</div></div>`;
  if (!$('fCardVer').open) $('fCardVer').showModal();
}
document.addEventListener('click', e => {
  const v = e.target.closest('[data-cardver]'); if (v) { verCard(v.dataset.cardver); return; }
  const p = e.target.closest('[data-fatpaga]'); if (p) { cfg.fatPagas = {...(cfg.fatPagas || {})}; const k = p.dataset.fatpaga; cfg.fatPagas[k] ? delete cfg.fatPagas[k] : cfg.fatPagas[k] = Date.now(); saveCfg(); render(); listarCards(); verCard(cardVer); agendarLembretes(); }
});
$('cvEditar').onclick = () => { $('fCardVer').close(); abrirCard(cardVer); };
$('fCardVer').addEventListener('click', e => { if (e.target.closest('[data-act=edit]')) $('fCardVer').close(); });

/* ---------- metas de economia ---------- */
const metas = () => of('meta').sort((a, b) => (a[1].prazo || '9999').localeCompare(b[1].prazo || '9999'));
let metaEdit = null, metaAp = null;
function renderMetas() {
  const hoje = ymd(new Date()).slice(0, 7);
  $('metasLista').innerHTML = metas().map(([id, m]) => {
    const pct = m.alvo ? Math.min(100, m.guardado / m.alvo * 100) : 0, falta = Math.max(0, m.alvo - m.guardado);
    const meses = m.prazo ? Math.max(1, (+m.prazo.slice(0, 4) - +hoje.slice(0, 4)) * 12 + (+m.prazo.slice(5) - +hoje.slice(5))) : 0;
    const txt = falta <= 0 ? 'Meta alcançada! 🎉' : m.prazo ? (m.prazo < hoje ? `Prazo passou · faltam ${brl(falta)}` : `Guarde ${brl(falta / meses)} por mês para chegar até ${MESES[+m.prazo.slice(5) - 1]}/${m.prazo.slice(2, 4)}`) : `Faltam ${brl(falta)}`;
    return `<div class="meta" style="--h:${m.h ?? 150}"><div class="t"><b>${esc(m.nome)}</b><span>${brl(m.guardado)} de ${brl(m.alvo)}</span></div><div class="tr"><i style="width:${pct}%"></i></div><p>${Math.round(pct)}% · ${txt}</p><div class="mini"><button data-metaedit="${esc(id)}">Editar</button><button class="yes" data-metaap="${esc(id)}">Guardar</button></div></div>`;
  }).join('') || '<div class="empty" style="margin-bottom:10px">Crie metas como viagem, carro ou reserva de emergência e acompanhe quanto falta.</div>';
}
function abrirMeta(id) {
  const m = id ? items.get(id) : null; metaEdit = m ? id : null;
  $('formMeta').reset(); $('metaTitulo').textContent = m ? 'Editar meta' : 'Nova meta';
  $('mtNome').value = m?.nome || ''; $('mtAlvo').value = m ? fmt2(m.alvo) : ''; $('mtPrazo').value = m?.prazo || ''; $('mtJa').value = m?.guardado ? fmt2(m.guardado) : '';
  seletorCores($('mtCores'), m?.h ?? CORES[metas().length % CORES.length]); $('mtExcluir').hidden = !m; $('fMeta').showModal();
}
$('metaNova').onclick = () => abrirMeta();
$('formMeta').onsubmit = e => {
  e.preventDefault(); const alvo = numBR($('mtAlvo').value); if (!(alvo > 0)) { $('mtAlvo').focus(); return; }
  save(metaEdit || newId(), {...(metaEdit ? items.get(metaEdit) : {kind: 'meta', ts: Date.now(), hist: []}), nome: $('mtNome').value.trim(), alvo, prazo: $('mtPrazo').value || '', guardado: numBR($('mtJa').value) || 0, h: corSel($('mtCores'))});
  $('fMeta').close(); renderMetas(); toast('Meta salva');
};
$('mtExcluir').onclick = () => { if ($('mtExcluir').dataset.ok !== '1') { $('mtExcluir').dataset.ok = '1'; $('mtExcluir').textContent = 'Confirmar?'; setTimeout(() => { $('mtExcluir').dataset.ok = ''; $('mtExcluir').textContent = 'Excluir'; }, 3000); return; } remove(metaEdit); $('fMeta').close(); renderMetas(); };
document.addEventListener('click', e => {
  const ed = e.target.closest('[data-metaedit]'); if (ed) { abrirMeta(ed.dataset.metaedit); return; }
  const ap = e.target.closest('[data-metaap]'); if (ap) { metaAp = ap.dataset.metaap; $('apTitulo').textContent = items.get(metaAp).nome; $('apValor').value = ''; $('apAdd').checked = true; $('fAporte').showModal(); }
});
$('apOk').onclick = () => {
  const v = numBR($('apValor').value); if (!(v > 0)) { $('apValor').focus(); return; }
  const m = items.get(metaAp), d = $('apSub').checked ? -v : v;
  save(metaAp, {...m, guardado: Math.max(0, +(m.guardado + d).toFixed(2)), hist: [...(m.hist || []), {d: ymd(new Date()), v: d}].slice(-100)});
  $('fAporte').close(); renderMetas(); toast(d > 0 ? `${brl(v)} guardados em ${m.nome}` : `${brl(v)} retirados de ${m.nome}`);
};

/* ---------- pessoas (quem usa seus cartões) ---------- */
const pessoas = () => of('pessoa').map(([id, o]) => ({id, ...o})).sort((a, b) => a.nome.localeCompare(b.nome));
const nomePessoa = id => pessoas().find(p => p.id === id)?.nome || tr('Outra pessoa');
const tagPessoa = o => { if (!o.pessoa) return ''; const p = pessoas().find(x => x.id === o.pessoa); return `<i class="ptag" style="--h:${p?.h ?? 20}">${esc(p?.nome || tr('Outra pessoa'))}</i>`; };
function opcoesPessoa(sel) { return `<option value="">${tr('Eu')}</option>` + pessoas().map(p => `<option value="${esc(p.id)}" ${sel === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('') + `<option value="__nova">${tr('+ Nova pessoa…')}</option>`; }
// saldo: compras dela (já feitas) menos o que ela já te pagou
function saldoPessoa(pid) {
  const hoje = ymd(new Date());
  const l = of('g').filter(([, o]) => o.pessoa === pid);
  const compras = l.filter(([, o]) => o.tipo !== 'entrada' && !o.prev && o.data <= hoje).reduce((s, [id, o]) => s + efetivo(id, o), 0);
  const pagos = l.filter(([, o]) => o.tipo === 'entrada').reduce((s, [, o]) => s + o.valor, 0);
  const futuras = l.filter(([, o]) => o.tipo !== 'entrada' && (o.prev || o.data > hoje)).reduce((s, [, o]) => s + o.valor, 0);
  return {compras, pagos, futuras, deve: +(compras - pagos).toFixed(2), l};
}
function listarPessoas() {
  const ps = pessoas();
  $('pessoasLista').innerHTML = ps.map(p => { const s = saldoPessoa(p.id); return `<div class="pcard" data-pessoaver="${esc(p.id)}" role="button" style="--h:${p.h ?? 20}"><span class="av">${esc(p.nome[0].toUpperCase())}</span><div class="tx"><b>${esc(p.nome)}</b><span>${s.deve > 0 ? tr('Te deve') : s.deve < 0 ? tr('Pagou a mais') : tr('Em dia ✓')}${s.futuras > 0 ? ' · ' + tr('parcelas futuras') + ' ' + brl(s.futuras) : ''}</span></div><b class="val">${brl(Math.abs(s.deve))}</b></div>`; }).join('') || `<div class="empty" style="margin-bottom:10px">${tr('Cadastre quem usa seus cartões (por exemplo, seu padrasto). Depois, marque as compras dele em cada lançamento.')}</div>`;
  const tot = ps.reduce((s, p) => s + Math.max(0, saldoPessoa(p.id).deve), 0);
  $('atPessoas').textContent = ps.length ? (tot > 0 ? tr('A receber') + ': ' + brl(tot) : tr('Ninguém te deve ✓')) : tr('quem usa seus cartões e quanto te deve');
}
let psEdit = null, psVer = null, psVoltar = null;
function abrirPessoa(id, voltar) {
  const p = id ? items.get(id) : null; psEdit = p ? id : null; psVoltar = voltar || null;
  $('formPessoa').reset(); $('psTitulo').textContent = tr(p ? 'Editar pessoa' : 'Nova pessoa'); $('psNome').value = p?.nome || '';
  seletorCores($('psCores'), p?.h ?? [20, 200, 320, 90, 260][pessoas().length % 5]); $('psExcluir').hidden = !p; $('fPessoa').showModal();
}
$('btnPessoas').onclick = () => { listarPessoas(); $('fPessoas').showModal(); };
$('pessoaNova').onclick = () => abrirPessoa();
$('formPessoa').onsubmit = e => {
  e.preventDefault(); const nome = $('psNome').value.trim(); if (!nome) return;
  const id = psEdit || newId(); save(id, {...(psEdit ? items.get(psEdit) : {kind: 'pessoa', ts: Date.now()}), nome, h: corSel($('psCores'))});
  $('fPessoa').close(); listarPessoas(); toast(tr('Pessoa salva'));
  if (psVoltar) { psVoltar(id); psVoltar = null; }
};
$('psExcluir').onclick = () => {
  if ($('psExcluir').dataset.ok !== '1') { $('psExcluir').dataset.ok = '1'; $('psExcluir').textContent = tr('Confirmar?'); setTimeout(() => { $('psExcluir').dataset.ok = ''; $('psExcluir').textContent = tr('Excluir'); }, 3000); return; }
  of('g').filter(([, o]) => o.pessoa === psEdit).forEach(([id, o]) => items.set(id, {...o, pessoa: undefined}));
  items.delete(psEdit); persist(); render(); listarPessoas(); $('fPessoa').close(); $('fPessoaVer').close(); toast(tr('Pessoa excluída. As compras voltaram a ser suas.'));
};
function verPessoa(pid) {
  psVer = pid; const p = pessoas().find(x => x.id === pid); if (!p) return; const s = saldoPessoa(pid), vinc = conciliar();
  const porMes = new Map();
  [...s.l].sort((a, b) => b[1].data.localeCompare(a[1].data)).forEach(e => { const m = e[1].data.slice(0, 7); if (!porMes.has(m)) porMes.set(m, []); porMes.get(m).push(e); });
  $('pvConteudo').innerHTML = `<div class="deve" style="--h:${p.h ?? 20}"><small>${esc(p.nome)} · ${tr(s.deve >= 0 ? 'te deve' : 'pagou a mais')}</small><div class="big">${brl(Math.abs(s.deve))}</div><p>${tr('Compras')}: ${brl(s.compras)} · ${tr('Já pagou')}: ${brl(s.pagos)}${s.futuras ? ' · ' + tr('Parcelas futuras') + ': ' + brl(s.futuras) : ''}</p></div>` +
    ([...porMes].map(([m, l]) => `<div class="dia mes">${MESES[+m.slice(5) - 1]} ${m.slice(0, 4)}<b style="margin-left:auto;font-size:13px">${brl(l.reduce((t, [, o]) => t + (o.tipo === 'entrada' ? -o.valor : o.valor), 0))}</b></div><div class="lanc">${l.map(([id, o]) => linhaLanc(id, o, vinc.get(id))).join('')}</div>`).join('') || `<div class="empty">${tr('Nenhuma compra marcada para esta pessoa ainda.')}</div>`) +
    `<button type="button" class="linkbtn" id="pvEditar">${tr('Editar ou excluir pessoa')}</button>`;
  $('pvEditar').onclick = () => abrirPessoa(pid);
  if (!$('fPessoaVer').open) $('fPessoaVer').showModal();
}
document.addEventListener('click', e => { const v = e.target.closest('[data-pessoaver]'); if (v) verPessoa(v.dataset.pessoaver); });
$('fPessoaVer').addEventListener('click', e => { if (e.target.closest('[data-act=edit]')) $('fPessoaVer').close(); });
$('pvPagou').onclick = () => {
  const s = saldoPessoa(psVer); $('pgTitulo').textContent = tr('Pagamento de') + ' ' + nomePessoa(psVer);
  $('pgValor').value = s.deve > 0 ? fmt2(s.deve) : ''; $('pgData').value = ymd(new Date()); $('pgConta').innerHTML = opcoesConta(''); $('fPagou').showModal();
};
$('pgOk').onclick = () => {
  const v = numBR($('pgValor').value); if (!(v > 0)) { $('pgValor').focus(); return; }
  save(newId(), {kind: 'g', tipo: 'entrada', desc: tr('Pagamento de') + ' ' + nomePessoa(psVer), valor: v, cat: 'Transferências', data: $('pgData').value, ts: Date.now(), pessoa: psVer, ...contaDe($('pgConta').value)});
  $('fPagou').close(); verPessoa(psVer); listarPessoas(); toast(tr('Pagamento registrado ✓'));
};
$('pvCobrar').onclick = async () => {
  const p = pessoas().find(x => x.id === psVer), s = saldoPessoa(psVer), hoje = ymd(new Date());
  const linhas = s.l.filter(([, o]) => o.tipo !== 'entrada' && !o.prev && o.data <= hoje).sort((a, b) => a[1].data.localeCompare(b[1].data)).slice(-40).map(([id, o]) => `• ${o.data.split('-').reverse().slice(0, 2).join('/')} ${o.desc}${o.parc ? ` (${o.parc.n}/${o.parc.total})` : ''}: ${brl(efetivo(id, o))}`);
  const txt = `${tr('Olá')}, ${p.nome}! ${tr('Segue o resumo das compras no meu cartão')}:\n\n${linhas.join('\n')}\n\n${tr('Total das compras')}: ${brl(s.compras)}\n${tr('Já pago')}: ${brl(s.pagos)}\n${tr('Falta pagar')}: ${brl(Math.max(0, s.deve))}${s.futuras ? `\n${tr('Parcelas futuras')}: ${brl(s.futuras)}` : ''}`;
  try { if (ShareP) await ShareP.share({title: tr('Resumo das compras'), text: txt, dialogTitle: tr('Enviar cobrança')}); else { await navigator.clipboard.writeText(txt); toast(tr('Resumo copiado')); } }
  catch (er) { if (!/cancel/i.test(String(er?.message || er))) { try { await navigator.clipboard.writeText(txt); toast(tr('Resumo copiado')); } catch (e2) {} } }
};
// escolher pessoa para vários lançamentos
let escPessoaCb = null;
function escolherPessoa(cb) {
  escPessoaCb = cb;
  $('escPessoaGrid').innerHTML = `<button type="button" data-escp=""><span class="ic" style="--h:170">${esc(tr('Eu')[0])}</span><span>${tr('Eu')}</span></button>` + pessoas().map(p => `<button type="button" data-escp="${esc(p.id)}"><span class="ic" style="--h:${p.h ?? 20}">${esc(p.nome[0].toUpperCase())}</span><span>${esc(p.nome)}</span></button>`).join('') + `<button type="button" data-escp="__nova"><span class="ic" style="--h:230">+</span><span>${tr('Nova pessoa')}</span></button>`;
  $('fEscPessoa').showModal();
}
$('escPessoaGrid').addEventListener('click', e => { const b = e.target.closest('[data-escp]'); if (!b) return; $('fEscPessoa').close(); const v = b.dataset.escp; if (v === '__nova') abrirPessoa(null, id => escPessoaCb?.(id)); else escPessoaCb?.(v || undefined); });
$('selPessoa').onclick = () => { if (!selIds.size) return toast('Selecione lançamentos'); escolherPessoa(pid => { saveMany([...selIds].filter(id => items.has(id)).map(id => [id, {...items.get(id), pessoa: pid}])); toast(`${selIds.size} ${tr('lançamento(s) marcados para')} ${pid ? nomePessoa(pid) : tr('você')}`); selModo = false; selIds.clear(); atualizaSel(); render(); }); };
// campo "De quem é" no formulário
$('gPessoa').addEventListener('change', () => {
  if ($('gPessoa').value === '__nova') { const ant = $('gPessoa').dataset.ant || ''; $('gPessoa').value = ant; abrirPessoa(null, id => { $('gPessoa').innerHTML = opcoesPessoa(id); $('gPessoaLembrarRow').hidden = false; }); return; }
  $('gPessoa').dataset.ant = $('gPessoa').value; $('gPessoaLembrarRow').hidden = !$('gPessoa').value;
});
const pessoaDaLoja = desc => { const k = normLoja(desc); return k && cfg.regrasPessoa?.[k] && items.has(cfg.regrasPessoa[k]) ? cfg.regrasPessoa[k] : undefined; };

/* ---------- calendário financeiro ---------- */
let vista = 'lista', calDia = null;
document.addEventListener('click', e => {
  const v = e.target.closest('[data-vista]'); if (v) { vista = v.dataset.vista; document.querySelectorAll('[data-vista]').forEach(b => b.classList.toggle('on', b === v)); document.body.classList.toggle('cal', vista === 'cal'); $('calendario').hidden = vista !== 'cal'; render(); return; }
  const d = e.target.closest('[data-caldia]'); if (d) { calDia = d.dataset.caldia; renderCalendario(); }
});
// tudo o que cai em cada dia do mês: lançamentos, previstas, contas fixas futuras e faturas
function eventosDoMes(ym) {
  const vinc = conciliar(), ev = {};
  const add = (d, x) => (ev[d] = ev[d] || []).push(x);
  for (const [id, o] of of('g')) {
    if (o.data.slice(0, 7) !== ym) continue;
    const v = vinc.get(id); if (v && v.tipo !== 'estornado') continue;
    add(o.data, {id, o, tipo: o.prev ? 'prev' : o.tipo === 'entrada' ? 'ent' : 'sai', valor: o.prev ? o.valor : efetivo(id, o)});
  }
  // contas fixas de meses ainda não gerados
  for (const [rid, r] of recs()) {
    if (r.ativo === false || (r.inicio && ym < r.inicio)) continue;
    if (of('g').some(([, o]) => o.rec === rid && o.data.slice(0, 7) === ym)) continue;
    if (ym < ymd(new Date()).slice(0, 7)) continue;
    const d = dataNoMes(ym, r.dia);
    add(d, {id: null, o: {desc: r.desc, cat: r.cat, valor: r.valor, tipo: r.tipo, data: d, prev: true, rec: rid, banco: r.banco, cartaoId: r.cartaoId}, tipo: 'prev', valor: r.valor});
  }
  for (const c of cartoes()) for (const k of [-1, 0, 1]) {
    const ciclo = mesesDepois(ym, k), f = fatura(c, ciclo);
    if (f.venc.slice(0, 7) === ym && f.total > 0) add(f.venc, {fat: true, c, f, tipo: 'fat', valor: f.total});
  }
  return ev;
}
function renderCalendario() {
  if (vista !== 'cal') return;
  const ym = mesSel, hoje = ymd(new Date()), ev = eventosDoMes(ym);
  const [y, m] = ym.split('-').map(Number), ult = new Date(y, m, 0).getDate(), ini = new Date(y, m - 1, 1).getDay();
  if (!calDia || calDia.slice(0, 7) !== ym) calDia = ym === hoje.slice(0, 7) ? hoje : ym + '-01';
  let aPagar = 0, pago = 0, receber = 0, nPagar = 0;
  for (const l of Object.values(ev)) for (const x of l) {
    if (x.tipo === 'prev' && x.o.tipo !== 'entrada' && !(x.o.cartaoId)) { aPagar += x.valor; nPagar++; }
    else if (x.tipo === 'fat' && !x.f.paga) { aPagar += x.valor; nPagar++; }
    else if (x.tipo === 'sai') pago += x.valor;
    else if (x.tipo === 'ent' || (x.tipo === 'prev' && x.o.tipo === 'entrada')) receber += x.valor;
  }
  const k = v => v >= 10000 ? Math.round(v / 1000) + 'k' : v >= 1000 ? (v / 1000).toFixed(1).replace('.', LANG === 'pt' ? ',' : '.') + 'k' : Math.round(v);
  const sem = LANG === 'pt' ? ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  let cel = '';
  for (let i = 0; i < ini; i++) cel += '<span class="d vazio"></span>';
  for (let d = 1; d <= ult; d++) {
    const ds = ym + '-' + pad(d), l = ev[ds] || [];
    const gasto = l.filter(x => x.tipo === 'sai').reduce((s, x) => s + x.valor, 0);
    const pts = new Set();
    l.forEach(x => {
      if (x.tipo === 'fat') pts.add(x.f.paga ? 'pago' : 'fat');
      else if (x.tipo === 'prev') pts.add(x.o.tipo === 'entrada' ? 'ent' : ds < hoje ? 'atr' : 'pagar');
      else if (x.tipo === 'ent') pts.add('ent');
    });
    cel += `<button class="d${ds === hoje ? ' hoje' : ''}${ds === calDia ? ' sel' : ''}${ds < hoje ? ' passado' : ''}" data-caldia="${ds}" aria-label="${ds}"><b>${d}</b><span class="pts">${[...pts].slice(0, 3).map(p => `<i class="pt-${p}"></i>`).join('')}</span>${gasto ? `<small>−${k(gasto)}</small>` : ''}</button>`;
  }
  // detalhes do dia escolhido
  const l = (ev[calDia] || []).sort((a, b) => (a.tipo === 'fat' ? -1 : 0) - (b.tipo === 'fat' ? -1 : 0));
  const vinc = conciliar(), dt = new Date(calDia + 'T12:00:00');
  const titulo = LANG === 'pt' ? dt.toLocaleDateString(LOC, {weekday: 'long', day: 'numeric', month: 'long'}).replace(/^./, c => c.toUpperCase()) : dt.toLocaleDateString(LOC, {weekday: 'long', month: 'long', day: 'numeric'});
  const totDia = l.filter(x => x.tipo === 'sai').reduce((s, x) => s + x.valor, 0);
  const itens = l.map(x => x.fat
    ? `<div class="item" data-cardver="${esc(x.c.id)}" role="button"><span class="ic" style="--h:${x.c.h ?? 260}">💳</span><div class="tx"><b>${tr('Fatura ' + x.c.nome)}</b><span>${x.f.paga ? tr('Fatura paga ✓') : calDia < hoje ? tr('Vencida') : tr('A pagar')}</span></div><div class="val">${brl(x.valor)}</div></div>`
    : x.id ? linhaLanc(x.id, x.o, vinc.get(x.id))
    : `<div class="item prevista">${icone(x.o.cat)}<div class="tx"><b>${esc(x.o.desc)}</b><span>${esc(x.o.cat)} · ${tr('conta fixa')}</span><em class="prevtag">${tr('◷ Vence ' + calDia.split('-').reverse().slice(0, 2).join('/'))}</em></div><div class="val">− ${brl(x.valor)}</div></div>`).join('');
  $('calendario').innerHTML = `<div class="calres"><div><span>${tr('A pagar')}</span><b style="color:#d97706">${brl(aPagar)}</b></div><div><span>${tr('Já gasto')}</span><b>${brl(pago)}</b></div><div><span>${tr('Entradas')}</span><b class="pos">${brl(receber)}</b></div></div>
    <div class="calgrid"><div class="sem">${sem.map(x => `<span>${x}</span>`).join('')}</div><div class="dias7">${cel}</div>
    <div class="calleg"><span><i class="pt-pagar"></i>${tr('A pagar')}</span><span><i class="pt-atr"></i>${tr('Atrasada')}</span><span><i class="pt-fat"></i>${tr('Fatura do cartão')}</span><span><i class="pt-ent"></i>${tr('Entrada')}</span><span>−${tr('gasto do dia')}</span></div></div>
    <div class="caldia"><h3><span>${esc(titulo)}</span>${totDia ? `<small>−${brl(totDia)}</small>` : ''}</h3><div class="lanc">${itens || `<div class="empty">${tr('Nada neste dia.')}</div>`}</div></div>`;
}

/* ---------- contas fixas (recorrentes) ---------- */
const recs = () => of('rec').sort((a, b) => a[1].dia - b[1].dia);
const dataNoMes = (ym, dia) => { const [y, m] = ym.split('-').map(Number), ult = new Date(y, m, 0).getDate(); return ym + '-' + pad(Math.min(dia, ult)); };
function opcoesConta(sel) { return '<option value="">—</option>' + BANCOS.map(b => `<option value="b:${b}" ${sel === 'b:' + b ? 'selected' : ''}>${b}</option>`).join('') + cartoes().map(c => `<option value="c:${c.id}" ${sel === 'c:' + c.id ? 'selected' : ''}>💳 ${esc(c.nome)}</option>`).join(''); }
const contaDe = v => v?.startsWith('c:') ? {cartaoId: v.slice(2), banco: cartoes().find(c => c.id === v.slice(2))?.banco} : v?.startsWith('b:') ? {banco: v.slice(2)} : {};
const contaVal = o => o?.cartaoId ? 'c:' + o.cartaoId : o?.banco ? 'b:' + o.banco : '';
// garante a prevista do mês atual e do próximo para cada conta fixa ativa
function gerarRecorrentes() {
  const ym = ymd(new Date()).slice(0, 7), meses = [ym, mesesDepois(ym, 1)], novos = [];
  for (const [rid, r] of recs()) {
    if (r.ativo === false) continue;
    for (const m of meses) {
      if (r.inicio && m < r.inicio) continue;
      const existe = of('g').some(([, o]) => o.rec === rid && o.data.slice(0, 7) === m);
      if (!existe) novos.push([newId(), {kind: 'g', tipo: r.tipo || 'saida', desc: r.desc, valor: r.valor, cat: r.cat, data: dataNoMes(m, r.dia), ts: Date.now(), banco: r.banco, cartaoId: r.cartaoId, rec: rid, prev: true}]);
    }
  }
  if (novos.length) saveMany(novos);
  return novos.length;
}
let recEdit = null, rcCat = 'Contas';
const setRcCat = () => { $('rcCatBtn').innerHTML = icone(rcCat) + `<span>${esc(rcCat)}</span>`; };
$('rcDia').innerHTML = Array.from({length: 31}, (_, i) => `<option value="${i + 1}">Dia ${i + 1}</option>`).join('');
function listarRecs() {
  const hoje = ymd(new Date());
  $('recLista').innerHTML = recs().map(([id, r]) => {
    const prox = of('g').filter(([, o]) => o.rec === id && o.prev).map(([, o]) => o.data).sort()[0];
    return `<li class="item" data-recedit="${esc(id)}" role="button">${icone(r.cat)}<div class="tx"><b>${esc(r.desc)}</b><span>Todo dia ${r.dia} · ${esc(r.cat)}${r.ativo === false ? ' · pausada' : prox ? ` · próxima ${prox.split('-').reverse().slice(0, 2).join('/')}${prox < hoje ? ' (atrasada)' : ''}` : ''}</span></div><div class="val ${r.tipo === 'entrada' ? 'pos' : ''}">${brl(r.valor)}</div></li>`;
  }).join('') || '<li class="empty">Cadastre aluguel, luz, internet, assinaturas, escola…</li>';
  const tot = recs().filter(([, r]) => r.ativo !== false && r.tipo !== 'entrada').reduce((s, [, r]) => s + r.valor, 0);
  $('atRecs').textContent = recs().length ? `${recs().length} conta(s) · ${brl(tot)}/mês` : 'aluguel, luz, assinaturas';
}
function abrirRec(id) {
  const r = id ? items.get(id) : null; recEdit = r ? id : null;
  $('formRec').reset(); $('recTitulo').textContent = r ? 'Editar conta fixa' : 'Nova conta fixa';
  $('rcDesc').value = r?.desc || ''; $('rcValor').value = r ? fmt2(r.valor) : ''; $('rcDia').value = r?.dia || new Date().getDate();
  $(r?.tipo === 'entrada' ? 'rcE' : 'rcS').checked = true; rcCat = r?.cat || 'Contas'; setRcCat();
  $('rcConta').innerHTML = opcoesConta(contaVal(r)); $('rcLemb').value = String(r?.lembrete ?? 2);
  $('rcExcluir').hidden = !r; $('fRec').showModal();
}
$('btnRecs').onclick = () => { listarRecs(); $('fRecs').showModal(); };
$('recNova').onclick = () => abrirRec();
$('recLista').addEventListener('click', e => { const li = e.target.closest('[data-recedit]'); if (li) abrirRec(li.dataset.recedit); });
$('rcCatBtn').onclick = () => escolherCat(rcCat, $('rcDesc').value, c => { rcCat = c; setRcCat(); });
$('rcDesc').addEventListener('change', () => { if (!recEdit) { rcCat = adivinharCat($('rcDesc').value, 'saida'); if (rcCat === 'Outros' || rcCat === 'Transferências') rcCat = 'Contas'; setRcCat(); } });
$('formRec').onsubmit = e => {
  e.preventDefault();
  const v = numBR($('rcValor').value); if (!(v > 0)) { $('rcValor').focus(); return; }
  const base = recEdit ? items.get(recEdit) : {kind: 'rec', ts: Date.now(), inicio: ymd(new Date()).slice(0, 7), ativo: true};
  const conta = contaDe($('rcConta').value);
  const r = {...base, desc: $('rcDesc').value.trim(), valor: v, dia: +$('rcDia').value, cat: rcCat, tipo: $('rcE').checked ? 'entrada' : 'saida', lembrete: +$('rcLemb').value, banco: conta.banco, cartaoId: conta.cartaoId};
  const id = recEdit || newId(); items.set(id, r);
  // atualiza as previstas futuras dessa conta
  of('g').filter(([, o]) => o.rec === id && o.prev).forEach(([gid, o]) => items.set(gid, {...o, desc: r.desc, valor: r.valor, cat: r.cat, tipo: r.tipo, banco: r.banco, cartaoId: r.cartaoId, data: dataNoMes(o.data.slice(0, 7), r.dia)}));
  persist(); gerarRecorrentes(); agendarLembretes(); render(); listarRecs(); $('fRec').close(); toast('Conta fixa salva');
};
$('rcExcluir').onclick = () => {
  if (!recEdit) return;
  if ($('rcExcluir').dataset.ok !== '1') { $('rcExcluir').dataset.ok = '1'; $('rcExcluir').textContent = 'Confirmar?'; setTimeout(() => { $('rcExcluir').dataset.ok = ''; $('rcExcluir').textContent = 'Excluir'; }, 3000); return; }
  of('g').filter(([, o]) => o.rec === recEdit && o.prev).forEach(([gid]) => items.delete(gid));
  items.delete(recEdit); persist(); agendarLembretes(); render(); listarRecs(); $('fRec').close(); toast('Conta fixa excluída');
};
// lembretes de vencimento (contas fixas e faturas)
async function agendarLembretes() {
  if (!LN) return;
  try {
    const pend = await LN.getPending();
    const nossos = pend.notifications.filter(n => n.extra?.tipo === 'conta');
    if (nossos.length) await LN.cancel({notifications: nossos.map(n => ({id: n.id}))});
    const agora = Date.now(), lim = agora + 45 * 864e5, list = [];
    const add = (chave, quando, titulo, corpo) => { if (quando > agora && quando < lim) list.push({id: hashId('conta|' + chave), title: titulo, body: corpo, channelId: 'contas', smallIcon: 'ic_stat_pill', schedule: {at: new Date(quando), allowWhileIdle: true}, extra: {tipo: 'conta'}}); };
    for (const [gid, o] of of('g')) {
      if (!o.prev || !o.rec || o.tipo === 'entrada') continue;
      const r = items.get(o.rec); const n = r?.lembrete ?? 2; if (n < 0) continue;
      const venc = new Date(o.data + 'T09:00:00').getTime();
      add(gid + '|a', venc - n * 864e5, n ? `Conta vence em ${n} dia(s)` : 'Conta vence hoje', `${o.desc}: ${brl(o.valor)} (dia ${o.data.slice(8)})`);
      if (n > 0) add(gid + '|d', venc, 'Conta vence hoje', `${o.desc}: ${brl(o.valor)}`);
    }
    for (const c of cartoes()) { const f = faturaAtual(c); if (f.total > 0) add('fat|' + c.id + '|' + f.venc, new Date(f.venc + 'T09:00:00').getTime() - 2 * 864e5, `Fatura ${c.nome} vence em 2 dias`, `Valor: ${brl(f.total)}`); }
    if (list.length) await LN.schedule({notifications: list});
  } catch (e) {}
}
function renderVencimentos() {
  const hoje = ymd(new Date()), ate = diaStr(10);
  const l = of('g').filter(([, o]) => o.prev && o.tipo !== 'entrada' && o.data <= ate).sort((a, b) => a[1].data.localeCompare(b[1].data)).slice(0, 6);
  const fats = cartoes().map(c => ({c, f: faturaAtual(c)})).filter(x => x.f.total > 0 && x.f.venc <= ate && !x.f.paga);
  if (!l.length && !fats.length) { $('iniVenc').innerHTML = ''; return; }
  const dd = d => { const n = Math.round((Date.parse(d + 'T12:00:00') - Date.parse(hoje + 'T12:00:00')) / 864e5); return n < 0 ? `atrasada ${-n}d` : n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`; };
  $('iniVenc').innerHTML = `<div class="sub">Próximos vencimentos</div><div class="lanc venc">` +
    fats.map(x => `<div class="item${x.f.venc < hoje ? ' atr' : ''}" data-cardver="${esc(x.c.id)}" role="button"><span class="ic" style="--h:${x.c.h ?? 260}">💳</span><div class="tx"><b>Fatura ${esc(x.c.nome)}</b><span>vence ${x.f.venc.split('-').reverse().slice(0, 2).join('/')}</span></div><div class="val">${brl(x.f.total)}<small>${dd(x.f.venc)}</small></div></div>`).join('') +
    l.map(([id, o]) => `<div class="item${o.data < hoje ? ' atr' : ''}" data-act="edit" data-id="${esc(id)}" role="button">${icone(o.cat)}<div class="tx"><b>${esc(o.desc)}</b><span>${o.parc ? `parcela ${o.parc.n}/${o.parc.total}` : o.rec ? 'conta fixa' : 'prevista'}</span></div><div class="val">${brl(o.valor)}<small>${dd(o.data)}</small></div></div>`).join('') + '</div>';
}

/* ---------- limites por categoria ---------- */
const limites = () => cfg.limites || {};
function gastoCatMes(ym) { const a = calcular(ym); return a.porCat; }
function renderLimites() {
  const ym = anMes || ymd(new Date()).slice(0, 7), pc = gastoCatMes(ym), L = limites();
  const linhas = Object.entries(L).filter(([c, v]) => v > 0 && allCats().includes(c)).map(([c, lim]) => ({c, lim, g: pc[c] || 0})).sort((a, b) => b.g / b.lim - a.g / a.lim);
  const row = x => { const p = x.g / x.lim * 100; return `<div class="limrow">${icone(x.c)}<div><div class="nm"><span>${esc(x.c)}</span><small>${brl(x.g)} de ${brl(x.lim)}</small></div><div class="tr"><i class="${p >= 100 ? 'x' : p >= 80 ? 'w' : ''}" style="width:${Math.min(100, p)}%"></i></div></div><span class="pc ${p >= 100 ? 'up' : ''}">${Math.round(p)}%</span></div>`; };
  $('anLim').innerHTML = linhas.length ? linhas.map(row).join('') + `<p class="note">${linhas.filter(x => x.g > x.lim).length ? `${linhas.filter(x => x.g > x.lim).length} categoria(s) passaram do limite.` : 'Tudo dentro dos limites ✓'}</p>` : `<p class="note" style="margin:0">Defina quanto quer gastar por categoria (por exemplo, ${brl(600)} em Alimentação) e o app avisa quando estiver chegando perto.</p>`;
  // início: só as que passaram de 80%
  const mesAtual = ymd(new Date()).slice(0, 7), pcA = mesAtual === ym ? pc : gastoCatMes(mesAtual);
  const alerta = Object.entries(L).filter(([c, v]) => v > 0 && (pcA[c] || 0) >= v * .8).map(([c, lim]) => ({c, lim, g: pcA[c] || 0}));
  $('iniLim').innerHTML = alerta.length ? `<div class="sub">Limites em alerta</div><div class="box">${alerta.map(row).join('')}</div>` : '';
}
$('btnLim').onclick = () => {
  const L = limites();
  $('limLista').innerHTML = allCats().filter(c => c !== 'Salário' && c !== 'Transferências').map(c => `<div class="lf">${icone(c)}<b>${esc(c)}</b><input inputmode="decimal" data-lim="${esc(c)}" value="${L[c] ? fmt2(L[c]) : ''}" placeholder="Sem limite" aria-label="Limite de ${esc(c)}"></div>`).join('');
  $('fLim').showModal();
};
$('limSalvar').onclick = () => {
  const L = {}; $('limLista').querySelectorAll('[data-lim]').forEach(i => { const v = numBR(i.value); if (v > 0) L[i.dataset.lim] = v; });
  cfg.limites = L; saveCfg(); $('fLim').close(); render(); renderAnalise(); toast('Limites salvos'); checarLimites();
};
async function checarLimites() {
  const ym = ymd(new Date()).slice(0, 7), pc = gastoCatMes(ym), L = limites(); cfg.alertas = cfg.alertas || {}; let mud = false;
  for (const [c, lim] of Object.entries(L)) {
    if (!(lim > 0)) continue; const p = (pc[c] || 0) / lim;
    for (const nv of [100, 80]) {
      const k = ym + '|' + c + '|' + nv;
      if (p * 100 >= nv && !cfg.alertas[k]) {
        cfg.alertas[k] = 1; mud = true; if (nv === 100) cfg.alertas[ym + '|' + c + '|80'] = 1;
        const msg = nv === 100 ? `Você passou do limite de ${c}: ${brl(pc[c])} de ${brl(lim)}` : `${c} já usou ${Math.round(p * 100)}% do limite (${brl(pc[c])} de ${brl(lim)})`;
        toast(msg);
        try { await LN?.schedule({notifications: [{id: hashId('lim|' + k), title: nv === 100 ? 'Limite estourado' : 'Limite quase no fim', body: msg, channelId: 'contas', smallIcon: 'ic_stat_pill', schedule: {at: new Date(Date.now() + 1500)}, extra: {tipo: 'limite'}}]}); } catch (e) {}
        break;
      }
    }
  }
  if (mud) saveCfg();
}

/* ---------- gráfico de evolução ---------- */
let evoN = 6;
function renderEvolucao() {
  const base = ymd(new Date()).slice(0, 7);
  const ms = Array.from({length: evoN}, (_, i) => mesAnterior(base, evoN - 1 - i)).map(m => ({m, ...calcular(m)}));
  const com = ms.filter(x => x.renda || x.gastos);
  if (!com.length) { $('anEvo').innerHTML = '<p class="note" style="margin:0">O gráfico aparece quando houver lançamentos em mais de um mês.</p>'; return; }
  const max = Math.max(1, ...ms.map(x => Math.max(x.renda, x.gastos)));
  const k = v => Math.abs(v) >= 1000 ? (v / 1000).toFixed(1).replace('.', ',') + 'k' : Math.round(v);
  const mediaG = com.reduce((s, x) => s + x.gastos, 0) / com.length, mediaS = com.reduce((s, x) => s + x.sobra, 0) / com.length;
  $('anEvo').innerHTML = `<div class="cols">${ms.map(x => `<div class="col"><em class="${x.sobra < 0 ? 'up' : 'down'}">${x.renda || x.gastos ? (x.sobra < 0 ? '−' : '+') + k(Math.abs(x.sobra)) : ''}</em><div class="evobars"><i class="r" style="height:${x.renda / max * 100}%" title="Renda ${brl(x.renda)}"></i><i class="g" style="height:${x.gastos / max * 100}%" title="Gastos ${brl(x.gastos)}"></i></div><small>${MESES[+x.m.slice(5) - 1]}</small></div>`).join('')}</div>
    <div class="leg"><span><i style="background:color-mix(in srgb,var(--grn) 70%,transparent)"></i>Renda</span><span><i style="background:var(--ink);opacity:.75"></i>Gastos</span><span>Número em cima: sobra (+) ou falta (−)</span></div>
    <p class="media">Média dos meses com dados: gastos de <b>${brl(mediaG)}</b> e ${mediaS >= 0 ? 'sobra' : 'falta'} de <b>${brl(Math.abs(mediaS))}</b> por mês.</p>`;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-evo]'); if (b) { evoN = +b.dataset.evo; document.querySelectorAll('[data-evo]').forEach(x => x.classList.toggle('on', x === b)); renderEvolucao(); } });

/* ---------- relatórios em PDF ---------- */
let pdfLib = null;
function carregarPdf() {
  if (pdfLib) return pdfLib;
  const sc = src => new Promise((ok, erro) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = erro; document.head.appendChild(s); });
  pdfLib = sc('libs/jspdf.umd.min.js').then(() => sc('libs/jspdf.plugin.autotable.min.js')).then(() => {
    const J = window.jspdf.jsPDF;
    if (LANG !== 'pt') {
      const txt0 = J.API.text; J.API.text = function (t, ...r) { return txt0.call(this, Array.isArray(t) ? t.map(x => semEmoji(tr(x))) : semEmoji(tr(t)), ...r); };
      const at0 = J.API.autoTable; const tc = v => typeof v === 'string' ? v.split('\n').map(tr).join('\n') : v;
      J.API.autoTable = function (o) { return at0.call(this, {...o, head: o.head?.map(r => r.map(tc)), body: o.body?.map(r => r.map(tc))}); };
    }
    return J;
  });
  return pdfLib;
}
const semEmoji = t => String(t ?? '').replace(/[^\u0000-\u00ff\u2013\u2014\u2022\u2026]/g, '').trim();
async function entregarPdf(doc, nome) {
  if (FS && ShareP) {
    const b64 = doc.output('datauristring').split(',')[1];
    const r = await FS.writeFile({path: nome, data: b64, directory: 'CACHE'});
    await ShareP.share({title: nome, files: [r.uri], dialogTitle: tr('Salvar ou enviar o PDF')});
  } else doc.save(nome);
}
function cabecalho(doc, titulo, sub) {
  doc.setFillColor(14, 17, 22); doc.rect(0, 0, 210, 30, 'F');
  doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.text(titulo, 14, 15);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(sub, 14, 23);
  doc.setTextColor(20);
}
async function pdfMes() {
  try {
    toast('Gerando PDF…');
    const JsPDF = await carregarPdf(), doc = new JsPDF({unit: 'mm', format: 'a4'});
    const ym = anMes || ymd(new Date()).slice(0, 7), a = calcular(ym), nomeMes = `${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][+ym.slice(5) - 1]} de ${ym.slice(0, 4)}`;
    cabecalho(doc, 'Relatório do mês', `${nomeMes} · gerado em ${new Date().toLocaleDateString(LOC)} · ${cfg.nome ? semEmoji(cfg.nome) : 'Minha vida em dia'}`);
    const verde = [5, 150, 105], verm = [220, 38, 38], est = {fontSize: 9, cellPadding: 2}, head = {fillColor: [75, 63, 209]};
    // resumo
    const boxes = [['Renda', a.renda, null], ['Gastos', a.gastos, null], [a.sobra >= 0 ? 'Sobrou' : 'Faltou', Math.abs(a.sobra), a.sobra >= 0 ? verde : verm]];
    boxes.forEach(([t, v, c], i) => { const x = 14 + i * 62; doc.setFillColor(242, 243, 245); doc.roundedRect(x, 36, 58, 20, 3, 3, 'F'); doc.setFontSize(9); doc.setTextColor(107); doc.text(t, x + 4, 43); doc.setFontSize(14); doc.setFont('helvetica', 'bold'); doc.setTextColor(...(c || [20, 20, 20])); doc.text(brl(v), x + 4, 52); doc.setFont('helvetica', 'normal'); });
    doc.setTextColor(20); doc.setFontSize(9);
    let y = 62;
    const linha = t => { doc.text(semEmoji(t), 14, y); y += 5; };
    if (a.sal) linha(`Salário informado: ${brl(a.sal)}${a.extra ? ` · Extras: ${brl(a.extra)}` : ''}${a.entradasLanc ? ` · Outras entradas: ${brl(a.entradasLanc)}` : ''}`);
    if (a.renda) linha(`Renda gasta: ${Math.round(a.gastos / a.renda * 100)}%${a.guardado > 0 ? ` · Guardado em investimentos: ${brl(a.guardado)}` : ''}`);
    // categorias
    const cs = Object.entries(a.porCat).sort((x, z) => z[1] - x[1]), L = limites();
    doc.autoTable({startY: y + 2, head: [['Categoria', 'Gasto', '% dos gastos', 'Limite', 'Situação']], body: cs.map(([c, v]) => [semEmoji(c), brl(v), Math.round(v / (a.gastos || 1) * 100) + '%', L[c] ? brl(L[c]) : '—', L[c] ? (v > L[c] ? 'Acima do limite' : v >= L[c] * .8 ? 'Perto do limite' : 'Dentro') : '']), styles: est, headStyles: head, margin: {left: 14, right: 14}});
    // parcelas e contas fixas previstas
    const prev = of('g').filter(([, o]) => o.prev && o.data.slice(0, 7) === ym);
    if (prev.length) doc.autoTable({startY: doc.lastAutoTable.finalY + 6, head: [['Previstos / a pagar', 'Vence', 'Valor']], body: prev.map(([, o]) => [semEmoji(o.desc) + (o.parc ? ` (parcela ${o.parc.n}/${o.parc.total})` : o.rec ? ' (conta fixa)' : ''), o.data.split('-').reverse().join('/'), brl(o.valor)]), styles: est, headStyles: {fillColor: [180, 83, 9]}, margin: {left: 14, right: 14}});
    // sugestões
    const meds = {}; [1, 2, 3].map(n => calcular(mesAnterior(ym, n))).filter(x => x.gastos > 0).forEach((x, _, arr) => Object.entries(x.porCat).forEach(([c, v]) => meds[c] = (meds[c] || 0) + v / arr.length));
    const sg = sugestoes(a, meds);
    if (sg.length) doc.autoTable({startY: doc.lastAutoTable.finalY + 6, head: [['Onde dá para cortar', 'Economia estimada']], body: sg.map(x => [semEmoji(x.t) + '\n' + semEmoji(x.p), brl(x.eco) + '/mês']), styles: est, headStyles: {fillColor: [5, 150, 105]}, columnStyles: {1: {cellWidth: 35}}, margin: {left: 14, right: 14}});
    // lançamentos
    const vinc = conciliar();
    const lans = of('g').filter(([, o]) => o.data.slice(0, 7) === ym && !o.prev).sort((x, z) => x[1].data.localeCompare(z[1].data));
    doc.autoTable({startY: doc.lastAutoTable.finalY + 6, head: [['Data', 'Descrição', 'Categoria', 'Conta', 'Valor']], body: lans.map(([id, o]) => { const v = vinc.get(id); return [o.data.split('-').reverse().slice(0, 2).join('/'), semEmoji(o.desc) + (v && v.tipo !== 'estornado' ? ' (fora das contas)' : ''), semEmoji(o.cat), semEmoji(nomeConta(o)), (o.tipo === 'entrada' ? '+ ' : '- ') + brl(o.valor)]; }), styles: {fontSize: 8, cellPadding: 1.6}, headStyles: {fillColor: [14, 17, 22]}, columnStyles: {4: {halign: 'right', cellWidth: 28}}, margin: {left: 14, right: 14},
      didParseCell: d => { if (d.section === 'body' && d.column.index === 4) d.cell.styles.textColor = String(d.cell.raw).startsWith('+') ? verde : [20, 20, 20]; }});
    const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(140); doc.text(`Página ${i} de ${n}`, 196, 290, {align: 'right'}); }
    await entregarPdf(doc, `relatorio-${ym}.pdf`);
  } catch (e) { if (!/cancel/i.test(String(e?.message || e))) toast('Não foi possível gerar o PDF'); }
}
async function pdfRemedios() {
  try {
    toast('Gerando PDF…');
    const JsPDF = await carregarPdf(), doc = new JsPDF({unit: 'mm', format: 'a4'});
    const ms = of('m'), hoje = ymd(new Date()), agora = hm(new Date());
    cabecalho(doc, 'Histórico de remédios', `Últimos 30 dias · gerado em ${new Date().toLocaleDateString(LOC)} · ${cfg.nome ? semEmoji(cfg.nome) : 'Minha vida em dia'}`);
    let tot = 0, ok = 0; const linhas = [];
    for (let off = -29; off <= 0; off++) {
      const d = diaStr(off);
      dosesDoDia(ms, d).filter(x => d < hoje || x.h <= agora || x.st).forEach(x => { tot++; if (x.st === 'ok') ok++; linhas.push([d.split('-').reverse().join('/'), x.h, semEmoji(x.o.nome), semEmoji(x.o.dose || ''), x.st === 'ok' ? 'Tomado' + (x.ts ? ' às ' + hm(new Date(x.ts)) : '') : x.st === 'pul' ? 'Não tomado' : 'Sem marcação']); });
    }
    doc.setFontSize(11); doc.text(`Doses tomadas: ${ok} de ${tot} (${tot ? Math.round(ok / tot * 100) : 0}%)`, 14, 40);
    doc.autoTable({startY: 46, head: [['Remédio', 'Dose', 'Horários', 'Dias', 'Período']], body: ms.map(([, o]) => [semEmoji(o.nome), semEmoji(o.dose || ''), (o.horarios || []).join(', '), o.dias ? o.dias.map(d => DIAS_SEM[d]).join(', ') : 'todos', `${(o.inicio || criadoEm(o)).split('-').reverse().join('/')}${o.fim ? ' a ' + o.fim.split('-').reverse().join('/') : ''}`]), styles: {fontSize: 9}, headStyles: {fillColor: [75, 63, 209]}, margin: {left: 14, right: 14}});
    doc.autoTable({startY: doc.lastAutoTable.finalY + 6, head: [['Data', 'Hora', 'Remédio', 'Dose', 'Situação']], body: linhas.reverse(), styles: {fontSize: 8, cellPadding: 1.6}, headStyles: {fillColor: [14, 17, 22]}, margin: {left: 14, right: 14},
      didParseCell: d => { if (d.section === 'body' && d.column.index === 4) d.cell.styles.textColor = String(d.cell.raw).startsWith('Tomado') ? [5, 150, 105] : String(d.cell.raw).startsWith('Não') ? [220, 38, 38] : [140, 140, 140]; }});
    await entregarPdf(doc, `remedios-${hoje}.pdf`);
  } catch (e) { if (!/cancel/i.test(String(e?.message || e))) toast('Não foi possível gerar o PDF'); }
}
$('btnPdfMes').onclick = pdfMes;
$('btnPdfRem').onclick = pdfRemedios;

/* ---------- conta Google: backup automático no Drive e no Gmail ---------- */
const GC = native ? Cap.registerPlugin('GoogleConta') : null;
const PASTA = 'Minha vida em dia', MANTER = 15;
let gTok = null, gTokAt = 0, gRodando = false, gErro = '';
const gcfg = () => cfg.google || null;
const b64utf8 = s => { const by = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < by.length; i += 0x8000) bin += String.fromCharCode.apply(null, by.subarray(i, i + 0x8000)); return btoa(bin); };
async function gToken(interativo) {
  if (gTok && Date.now() - gTokAt < 45 * 60000) return gTok;
  if (!GC) throw new Error('Disponível só no app instalado');
  const r = await GC.authorize({interactive: !!interativo});
  gTok = r.accessToken; gTokAt = Date.now(); return gTok;
}
async function gApi(url, opt = {}, tentou) {
  const t = await gToken(false);
  const r = await fetch(url, {...opt, headers: {...(opt.headers || {}), Authorization: 'Bearer ' + t}});
  if (r.status === 401 && !tentou) { gTok = null; return gApi(url, opt, true); }
  if (!r.ok) throw new Error('Google respondeu ' + r.status);
  return r;
}
async function gConectar() {
  try {
    $('gConectar').disabled = true;
    gErro = ''; gTok = null; await gToken(true);
    const u = await (await gApi('https://www.googleapis.com/oauth2/v3/userinfo')).json();
    cfg.google = {...(cfg.google || {}), email: u.email, nome: u.name || '', drive: cfg.google?.drive || 'dia', gmail: cfg.google?.gmail || 'semana', reconectar: false};
    saveCfg(); renderGoogle(); toast('Conta conectada ✓');
    await gBackup(true);
  } catch (e) {
    const c = String(e?.code || ''), m = String(e?.message || e || '');
    gErro = c === 'API_10' || /DEVELOPER/i.test(m) ? 'O Google não encontrou o cadastro do app. No Google Cloud, confira se o cliente é do tipo Android, com o pacote br.com.minhavidaemdia.app e o SHA-1 E7:D3:DA:62:8E:6A:18:CF:69:28:2D:89:13:EB:6F:92:EC:80:27:62.'
      : c === 'API_7' ? 'Sem internet. Conecte-se e tente de novo.'
      : c === 'CANCELED' || c === 'API_16' || c === 'API_12501' ? 'A tela do Google fechou sem autorizar. Se apareceu “Acesso bloqueado”, adicione seu Gmail em Público-alvo → Usuários de teste. Se apareceu “O Google não verificou este app”, toque em Avançado → Acessar Minha vida em dia. Confira também se o cliente Android tem o pacote e o SHA-1 certos.'
      : `Não foi possível conectar (${c || 'erro'}): ${m}`;
    renderGoogle(); toast('Não foi possível conectar. Veja o motivo em Ajustes.');
  } finally { $('gConectar').disabled = false; }
}
async function gSair() {
  try { if (gTok) await fetch('https://oauth2.googleapis.com/revoke', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: 'token=' + encodeURIComponent(gTok)}); } catch (e) {}
  gTok = null; delete cfg.google; saveCfg(); configurarBg(); renderGoogle(); toast('Conta desconectada');
}
async function gPasta() {
  const g = gcfg();
  if (g.pasta) { try { const f = await (await gApi(`https://www.googleapis.com/drive/v3/files/${g.pasta}?fields=id,trashed`)).json(); if (!f.trashed) return g.pasta; } catch (e) {} }
  const q = encodeURIComponent(`name='${PASTA}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const l = await (await gApi(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&spaces=drive`)).json();
  let id = l.files?.[0]?.id;
  if (!id) id = (await (await gApi('https://www.googleapis.com/drive/v3/files?fields=id', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: PASTA, mimeType: 'application/vnd.google-apps.folder'})})).json()).id;
  cfg.google.pasta = id; saveCfg(); return id;
}
const nomeBackup = () => { const d = new Date(); return `backup-minha-vida-${ymd(d)}-${pad(d.getHours())}${pad(d.getMinutes())}.json`; };
async function gDrive() {
  const pasta = await gPasta(), nome = nomeBackup(), bd = 'mvd' + Date.now();
  const corpo = `--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({name: nome, parents: [pasta], mimeType: 'application/json'})}\r\n--${bd}\r\nContent-Type: application/json\r\n\r\n${backupTxt()}\r\n--${bd}--`;
  await gApi('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {method: 'POST', headers: {'Content-Type': 'multipart/related; boundary=' + bd}, body: corpo});
  // mantém só os backups mais recentes
  const q = encodeURIComponent(`'${pasta}' in parents and trashed=false`);
  const l = await (await gApi(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime desc&fields=files(id)&pageSize=100`)).json();
  for (const f of (l.files || []).slice(MANTER)) { try { await gApi(`https://www.googleapis.com/drive/v3/files/${f.id}`, {method: 'DELETE'}); } catch (e) {} }
  cfg.google.ultDrive = Date.now(); saveCfg(); configurarBg();
}
async function gGmail() {
  const g = gcfg(), nome = nomeBackup(), bd = 'mvd' + Date.now(), data = new Date().toLocaleDateString(LOC);
  const nG = of('g').length, nM = of('m').length;
  const textoPT = `Olá!\n\nSegue o backup do app Minha vida em dia de ${data} (${nG} lançamentos e ${nM} remédios).\n\nPara restaurar: salve o anexo no celular e, no app, vá em Ajustes > Restaurar de arquivo.\n\nEste e-mail foi enviado automaticamente pelo app.`;
  const texto = LANG === 'pt' ? textoPT : `Hi!\n\nHere is your Minha vida em dia backup from ${data} (${nG} entries and ${nM} medicines).\n\nTo restore: save the attachment on your phone and, in the app, go to Settings > Restore from file.\n\nThis email was sent automatically by the app.`;
  const mime = [`To: ${g.email}`, `Subject: =?UTF-8?B?${b64utf8(tr('Backup Minha vida em dia · ' + data))}?=`, 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${bd}"`, '',
    `--${bd}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64utf8(texto),
    `--${bd}`, `Content-Type: application/json; name="${nome}"`, `Content-Disposition: attachment; filename="${nome}"`, 'Content-Transfer-Encoding: base64', '', b64utf8(backupTxt()), `--${bd}--`].join('\r\n');
  const raw = b64utf8(mime).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await gApi('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({raw})});
  cfg.google.ultGmail = Date.now(); saveCfg();
}
const PERIODO = {dia: 20 * 3600e3, semana: 6.5 * 86400e3, mes: 29 * 86400e3};
async function gBackup(forcar) {
  const g = gcfg(); if (!g || !GC || gRodando) return;
  const vence = (freq, ult) => freq && freq !== 'off' && (forcar || !ult || Date.now() - ult >= PERIODO[freq]);
  const fazDrive = vence(g.drive, g.ultDrive), fazGmail = vence(g.gmail, g.ultGmail);
  if (!fazDrive && !fazGmail) return;
  gRodando = true; renderGoogle('Fazendo backup…');
  const erros = [];
  try {
    await gToken(false);
    if (fazDrive) try { await gDrive(); } catch (e) { erros.push('Drive'); }
    if (fazGmail) try { await gGmail(); } catch (e) { erros.push('Gmail'); }
    cfg.google.reconectar = false;
  } catch (e) {
    if (e?.code === 'NEEDS_CONSENT') cfg.google.reconectar = true; else erros.push('conexão');
  }
  saveCfg(); gRodando = false; renderGoogle();
  if (forcar) toast(cfg.google.reconectar ? 'Toque em “Reconectar” para autorizar de novo' : erros.length ? 'Falhou: ' + erros.join(', ') + '. Verifique a internet.' : 'Backup feito ✓');
}
function renderGoogle(msg) {
  const g = gcfg(), dt = t => t ? new Date(t).toLocaleString(LOC, {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'}) : 'nunca';
  $('gOpcoes').hidden = !g; $('gConectarRow').hidden = !!g && !g.reconectar;
  $('gConectar').textContent = g?.reconectar ? 'Reconectar' : 'Conectar com Google';
  $('gStatus').innerHTML = g
    ? `<span class="av">${esc((g.email || '?')[0].toUpperCase())}</span><div><b>${esc(g.nome || 'Conectado')}</b><span>${esc(g.email || '')}</span>${g.reconectar ? '<span class="warn" style="display:block">Autorização expirou: reconecte para continuar os backups.</span>' : msg ? `<span style="display:block">${esc(msg)}</span>` : ''}</div>`
    : `<span class="av" style="background:var(--surf2);color:var(--mut)">G</span><div><b>Não conectado</b><span>${native ? 'Conecte para guardar backups no Drive e no Gmail.' : 'Disponível no app instalado.'}</span>${gErro ? `<span class="warn" style="display:block;margin-top:6px">${esc(gErro)}</span>` : ''}</div>`;
  if (g) { $('gFreqDrive').value = g.drive || 'off'; $('gFreqGmail').value = g.gmail || 'off'; $('gUltimos').textContent = `Último backup no Drive: ${dt(g.ultDrive)} · no Gmail: ${dt(g.ultGmail)}`; }
}
async function gListarDrive() {
  $('driveLista').innerHTML = '<li class="empty">Carregando…</li>'; $('fDrive').showModal();
  try {
    const pasta = await gPasta(), q = encodeURIComponent(`'${pasta}' in parents and trashed=false`);
    const l = await (await gApi(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime desc&fields=files(id,name,createdTime,size)&pageSize=30`)).json();
    $('driveLista').innerHTML = (l.files || []).map(f => `<li class="item" data-drive="${esc(f.id)}" role="button"><span class="ic" style="--h:210" aria-hidden="true">D</span><div class="tx"><b>${esc(new Date(f.createdTime).toLocaleString(LOC, {dateStyle: 'short', timeStyle: 'short'}))}</b><span>${esc(f.name)} · ${Math.max(1, Math.round((+f.size || 0) / 1024))} KB</span></div><span class="tag">Restaurar</span></li>`).join('') || '<li class="empty">Nenhum backup no Drive ainda.</li>';
  } catch (e) { $('driveLista').innerHTML = `<li class="empty">${e?.code === 'NEEDS_CONSENT' ? 'Reconecte sua conta Google.' : 'Não foi possível ler o Drive. Verifique a internet.'}</li>`; }
}
$('driveLista').addEventListener('click', async e => {
  const li = e.target.closest('[data-drive]'); if (!li) return;
  const tag = li.querySelector('.tag');
  if (li.dataset.ok !== '1') { li.dataset.ok = '1'; tag.textContent = 'Tocar de novo para confirmar'; setTimeout(() => { li.dataset.ok = ''; tag.textContent = 'Restaurar'; }, 4000); return; }
  try { tag.textContent = 'Restaurando…'; restaurar(await (await gApi(`https://www.googleapis.com/drive/v3/files/${li.dataset.drive}?alt=media`)).text()); $('fDrive').close(); }
  catch (er) { toast('Não foi possível restaurar esse backup'); tag.textContent = 'Restaurar'; }
});
$('gConectar').onclick = gConectar;
$('gSair').onclick = gSair;
$('gAgora').onclick = () => gBackup(true);
$('gRestDrive').onclick = gListarDrive;
$('gFreqDrive').onchange = () => { cfg.google.drive = $('gFreqDrive').value; saveCfg(); configurarBg(); };
$('gFreqGmail').onchange = () => { cfg.google.gmail = $('gFreqGmail').value; saveCfg(); };
renderGoogle(); setTimeout(statusBg, 1500);
AppP?.addListener('resume', () => { setTimeout(() => gBackup(false), 2000); statusBg(); });
setTimeout(() => gBackup(false), 4000);

/* ---------- bloqueio com digital ---------- */
const BLQ = native ? Cap.registerPlugin('Bloqueio') : null;
let travado = false, saiuEm = 0;
async function destravar() {
  if (!BLQ) { travado = false; $('trava').hidden = true; return; }
  try { await BLQ.authenticate({title: 'Minha vida em dia', subtitle: 'Desbloqueie para ver suas finanças'}); travado = false; $('trava').hidden = true; }
  catch (e) { /* fica na tela de bloqueio; a pessoa toca em Desbloquear de novo */ }
}
function travar() { if (!cfg.bloqueio || !BLQ) return; travado = true; $('trava').hidden = false; document.querySelectorAll('dialog[open]').forEach(d => d.close()); destravar(); }
$('travaBtn').onclick = destravar;
$('blqOn').checked = !!cfg.bloqueio; $('blqTempo').value = String(cfg.blqTempo ?? 60);
$('blqOn').onchange = async () => {
  if ($('blqOn').checked) {
    if (!BLQ) { $('blqOn').checked = false; return toast('Disponível no app instalado'); }
    const d = await BLQ.isAvailable().catch(() => ({available: false}));
    if (!d.available) { $('blqOn').checked = false; return toast('Cadastre uma digital ou um bloqueio de tela no celular primeiro'); }
    try { await BLQ.authenticate({title: 'Ativar bloqueio', subtitle: 'Confirme que é você'}); } catch (e) { $('blqOn').checked = false; return; }
  }
  cfg.bloqueio = $('blqOn').checked; saveCfg(); BLQ?.setSecure({on: !!cfg.bloqueio}).catch(() => {});
  toast(cfg.bloqueio ? 'Bloqueio ativado' : 'Bloqueio desativado');
};
$('blqTempo').onchange = () => { cfg.blqTempo = +$('blqTempo').value; saveCfg(); };
if (cfg.bloqueio && BLQ) { travado = true; $('trava').hidden = false; BLQ.setSecure({on: true}).catch(() => {}); setTimeout(destravar, 300); }
AppP?.addListener('pause', () => { saiuEm = Date.now(); });
AppP?.addListener('resume', () => { if (cfg.bloqueio && !travado && saiuEm && Date.now() - saiuEm >= (cfg.blqTempo ?? 60) * 1000) travar(); });

/* ---------- backup em segundo plano (Drive) ---------- */
const BG = native ? Cap.registerPlugin('BackupBg') : null;
let bgT = 0;
// guarda uma cópia atual dos dados para o envio em segundo plano
function salvarCopiaBg() {
  if (!FS || !BG || !cfg.google?.pasta || (cfg.google.drive || 'off') === 'off') return;
  clearTimeout(bgT); bgT = setTimeout(() => FS.writeFile({path: 'backup-atual.json', data: backupTxt(), directory: 'DATA', encoding: 'utf8'}).catch(() => {}), 4000);
}
async function configurarBg() {
  if (!BG) return;
  const g = cfg.google, on = !!(g && g.pasta && g.drive && g.drive !== 'off');
  try { await BG.configure({enabled: on, folderId: on ? g.pasta : undefined, hours: g?.drive === 'semana' ? 168 : 24}); if (on) salvarCopiaBg(); } catch (e) {}
  statusBg();
}
async function statusBg() {
  if (!BG || !cfg.google) { $('gBg').textContent = ''; return; }
  try { const s = await BG.status(); $('gBg').textContent = s.ativo ? `Backup em segundo plano ligado${s.ultimo ? ' · último envio com o app fechado: ' + new Date(s.ultimo).toLocaleString(LOC, {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'}) : ''}${s.reconectar ? ' · reconecte a conta' : ''}` : ''; } catch (e) {}
}

/* ---------- idioma e moeda ---------- */
$('cfgLang').value = cfg.lang || ''; $('cfgMoeda').value = MOEDA;
$('cfgLang').onchange = () => { cfg.lang = $('cfgLang').value || undefined; if (cfg.lang === 'en' && !cfg.moeda && MOEDA === 'BRL') cfg.moeda = 'PHP'; saveCfg(); location.reload(); };
$('cfgMoeda').onchange = () => { cfg.moeda = $('cfgMoeda').value; saveCfg(); location.reload(); };
if (LANG !== 'pt') { document.querySelectorAll('[data-pt]').forEach(e => e.hidden = true); document.querySelectorAll('[data-en]').forEach(e => e.hidden = false); $('invImpostoRow').hidden = false; }

/* ---------- atualização automática das telas (sem novo APK) ---------- */
const OTA_URL = 'https://murillomayk.github.io/minha-vida-em-dia-web/';
const WV = native ? Cap.registerPlugin('WebView') : null;
const VERSAO_WEB = +(document.querySelector('meta[name=mvd-versao]')?.content || 0);
let otaPronta = null;
const fmtVer = v => v ? String(v).replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2}).*/, '$3/$2/$1 $4:$5') : tr('original do APK');
async function apkBuild() { try { return +(await AppP.getInfo()).build || 0; } catch (e) { return 0; } }
async function procurarAtualizacao(manual) {
  if (!native || !FS || !WV) { if (manual) toast('Disponível no app instalado'); return; }
  try {
    $('otaTag').className = 'tag'; $('otaTag').textContent = tr('Procurando…');
    const man = await (await fetch(OTA_URL + 'version.json?t=' + Date.now(), {cache: 'no-store'})).json();
    const build = await apkBuild();
    if (man.minApk && build && build < man.minApk) {
      $('otaTag').className = 'tag no'; $('otaTag').textContent = tr('Precisa de APK novo');
      $('otaNota').textContent = tr('Esta melhoria mexe na parte do Android. Baixe o APK novo na página de Releases do GitHub e instale por cima.');
      return;
    }
    if (!(man.versao > VERSAO_WEB)) { $('otaTag').className = 'tag ok'; $('otaTag').textContent = tr('Em dia ✓'); if (manual) toast(tr('Você já tem a versão mais nova')); return; }
    if (cfg.otaBaixada === man.versao) { otaPronta = man.versao; mostrarPronta(); return; }
    $('otaTag').textContent = tr('Baixando…');
    const pasta = 'web/' + man.versao;
    for (const arq of man.arquivos) {
      const r = await fetch(OTA_URL + arq + '?v=' + man.versao, {cache: 'no-store'});
      if (!r.ok) throw new Error(arq);
      const texto = await r.text();
      await FS.writeFile({path: pasta + '/' + arq, data: texto, directory: 'DATA', encoding: 'utf8', recursive: true});
    }
    const uri = (await FS.getUri({path: pasta, directory: 'DATA'})).uri.replace(/^file:\/\//, '');
    cfg.otaBaixada = man.versao; cfg.otaPasta = uri; cfg.otaNotas = man.notas || ''; saveCfg();
    otaPronta = man.versao; mostrarPronta();
    // limpa versões antigas baixadas
    try { const d = await FS.readdir({path: 'web', directory: 'DATA'}); for (const f of d.files || []) { const n = f.name || f; if (n !== String(man.versao) && n !== String(VERSAO_WEB)) await FS.rmdir({path: 'web/' + n, directory: 'DATA', recursive: true}).catch(() => {}); } } catch (e) {}
  } catch (e) {
    $('otaTag').className = 'tag'; $('otaTag').textContent = tr('Sem conexão');
    if (manual) toast(tr('Não foi possível procurar atualização agora'));
  }
}
function mostrarPronta() {
  $('otaTag').className = 'tag ok'; $('otaTag').textContent = tr('Nova versão pronta');
  $('otaAplicar').hidden = false;
  $('otaNota').textContent = (cfg.otaNotas ? tr('Novidades') + ': ' + cfg.otaNotas + ' ' : '') + tr('Toque em “Atualizar agora” ou ela entra sozinha na próxima vez que abrir o app.');
  if (!cfg.otaAvisada || cfg.otaAvisada !== otaPronta) {
    cfg.otaAvisada = otaPronta; saveCfg();
    $('otaDlgNota').textContent = (cfg.otaNotas ? cfg.otaNotas + ' ' : '') + tr('Leva só um segundo e seus dados continuam iguais.');
    const abrir = () => { if (document.querySelector('dialog[open]') || !$('trava').hidden) return setTimeout(abrir, 2000); $('fOta').showModal(); };
    abrir();
  }
}
async function aplicarAtualizacao() {
  if (!cfg.otaPasta) return;
  try { await WV.setServerBasePath({path: cfg.otaPasta}); await WV.persistServerBasePath(); } catch (e) { toast(tr('Não foi possível aplicar a atualização')); }
}
$('otaBuscar').onclick = () => procurarAtualizacao(true);
$('otaAplicar').onclick = aplicarAtualizacao;
$('otaDlgOk').onclick = () => { $('fOta').close(); aplicarAtualizacao(); };
(async () => {
  $('otaInfo').textContent = tr('Telas') + ': ' + fmtVer(VERSAO_WEB) + (native ? ' · APK ' + (await apkBuild() || '—') : '');
  // na abertura: se já existe versão baixada e ainda não aplicada, aplica antes de tudo
  if (native && WV && cfg.otaPasta && cfg.otaBaixada > VERSAO_WEB && !sessionStorage.getItem('otaTentou')) {
    sessionStorage.setItem('otaTentou', '1');
    try { await WV.setServerBasePath({path: cfg.otaPasta}); await WV.persistServerBasePath(); return; } catch (e) {}
  }
  if (cfg.otaBaixada && cfg.otaBaixada === VERSAO_WEB && cfg.otaAvisadaAplicada !== VERSAO_WEB) { cfg.otaAvisadaAplicada = VERSAO_WEB; saveCfg(); setTimeout(() => toast(tr('App atualizado ✓') + (cfg.otaNotas ? ' ' + cfg.otaNotas : '')), 1200); }
  setTimeout(() => procurarAtualizacao(false), 5000);
})();
AppP?.addListener('resume', () => setTimeout(() => procurarAtualizacao(false), 3000));

/* ---------- início ---------- */
async function initLeitor() {
  let ok = false;
  try { ok = !!BN && (await BN.isSupported()).supported; } catch (e) {}
  if (!ok) { BN = null; $('rowLeitor').hidden = true; $('boxNotif').hidden = true; }
  if (native) $('versao').textContent = ok ? '(completa)' : '(leve)';
}
render();
initLeitor().then(initNotif).then(() => { puxarNotificacoes(); verPermissoes(); gerarRecorrentes(); agendarLembretes(); render(); if (!cfg.nome && !cfg.nomePerg) { const pedir = () => { if (!$('trava').hidden || document.querySelector('dialog[open]')) return setTimeout(pedir, 1500); $('fNome').showModal(); }; setTimeout(pedir, 600); } });
AppP?.addListener('resume', () => { if (gerarRecorrentes()) render(); });
}
