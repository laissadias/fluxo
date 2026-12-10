/* ============================================================
   Fluxo · Store
   Todos os dados ficam no localStorage do navegador.

   Regra central dos meses ("snapshots"):
   - Cada mês guarda o SEU próprio planejamento (rendas, gastos fixos
     e orçamentos por categoria).
   - Um mês que ainda não existe nasce como cópia do mês anterior.
   - Ao abrir o app, todos os meses até o mês atual são materializados,
     então um mês que acabou fica congelado: alterar a renda do mês
     seguinte nunca muda o que já passou.
   ============================================================ */

const STORAGE_KEY = 'fluxo:v1';

const DEFAULT_CATEGORIES = [
  { id: 'mercado', name: 'Mercado', icon: '🛒', color: '#c6f35a', kind: 'expense' },
  { id: 'alimentacao', name: 'Restaurantes & delivery', icon: '🍔', color: '#ff9f5a', kind: 'expense' },
  { id: 'transporte', name: 'Uber & transporte', icon: '🚗', color: '#5ad1ff', kind: 'expense' },
  { id: 'moradia', name: 'Moradia', icon: '🏠', color: '#8b7bff', kind: 'expense' },
  { id: 'contas', name: 'Contas da casa', icon: '💡', color: '#ffd45a', kind: 'expense' },
  { id: 'saude', name: 'Saúde', icon: '💊', color: '#ff6b8b', kind: 'expense' },
  { id: 'educacao', name: 'Educação', icon: '📚', color: '#5affc8', kind: 'expense' },
  { id: 'lazer', name: 'Lazer', icon: '🎮', color: '#e07bff', kind: 'expense' },
  { id: 'compras', name: 'Compras', icon: '🛍️', color: '#ff7bd5', kind: 'expense' },
  { id: 'assinaturas', name: 'Assinaturas', icon: '📺', color: '#7bb1ff', kind: 'expense' },
  { id: 'pets', name: 'Pets', icon: '🐾', color: '#d9b38c', kind: 'expense' },
  { id: 'reserva', name: 'Metas & reserva', icon: '🏦', color: '#3fe0a0', kind: 'expense' },
  { id: 'outros', name: 'Outros', icon: '📦', color: '#a3a3b8', kind: 'expense' },
  { id: 'salario', name: 'Salário', icon: '💼', color: '#c6f35a', kind: 'income' },
  { id: 'freela', name: 'Freelance', icon: '🧑‍💻', color: '#5ad1ff', kind: 'income' },
  { id: 'rendimentos', name: 'Rendimentos', icon: '📈', color: '#8b7bff', kind: 'income' },
  { id: 'entrada_outros', name: 'Outras entradas', icon: '✨', color: '#ffd45a', kind: 'income' },
];

const METHODS = [
  { id: 'credito', name: 'Cartão de crédito', icon: '💳' },
  { id: 'debito', name: 'Cartão de débito', icon: '🏧' },
  { id: 'pix', name: 'Pix', icon: '⚡' },
  { id: 'dinheiro', name: 'Dinheiro', icon: '💵' },
  { id: 'boleto', name: 'Boleto', icon: '🧾' },
  { id: 'vale', name: 'Vale-refeição', icon: '🍽️' },
];

const emptyPlan = () => ({ incomes: [], fixed: [], budgets: {} });

const Store = {
  state: null,
  listeners: [],
  /** chave do cache local: muda conforme a conta logada (ou o modo demonstração) */
  storageKey: STORAGE_KEY,

  fresh() {
    return {
      version: 1,
      profile: { name: '', onboarded: false, theme: 'dark', createdAt: todayISO() },
      categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
      months: {},
      transactions: [],
      goals: [],
    };
  },

  /** Lê um estado salvo no cache local (ou null). */
  readCache(key = this.storageKey) {
    try { const d = JSON.parse(localStorage.getItem(key) || 'null'); return d && d.version ? d : null; } catch (e) { return null; }
  },

  load(key = this.storageKey) {
    this.storageKey = key;
    this.state = this.readCache(key) || this.fresh();
    this.materialize();
  },

  /** Substitui o estado inteiro (ex.: veio da nuvem) sem disparar sincronização. */
  setState(data, key = this.storageKey) {
    this.storageKey = key;
    this.state = data && data.version ? data : this.fresh();
    this.materialize();
    this.writeCache();
  },

  writeCache() {
    try { localStorage.setItem(this.storageKey, JSON.stringify(this.state)); } catch (e) { console.warn('Não foi possível salvar', e); }
  },

  save() {
    this.state.savedAt = new Date().toISOString();
    this.writeCache();
    this.listeners.forEach((fn) => fn());
  },

  onChange(fn) { this.listeners.push(fn); },

  /* ---------- meses ---------- */
  monthKeys() { return Object.keys(this.state.months).sort(); },

  /** Garante que todos os meses desde o primeiro até o atual existam (congelamento). */
  materialize() {
    const keys = this.monthKeys();
    if (!keys.length) return;
    let k = keys[0];
    const cur = currentMonthKey();
    while (k <= cur) { if (!this.state.months[k]) this.state.months[k] = this.cloneFrom(k); k = addMonths(k, 1); }
  },

  /** Plano "virtual" de um mês que ainda não existe: copia o mês salvo mais próximo antes dele. */
  cloneFrom(key) {
    const prev = this.monthKeys().filter((k) => k < key).pop();
    if (!prev) return emptyPlan();
    const p = this.state.months[prev];
    return {
      incomes: p.incomes.map((i) => ({ ...i })),
      fixed: p.fixed.map((f) => ({ ...f, paid: false })),
      budgets: { ...p.budgets },
    };
  },

  /** Lê o plano do mês (sem salvar). */
  plan(key) { return this.state.months[key] || this.cloneFrom(key); },

  /** Retorna o plano do mês, criando-o de verdade (usado antes de editar). */
  ensure(key) {
    if (!this.state.months[key]) this.state.months[key] = this.cloneFrom(key);
    return this.state.months[key];
  },

  isPast(key) { return key < currentMonthKey(); },

  /** Aplica uma alteração ao mês e (opcionalmente) aos meses futuros já salvos. Meses passados nunca são tocados. */
  editPlan(key, mutator, propagate = true) {
    mutator(this.ensure(key));
    if (propagate) {
      this.monthKeys().filter((k) => k > key && !this.isPast(k)).forEach((k) => mutator(this.state.months[k], true));
    }
    this.save();
  },

  /* ---------- categorias ---------- */
  cat(id) { return this.state.categories.find((c) => c.id === id) || { id, name: 'Sem categoria', icon: '•', color: '#a3a3b8' }; },
  cats(kind) { return this.state.categories.filter((c) => !kind || c.kind === kind); },
  method(id) { return METHODS.find((m) => m.id === id) || { id, name: id || '—', icon: '•' }; },

  /* ---------- movimentações ---------- */
  txInMonth(key) { return this.state.transactions.filter((t) => monthOf(t.date) === key); },
  txInRange(from, to) { return this.state.transactions.filter((t) => t.date >= from && t.date <= to); },

  addTransaction(tx, installments = 1) {
    const n = Math.max(1, installments | 0);
    if (n === 1) {
      this.state.transactions.push({ ...tx, id: uid() });
    } else {
      const group = uid();
      const day = parseISO(tx.date).getDate();
      const baseKey = monthOf(tx.date);
      const part = (v) => Math.floor((v / n) * 100) / 100;
      for (let i = 0; i < n; i++) {
        const last = i === n - 1;
        const splits = tx.splits.map((s) => ({ ...s, amount: last ? Math.round((s.amount - part(s.amount) * (n - 1)) * 100) / 100 : part(s.amount) }));
        this.state.transactions.push({
          ...tx, id: uid(), group, installment: { i: i + 1, n },
          date: clampDay(addMonths(baseKey, i), day),
          splits, amount: Math.round(sum(splits, (s) => s.amount) * 100) / 100,
        });
      }
    }
    this.save();
  },

  updateTransaction(id, patch) {
    const t = this.state.transactions.find((x) => x.id === id);
    if (t) Object.assign(t, patch);
    this.save();
  },

  removeTransaction(id, wholeGroup = false) {
    const t = this.state.transactions.find((x) => x.id === id);
    if (!t) return;
    this.state.transactions = this.state.transactions.filter((x) => (wholeGroup && t.group ? x.group !== t.group : x.id !== id));
    this.save();
  },

  /* ---------- cálculos ---------- */
  totals(key) {
    const plan = this.plan(key);
    const txs = this.txInMonth(key);
    const plannedIncome = sum(plan.incomes, (i) => i.amount);
    const extraIncome = sum(txs.filter((t) => t.type === 'income'), (t) => t.amount);
    const fixed = sum(plan.fixed, (f) => f.amount);
    const fixedPaid = sum(plan.fixed.filter((f) => f.paid), (f) => f.amount);
    const expenses = txs.filter((t) => t.type === 'expense');
    const variable = sum(expenses, (t) => t.amount);
    const income = plannedIncome + extraIncome;
    const spent = fixed + variable;
    const available = income - spent;

    const byCategory = {};
    const add = (id, v, kind) => { byCategory[id] = byCategory[id] || { fixed: 0, variable: 0, total: 0 }; byCategory[id][kind] += v; byCategory[id].total += v; };
    plan.fixed.forEach((f) => add(f.categoryId || 'outros', f.amount, 'fixed'));
    expenses.forEach((t) => t.splits.forEach((s) => add(s.categoryId, s.amount, 'variable')));

    const byMethod = {};
    expenses.forEach((t) => { byMethod[t.method] = (byMethod[t.method] || 0) + t.amount; });

    return { plan, txs, plannedIncome, extraIncome, income, fixed, fixedPaid, variable, spent, available, byCategory, byMethod };
  },

  /** Lista unificada (rendas, fixos e movimentações) para relatórios e exportação. */
  entriesInRange(from, to) {
    const rows = [];
    for (const k of eachMonth(from, to)) {
      const plan = this.plan(k);
      plan.incomes.forEach((i) => {
        const date = clampDay(k, i.day || 5);
        if (date >= from && date <= to) rows.push({ date, origin: 'Renda planejada', type: 'Entrada', desc: i.name, category: this.cat(i.categoryId || 'salario').name, method: '—', amount: i.amount });
      });
      plan.fixed.forEach((f) => {
        const date = clampDay(k, f.day || 10);
        if (date >= from && date <= to) rows.push({ date, origin: 'Gasto fixo', type: 'Saída', desc: f.name, category: this.cat(f.categoryId).name, method: this.method(f.method).name, amount: -f.amount, status: f.paid ? 'Pago' : 'Pendente' });
      });
    }
    this.txInRange(from, to).forEach((t) => {
      t.splits.forEach((s) => rows.push({
        date: t.date,
        origin: t.type === 'income' ? 'Entrada extra' : 'Gasto variável',
        type: t.type === 'income' ? 'Entrada' : 'Saída',
        desc: t.desc + (t.installment ? ` (${t.installment.i}/${t.installment.n})` : '') + (t.splits.length > 1 ? ' · dividido' : ''),
        category: this.cat(s.categoryId).name,
        method: this.method(t.method).name,
        amount: t.type === 'income' ? s.amount : -s.amount,
      }));
    });
    return rows.sort((a, b) => a.date.localeCompare(b.date));
  },

  /* ---------- metas ---------- */
  addGoal(g) { this.state.goals.push({ id: uid(), saved: 0, ...g }); this.save(); },
  removeGoal(id) { this.state.goals = this.state.goals.filter((g) => g.id !== id); this.save(); },
  deposit(goalId, amount, asExpense) {
    const g = this.state.goals.find((x) => x.id === goalId);
    if (!g) return;
    g.saved = Math.round((g.saved + amount) * 100) / 100;
    if (asExpense && amount > 0) {
      this.state.transactions.push({ id: uid(), type: 'expense', desc: `Guardado: ${g.name}`, date: todayISO(), method: 'pix', splits: [{ categoryId: 'reserva', amount }], amount, goalId });
    }
    this.save();
  },

  /* ---------- backup ---------- */
  exportJSON() { return JSON.stringify(this.state, null, 2); },
  importJSON(text) {
    const data = JSON.parse(text);
    if (!data || !data.version || !Array.isArray(data.transactions)) throw new Error('Arquivo inválido');
    this.state = data; this.materialize(); this.save();
  },
  reset() { this.state = this.fresh(); this.save(); },

  /* ---------- dados de exemplo (para quem quiser só explorar) ---------- */
  seedDemo(name = 'Visitante') {
    const s = this.fresh();
    s.profile.name = name; s.profile.onboarded = true; s.profile.demo = true;
    const cur = currentMonthKey();
    const start = addMonths(cur, -5);
    const base = {
      incomes: [{ id: 'sal', name: 'Salário', amount: 6200, day: 5, categoryId: 'salario' }, { id: 'va', name: 'Vale-alimentação', amount: 800, day: 5, categoryId: 'entrada_outros' }],
      fixed: [
        { id: 'alu', name: 'Aluguel', amount: 1650, day: 10, categoryId: 'moradia', method: 'boleto', paid: false },
        { id: 'net', name: 'Internet', amount: 119.9, day: 15, categoryId: 'contas', method: 'debito', paid: false },
        { id: 'luz', name: 'Energia', amount: 180, day: 12, categoryId: 'contas', method: 'pix', paid: false },
        { id: 'aca', name: 'Academia', amount: 99.9, day: 8, categoryId: 'saude', method: 'credito', paid: false },
        { id: 'str', name: 'Streaming', amount: 55.9, day: 20, categoryId: 'assinaturas', method: 'credito', paid: false },
        { id: 'cur', name: 'Curso de inglês', amount: 249, day: 7, categoryId: 'educacao', method: 'boleto', paid: false },
      ],
      budgets: { mercado: 900, alimentacao: 450, transporte: 350, lazer: 400, compras: 350 },
    };
    // Rng determinístico para os dados de exemplo ficarem estáveis
    let seed = 42; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const pool = [
      ['Mercado do bairro', 'mercado', 'debito', 60, 260], ['Feira', 'mercado', 'pix', 25, 80],
      ['iFood', 'alimentacao', 'credito', 35, 95], ['Almoço', 'alimentacao', 'vale', 25, 55], ['Café', 'alimentacao', 'pix', 9, 22],
      ['Uber', 'transporte', 'credito', 14, 48], ['99', 'transporte', 'credito', 12, 35], ['Combustível', 'transporte', 'debito', 80, 180],
      ['Cinema', 'lazer', 'credito', 40, 90], ['Bar com amigos', 'lazer', 'pix', 60, 160],
      ['Farmácia', 'saude', 'debito', 20, 120], ['Roupas', 'compras', 'credito', 80, 260], ['Ração', 'pets', 'pix', 90, 150],
    ];
    for (let k = start; k <= cur; k = addMonths(k, 1)) {
      const plan = JSON.parse(JSON.stringify(base));
      if (k >= addMonths(cur, -2)) plan.incomes[0].amount = 6800; // aumento recente
      const lastDay = k === cur ? new Date().getDate() : daysInMonth(k);
      plan.fixed.forEach((f) => { f.paid = k < cur || f.day <= lastDay; });
      s.months[k] = plan;
      const count = Math.round(lastDay * 1.1);
      for (let i = 0; i < count; i++) {
        const [desc, cat, method, lo, hi] = pool[Math.floor(rnd() * pool.length)];
        const amount = Math.round((lo + rnd() * (hi - lo)) * 100) / 100;
        s.transactions.push({ id: uid(), type: 'expense', desc, date: clampDay(k, 1 + Math.floor(rnd() * lastDay)), method, splits: [{ categoryId: cat, amount }], amount });
      }
      if (rnd() > 0.4) s.transactions.push({ id: uid(), type: 'income', desc: 'Freela de design', date: clampDay(k, 18), method: 'pix', splits: [{ categoryId: 'freela', amount: 650 }], amount: 650 });
    }
    // compra parcelada
    const group = uid();
    for (let i = 0; i < 6; i++) {
      const date = clampDay(addMonths(start, i + 1), 3);
      s.transactions.push({ id: uid(), type: 'expense', desc: 'Notebook', date, method: 'credito', splits: [{ categoryId: 'compras', amount: 412.5 }], amount: 412.5, group, installment: { i: i + 1, n: 10 } });
    }
    s.goals = [
      { id: uid(), name: 'Reserva de emergência', icon: '🛟', target: 15000, saved: 9200, color: '#3fe0a0' },
      { id: uid(), name: 'Viagem pro Chile', icon: '✈️', target: 7000, saved: 2350, color: '#5ad1ff' },
      { id: uid(), name: 'Novo celular', icon: '📱', target: 3500, saved: 3100, color: '#8b7bff' },
    ];
    this.state = s; this.materialize(); this.save();
  },
};
