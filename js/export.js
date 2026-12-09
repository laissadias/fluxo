/* ============================================================
   Fluxo · exportação de planilhas (.xlsx via SheetJS, com fallback .csv)
   ============================================================ */
const MONEY_FMT = '"R$" #,##0.00;[Red]-"R$" #,##0.00';

const Exporter = {
  /** period: { kind: 'month'|'week'|'range'|'year', from, to, label } */
  build(period) {
    const { from, to } = period;
    const entries = Store.entriesInRange(from, to);
    const inc = sum(entries.filter((e) => e.amount > 0), (e) => e.amount);
    const out = -sum(entries.filter((e) => e.amount < 0), (e) => e.amount);
    const byOrigin = (o) => Math.abs(sum(entries.filter((e) => e.origin === o), (e) => e.amount));

    const summary = [
      ['Fluxo · Relatório financeiro'],
      ['Período', period.label],
      ['De', parseISO(from)], ['Até', parseISO(to)],
      ['Gerado em', new Date()],
      [],
      ['Indicador', 'Valor'],
      ['Renda planejada', byOrigin('Renda planejada')],
      ['Entradas extras', byOrigin('Entrada extra')],
      ['Total de entradas', inc],
      ['Gastos fixos', byOrigin('Gasto fixo')],
      ['Gastos variáveis', byOrigin('Gasto variável')],
      ['Total de saídas', out],
      ['Saldo do período', inc - out],
      ['Taxa de economia', inc ? (inc - out) / inc : 0],
    ];

    const movs = [['Data', 'Tipo', 'Origem', 'Descrição', 'Categoria', 'Forma de pagamento', 'Status', 'Valor']]
      .concat(entries.map((e) => [parseISO(e.date), e.type, e.origin, e.desc, e.category, e.method, e.status || '', e.amount]));

    const catMap = {};
    entries.filter((e) => e.amount < 0).forEach((e) => {
      catMap[e.category] = catMap[e.category] || { fixed: 0, variable: 0 };
      catMap[e.category][e.origin === 'Gasto fixo' ? 'fixed' : 'variable'] += -e.amount;
    });
    const cats = [['Categoria', 'Fixos', 'Variáveis', 'Total', '% das saídas']].concat(
      Object.entries(catMap).map(([c, v]) => [c, v.fixed, v.variable, v.fixed + v.variable, out ? (v.fixed + v.variable) / out : 0])
        .sort((a, b) => b[3] - a[3]),
    );

    const methMap = {};
    entries.filter((e) => e.amount < 0).forEach((e) => { methMap[e.method] = (methMap[e.method] || 0) - e.amount; });
    const meths = [['Forma de pagamento', 'Total', '%']].concat(Object.entries(methMap).sort((a, b) => b[1] - a[1]).map(([m, v]) => [m, v, out ? v / out : 0]));

    const sheets = [
      { name: 'Resumo', aoa: summary, money: [1], pctRows: [14], cols: [24, 22] },
      { name: 'Movimentações', aoa: movs, money: [7], dates: [0], cols: [12, 10, 16, 34, 24, 20, 10, 14] },
      { name: 'Por categoria', aoa: cats, money: [1, 2, 3], pct: [4], cols: [26, 14, 14, 14, 12] },
      { name: 'Por pagamento', aoa: meths, money: [1], pct: [2], cols: [22, 14, 10] },
    ];

    if (period.kind === 'year') {
      const rows = [['Mês', 'Renda planejada', 'Entradas extras', 'Gastos fixos', 'Gastos variáveis', 'Saldo', 'Economia']];
      for (let m = 1; m <= 12; m++) {
        const k = `${period.year}-${pad(m)}`;
        const t = Store.totals(k);
        rows.push([cap(MONTHS[m - 1]), t.plannedIncome, t.extraIncome, t.fixed, t.variable, t.available, t.income ? t.available / t.income : 0]);
      }
      sheets.splice(1, 0, { name: 'Mês a mês', aoa: rows, money: [1, 2, 3, 4, 5], pct: [6], cols: [14, 16, 16, 16, 16, 16, 12] });
    }
    return sheets;
  },

  download(period, format = 'xlsx') {
    const sheets = this.build(period);
    const fname = `fluxo-${period.slug}`;
    if (format === 'xlsx' && window.XLSX) {
      const wb = XLSX.utils.book_new();
      sheets.forEach((s) => {
        const ws = XLSX.utils.aoa_to_sheet(s.aoa, { cellDates: true });
        const range = XLSX.utils.decode_range(ws['!ref']);
        for (let R = range.s.r; R <= range.e.r; R++) {
          for (let C = range.s.c; C <= range.e.c; C++) {
            const cell = ws[XLSX.utils.encode_cell({ r: R, c: C })];
            if (!cell) continue;
            if (cell.t === 'n' && s.money?.includes(C)) cell.z = MONEY_FMT;
            if (cell.t === 'n' && (s.pct?.includes(C) || s.pctRows?.includes(R))) cell.z = '0.0%';
            if (cell.t === 'd') cell.z = 'dd/mm/yyyy';
          }
        }
        ws['!cols'] = (s.cols || []).map((w) => ({ wch: w }));
        XLSX.utils.book_append_sheet(wb, ws, s.name);
      });
      XLSX.writeFile(wb, `${fname}.xlsx`, { compression: true });
      return 'xlsx';
    }
    // CSV (ponto e vírgula, compatível com Excel em português)
    const cell = (v) => {
      if (v instanceof Date) return iso(v).split('-').reverse().join('/');
      if (typeof v === 'number') return v.toFixed(2).replace('.', ',');
      const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = sheets.map((s) => `### ${s.name}\n` + s.aoa.map((r) => r.map(cell).join(';')).join('\n')).join('\n\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${fname}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return 'csv';
  },

  /* atalhos de período */
  month(key) { return { kind: 'month', from: `${key}-01`, to: `${key}-${pad(daysInMonth(key))}`, label: monthLabel(key), slug: `mensal-${key}` }; },
  week(isoDate) { const w = weekRange(isoDate); return { kind: 'week', ...w, label: `Semana ${dateBR(w.from)} a ${dateBR(w.to)}`, slug: `semanal-${w.from}` }; },
  range(from, to) { if (from > to) [from, to] = [to, from]; return { kind: 'range', from, to, label: `${dateBR(from)} a ${dateBR(to)}`, slug: `periodo-${from}_a_${to}` }; },
  year(y) { return { kind: 'year', year: y, from: `${y}-01-01`, to: `${y}-12-31`, label: `Ano de ${y}`, slug: `anual-${y}` }; },
};
