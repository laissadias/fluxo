/* ============================================================
   Fluxo · gráficos em SVG puro (sem bibliotecas)
   ============================================================ */
const Charts = {
  /** Orbe líquido: o nível da "água" é o quanto ainda resta da renda do mês */
  orb(ratio, state = 'ok') {
    const r = Math.max(0, Math.min(1, ratio));
    const level = 196 - r * 184; // 12 (cheio) .. 196 (vazio)
    const wave = (amp) => {
      let d = `M0 0`;
      for (let x = 0; x < 600; x += 100) d += ` Q${x + 25} ${-amp} ${x + 50} 0 T${x + 100} 0`;
      return d + ' V260 H0 Z';
    };
    const id = 'orb' + (this._n = (this._n || 0) + 1); // ids únicos: pode haver mais de um orbe na tela
    return `
    <svg class="orb orb-${state}" viewBox="0 0 200 200" role="img" aria-label="Restam ${Math.round(r * 100)}% da renda do mês">
      <defs>
        <clipPath id="${id}c"><circle cx="100" cy="100" r="88"/></clipPath>
        <linearGradient id="${id}l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="liq-top"/><stop offset="1" class="liq-bot"/></linearGradient>
        <radialGradient id="${id}s" cx="0.32" cy="0.25" r="0.6"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      </defs>
      <circle cx="100" cy="100" r="96" class="orb-ring"/>
      <circle cx="100" cy="100" r="88" class="orb-glass"/>
      <g clip-path="url(#${id}c)">
        <g class="orb-level" data-level="${level}" style="transform: translateY(200px)">
          <path class="wave w2" d="${wave(9)}"/>
          <path class="wave w1" d="${wave(6)}" fill="url(#${id}l)"/>
        </g>
        <g class="bubbles">${Array.from({ length: 7 }, (_, i) => `<circle cx="${40 + i * 20}" cy="210" r="${1.5 + (i % 3)}" style="animation-delay:${i * 0.7}s; animation-duration:${4 + (i % 3)}s"/>`).join('')}</g>
      </g>
      <circle cx="100" cy="100" r="88" fill="url(#${id}s)"/>
    </svg>`;
  },

  donut(items, centerTop, centerValue) {
    const total = sum(items, (i) => i.value) || 1;
    let offset = 0;
    const segs = items.map((it, idx) => {
      const len = (it.value / total) * 100;
      const gap = items.length > 1 ? 0.8 : 0;
      const dash = Math.max(0, len - gap);
      const s = `<circle class="donut-seg" cx="110" cy="110" r="84" pathLength="100"
        stroke="${it.color}" stroke-dasharray="0 100" data-dash="${dash} ${100 - dash}"
        stroke-dashoffset="${-offset}" style="transition-delay:${idx * 60}ms"
        data-tip="${esc(it.icon + ' ' + it.label)}<br><b>${fmt(it.value)}</b> · ${Math.round((it.value / total) * 100)}%"
        data-label="${esc(it.label)}" data-value="${it.value}"/>`;
      offset += len;
      return s;
    }).join('');
    return `
    <svg class="donut" viewBox="0 0 220 220" role="img" aria-label="Gastos por categoria">
      <circle cx="110" cy="110" r="84" class="donut-track"/>
      <g transform="rotate(-90 110 110)">${segs}</g>
      <text x="110" y="102" class="donut-top" text-anchor="middle">${esc(centerTop)}</text>
      <text x="110" y="128" class="donut-val" text-anchor="middle">${esc(centerValue)}</text>
    </svg>`;
  },

  /** Ritmo de gastos: barras diárias + linha acumulada vs. ritmo ideal */
  pace(key, txs, budget) {
    const W = 640, H = 230, P = { l: 44, r: 14, t: 16, b: 26 };
    const days = daysInMonth(key);
    const daily = Array(days).fill(0);
    txs.filter((t) => t.type === 'expense').forEach((t) => { daily[parseISO(t.date).getDate() - 1] += t.amount; });
    const cum = []; daily.reduce((a, v, i) => (cum[i] = a + v), 0);
    const cur = currentMonthKey();
    const lastDay = key < cur ? days : key > cur ? 0 : new Date().getDate();
    const maxY = Math.max(budget, cum[days - 1] || 0, 1) * 1.08;
    const maxBar = Math.max(...daily, 1);
    const iw = W - P.l - P.r, ih = H - P.t - P.b;
    const x = (i) => P.l + (i + 0.5) * (iw / days);
    const y = (v) => P.t + ih - (v / maxY) * ih;
    const bw = Math.max(3, iw / days - 4);

    const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const v = maxY * f;
      return `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${P.l - 8}" y="${y(v) + 4}" class="axis" text-anchor="end">${fmtShort(v)}</text>`;
    }).join('');

    const bars = daily.map((v, i) => {
      const h = (v / maxBar) * ih * 0.45;
      const future = i + 1 > lastDay;
      return `<rect class="bar ${future ? 'future' : ''}" x="${x(i) - bw / 2}" y="${P.t + ih - h}" width="${bw}" height="${Math.max(h, v ? 2 : 0)}" rx="3"
        style="animation-delay:${i * 18}ms" data-tip="${pad(i + 1)}/${key.slice(5)}<br><b>${fmt(v)}</b> no dia<br>${fmt(cum[i])} acumulado"/>`;
    }).join('');

    const pts = cum.slice(0, lastDay).map((v, i) => `${x(i)},${y(v)}`);
    const line = pts.length ? `<polyline class="cum-line" points="${P.l},${y(0)} ${pts.join(' ')}" pathLength="1"/>` : '';
    const area = pts.length ? `<polygon class="cum-area" points="${P.l},${y(0)} ${pts.join(' ')} ${x(lastDay - 1)},${y(0)}"/>` : '';
    const ideal = budget > 0 ? `<line class="ideal" x1="${P.l}" y1="${y(0)}" x2="${W - P.r}" y2="${y(budget)}"/>
      <text class="axis ideal-label" x="${W - P.r}" y="${y(budget) - 8}" text-anchor="end">ritmo ideal</text>` : '';
    const today = lastDay > 0 && lastDay < days ? `<line class="today" x1="${x(lastDay - 1)}" x2="${x(lastDay - 1)}" y1="${P.t}" y2="${P.t + ih}"/><circle class="today-dot" cx="${x(lastDay - 1)}" cy="${y(cum[lastDay - 1])}" r="5"/>` : '';
    const labels = [1, 5, 10, 15, 20, 25, days].map((d) => `<text x="${x(d - 1)}" y="${H - 6}" class="axis" text-anchor="middle">${d}</text>`).join('');

    return `<svg class="pace" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ritmo de gastos do mês">
      <defs><linearGradient id="areaG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="area-top"/><stop offset="1" class="area-bot"/></linearGradient></defs>
      ${grid}${area}${bars}${ideal}${line}${today}${labels}</svg>`;
  },

  /** 12 meses: entradas vs. saídas */
  year(rows) {
    const W = 640, H = 240, P = { l: 44, r: 10, t: 14, b: 28 };
    const iw = W - P.l - P.r, ih = H - P.t - P.b;
    const max = Math.max(1, ...rows.map((r) => Math.max(r.income, r.spent))) * 1.1;
    const gw = iw / rows.length; const bw = Math.min(18, gw / 2 - 4);
    const y = (v) => P.t + ih - (v / max) * ih;
    const grid = [0, 0.5, 1].map((f) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(max * f)}" y2="${y(max * f)}" class="grid"/><text x="${P.l - 8}" y="${y(max * f) + 4}" class="axis" text-anchor="end">${fmtShort(max * f)}</text>`).join('');
    const bars = rows.map((r, i) => {
      const cx = P.l + gw * i + gw / 2;
      const tip = `${esc(r.label)}<br>Entradas <b>${fmt(r.income)}</b><br>Saídas <b>${fmt(r.spent)}</b><br>Saldo <b>${fmt(r.income - r.spent)}</b>`;
      return `<g class="ygroup ${r.current ? 'current' : ''}" data-tip="${tip}">
        <rect x="${P.l + gw * i}" y="${P.t}" width="${gw}" height="${ih}" class="yhit"/>
        <rect class="bar inc" x="${cx - bw - 2}" y="${y(r.income)}" width="${bw}" height="${ih + P.t - y(r.income)}" rx="4" style="animation-delay:${i * 40}ms"/>
        <rect class="bar out" x="${cx + 2}" y="${y(r.spent)}" width="${bw}" height="${ih + P.t - y(r.spent)}" rx="4" style="animation-delay:${i * 40 + 20}ms"/>
        <text x="${cx}" y="${H - 8}" class="axis ${r.current ? 'strong' : ''}" text-anchor="middle">${r.short}</text></g>`;
    }).join('');
    return `<svg class="yearchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Entradas e saídas por mês">${grid}${bars}</svg>`;
  },

  /** Mapa de calor estilo "contribuições" com os gastos variáveis do ano */
  heatmap(year, txs) {
    const byDay = {};
    txs.filter((t) => t.type === 'expense' && t.date.startsWith(year)).forEach((t) => { byDay[t.date] = (byDay[t.date] || 0) + t.amount; });
    const vals = Object.values(byDay).sort((a, b) => a - b);
    const q = (p) => vals[Math.floor(p * (vals.length - 1))] || 0;
    const th = [q(0.25), q(0.5), q(0.75), q(0.92)];
    const level = (v) => (!v ? 0 : v <= th[0] ? 1 : v <= th[1] ? 2 : v <= th[2] ? 3 : 4);
    const start = new Date(+year, 0, 1); start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const end = new Date(+year, 11, 31);
    const C = 13, G = 3, L = 30, T = 18;
    let cells = '', months = '', col = 0, lastM = -1;
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const row = (d.getDay() + 6) % 7;
      if (row === 0 && d > start) col++;
      if (d.getFullYear() !== +year) continue;
      const k = iso(d); const v = byDay[k] || 0;
      if (d.getMonth() !== lastM && row < 7) { lastM = d.getMonth(); months += `<text x="${L + col * (C + G)}" y="11" class="axis">${MONTHS_SHORT[lastM]}</text>`; }
      cells += `<rect x="${L + col * (C + G)}" y="${T + row * (C + G)}" width="${C}" height="${C}" rx="3" class="hm l${level(v)} ${k === todayISO() ? 'today' : ''}"
        style="animation-delay:${col * 12}ms" data-tip="${dateBR(k)}<br><b>${fmt(v)}</b>"/>`;
    }
    const days = ['seg', '', 'qua', '', 'sex', '', ''].map((t, i) => t ? `<text x="0" y="${T + i * (C + G) + 10}" class="axis">${t}</text>` : '').join('');
    const W = L + (col + 1) * (C + G);
    return `<svg class="heatmap" viewBox="0 0 ${W} ${T + 7 * (C + G)}" style="min-width:${W}px" role="img" aria-label="Mapa de gastos por dia">${months}${days}${cells}</svg>`;
  },

  /** Dispara as animações depois que o SVG entrou no DOM */
  animate(root = document) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      $$('.donut-seg', root).forEach((s) => s.setAttribute('stroke-dasharray', s.dataset.dash));
      $$('.orb-level', root).forEach((g) => { g.style.transform = `translateY(${g.dataset.level}px)`; });
    }));
  },

  /** Tooltip único compartilhado */
  bindTooltip() {
    const tip = document.createElement('div'); tip.className = 'chart-tip'; document.body.appendChild(tip);
    document.addEventListener('pointerover', (e) => {
      const el = e.target.closest('[data-tip]');
      if (!el) { tip.classList.remove('show'); return; }
      tip.innerHTML = el.dataset.tip; tip.classList.add('show');
    });
    document.addEventListener('pointermove', (e) => {
      if (!tip.classList.contains('show')) return;
      const w = tip.offsetWidth; const x = Math.min(innerWidth - w - 8, Math.max(8, e.clientX - w / 2));
      tip.style.transform = `translate(${x}px, ${Math.max(8, e.clientY - tip.offsetHeight - 14)}px)`;
    }, { passive: true });
    document.addEventListener('scroll', () => tip.classList.remove('show'), { passive: true, capture: true });
  },
};
