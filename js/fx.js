/* ============================================================
   Fluxo · efeitos (contadores, spotlight, tilt, ímã, confete, toasts)
   ============================================================ */
const FX = {
  /** Anima números de 0 (ou do valor anterior) até o alvo */
  countUp(root = document) {
    $$('[data-count]', root).forEach((el) => {
      const target = parseFloat(el.dataset.count) || 0;
      const from = parseFloat(el.dataset.from || 0);
      const format = el.dataset.format === 'pct' ? (v) => Math.round(v) + '%' : (v) => fmt(v);
      if (prefersReducedMotion()) { el.textContent = format(target); return; }
      const dur = 1100; const t0 = performance.now();
      const ease = (t) => 1 - Math.pow(1 - t, 4);
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur);
        el.textContent = format(from + (target - from) * ease(t));
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  },

  /** Borda que acompanha o mouse + inclinação 3D */
  isLite() { return document.documentElement.classList.contains('lite'); },

  bindCards(root = document) {
    if (this.isLite()) return; // sem mouse não há spotlight/tilt
    $$('.card', root).forEach((card) => {
      if (card._fx) return; card._fx = true;
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - r.left}px`);
        card.style.setProperty('--my', `${e.clientY - r.top}px`);
        if (card.classList.contains('tilt') && !prefersReducedMotion()) {
          const rx = ((e.clientY - r.top) / r.height - 0.5) * -6;
          const ry = ((e.clientX - r.left) / r.width - 0.5) * 8;
          card.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg)`;
        }
      });
      card.addEventListener('pointerleave', () => { card.style.transform = ''; });
    });
  },

  /** Botões "magnéticos" que puxam levemente em direção ao cursor */
  bindMagnetic(root = document) {
    if (this.isLite()) return;
    $$('.magnetic', root).forEach((el) => {
      if (el._mag) return; el._mag = true;
      el.addEventListener('pointermove', (e) => {
        if (prefersReducedMotion()) return;
        const r = el.getBoundingClientRect();
        const x = e.clientX - (r.left + r.width / 2); const y = e.clientY - (r.top + r.height / 2);
        el.style.transform = `translate(${x * 0.25}px, ${y * 0.3}px)`;
      });
      el.addEventListener('pointerleave', () => { el.style.transform = ''; });
    });
  },

  /** Ondinha ao clicar em qualquer .btn */
  ripple(e) {
    const btn = e.target.closest('.btn, .chip, .nav-item');
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const s = document.createElement('span');
    s.className = 'ripple';
    const size = Math.max(r.width, r.height) * 2;
    s.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
    btn.appendChild(s);
    setTimeout(() => s.remove(), 650);
  },

  toast(msg, type = 'ok', action) {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `<span class="toast-dot"></span><span>${esc(msg)}</span>`;
    if (action) {
      const b = document.createElement('button'); b.className = 'toast-action'; b.textContent = action.label;
      b.onclick = () => { action.run(); close(); };
      el.appendChild(b);
    }
    $('#toasts').appendChild(el);
    const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
    setTimeout(close, action ? 5500 : 3200);
  },

  confetti(x = innerWidth / 2, y = innerHeight / 2) {
    if (prefersReducedMotion()) return;
    const cv = $('#confetti'); const ctx = cv.getContext('2d');
    cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio;
    ctx.scale(devicePixelRatio, devicePixelRatio);
    const colors = ['#c6f35a', '#8b7bff', '#5ad1ff', '#ff7bd5', '#ffd45a', '#3fe0a0'];
    const parts = Array.from({ length: 140 }, () => ({
      x, y, vx: (Math.random() - 0.5) * 14, vy: Math.random() * -14 - 4,
      r: 4 + Math.random() * 6, c: colors[(Math.random() * colors.length) | 0],
      rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, shape: Math.random() > 0.5,
    }));
    let frame = 0;
    const tick = () => {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      parts.forEach((p) => {
        p.vy += 0.38; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
        if (p.shape) ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); else { ctx.beginPath(); ctx.arc(0, 0, p.r / 2.4, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      });
      if (++frame < 160) requestAnimationFrame(tick); else ctx.clearRect(0, 0, innerWidth, innerHeight);
    };
    tick();
  },

  /** Brilho suave que segue o cursor no fundo */
  cursorGlow() {
    const g = $('.cursor-glow');
    if (this.isLite()) return; // no celular esse loop rodaria para sempre sem motivo
    let tx = innerWidth / 2, ty = innerHeight / 3, x = tx, y = ty;
    addEventListener('pointermove', (e) => { tx = e.clientX; ty = e.clientY; }, { passive: true });
    const loop = () => { x += (tx - x) * 0.08; y += (ty - y) * 0.08; g.style.transform = `translate(${x}px, ${y}px)`; requestAnimationFrame(loop); };
    if (!prefersReducedMotion()) loop();
  },

  bindAll(root = document) { this.bindCards(root); this.bindMagnetic(root); this.countUp(root); },
};
