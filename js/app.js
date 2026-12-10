/* ============================================================
   Fluxo · aplicação
   ============================================================ */
const VIEWS = {
  dashboard: 'Painel',
  transactions: 'Movimentações',
  planning: 'Planejamento',
  goals: 'Metas',
  reports: 'Relatórios',
  settings: 'Ajustes',
};

const App = {
  view: 'dashboard',
  month: currentMonthKey(),
  unlocked: new Set(),
  propagate: true,
  filters: { q: '', type: 'all', cat: '', method: '' },
  exportKind: 'month',

  /** Liga eventos uma única vez (antes do login). */
  setup() {
    let theme = 'dark'; try { theme = localStorage.getItem('fluxo:theme') || 'dark'; } catch (e) { /* ok */ }
    this.applyTheme(theme);
    Charts.bindTooltip();
    FX.cursorGlow();
    document.addEventListener('pointerdown', FX.ripple);

    $$('.nav-item').forEach((b) => b.addEventListener('click', () => this.go(b.dataset.view)));
    $('#prevMonth').onclick = () => this.shiftMonth(-1);
    $('#nextMonth').onclick = () => this.shiftMonth(1);
    $('#fab').onclick = () => TxModal.open();
    $('#themeToggle').onclick = () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      Store.state.profile.theme = next; Store.save(); this.applyTheme(next);
    };
    $('#modalRoot').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) Modal.close(); });
    addEventListener('keydown', (e) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
      if (e.key === 'Escape') Modal.close();
      if (!typing && !e.ctrlKey && !e.metaKey && (e.key === 'n' || e.key === 'N') && $('#modalRoot').hidden && $('#onboard').hidden && $('#auth').hidden && App.started) { e.preventDefault(); TxModal.open(); }
    });
    addEventListener('hashchange', () => { if (this.started) this.fromHash(); });
    addEventListener('resize', () => this.moveIndicator());
  },

  /** Abre o app com os dados já carregados (depois do login ou da demonstração). */
  start() {
    this.started = true;
    $('.app').hidden = false;
    this.applyTheme(Store.state.profile.theme || 'dark');
    this.fromHash();
    if (!Store.state.profile.onboarded) Onboarding.open();
  },

  applyTheme(t) {
    try { localStorage.setItem('fluxo:theme', t); } catch (e) { /* ok */ }
    document.documentElement.dataset.theme = t;
    $('meta[name="theme-color"]').content = t === 'dark' ? '#0b0b12' : '#f3f1ec';
  },

  fromHash() {
    const v = location.hash.replace('#/', '');
    const next = VIEWS[v] ? v : 'dashboard';
    if (next !== this.view) scrollTo({ top: 0 });
    this.view = next;
    this.render();
  },

  go(view) { if (location.hash !== `#/${view}`) location.hash = `#/${view}`; else this.render(); },

  shiftMonth(n) {
    this.month = addMonths(this.month, n);
    const lbl = $('.month-label');
    lbl.classList.remove('slide-l', 'slide-r'); void lbl.offsetWidth;
    lbl.classList.add(n > 0 ? 'slide-l' : 'slide-r');
    this.render();
  },

  isLocked(key = this.month) { return Store.isPast(key) && !this.unlocked.has(key); },

  moveIndicator() {
    const active = $('.nav-item.active'); const ind = $('.nav-indicator');
    if (!active || !ind) return;
    ind.style.width = active.offsetWidth + 'px'; ind.style.height = active.offsetHeight + 'px';
    ind.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
  },

  render() {
    // edições pendentes do planejamento são salvas antes de sair da tela / trocar de mês
    if (this.pendingSave) { const f = this.pendingSave; this.pendingSave = null; f(); }
    const p = Store.state.profile;
    const h = new Date().getHours();
    $('#greetEyebrow').textContent = `${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}${p.name ? ', ' + p.name : ''}`;
    $('#viewTitle').textContent = VIEWS[this.view];
    $('#monthLabel').textContent = monthLabel(this.month);
    const cur = currentMonthKey();
    $('#monthStatus').textContent = this.month === cur ? 'mês atual' : this.month < cur ? '🔒 encerrado' : 'futuro';
    $('#monthStatus').className = this.month < cur ? 'locked' : '';
    $('.month-switch').style.visibility = ['settings', 'goals'].includes(this.view) ? 'hidden' : '';
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === this.view));
    this.moveIndicator();

    const el = $('#view');
    el.innerHTML = Views[this.view]();
    el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
    $$('.card', el).forEach((c, i) => c.style.setProperty('--i', i));
    Views.bind[this.view]?.(el);
    FX.bindAll(el);
    Charts.animate(el);
  },
};

/* ============================================================
   Componentes pequenos
   ============================================================ */
const UI = {
  /** Linha editável do planejamento (renda ou gasto fixo). draft = item novo, ainda não salvo. */
  planRow(kind, it, dis = '', draft = false) {
    const common = `<label class="mini">dia<input type="number" min="1" max="31" value="${it.day || (kind === 'incomes' ? 5 : 10)}" data-f="day" ${dis}/></label>
      <div class="money"><span>R$</span><input inputmode="decimal" value="${moneyInput(it.amount)}" placeholder="0,00" data-f="amount" ${dis} aria-label="Valor"/></div>
      <button class="icon-btn sm danger" data-rm ${dis} aria-label="Remover">✕</button>`;
    return `<div class="prow ${kind === 'fixed' ? 'fixed' : ''} ${draft ? 'draft' : ''}" data-kind="${kind}" data-id="${it.id}" ${draft ? 'data-draft="1"' : ''}>
      <input class="name" value="${esc(it.name)}" placeholder="${kind === 'incomes' ? 'Nome da renda' : 'Nome do gasto'}" data-f="name" ${dis} aria-label="Nome"/>
      ${kind === 'fixed' ? `<select data-f="categoryId" ${dis}>${UI.catOptions('expense', it.categoryId)}</select><select data-f="method" ${dis}>${UI.methodOptions(it.method)}</select>` : ''}
      ${common}${draft ? '<span class="draft-tag">novo</span>' : ''}</div>`;
  },
  catIcon(c, size = '') { return `<span class="cat-ico ${size}" style="--c:${c.color}">${c.icon}</span>`; },
  catOptions(kind, sel) { return Store.cats(kind).map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${c.icon} ${esc(c.name)}</option>`).join(''); },
  methodOptions(sel) { return METHODS.map((m) => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${m.icon} ${m.name}</option>`).join(''); },
  empty(icon, title, text, btn = '') { return `<div class="empty"><div class="empty-ico">${icon}</div><h3>${title}</h3><p>${text}</p>${btn}</div>`; },
  txRow(t) {
    const c = Store.cat(t.splits[0].categoryId); const m = Store.method(t.method);
    const extra = t.splits.length > 1 ? `<span class="tag">+${t.splits.length - 1} categorias</span>` : '';
    const inst = t.installment ? `<span class="tag">${t.installment.i}/${t.installment.n}</span>` : '';
    return `<li class="tx" data-id="${t.id}">
      ${UI.catIcon(c)}
      <div class="tx-main"><b>${esc(t.desc)}</b><span>${esc(c.name)} ${extra} ${inst} · ${m.icon} ${m.name}</span></div>
      <div class="tx-amt ${t.type}">${t.type === 'income' ? '+' : '−'} ${fmt(t.amount)}</div>
      <div class="tx-actions"><button class="icon-btn sm" data-edit="${t.id}" aria-label="Editar">✎</button><button class="icon-btn sm danger" data-del="${t.id}" aria-label="Excluir">✕</button></div>
    </li>`;
  },
  bindTxActions(root) {
    $$('[data-edit]', root).forEach((b) => (b.onclick = () => TxModal.open(Store.state.transactions.find((t) => t.id === b.dataset.edit))));
    $$('[data-del]', root).forEach((b) => (b.onclick = () => deleteTx(b.dataset.del, b.closest('.tx'))));
    // tocar na linha também abre a edição (útil no celular)
    $$('.tx', root).forEach((row) => row.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      TxModal.open(Store.state.transactions.find((t) => t.id === row.dataset.id));
    }));
  },
  ring(ratio, color, size = 120) {
    const r = 46; const c = 2 * Math.PI * r; const v = Math.max(0, Math.min(1, ratio));
    return `<svg class="ring" viewBox="0 0 110 110" width="${size}" height="${size}"><circle cx="55" cy="55" r="${r}" class="ring-track"/>
      <circle cx="55" cy="55" r="${r}" class="ring-val" stroke="${color}" stroke-dasharray="${c}" stroke-dashoffset="${c}" style="--off:${c * (1 - v)}"/></svg>`;
  },
};

function deleteTx(id, rowEl) {
  const t = Store.state.transactions.find((x) => x.id === id);
  if (!t) return;
  const run = (whole) => {
    const removed = whole && t.group ? Store.state.transactions.filter((x) => x.group === t.group) : [t];
    const go = () => {
      Store.removeTransaction(id, whole); App.render();
      FX.toast(whole && removed.length > 1 ? `${removed.length} parcelas excluídas` : 'Movimentação excluída', 'ok', {
        label: 'Desfazer', run: () => { Store.state.transactions.push(...removed); Store.save(); App.render(); },
      });
    };
    if (rowEl) { rowEl.classList.add('leaving'); setTimeout(go, 280); } else go();
  };
  if (t.group) {
    Modal.open(`<h2>Excluir parcela</h2><p class="muted">“${esc(t.desc)}” faz parte de uma compra parcelada.</p>
      <div class="modal-actions"><button class="btn ghost" data-a="one">Só esta parcela</button><button class="btn danger" data-a="all">Todas as parcelas</button></div>`, 'sm');
    $('[data-a="one"]').onclick = () => { Modal.close(); run(false); };
    $('[data-a="all"]').onclick = () => { Modal.close(); run(true); };
  } else run(false);
}

/* ============================================================
   Views
   ============================================================ */
const Views = {
  /* ---------------- PAINEL ---------------- */
  dashboard() {
    const k = App.month; const t = Store.totals(k);
    const hasPlan = t.plan.incomes.length || t.plan.fixed.length;
    const ratio = t.income ? t.available / t.income : 0;
    const state = t.available < 0 ? 'danger' : ratio > 0.3 ? 'ok' : ratio > 0.12 ? 'warn' : 'danger';
    const cur = currentMonthKey(); const days = daysInMonth(k);
    const daysLeft = k === cur ? days - new Date().getDate() + 1 : k > cur ? days : 0;
    const perDay = daysLeft ? Math.max(0, t.available) / daysLeft : 0;
    const varBudget = Math.max(0, t.income - t.fixed);
    const savings = t.income ? t.available / t.income : 0;
    const segW = (v) => (t.income ? Math.max(0, Math.min(100, (v / Math.max(t.income, t.spent)) * 100)) : 0);

    const heroText = k < cur
      ? `Mês encerrado com <b>${fmt(t.available)}</b> ${t.available >= 0 ? 'de sobra' : 'no negativo'}.`
      : t.available < 0
        ? `Atenção: você passou <b>${fmt(-t.available)}</b> do que entra neste mês.`
        : `Você pode gastar <b>${fmt(perDay)}/dia</b> pelos próximos <b>${daysLeft} dias</b>.`;

    const catItems = Object.entries(t.byCategory).map(([id, v]) => ({ ...Store.cat(id), label: Store.cat(id).name, value: v.total }))
      .filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
    const top = catItems.slice(0, 6);
    const rest = sum(catItems.slice(6), (x) => x.value);
    if (rest) top.push({ label: 'Outras', icon: '⋯', color: '#6b6b80', value: rest });

    const budgets = Object.entries(t.plan.budgets).filter(([, v]) => v > 0).map(([id, b]) => {
      const spent = t.byCategory[id]?.variable || 0; const r = spent / b;
      return { c: Store.cat(id), b, spent, r, st: r > 1 ? 'over' : r > 0.8 ? 'warn' : 'ok' };
    }).sort((a, b) => b.r - a.r);

    const recent = [...t.txs].sort((a, b) => b.date.localeCompare(a.date) || 0).slice(0, 7);
    const fixedSorted = [...t.plan.fixed].sort((a, b) => (a.day || 0) - (b.day || 0));

    return `
    ${!hasPlan ? `<div class="banner">✨ Este mês ainda não tem renda cadastrada. <button class="btn sm" onclick="App.go('planning')">Configurar mês</button></div>` : ''}
    <div class="grid">
      <article class="card hero tilt span-12">
        <div class="hero-orb">${Charts.orb(ratio, state)}
          <div class="orb-center"><small>sobrando</small><strong data-count="${Math.max(0, ratio * 100)}" data-format="pct">0%</strong><span>da renda</span></div>
        </div>
        <div class="hero-info">
          <p class="eyebrow">Disponível em ${monthLabel(k).toLowerCase()}</p>
          <h2 class="big ${t.available < 0 ? 'neg' : ''}" data-count="${t.available}">${fmt(0)}</h2>
          <p class="hero-sub">${heroText}</p>
          <div class="stack-bar" aria-hidden="true">
            <span class="sb fixed" style="--w:${segW(t.fixed)}%"></span>
            <span class="sb var" style="--w:${segW(t.variable)}%"></span>
          </div>
          <div class="legend"><span><i class="dot fixed"></i>Fixos ${fmt(t.fixed)}</span><span><i class="dot var"></i>Variáveis ${fmt(t.variable)}</span><span><i class="dot free"></i>Livre ${fmt(Math.max(0, t.available))}</span></div>
          <div class="hero-actions">
            <button class="btn primary" onclick="TxModal.open()">＋ Novo gasto</button>
            <button class="btn ghost" onclick="TxModal.open(null,'income')">↗ Entrada extra</button>
            <button class="btn ghost" onclick="App.go('planning')">Editar renda e fixos</button>
          </div>
        </div>
        <div class="kpis">
          <div class="kpi"><span>Renda do mês</span><strong data-count="${t.income}">—</strong><small>${t.extraIncome ? `inclui ${fmt(t.extraIncome)} extra` : `${t.plan.incomes.length} fonte(s)`}</small></div>
          <div class="kpi"><span>Gastos fixos</span><strong data-count="${t.fixed}">—</strong><small>${fmt(t.fixedPaid)} já pagos</small></div>
          <div class="kpi"><span>Gastos variáveis</span><strong data-count="${t.variable}">—</strong><small>${t.txs.filter((x) => x.type === 'expense').length} lançamentos</small></div>
          <div class="kpi"><span>Taxa de economia</span><strong data-count="${Math.round(savings * 100)}" data-format="pct">—</strong><small>${savings >= 0.2 ? 'mandando bem 🔥' : savings >= 0 ? 'meta saudável: 20%' : 'no vermelho'}</small></div>
        </div>
      </article>

      <article class="card span-8">
        <header class="card-h"><div><h3>Ritmo de gastos</h3><p class="muted">Variáveis acumulados vs. o que sobra depois dos fixos (${fmt(varBudget)})</p></div></header>
        <div class="chart-wrap">${Charts.pace(k, t.txs, varBudget)}</div>
      </article>

      <article class="card span-4">
        <header class="card-h"><div><h3>Para onde foi</h3><p class="muted">Fixos + variáveis por categoria</p></div></header>
        ${top.length ? `<div class="donut-wrap">${Charts.donut(top, 'total gasto', fmtShort(t.spent))}</div>
        <ul class="legend-list">${top.map((x) => `<li><i style="background:${x.color}"></i>${x.icon} ${esc(x.label)}<b>${fmt(x.value)}</b></li>`).join('')}</ul>`
        : UI.empty('🫙', 'Nada por aqui', 'Cadastre gastos para ver a divisão.')}
      </article>

      <article class="card span-4">
        <header class="card-h"><div><h3>Orçamentos</h3><p class="muted">Limites por categoria</p></div><button class="link" onclick="App.go('planning')">editar</button></header>
        ${budgets.length ? `<ul class="budgets">${budgets.map((b) => `
          <li class="${b.st}"><div class="b-top">${UI.catIcon(b.c, 'sm')}<span>${esc(b.c.name)}</span><b>${fmt(b.spent)} <small>/ ${fmt(b.b)}</small></b></div>
          <div class="meter"><span style="--w:${Math.min(100, b.r * 100)}%"></span></div></li>`).join('')}</ul>`
        : UI.empty('🎯', 'Sem limites ainda', 'Defina quanto quer gastar em mercado, Uber, lazer…', `<button class="btn sm" onclick="App.go('planning')">Definir orçamentos</button>`)}
      </article>

      <article class="card span-4">
        <header class="card-h"><div><h3>Insights</h3><p class="muted">Leitura automática do seu mês</p></div></header>
        <ul class="insights">${Views.insights(k, t).map((i) => `<li class="${i.tone || ''}"><span>${i.icon}</span><p>${i.text}</p></li>`).join('')}</ul>
      </article>

      <article class="card span-4">
        <header class="card-h"><div><h3>Contas fixas</h3><p class="muted">Marque o que já foi pago</p></div></header>
        ${fixedSorted.length ? `<ul class="fixed-list">${fixedSorted.map((f) => `
          <li class="${f.paid ? 'paid' : ''}"><label class="check"><input type="checkbox" data-paid="${f.id}" ${f.paid ? 'checked' : ''}/><span class="box"></span></label>
          <div><b>${esc(f.name)}</b><small>dia ${f.day || '—'} · ${Store.cat(f.categoryId).icon} ${esc(Store.cat(f.categoryId).name)}</small></div><strong>${fmt(f.amount)}</strong></li>`).join('')}</ul>`
        : UI.empty('🧾', 'Nenhum gasto fixo', 'Aluguel, internet, academia… cadastre no planejamento.')}
      </article>

      <article class="card span-12">
        <header class="card-h"><div><h3>Últimas movimentações</h3><p class="muted">${t.txs.length} no mês</p></div><button class="link" onclick="App.go('transactions')">ver todas →</button></header>
        ${recent.length ? `<ul class="tx-list">${recent.map(UI.txRow).join('')}</ul>` : UI.empty('🌱', 'Mês zerado', 'Aperte <kbd>N</kbd> ou o botão + para lançar o primeiro gasto.')}
      </article>
    </div>`;
  },

  insights(k, t) {
    const out = [];
    const cur = currentMonthKey();
    const days = daysInMonth(k);
    const today = k === cur ? new Date().getDate() : k < cur ? days : 0;
    const varBudget = Math.max(0, t.income - t.fixed);

    if (today && t.variable) {
      const proj = (t.variable / today) * days;
      if (k === cur) {
        out.push(proj > varBudget
          ? { icon: '📉', tone: 'bad', text: `No ritmo atual você termina o mês gastando <b>${fmt(proj)}</b> em variáveis — <b>${fmt(proj - varBudget)}</b> acima do que sobra.` }
          : { icon: '🚀', tone: 'good', text: `Projeção de fim de mês: <b>${fmt(proj)}</b> em variáveis. Sobram uns <b>${fmt(varBudget - proj)}</b>.` });
      }
    }
    // comparação com o mês anterior até o mesmo dia
    const prevK = addMonths(k, -1);
    if (today) {
      const prevTx = Store.txInMonth(prevK).filter((x) => x.type === 'expense' && parseISO(x.date).getDate() <= today);
      const prevV = sum(prevTx, (x) => x.amount);
      if (prevV > 0 && t.variable > 0) {
        const d = (t.variable - prevV) / prevV;
        if (Math.abs(d) > 0.05) out.push({ icon: d > 0 ? '🔺' : '🔻', tone: d > 0 ? 'bad' : 'good', text: `Até o dia ${today}, você gastou <b>${Math.round(Math.abs(d) * 100)}% ${d > 0 ? 'a mais' : 'a menos'}</b> que em ${MONTHS[parseISO(prevK + '-01').getMonth()]}.` });
      }
    }
    const vars = Object.entries(t.byCategory).filter(([, v]) => v.variable > 0).sort((a, b) => b[1].variable - a[1].variable);
    if (vars[0]) { const c = Store.cat(vars[0][0]); out.push({ icon: c.icon, text: `<b>${esc(c.name)}</b> lidera seus gastos variáveis: <b>${fmt(vars[0][1].variable)}</b> (${pct(vars[0][1].variable / t.variable)}).` }); }
    const over = Object.entries(t.plan.budgets).filter(([id, b]) => b > 0 && (t.byCategory[id]?.variable || 0) > b);
    if (over.length) out.push({ icon: '⚠️', tone: 'bad', text: `Orçamento estourado em <b>${over.map(([id]) => esc(Store.cat(id).name)).join(', ')}</b>.` });
    const credit = t.byMethod.credito || 0;
    if (credit > 0) out.push({ icon: '💳', text: `<b>${fmt(credit)}</b> foram no cartão de crédito este mês${t.variable ? ` (${pct(credit / t.variable)} dos variáveis)` : ''}.` });
    const pending = t.plan.fixed.filter((f) => !f.paid);
    if (k === cur && pending.length) out.push({ icon: '🗓️', text: `${pending.length} conta(s) fixa(s) ainda em aberto, somando <b>${fmt(sum(pending, (f) => f.amount))}</b>.` });
    if (!out.length) out.push({ icon: '💡', text: 'Lance alguns gastos e eu começo a apontar padrões, projeções e alertas aqui.' });
    return out.slice(0, 4);
  },

  /* ---------------- MOVIMENTAÇÕES ---------------- */
  transactions() {
    const f = App.filters; const k = App.month;
    let list = Store.txInMonth(k);
    if (f.type !== 'all') list = list.filter((t) => t.type === f.type);
    if (f.cat) list = list.filter((t) => t.splits.some((s) => s.categoryId === f.cat));
    if (f.method) list = list.filter((t) => t.method === f.method);
    if (f.q) { const q = f.q.toLowerCase(); list = list.filter((t) => t.desc.toLowerCase().includes(q) || t.splits.some((s) => Store.cat(s.categoryId).name.toLowerCase().includes(q))); }
    list.sort((a, b) => b.date.localeCompare(a.date));
    const outT = sum(list.filter((t) => t.type === 'expense'), (t) => t.amount);
    const inT = sum(list.filter((t) => t.type === 'income'), (t) => t.amount);
    const groups = {};
    list.forEach((t) => (groups[t.date] = groups[t.date] || []).push(t));

    return `<div class="grid">
      <article class="card span-12 filters">
        <div class="search"><span>⌕</span><input id="fq" placeholder="Buscar por descrição ou categoria…" value="${esc(f.q)}"/></div>
        <div class="seg" id="ftype">${[['all', 'Tudo'], ['expense', 'Saídas'], ['income', 'Entradas']].map(([v, l]) => `<button class="${f.type === v ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div>
        <select id="fcat"><option value="">Todas as categorias</option>${UI.catOptions(null, f.cat)}</select>
        <select id="fmethod"><option value="">Todas as formas</option>${UI.methodOptions(f.method)}</select>
      </article>
      <div class="pills span-12">
        <div class="pill out"><span>Saídas</span><b data-count="${outT}">—</b></div>
        <div class="pill in"><span>Entradas extras</span><b data-count="${inT}">—</b></div>
        <div class="pill"><span>Lançamentos</span><b>${list.length}</b></div>
        <p class="muted small">Gastos fixos ficam em <a href="#/planning">Planejamento</a>.</p>
      </div>
      <article class="card span-12">
        ${list.length ? Object.entries(groups).map(([d, ts]) => `
          <div class="day-group"><h4>${WEEKDAYS[parseISO(d).getDay()]}, ${dateLabel(d)} <span>${fmt(sum(ts, (t) => (t.type === 'expense' ? -t.amount : t.amount)))}</span></h4>
          <ul class="tx-list">${ts.map(UI.txRow).join('')}</ul></div>`).join('')
        : UI.empty('🔍', 'Nenhuma movimentação', 'Nada encontrado com esses filtros neste mês.', `<button class="btn sm primary" onclick="TxModal.open()">＋ Lançar agora</button>`)}
      </article></div>`;
  },

  /* ---------------- PLANEJAMENTO ---------------- */
  planning() {
    const k = App.month; const plan = Store.plan(k); const locked = App.isLocked(k);
    const dis = locked ? 'disabled' : '';
    const t = Store.totals(k);
    const incomeRow = (i) => UI.planRow('incomes', i, dis);
    const fixedRow = (f) => UI.planRow('fixed', f, dis);

    return `
    ${locked ? `<div class="banner lock">🔒 <span><b>${monthLabel(k)}</b> já acabou — os valores estão congelados e não mudam quando você altera outros meses.</span> <button class="btn sm ghost" id="unlock">Editar mesmo assim</button></div>` : ''}
    <div class="grid">
      <div class="plan-summary span-12">
        <div class="ps"><span>Renda planejada</span><b id="psInc">${fmt(t.plannedIncome)}</b></div>
        <span class="op">−</span>
        <div class="ps"><span>Gastos fixos</span><b id="psFix">${fmt(t.fixed)}</b></div>
        <span class="op">=</span>
        <div class="ps hl"><span>Sobra para o variável</span><b id="psFree">${fmt(t.plannedIncome - t.fixed)}</b></div>
        ${!Store.isPast(k) ? `<label class="switch"><input type="checkbox" id="propagate" ${App.propagate ? 'checked' : ''}/><span class="sw"></span>Aplicar mudanças também aos meses seguintes</label>` : ''}
      </div>

      <article class="card span-6">
        <header class="card-h"><div><h3>💼 Renda</h3><p class="muted">Salário, pró-labore, pensão… o que entra todo mês</p></div></header>
        <div class="plist" data-list="incomes">${plan.incomes.map(incomeRow).join('') || '<p class="muted center">Nenhuma renda ainda.</p>'}</div>
        <button class="btn ghost add" data-add="incomes" ${dis}>＋ Adicionar renda</button>
      </article>

      <article class="card span-6">
        <header class="card-h"><div><h3>🎯 Orçamento por categoria</h3><p class="muted">Limite mensal para gastos variáveis (opcional)</p></div></header>
        <div class="budget-grid">${Store.cats('expense').map((c) => `
          <label class="bg-item">${UI.catIcon(c, 'sm')}<span>${esc(c.name)}</span>
          <div class="money sm"><span>R$</span><input inputmode="decimal" placeholder="—" value="${moneyInput(plan.budgets[c.id] || 0)}" data-budget="${c.id}" ${dis}/></div></label>`).join('')}
        </div>
      </article>

      <article class="card span-12">
        <header class="card-h"><div><h3>🧾 Gastos fixos</h3><p class="muted">Contas que se repetem todo mês. Um mês novo começa com a mesma lista.</p></div></header>
        ${!locked && plan.fixed.length ? '<p class="muted small hint">✎ Clique em qualquer campo para editar e depois em <b>Salvar alterações</b> (ou aperte Enter).</p>' : ''}
        <div class="plist" data-list="fixed">${plan.fixed.map(fixedRow).join('') || '<p class="muted center">Nenhum gasto fixo ainda.</p>'}</div>
        <div class="quick">${!locked ? ['🏠 Aluguel', '💡 Energia', '🚿 Água', '🌐 Internet', '📱 Celular', '🏋️ Academia', '📺 Streaming', '🩺 Plano de saúde', '🎓 Faculdade'].map((q) => `<button class="chip" data-quick="${q}">${q}</button>`).join('') : ''}</div>
        <button class="btn ghost add" data-add="fixed" ${dis}>＋ Adicionar gasto fixo</button>
      </article>
    </div>
    <div class="save-bar" id="saveBar" hidden role="status">
      <span class="save-dot"></span><span id="saveCount">Alterações não salvas</span>
      <button class="btn ghost sm" id="discardBtn">Descartar</button>
      <button class="btn primary" id="saveBtn">✓ Salvar<span class="hide-sm"> alterações</span></button>
    </div>`;
  },

  /* ---------------- METAS ---------------- */
  goals() {
    const gs = Store.state.goals;
    return `<div class="grid goals">
      ${gs.map((g) => {
        const r = g.target ? g.saved / g.target : 0;
        return `<article class="card span-4 goal ${r >= 1 ? 'done' : ''}" style="--c:${g.color}">
          <div class="goal-ring">${UI.ring(r, g.color, 132)}<span class="goal-ico">${g.icon}</span></div>
          <h3>${esc(g.name)}</h3>
          <p class="goal-val"><b data-count="${g.saved}">—</b> <span>de ${fmt(g.target)}</span></p>
          <p class="muted small">${r >= 1 ? '🎉 Meta batida!' : `Faltam ${fmt(g.target - g.saved)} · ${pct(r)}`}${g.deadline ? ` · até ${dateBR(g.deadline)}` : ''}</p>
          <div class="goal-actions"><button class="btn primary sm" data-dep="${g.id}">＋ Guardar</button><button class="btn ghost sm" data-wd="${g.id}">Retirar</button><button class="icon-btn sm danger" data-gdel="${g.id}" aria-label="Excluir meta">✕</button></div>
        </article>`;
      }).join('')}
      <button class="card span-4 goal-new" id="newGoal"><span>＋</span><b>Nova meta</b><small>Reserva, viagem, carro novo…</small></button>
    </div>`;
  },

  /* ---------------- RELATÓRIOS ---------------- */
  reports() {
    const year = App.month.slice(0, 4);
    const cur = currentMonthKey();
    const rows = Array.from({ length: 12 }, (_, i) => {
      const k = `${year}-${pad(i + 1)}`; const t = Store.totals(k);
      return { label: monthLabel(k), short: MONTHS_SHORT[i], income: t.income, spent: t.spent, current: k === cur };
    });
    const yi = sum(rows, (r) => r.income), ys = sum(rows, (r) => r.spent);
    const kinds = [['month', '📅', 'Mensal'], ['week', '🗓️', 'Semanal'], ['range', '↔️', 'Período'], ['year', '📆', 'Anual']];
    const wk = weekRange(App.month === cur ? todayISO() : `${App.month}-01`);
    const forms = {
      month: `<label>Mês<input type="month" id="exMonth" value="${App.month}"/></label>`,
      week: `<label>Qualquer dia da semana<input type="date" id="exWeek" value="${wk.from}"/></label><p class="muted small" id="exWeekLbl">Semana de ${dateBR(wk.from)} a ${dateBR(wk.to)}</p>`,
      range: `<label>De<input type="date" id="exFrom" value="${App.month}-01"/></label><label>Até<input type="date" id="exTo" value="${App.month}-${pad(daysInMonth(App.month))}"/></label>`,
      year: `<label>Ano<input type="number" id="exYear" min="2000" max="2100" value="${year}"/></label>`,
    };
    return `<div class="grid">
      <article class="card span-5 export">
        <header class="card-h"><div><h3>Exportar planilha</h3><p class="muted">Excel com resumo, movimentações, categorias e formas de pagamento</p></div></header>
        <div class="ex-kinds">${kinds.map(([v, i, l]) => `<button class="ex-kind ${App.exportKind === v ? 'on' : ''}" data-kind="${v}"><span>${i}</span>${l}</button>`).join('')}</div>
        <div class="ex-form">${forms[App.exportKind]}</div>
        <div class="ex-actions"><button class="btn primary" id="exXlsx">⤓ Baixar .xlsx</button><button class="btn ghost" id="exCsv">.csv</button></div>
        <p class="muted small">A planilha anual inclui uma aba “Mês a mês”. Valores fixos entram na data de vencimento.</p>
      </article>
      <article class="card span-7">
        <header class="card-h"><div><h3>${year} mês a mês</h3><p class="muted">Entradas <b class="c-in">${fmt(yi)}</b> · Saídas <b class="c-out">${fmt(ys)}</b> · Saldo <b>${fmt(yi - ys)}</b></p></div>
        <div class="legend"><span><i class="dot inc"></i>Entradas</span><span><i class="dot out"></i>Saídas</span></div></header>
        <div class="chart-wrap">${Charts.year(rows)}</div>
      </article>
      <article class="card span-12">
        <header class="card-h"><div><h3>Mapa de calor dos gastos variáveis</h3><p class="muted">Cada quadradinho é um dia de ${year}. Quanto mais forte, mais você gastou.</p></div>
        <div class="legend hm-legend">menos <i class="hm l0"></i><i class="hm l1"></i><i class="hm l2"></i><i class="hm l3"></i><i class="hm l4"></i> mais</div></header>
        <div class="hm-scroll">${Charts.heatmap(year, Store.state.transactions)}</div>
      </article>
    </div>`;
  },

  /* ---------------- AJUSTES ---------------- */
  settings() {
    const p = Store.state.profile;
    return `<div class="grid">
      <article class="card span-6">
        <header class="card-h"><div><h3>Perfil</h3></div></header>
        <label class="field">Como quer ser chamado(a)?<input id="sName" value="${esc(p.name)}" placeholder="Seu nome"/></label>
        <div class="row-gap"><button class="btn" id="sTheme">${document.documentElement.dataset.theme === 'dark' ? '☀️ Tema claro' : '🌙 Tema escuro'}</button>
        <button class="btn ghost" id="sOnboard">Refazer configuração inicial</button></div>
      </article>
      <article class="card span-6">
        <header class="card-h"><div><h3>Conta</h3><p class="muted">${Cloud.mode === 'user' ? 'Seus dados ficam salvos na nuvem e aparecem em qualquer aparelho em que você entrar.' : 'Você está na demonstração. Crie uma conta para salvar seus dados na nuvem.'}</p></div></header>
        <div class="account">${Cloud.accountHTML()}</div>
      </article>
      <article class="card span-6">
        <header class="card-h"><div><h3>Seus dados</h3><p class="muted">Baixe um backup de vez em quando, por segurança.</p></div></header>
        <div class="row-gap"><button class="btn" id="sBackup">⤓ Baixar backup (.json)</button>
        <label class="btn ghost file">⤒ Restaurar backup<input type="file" accept="application/json,.json" id="sRestore" hidden/></label></div>
        <div class="row-gap"><button class="btn ghost" id="sDemo">🎲 Carregar dados de exemplo</button><button class="btn danger" id="sReset">Apagar tudo</button></div>
      </article>
      <article class="card span-12">
        <header class="card-h"><div><h3>Categorias</h3><p class="muted">Crie as suas — elas aparecem no cadastro de gastos e nos relatórios</p></div></header>
        <div class="cat-grid">${Store.state.categories.map((c) => `
          <div class="cat-item" style="--c:${c.color}">${UI.catIcon(c)}<div><b>${esc(c.name)}</b><small>${c.kind === 'income' ? 'entrada' : 'saída'}</small></div>
          ${DEFAULT_CATEGORIES.some((d) => d.id === c.id) ? '' : `<button class="icon-btn sm danger" data-cdel="${c.id}" aria-label="Excluir categoria">✕</button>`}</div>`).join('')}
        </div>
        <form class="cat-new" id="catForm">
          <input name="icon" maxlength="4" placeholder="🙂" class="emoji" required/>
          <input name="name" placeholder="Nome da categoria" required/>
          <input name="color" type="color" value="#5ad1ff"/>
          <select name="kind"><option value="expense">Saída</option><option value="income">Entrada</option></select>
          <button class="btn primary">Adicionar</button>
        </form>
      </article>
    </div>`;
  },
};

/* ============================================================
   Bindings de cada view
   ============================================================ */
Views.bind = {
  dashboard(root) {
    UI.bindTxActions(root);
    $$('[data-paid]', root).forEach((cb) => cb.addEventListener('change', () => {
      Store.editPlan(App.month, (p) => { const f = p.fixed.find((x) => x.id === cb.dataset.paid); if (f) f.paid = cb.checked; }, false);
      cb.closest('li').classList.toggle('paid', cb.checked);
      if (cb.checked) FX.toast('Conta marcada como paga ✓');
    }));
  },

  transactions(root) {
    UI.bindTxActions(root);
    const f = App.filters;
    const q = $('#fq', root);
    let deb;
    q.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => { f.q = q.value; App.render(); const n = $('#fq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 220); });
    $$('#ftype button', root).forEach((b) => (b.onclick = () => { f.type = b.dataset.v; App.render(); }));
    $('#fcat', root).onchange = (e) => { f.cat = e.target.value; App.render(); };
    $('#fmethod', root).onchange = (e) => { f.method = e.target.value; App.render(); };
  },

  planning(root) {
    const k = App.month;
    const prop = () => App.propagate && !Store.isPast(k);
    const refresh = () => {
      const t = Store.totals(k);
      $('#psInc').textContent = fmt(t.plannedIncome); $('#psFix').textContent = fmt(t.fixed); $('#psFree').textContent = fmt(t.plannedIncome - t.fixed);
    };
    $('#unlock', root)?.addEventListener('click', () => {
      Modal.confirm('Editar mês encerrado?', `Mudanças em ${monthLabel(k)} alteram só aquele mês — nenhum outro é afetado.`, 'Desbloquear', () => { App.unlocked.add(k); App.render(); });
    });
    $('#propagate', root)?.addEventListener('change', (e) => { App.propagate = e.target.checked; });

    /* ---- edições ficam pendentes até clicar em "Salvar alterações" ---- */
    const pending = new Map(); // chave "kind|id|campo" ou "budget|catId" -> {input}
    const bar = $('#saveBar');
    const preview = () => {
      const tot = (kind) => sum($$(`.prow[data-kind="${kind}"] [data-f="amount"]`, root), (i) => parseMoney(i.value));
      const inc = tot('incomes'), fix = tot('fixed');
      $('#psInc').textContent = fmt(inc); $('#psFix').textContent = fmt(fix); $('#psFree').textContent = fmt(inc - fix);
    };
    // itens novos (rascunhos) só existem na tela até clicar em Salvar — descartar some com eles
    const drafts = () => $$('.prow[data-draft]', root);
    const showBar = () => {
      const n = pending.size + drafts().length;
      bar.hidden = n === 0;
      $('#saveCount').textContent = n === 1 ? '1 alteração não salva' : `${n} alterações não salvas`;
      if (n === 0) App.pendingSave = null;
    };
    const touch = () => { App.pendingSave = autosave; preview(); showBar(); }; // salva sozinho se sair da tela ou trocar de mês
    const mark = (inp, key) => {
      if (!inp.closest('[data-draft]')) pending.set(key, inp);
      inp.classList.add('dirty'); inp.closest('.prow, .bg-item')?.classList.add('dirty');
      touch();
    };
    const bindRow = (row) => {
      $$('input, select', row).forEach((inp) => {
        const key = `${row.dataset.kind}|${row.dataset.id}|${inp.dataset.f}`;
        inp.addEventListener('input', () => mark(inp, key));
        inp.addEventListener('change', () => mark(inp, key));
      });
      $('[data-rm]', row).onclick = () => removeRow(row);
    };
    $$('.prow', root).forEach(bindRow);
    $$('[data-budget]', root).forEach((inp) => {
      const key = `budget|${inp.dataset.budget}`;
      inp.addEventListener('input', () => mark(inp, key));
    });
    const readDraft = (row) => {
      const v = (f) => $(`[data-f="${f}"]`, row)?.value ?? '';
      const kind = row.dataset.kind;
      const item = {
        id: row.dataset.id,
        name: v('name').trim() || (kind === 'incomes' ? 'Renda' : 'Gasto fixo'),
        amount: parseMoney(v('amount')),
        day: Math.min(31, Math.max(1, parseInt(v('day'), 10) || 1)),
      };
      if (kind === 'fixed') Object.assign(item, { categoryId: v('categoryId') || 'outros', method: v('method') || 'boleto', paid: false });
      else item.categoryId = 'salario';
      return { kind, item };
    };
    const save = (silent = false, noRender = false) => {
      const draftRows = drafts();
      if (!pending.size && !draftRows.length) return false;
      const news = draftRows.map(readDraft);
      const valid = news.filter((n) => n.item.amount > 0);
      const skipped = news.length - valid.length;
      const edits = [...pending.entries()].map(([key, inp]) => {
        const [kind, id, field] = key.split('|');
        let val = inp.value;
        if (kind === 'budget') { val = parseMoney(val); inp.value = moneyInput(val); return { kind, id, val }; }
        if (field === 'amount') { val = parseMoney(val); inp.value = moneyInput(val); }
        if (field === 'day') { val = Math.min(31, Math.max(1, parseInt(val, 10) || 1)); inp.value = val; }
        if (field === 'name') val = val.trim() || (kind === 'incomes' ? 'Renda' : 'Gasto fixo');
        return { kind, id, field, val };
      });
      Store.editPlan(k, (p) => {
        edits.forEach((e) => {
          if (e.kind === 'budget') { if (e.val > 0) p.budgets[e.id] = e.val; else delete p.budgets[e.id]; return; }
          const it = p[e.kind].find((x) => x.id === e.id); if (it) it[e.field] = e.val;
        });
        valid.forEach((n) => { if (!p[n.kind].some((x) => x.id === n.item.id)) p[n.kind].push({ ...n.item }); });
      }, prop());
      pending.clear(); App.pendingSave = null;
      if (skipped) FX.toast(`${skipped} item(ns) novo(s) sem valor não foram salvos`, 'err');
      if (!silent) FX.toast(`Alterações salvas em ${monthLabel(k)} ✓`);
      if (draftRows.length) { if (!noRender) App.render(); return true; } // itens novos: redesenha a lista já salva
      $$('.dirty', root).forEach((el) => { el.classList.remove('dirty'); if (el.tagName === 'INPUT' || el.tagName === 'SELECT') { el.classList.add('saved'); setTimeout(() => el.classList.remove('saved'), 900); } });
      bar.hidden = true; refresh();
      return true;
    };
    function autosave() { if (save(true, true)) FX.toast('Alterações do planejamento salvas ✓'); }
    App.pendingSave = null;
    $('#saveBtn').onclick = () => save();
    $('#discardBtn').onclick = () => { pending.clear(); App.pendingSave = null; App.render(); FX.toast('Alterações descartadas'); };
    root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.prow input, [data-budget]')) { e.preventDefault(); save(); } });

    function removeRow(row) {
      const kind = row.dataset.kind; const id = row.dataset.id;
      row.classList.add('leaving');
      if (row.dataset.draft) { // rascunho: só some da tela
        setTimeout(() => { row.remove(); preview(); showBar(); }, 250);
        return;
      }
      save(true, true);
      setTimeout(() => { Store.editPlan(k, (p) => { p[kind] = p[kind].filter((x) => x.id !== id); }, prop()); App.render(); FX.toast('Item removido'); }, 250);
    }
    const addItem = (kind, preset = {}) => {
      const item = kind === 'incomes'
        ? { id: uid(), name: preset.name || '', amount: 0, day: 5 }
        : { id: uid(), name: preset.name || '', amount: 0, day: 10, categoryId: preset.categoryId || 'outros', method: 'boleto' };
      const list = $(`[data-list="${kind}"]`, root);
      list.querySelector(':scope > p.muted')?.remove();
      list.insertAdjacentHTML('beforeend', UI.planRow(kind, item, '', true));
      const row = list.lastElementChild; row.classList.add('new');
      bindRow(row); touch();
      const target = $(`[data-f="${preset.name ? 'amount' : 'name'}"]`, row); target?.focus(); target?.select?.();
    };
    $$('[data-add]', root).forEach((b) => (b.onclick = () => addItem(b.dataset.add)));
    const quickCat = { Aluguel: 'moradia', Energia: 'contas', 'Água': 'contas', Internet: 'contas', Celular: 'contas', Academia: 'saude', Streaming: 'assinaturas', 'Plano de saúde': 'saude', Faculdade: 'educacao' };
    $$('[data-quick]', root).forEach((b) => (b.onclick = () => { const name = b.dataset.quick.split(' ').slice(1).join(' '); addItem('fixed', { name, categoryId: quickCat[name] }); }));
  },

  goals(root) {
    $('#newGoal', root).onclick = () => GoalModal.open();
    $$('[data-dep]', root).forEach((b) => (b.onclick = () => GoalModal.deposit(b.dataset.dep, 1)));
    $$('[data-wd]', root).forEach((b) => (b.onclick = () => GoalModal.deposit(b.dataset.wd, -1)));
    $$('[data-gdel]', root).forEach((b) => (b.onclick = () => Modal.confirm('Excluir meta?', 'O valor guardado não volta para o saldo automaticamente.', 'Excluir', () => { Store.removeGoal(b.dataset.gdel); App.render(); }, true)));
    requestAnimationFrame(() => requestAnimationFrame(() => $$('.ring-val', root).forEach((c) => (c.style.strokeDashoffset = c.style.getPropertyValue('--off')))));
  },

  reports(root) {
    $$('.ex-kind', root).forEach((b) => (b.onclick = () => { App.exportKind = b.dataset.kind; App.render(); }));
    $('#exWeek', root)?.addEventListener('change', (e) => { const w = weekRange(e.target.value); $('#exWeekLbl').textContent = `Semana de ${dateBR(w.from)} a ${dateBR(w.to)}`; });
    const period = () => {
      switch (App.exportKind) {
        case 'week': return Exporter.week($('#exWeek').value || todayISO());
        case 'range': return Exporter.range($('#exFrom').value, $('#exTo').value);
        case 'year': return Exporter.year(String($('#exYear').value || App.month.slice(0, 4)));
        default: return Exporter.month($('#exMonth').value || App.month);
      }
    };
    const run = (fmtType, btn) => {
      try {
        const p = period();
        const used = Exporter.download(p, fmtType);
        FX.toast(used === 'xlsx' ? `Planilha “${p.label}” baixada` : `CSV “${p.label}” baixado${fmtType === 'xlsx' ? ' (Excel offline, usei CSV)' : ''}`);
        const r = btn.getBoundingClientRect(); FX.confetti(r.left + r.width / 2, r.top);
      } catch (e) { console.error(e); FX.toast('Não consegui gerar a planilha', 'err'); }
    };
    $('#exXlsx', root).onclick = (e) => run('xlsx', e.currentTarget);
    $('#exCsv', root).onclick = (e) => run('csv', e.currentTarget);
  },

  settings(root) {
    $('#sName', root).addEventListener('change', (e) => { Store.state.profile.name = e.target.value.trim(); Store.save(); App.render(); FX.toast('Nome atualizado'); });
    $('#sTheme', root).onclick = () => { $('#themeToggle').click(); App.render(); };
    $('#sOnboard', root).onclick = () => Onboarding.open();
    $('#sBackup', root).onclick = () => {
      const blob = new Blob([Store.exportJSON()], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `fluxo-backup-${todayISO()}.json`; a.click();
      FX.toast('Backup baixado');
    };
    $('#sRestore', root).onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { Store.importJSON(await file.text()); App.applyTheme(Store.state.profile.theme || 'dark'); App.render(); FX.toast('Backup restaurado ✓'); }
      catch (err) { FX.toast('Arquivo de backup inválido', 'err'); }
    };
    $('#sDemo', root).onclick = () => Modal.confirm('Carregar exemplo?', 'Isso substitui seus dados atuais por 6 meses de dados fictícios. Baixe um backup antes, se precisar.', 'Carregar', () => { Store.seedDemo(Store.state.profile.name || 'Visitante'); App.go('dashboard'); FX.confetti(); }, true);
    $('#sReset', root).onclick = () => Modal.confirm('Apagar tudo?', 'Todas as movimentações, meses, metas e categorias criadas serão apagadas' + (Cloud.mode === 'user' ? ' da sua conta' : ' deste navegador') + '. Não dá para desfazer.', 'Apagar tudo', () => { Store.reset(); App.month = currentMonthKey(); App.render(); Onboarding.open(); }, true);
    $$('[data-cdel]', root).forEach((b) => (b.onclick = () => {
      const id = b.dataset.cdel;
      const used = Store.state.transactions.some((t) => t.splits.some((s) => s.categoryId === id));
      Modal.confirm('Excluir categoria?', used ? 'Ela está em uso: as movimentações antigas passam a aparecer como “Sem categoria”.' : 'Ela ainda não foi usada.', 'Excluir', () => {
        Store.state.categories = Store.state.categories.filter((c) => c.id !== id); Store.save(); App.render();
      }, true);
    }));
    $('#catForm', root).onsubmit = (e) => {
      e.preventDefault(); const d = Object.fromEntries(new FormData(e.target));
      Store.state.categories.push({ id: 'c_' + uid(), name: d.name.trim(), icon: d.icon.trim() || '•', color: d.color, kind: d.kind });
      Store.save(); App.render(); FX.toast(`Categoria “${d.name}” criada`);
    };
  },
};

/* ============================================================
   Modal genérico
   ============================================================ */
const Modal = {
  open(html, size = '') {
    const root = $('#modalRoot'); const m = $('#modal');
    m.className = `modal ${size}`; m.innerHTML = `<button class="icon-btn modal-x" data-close aria-label="Fechar">✕</button>${html}`;
    root.hidden = false; requestAnimationFrame(() => root.classList.add('open'));
    FX.bindMagnetic(m);
    setTimeout(() => $('[autofocus]', m)?.focus(), 60);
  },
  close() {
    const root = $('#modalRoot'); if (root.hidden) return;
    root.classList.remove('open'); setTimeout(() => { root.hidden = true; $('#modal').innerHTML = ''; }, 260);
  },
  confirm(title, text, okLabel, onOk, danger = false) {
    this.open(`<h2>${title}</h2><p class="muted">${text}</p><div class="modal-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" id="mOk">${okLabel}</button></div>`, 'sm');
    $('#mOk').onclick = () => { this.close(); onOk(); };
  },
};

/* ============================================================
   Modal de movimentação (com múltiplas categorias e parcelas)
   ============================================================ */
const TxModal = {
  st: null,
  open(tx = null, type = 'expense') {
    const cur = currentMonthKey();
    const defDate = App.month === cur ? todayISO() : clampDay(App.month, new Date().getDate());
    this.st = tx
      ? { id: tx.id, type: tx.type, amount: tx.amount, desc: tx.desc, date: tx.date, method: tx.method, splits: tx.splits.map((s) => ({ ...s })), inst: tx.installment, n: 1 }
      : { type, amount: 0, desc: '', date: defDate, method: type === 'income' ? 'pix' : 'credito', splits: [], n: 1 };
    this.render(true);
  },
  render(first = false) {
    const s = this.st; const kind = s.type;
    const scroll = first ? 0 : $('#modal').scrollTop;
    const sel = new Set(s.splits.map((x) => x.categoryId));
    const multi = s.splits.length > 1;
    const left = Math.round((s.amount - sum(s.splits, (x) => x.amount)) * 100) / 100;
    Modal.open(`
      <h2>${s.id ? 'Editar' : 'Nova'} ${kind === 'income' ? 'entrada' : 'saída'}</h2>
      ${!s.id ? `<div class="seg wide" id="txType"><button class="${kind === 'expense' ? 'on' : ''}" data-v="expense">↘ Saída</button><button class="${kind === 'income' ? 'on' : ''}" data-v="income">↗ Entrada</button></div>` : ''}
      <div class="amount-in ${kind}"><span>R$</span><input id="txAmount" inputmode="decimal" placeholder="0,00" value="${moneyInput(s.amount)}" ${first ? 'autofocus' : ''}/></div>
      <div class="two">
        <label class="field">Descrição<input id="txDesc" value="${esc(s.desc)}" placeholder="${kind === 'income' ? 'Ex.: freela, venda, reembolso' : 'Ex.: Uber pro trabalho'}" maxlength="80"/></label>
        <label class="field">Data<input id="txDate" type="date" value="${s.date}"/></label>
      </div>
      <p class="label">Categoria ${kind === 'expense' ? '<small>· toque em mais de uma para dividir o valor</small>' : ''}</p>
      <div class="chips" id="txCats">${Store.cats(kind).map((c) => `<button class="chip cat ${sel.has(c.id) ? 'on' : ''}" data-cat="${c.id}" style="--c:${c.color}"><span>${c.icon}</span>${esc(c.name)}</button>`).join('')}</div>
      ${multi ? `<div class="splits">${s.splits.map((x) => `<div class="split">${Store.cat(x.categoryId).icon} ${esc(Store.cat(x.categoryId).name)}<div class="money sm"><span>R$</span><input inputmode="decimal" data-split="${x.categoryId}" value="${moneyInput(x.amount)}"/></div></div>`).join('')}
        <div class="split-foot ${Math.abs(left) < 0.005 ? 'ok' : 'bad'}"><span>${Math.abs(left) < 0.005 ? '✓ Divisão fechada' : left > 0 ? `Faltam ${fmt(left)}` : `Passou ${fmt(-left)}`}</span><button class="link" id="splitEven">dividir igualmente</button></div></div>` : ''}
      <p class="label">Forma de pagamento</p>
      <div class="chips" id="txMethods">${METHODS.map((m) => `<button class="chip ${s.method === m.id ? 'on' : ''}" data-m="${m.id}"><span>${m.icon}</span>${m.name}</button>`).join('')}</div>
      ${kind === 'expense' && s.method === 'credito' && !s.id ? `<div class="installments"><label>Parcelar em <input type="number" id="txN" min="1" max="48" value="${s.n}"/>x</label><span class="muted small" id="txNInfo">${s.n > 1 && s.amount ? `${s.n}x de ${fmt(s.amount / s.n)} — uma parcela por mês` : 'à vista'}</span></div>` : ''}
      ${s.inst ? `<p class="muted small">Parcela ${s.inst.i} de ${s.inst.n}. Alterações valem só para esta parcela.</p>` : ''}
      <div class="modal-actions">${s.id ? '<button class="btn danger" id="txDel" style="margin-right:auto">Excluir</button>' : ''}<button class="btn ghost" data-close>Cancelar</button><button class="btn primary magnetic" id="txSave">${s.id ? 'Salvar' : 'Lançar'}</button></div>
    `);
    $('#modal').scrollTop = scroll;
    this.bind();
  },
  readInputs() {
    const s = this.st;
    s.amount = parseMoney($('#txAmount').value); s.desc = $('#txDesc').value; s.date = $('#txDate').value || todayISO();
    $$('[data-split]').forEach((i) => { const sp = s.splits.find((x) => x.categoryId === i.dataset.split); if (sp) sp.amount = parseMoney(i.value); });
    if ($('#txN')) s.n = Math.max(1, Math.min(48, parseInt($('#txN').value, 10) || 1));
  },
  bind() {
    const s = this.st;
    $$('#txType button').forEach((b) => (b.onclick = () => { this.readInputs(); s.type = b.dataset.v; s.splits = []; s.method = s.type === 'income' ? 'pix' : 'credito'; this.render(); }));
    $$('#txCats .chip').forEach((b) => (b.onclick = () => {
      this.readInputs(); const id = b.dataset.cat; const i = s.splits.findIndex((x) => x.categoryId === id);
      if (i >= 0) s.splits.splice(i, 1);
      else if (s.type === 'income') s.splits = [{ categoryId: id, amount: s.amount }];
      else s.splits.push({ categoryId: id, amount: 0 });
      if (s.splits.length === 1) s.splits[0].amount = s.amount;
      else if (s.splits.length > 1 && i < 0) this.even();
      this.render(); $('#txAmount').blur();
    }));
    $$('#txMethods .chip').forEach((b) => (b.onclick = () => { this.readInputs(); s.method = b.dataset.m; this.render(); $('#txAmount').blur(); }));
    $('#splitEven')?.addEventListener('click', () => { this.readInputs(); this.even(); this.render(); });
    $$('[data-split]').forEach((i) => i.addEventListener('change', () => { this.readInputs(); this.render(); }));
    $('#txAmount').addEventListener('change', () => { this.readInputs(); if (s.splits.length === 1) s.splits[0].amount = s.amount; else if (s.splits.length > 1) this.even(); this.render(); $('#txDesc').focus(); });
    $('#txN')?.addEventListener('input', () => { this.readInputs(); $('#txNInfo').textContent = s.n > 1 && s.amount ? `${s.n}x de ${fmt(s.amount / s.n)} — uma parcela por mês` : 'à vista'; });
    $('#modal').onkeydown = (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'number') { e.preventDefault(); $('#txSave').click(); } };
    $('#txSave').onclick = () => this.save();
    $('#txDel')?.addEventListener('click', () => { const id = s.id; Modal.close(); setTimeout(() => deleteTx(id), 280); });
  },
  even() {
    const s = this.st; const n = s.splits.length; if (!n) return;
    const part = Math.floor((s.amount / n) * 100) / 100;
    s.splits.forEach((x, i) => (x.amount = i === n - 1 ? Math.round((s.amount - part * (n - 1)) * 100) / 100 : part));
  },
  save() {
    this.readInputs(); const s = this.st;
    const shake = (el, msg) => { el?.classList.remove('shake'); void el?.offsetWidth; el?.classList.add('shake'); FX.toast(msg, 'err'); };
    if (!(s.amount > 0)) return shake($('.amount-in'), 'Informe um valor maior que zero');
    if (!s.splits.length) return shake($('#txCats'), 'Escolha pelo menos uma categoria');
    if (s.splits.length === 1) s.splits[0].amount = s.amount;
    const diff = Math.abs(sum(s.splits, (x) => x.amount) - s.amount);
    if (diff > 0.009) return shake($('.splits'), 'A divisão entre categorias precisa fechar o valor total');
    const desc = s.desc.trim() || Store.cat(s.splits[0].categoryId).name;
    const data = { type: s.type, amount: s.amount, desc, date: s.date, method: s.method, splits: s.splits.filter((x) => x.amount > 0) };
    if (s.id) { Store.updateTransaction(s.id, data); FX.toast('Movimentação atualizada'); }
    else {
      Store.addTransaction(data, s.type === 'expense' && s.method === 'credito' ? s.n : 1);
      FX.toast(s.n > 1 ? `Compra lançada em ${s.n} parcelas` : `${s.type === 'income' ? 'Entrada' : 'Gasto'} de ${fmt(s.amount)} lançado`);
    }
    const r = $('#txSave').getBoundingClientRect();
    Modal.close();
    if (s.type === 'income') FX.confetti(r.left + r.width / 2, r.top);
    if (monthOf(s.date) !== App.month && !s.id) { App.month = monthOf(s.date); }
    App.render();
  },
};

/* ============================================================
   Metas
   ============================================================ */
const GoalModal = {
  open() {
    const icons = ['🛟', '✈️', '🚗', '🏡', '📱', '💍', '🎓', '💻', '🏖️', '🐶'];
    const colors = ['#3fe0a0', '#5ad1ff', '#8b7bff', '#ff7bd5', '#ffd45a', '#c6f35a'];
    Modal.open(`<h2>Nova meta</h2>
      <label class="field">Nome<input id="gName" placeholder="Ex.: Reserva de emergência" autofocus/></label>
      <div class="two"><label class="field">Quanto quer juntar?<div class="money"><span>R$</span><input id="gTarget" inputmode="decimal" placeholder="0,00"/></div></label>
      <label class="field">Já tem guardado<div class="money"><span>R$</span><input id="gSaved" inputmode="decimal" placeholder="0,00"/></div></label></div>
      <label class="field">Prazo (opcional)<input id="gDeadline" type="date"/></label>
      <p class="label">Ícone</p><div class="chips" id="gIcons">${icons.map((i, n) => `<button class="chip ${n === 0 ? 'on' : ''}" data-i="${i}">${i}</button>`).join('')}</div>
      <p class="label">Cor</p><div class="chips" id="gColors">${colors.map((c, n) => `<button class="swatch ${n === 0 ? 'on' : ''}" data-c="${c}" style="--c:${c}" aria-label="Cor ${c}"></button>`).join('')}</div>
      <div class="modal-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn primary" id="gSave">Criar meta</button></div>`);
    const pick = (sel) => $$(sel).forEach((b) => (b.onclick = () => { $$(sel).forEach((x) => x.classList.remove('on')); b.classList.add('on'); }));
    pick('#gIcons .chip'); pick('#gColors .swatch');
    $('#gSave').onclick = () => {
      const name = $('#gName').value.trim(); const target = parseMoney($('#gTarget').value);
      if (!name || !(target > 0)) return FX.toast('Dê um nome e um valor para a meta', 'err');
      Store.addGoal({ name, target, saved: parseMoney($('#gSaved').value), icon: $('#gIcons .on').dataset.i, color: $('#gColors .on').dataset.c, deadline: $('#gDeadline').value || null });
      Modal.close(); App.render(); FX.toast('Meta criada 🎯');
    };
  },
  deposit(id, sign) {
    const g = Store.state.goals.find((x) => x.id === id);
    Modal.open(`<h2>${sign > 0 ? 'Guardar em' : 'Retirar de'} “${esc(g.name)}”</h2>
      <div class="amount-in ${sign > 0 ? 'income' : 'expense'}"><span>R$</span><input id="dAmt" inputmode="decimal" placeholder="0,00" autofocus/></div>
      ${sign > 0 ? `<label class="switch"><input type="checkbox" id="dExp" checked/><span class="sw"></span>Descontar do saldo do mês (lança como “Metas & reserva”)</label>` : ''}
      <div class="modal-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn primary" id="dOk">Confirmar</button></div>`, 'sm');
    const ok = () => {
      const v = parseMoney($('#dAmt').value); if (!(v > 0)) return FX.toast('Informe um valor', 'err');
      const before = g.saved < g.target;
      Store.deposit(id, sign * Math.min(v, sign < 0 ? g.saved : Infinity), sign > 0 && $('#dExp')?.checked);
      Modal.close(); App.render();
      if (before && g.saved >= g.target) { FX.confetti(); FX.toast(`🎉 Meta “${g.name}” batida!`); } else FX.toast(sign > 0 ? `${fmt(v)} guardados` : `${fmt(v)} retirados`);
    };
    $('#dOk').onclick = ok;
    $('#dAmt').addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
  },
};

/* ============================================================
   Onboarding (configuração inicial do mês)
   ============================================================ */
const Onboarding = {
  step: 0,
  data: null,
  open() {
    const plan = Store.plan(currentMonthKey());
    this.data = {
      name: Store.state.profile.name || '',
      incomes: plan.incomes.length ? plan.incomes.map((i) => ({ ...i })) : [{ id: uid(), name: 'Salário', amount: 0, day: 5, categoryId: 'salario' }],
      fixed: plan.fixed.map((f) => ({ ...f })),
    };
    this.step = 0; $('#onboard').hidden = false; this.render();
  },
  close() { const o = $('#onboard'); o.classList.add('out'); setTimeout(() => { o.hidden = true; o.classList.remove('out'); }, 400); },
  render() {
    const d = this.data; const st = this.step;
    const inc = sum(d.incomes, (i) => i.amount), fix = sum(d.fixed, (f) => f.amount);
    const steps = [
      `<div class="ob-hero"><svg viewBox="0 0 64 64" class="ob-logo"><path d="M10 40c9 0 11-18 22-18s13 18 22 18" stroke="url(#bg-g)" stroke-width="7" fill="none" stroke-linecap="round"/></svg></div>
       <h1>Seu dinheiro, <span class="grad">em fluxo.</span></h1>
       <p class="muted">Em 3 passos a gente monta seu mês: quanto entra, o que é fixo e quanto sobra pra viver.</p>
       <label class="field big">Como você quer ser chamado(a)?<input id="obName" value="${esc(d.name)}" placeholder="Seu nome" autofocus/></label>
       <div class="ob-actions"><button class="btn primary lg magnetic" data-next>Começar →</button><button class="btn ghost" id="obDemo">Só quero explorar (dados de exemplo)</button></div>`,
      `<span class="ob-step">1 de 3</span><h1>Quanto entra por mês?</h1><p class="muted">Salário, bolsa, pró-labore… Você pode mudar isso a qualquer momento — e mudar um mês nunca altera os meses que já passaram.</p>
       <div class="ob-list">${d.incomes.map((i, n) => `<div class="prow"><input class="name" data-n="${n}" data-f="name" value="${esc(i.name)}"/><label class="mini">dia<input type="number" min="1" max="31" data-n="${n}" data-f="day" value="${i.day}"/></label><div class="money"><span>R$</span><input inputmode="decimal" data-n="${n}" data-f="amount" value="${moneyInput(i.amount)}" placeholder="0,00"/></div>${d.incomes.length > 1 ? `<button class="icon-btn sm danger" data-rm="${n}">✕</button>` : ''}</div>`).join('')}</div>
       <button class="btn ghost add" id="obAdd">＋ Outra fonte de renda</button>
       <div class="ob-total">Total: <b>${fmt(inc)}</b></div>
       <div class="ob-actions"><button class="btn ghost" data-back>← Voltar</button><button class="btn primary lg" data-next>Continuar →</button></div>`,
      `<span class="ob-step">2 de 3</span><h1>E os gastos fixos?</h1><p class="muted">Toque para adicionar e ajuste os valores. Mercado, Uber e afins você lança no dia a dia.</p>
       <div class="quick">${[['🏠', 'Aluguel', 'moradia'], ['🏢', 'Condomínio', 'moradia'], ['💡', 'Energia', 'contas'], ['🚿', 'Água', 'contas'], ['🌐', 'Internet', 'contas'], ['📱', 'Celular', 'contas'], ['🏋️', 'Academia', 'saude'], ['📺', 'Streaming', 'assinaturas'], ['🩺', 'Plano de saúde', 'saude'], ['🎓', 'Faculdade', 'educacao'], ['🚗', 'Financiamento', 'transporte']]
          .map(([i, n, c]) => `<button class="chip ${d.fixed.some((f) => f.name === n) ? 'on' : ''}" data-q="${n}" data-c="${c}">${i} ${n}</button>`).join('')}</div>
       <div class="ob-list">${d.fixed.map((f, n) => `<div class="prow"><input class="name" data-n="${n}" data-f="name" value="${esc(f.name)}"/><label class="mini">dia<input type="number" min="1" max="31" data-n="${n}" data-f="day" value="${f.day}"/></label><div class="money"><span>R$</span><input inputmode="decimal" data-n="${n}" data-f="amount" value="${moneyInput(f.amount)}" placeholder="0,00"/></div><button class="icon-btn sm danger" data-rm="${n}">✕</button></div>`).join('') || '<p class="muted center">Nenhum ainda — tudo bem pular.</p>'}</div>
       <button class="btn ghost add" id="obAdd">＋ Outro gasto fixo</button>
       <div class="ob-total">Total fixo: <b>${fmt(fix)}</b></div>
       <div class="ob-actions"><button class="btn ghost" data-back>← Voltar</button><button class="btn primary lg" data-next>Continuar →</button></div>`,
      `<span class="ob-step">3 de 3</span><h1>Pronto${d.name ? ', ' + esc(d.name.split(' ')[0]) : ''}!</h1>
       <div class="ob-orb">${Charts.orb(inc ? (inc - fix) / inc : 0, inc - fix < 0 ? 'danger' : 'ok')}<div class="orb-center"><small>sobram</small><strong>${fmt(inc - fix)}</strong><span>pro variável</span></div></div>
       <p class="muted center">De <b>${fmt(inc)}</b> que entram, <b>${fmt(fix)}</b> já têm destino. O resto é seu pra planejar — mercado, Uber, lazer, metas.</p>
       <div class="ob-actions"><button class="btn ghost" data-back>← Voltar</button><button class="btn primary lg magnetic" id="obFinish">Ir pro painel ✨</button></div>`,
    ];
    $('#onboard').innerHTML = `<div class="ob-card" data-step="${st}"><div class="ob-progress"><span style="--w:${(st / 3) * 100}%"></span></div><div class="ob-body">${steps[st]}</div></div>`;
    FX.bindMagnetic($('#onboard')); Charts.animate($('#onboard'));
    setTimeout(() => $('#onboard [autofocus]')?.focus(), 50);
    this.bind();
  },
  read() {
    const d = this.data; if ($('#obName')) d.name = $('#obName').value.trim();
    const list = this.step === 1 ? d.incomes : this.step === 2 ? d.fixed : null;
    if (!list) return;
    $$('#onboard [data-f]').forEach((i) => { const it = list[+i.dataset.n]; const f = i.dataset.f; it[f] = f === 'amount' ? parseMoney(i.value) : f === 'day' ? Math.min(31, Math.max(1, +i.value || 1)) : i.value; });
  },
  bind() {
    const d = this.data; const o = $('#onboard');
    $$('[data-next]', o).forEach((b) => (b.onclick = () => {
      this.read();
      if (this.step === 1 && !(sum(d.incomes, (i) => i.amount) > 0)) { FX.toast('Informe pelo menos uma renda (pode ser aproximada)', 'err'); return; }
      this.step++; this.render();
    }));
    $$('[data-back]', o).forEach((b) => (b.onclick = () => { this.read(); this.step--; this.render(); }));
    $('#obName', o)?.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('[data-next]', o).click(); });
    // total atualizado enquanto digita
    $$('[data-f="amount"]', o).forEach((i) => i.addEventListener('input', () => {
      const t = sum($$('[data-f="amount"]', o), (x) => parseMoney(x.value)); const b = $('.ob-total b', o); if (b) b.textContent = fmt(t);
    }));
    $('#obAdd', o)?.addEventListener('click', () => {
      this.read();
      if (this.step === 1) d.incomes.push({ id: uid(), name: 'Outra renda', amount: 0, day: 5, categoryId: 'entrada_outros' });
      else d.fixed.push({ id: uid(), name: 'Gasto fixo', amount: 0, day: 10, categoryId: 'outros', method: 'boleto', paid: false });
      this.render();
    });
    $$('[data-rm]', o).forEach((b) => (b.onclick = () => { this.read(); (this.step === 1 ? d.incomes : d.fixed).splice(+b.dataset.rm, 1); this.render(); }));
    $$('[data-q]', o).forEach((b) => (b.onclick = () => {
      this.read(); const n = b.dataset.q; const i = d.fixed.findIndex((f) => f.name === n);
      if (i >= 0) d.fixed.splice(i, 1); else d.fixed.push({ id: uid(), name: n, amount: 0, day: 10, categoryId: b.dataset.c, method: 'boleto', paid: false });
      this.render();
      if (i < 0) $$('#onboard [data-f="amount"]').pop()?.focus();
    }));
    $('#obDemo', o)?.addEventListener('click', () => { this.read(); Store.seedDemo(d.name || 'Visitante'); App.month = currentMonthKey(); this.close(); App.go('dashboard'); setTimeout(() => FX.confetti(), 300); });
    $('#obFinish', o)?.addEventListener('click', () => {
      const k = currentMonthKey();
      Store.state.profile.name = d.name; Store.state.profile.onboarded = true;
      // vale para o mês atual e para meses futuros já criados; meses passados ficam intactos
      Store.editPlan(k, (p) => {
        p.incomes = d.incomes.filter((i) => i.amount > 0).map((i) => ({ ...i }));
        p.fixed = d.fixed.map((f) => ({ ...f }));
      }, true);
      App.month = k; this.close(); App.go('dashboard');
      setTimeout(() => FX.confetti(innerWidth / 2, innerHeight / 3), 350);
    });
  },
};

