/* ============================================================
   Fluxo · contas (Supabase Auth) + sincronização na nuvem
   - Cadastro com e-mail e senha → código de confirmação por e-mail
   - Login com e-mail e senha nas próximas vezes
   - Esqueci a senha → código por e-mail + nova senha
   - Dados de cada usuário na tabela user_data (protegida por RLS)
   - Modo demonstração sem conta (dados só no navegador)
   ============================================================ */
const CFG = window.FLUXO_CONFIG || {};
const DEMO_KEY = 'fluxo:demo';
const LEGACY_KEY = 'fluxo:v1'; // dados de antes do login existir

const Cloud = {
  client: null,
  user: null,
  mode: null, // 'user' | 'demo'
  status: 'idle', // idle | saving | saved | offline | error
  statusMsg: '',
  timer: null,

  configured() { return !!(CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase?.createClient); },

  init() {
    if (!this.configured()) return;
    this.client = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    this.client.auth.onAuthStateChange((event) => {
      // sessão expirou ou saiu em outra aba → volta para o login
      if (event === 'SIGNED_OUT' && this.mode === 'user') location.reload();
      // chegou pelo link "redefinir senha" do e-mail
      if (event === 'PASSWORD_RECOVERY') this.recovery = true;
    });
    Store.onChange(() => this.queueSave());
    addEventListener('online', () => { if (this.isDirty()) this.push(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.flush(); });
  },

  async session() {
    if (!this.client) return null;
    try { const { data } = await this.client.auth.getSession(); return data.session; } catch (e) { return null; }
  },

  userKey() { return `fluxo:user:${this.user.id}`; },
  dirtyKey() { return `${Store.storageKey}:dirty`; },
  isDirty() { try { return localStorage.getItem(this.dirtyKey()) === '1'; } catch (e) { return false; } },
  setDirty(v) { try { v ? localStorage.setItem(this.dirtyKey(), '1') : localStorage.removeItem(this.dirtyKey()); } catch (e) { /* sem storage */ } },

  /* ---------- sincronização ---------- */
  async pull() {
    const { data, error } = await this.client.from('user_data').select('data, updated_at').eq('user_id', this.user.id).maybeSingle();
    if (error) throw error;
    return data;
  },

  queueSave() {
    if (this.mode !== 'user') return;
    this.setDirty(true);
    this.setStatus('saving');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.push(), 900);
  },

  flush() { if (this.mode === 'user' && this.timer) { clearTimeout(this.timer); this.timer = null; return this.push(); } return Promise.resolve(); },

  async push() {
    if (this.mode !== 'user' || !this.user) return;
    this.timer = null;
    if (!navigator.onLine) { this.setStatus('offline'); return; }
    this.setStatus('saving');
    const { error } = await this.client.from('user_data').upsert({ user_id: this.user.id, data: Store.state, updated_at: new Date().toISOString() });
    if (error) { console.warn(error); this.setStatus('error', Auth.translate(error)); return; }
    this.setDirty(false);
    this.setStatus('saved');
  },

  label() {
    if (this.mode === 'demo') return 'Demonstração · só neste navegador';
    return { idle: '', saving: 'Salvando…', saved: 'Salvo na nuvem', offline: 'Offline · salvo neste aparelho', error: this.statusMsg || 'Erro ao sincronizar' }[this.status];
  },

  setStatus(s, msg = '') {
    this.status = s; this.statusMsg = msg;
    $$('[data-sync]').forEach((el) => { el.textContent = this.label(); el.dataset.state = s; el.title = msg; });
  },

  /** Bloco compacto da conta na barra lateral */
  renderSide() {
    const el = $('#sideAccount'); if (!el) return;
    if (this.mode === 'user') {
      const email = this.user.email || '';
      el.innerHTML = `<span class="avatar">${esc((Store.state.profile.name || email)[0] || '?').toUpperCase()}</span>
        <div class="sa-text"><b title="${esc(email)}">${esc(Store.state.profile.name || email)}</b><small class="sync" data-sync data-state="${this.status}">${this.label()}</small></div>
        <button class="icon-btn sm" title="Sair" aria-label="Sair da conta" onclick="Cloud.logout()">⎋</button>`;
    } else if (this.mode === 'demo') {
      el.innerHTML = `<span class="avatar">👀</span><div class="sa-text"><b>Demonstração</b><small class="sync" data-sync data-state="idle">${this.label()}</small></div>
        <button class="icon-btn sm" title="Criar conta / entrar" aria-label="Criar conta ou entrar" onclick="Cloud.logout()">⎋</button>`;
    } else el.innerHTML = '';
  },

  /* ---------- entrar ---------- */
  async enterUser(user) {
    this.user = user; this.mode = 'user';
    const key = this.userKey();
    Store.storageKey = key;
    const cache = Store.readCache(key);
    const dirty = this.isDirty();
    let remote = null, offline = false;
    try { remote = await this.pull(); } catch (e) { console.warn(e); offline = true; this.setStatus('error', Auth.translate(e)); }

    let state; let needPush = false;
    if (remote?.data) {
      // dados locais não enviados e mais novos vencem (ex.: editou offline)
      if (dirty && cache?.savedAt && cache.savedAt > remote.updated_at) { state = cache; needPush = true; } else state = remote.data;
    } else if (cache) { state = cache; needPush = !offline; } else {
      const legacy = Store.readCache(LEGACY_KEY);
      state = legacy?.profile?.onboarded ? legacy : Store.fresh();
      if (legacy) try { localStorage.removeItem(LEGACY_KEY); } catch (e) { /* ok */ }
      needPush = !offline;
    }
    if (!state.profile.name && user.user_metadata?.name) state.profile.name = user.user_metadata.name;
    Store.setState(state, key);
    if (needPush) this.push(); else if (!offline) this.setStatus('saved');
    Boot.enterApp();
  },

  enterDemo() {
    this.mode = 'demo'; this.user = null;
    try { sessionStorage.setItem('fluxo:mode', 'demo'); } catch (e) { /* ok */ }
    Store.storageKey = DEMO_KEY;
    const cache = Store.readCache(DEMO_KEY);
    if (cache) Store.setState(cache, DEMO_KEY); else Store.seedDemo('Visitante');
    Boot.enterApp();
  },

  async logout() {
    if (this.mode === 'demo') {
      try { sessionStorage.removeItem('fluxo:mode'); localStorage.removeItem(DEMO_KEY); } catch (e) { /* ok */ }
      location.hash = ''; location.reload(); return;
    }
    await this.flush();
    if (this.isDirty()) {
      const ok = confirm('Algumas alterações ainda não foram enviadas para a nuvem (sem conexão). Sair mesmo assim? Elas serão perdidas.');
      if (!ok) return;
    }
    // limpa o cache local da conta para não deixar dados em computador compartilhado
    try { localStorage.removeItem(this.userKey()); localStorage.removeItem(this.dirtyKey()); } catch (e) { /* ok */ }
    this.mode = null;
    await this.client.auth.signOut();
    location.hash = ''; location.reload();
  },

  accountHTML() {
    if (this.mode === 'demo') {
      return `<div class="acc-row"><span class="avatar">👀</span><div><b>Demonstração</b><small>dados só neste navegador</small></div></div>
        <button class="btn sm primary" onclick="Cloud.logout()">Criar conta / entrar</button>`;
    }
    if (this.mode !== 'user') return '';
    const email = this.user.email || '';
    return `<div class="acc-row"><span class="avatar">${esc((Store.state.profile.name || email)[0] || '?').toUpperCase()}</span>
      <div><b title="${esc(email)}">${esc(email)}</b><small class="sync" data-sync data-state="${this.status}">${this.label()}</small></div></div>
      <button class="btn sm ghost" onclick="Cloud.logout()">Sair</button>`;
  },
};

/* ============================================================
   Tela de login / cadastro / código
   ============================================================ */
const Auth = {
  view: 'login',
  email: '',
  cooldownUntil: 0,
  busy: false,

  translate(err) {
    const m = String(err?.message || err || '');
    const code = err?.code || '';
    if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
    if (/Error sending (confirmation|recovery|magic link|email)/i.test(m)) return 'Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos.';
    if (code === 'email_not_confirmed' || /Email not confirmed/i.test(m)) return 'Seu e-mail ainda não foi confirmado.';
    if (/already registered|already been registered/i.test(m)) return 'Este e-mail já tem conta. Entre com sua senha.';
    if (/token has expired|invalid.*token|otp.*(expired|invalid)/i.test(m)) return 'Código inválido ou expirado. Confira ou peça um novo.';
    if (/email rate limit/i.test(m) || code === 'over_email_send_rate_limit') return 'Limite de envio de e-mails atingido. Tente de novo mais tarde.';
    if (/rate limit|security purposes|too many/i.test(m)) return 'Muitas tentativas seguidas. Aguarde um minuto e tente de novo.';
    if (/Password should be at least/i.test(m)) return 'A senha é curta demais.';
    if (/weak.*password|password.*weak/i.test(m)) return 'Senha fraca. Use letras, números e pelo menos 8 caracteres.';
    if (/invalid format|valid email/i.test(m)) return 'Esse e-mail não parece válido.';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sem conexão com o servidor. Verifique sua internet.';
    if (/Could not find the table|relation .* does not exist|PGRST205|42P01/i.test(m + code)) return 'Banco não configurado: rode o arquivo supabase/schema.sql no Supabase.';
    if (/signups not allowed|Signups not allowed/i.test(m)) return 'Novos cadastros estão desativados no momento.';
    return m || 'Algo deu errado. Tente de novo.';
  },

  open(view = 'login') {
    this.view = view;
    if (view !== 'verify') this.stopWatch();
    $('#auth').hidden = false;
    this.render();
  },
  close() { const a = $('#auth'); a.classList.add('out'); setTimeout(() => { a.hidden = true; a.classList.remove('out'); a.innerHTML = ''; }, 350); },

  field(id, label, type = 'text', attrs = '') {
    const pw = type === 'password';
    return `<label class="field big">${label}<span class="input-wrap"><input id="${id}" type="${type}" ${attrs}/>${pw ? `<button type="button" class="pw-toggle" data-pw="${id}" aria-label="Mostrar senha">👁</button>` : ''}</span></label>`;
  },

  render() {
    const v = this.view; const on = Cloud.configured();
    const off = on ? '' : '<div class="banner lock small">⚙️ <span>O login ainda não foi configurado neste site. Use a demonstração enquanto isso.</span></div>';
    const demo = `<div class="auth-or"><span>ou</span></div><button type="button" class="btn ghost wide" id="aDemo">👀 Ver demonstração sem conta</button>`;
    const brand = `<div class="auth-brand"><svg viewBox="0 0 64 64" class="ob-logo"><path d="M10 40c9 0 11-18 22-18s13 18 22 18" stroke="url(#bg-g)" stroke-width="7" fill="none" stroke-linecap="round"/></svg><span>Fluxo</span></div>`;
    const views = {
      login: `${brand}<h1>Entrar</h1><p class="muted">Bem-vindo(a) de volta. Use o e-mail e a senha do seu cadastro.</p>${off}
        <form id="aForm" novalidate>
          ${this.field('aEmail', 'E-mail', 'email', `autocomplete="email" required value="${esc(this.email)}" ${on ? 'autofocus' : 'disabled'}`)}
          ${this.field('aPass', 'Senha', 'password', `autocomplete="current-password" required ${on ? '' : 'disabled'}`)}
          <p class="auth-err" id="aErr" role="alert"></p>
          <button class="btn primary lg wide" ${on ? '' : 'disabled'}>Entrar</button>
        </form>
        <div class="auth-links"><button type="button" class="link" data-go="forgot" ${on ? '' : 'disabled'}>Esqueci a senha</button><span>Não tem conta? <button type="button" class="link" data-go="signup" ${on ? '' : 'disabled'}>Cadastre-se</button></span></div>
        ${demo}`,
      signup: `${brand}<h1>Criar conta</h1><p class="muted">Vamos enviar um código para confirmar seu e-mail.</p>
        <form id="aForm" novalidate>
          ${this.field('aName', 'Como quer ser chamado(a)?', 'text', 'autocomplete="given-name" autofocus maxlength="40"')}
          ${this.field('aEmail', 'E-mail', 'email', `autocomplete="email" required value="${esc(this.email)}"`)}
          ${this.field('aPass', 'Senha (mínimo 8 caracteres)', 'password', 'autocomplete="new-password" required minlength="8"')}
          <div class="pw-meter" aria-hidden="true"><span></span></div>
          ${this.field('aPass2', 'Repita a senha', 'password', 'autocomplete="new-password" required')}
          <p class="auth-err" id="aErr" role="alert"></p>
          <button class="btn primary lg wide">Criar conta e enviar código</button>
        </form>
        <div class="auth-links"><span>Já tem conta? <button type="button" class="link" data-go="login">Entrar</button></span></div>`,
      verify: `${brand}<h1>Confirme seu e-mail</h1><p class="muted">Enviamos um e-mail para <b>${esc(this.email)}</b>. Digite o código abaixo <b>ou</b> clique no link do e-mail. Confira também a caixa de spam.</p>
        <p class="hint watch-hint"><span class="spinner"></span> Pode confirmar até pelo celular: esta tela entra sozinha assim que o e-mail for confirmado.</p>
        <form id="aForm" novalidate>
          <label class="field big">Código de confirmação<input id="aCode" class="code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="••••••" autofocus/></label>
          <p class="auth-err" id="aErr" role="alert"></p>
          <button class="btn primary lg wide">Confirmar e entrar</button>
        </form>
        <div class="auth-links"><button type="button" class="link" id="aResend">Reenviar código</button><button type="button" class="link" id="aCheck">Já confirmei pelo link</button><button type="button" class="link" data-go="signup">Usar outro e-mail</button></div>`,
      forgot: `${brand}<h1>Esqueci a senha</h1><p class="muted">Informe seu e-mail. Vamos enviar um código para você criar uma nova senha.</p>
        <form id="aForm" novalidate>
          ${this.field('aEmail', 'E-mail', 'email', `autocomplete="email" required autofocus value="${esc(this.email)}"`)}
          <p class="auth-err" id="aErr" role="alert"></p>
          <button class="btn primary lg wide">Enviar código</button>
        </form>
        <div class="auth-links"><button type="button" class="link" data-go="login">← Voltar para o login</button></div>`,
      reset: `${brand}<h1>Nova senha</h1><p class="muted">Enviamos um e-mail para <b>${esc(this.email)}</b>. Se ele trouxer um <b>link</b>, é só clicar nele. Se trouxer um <b>código</b>, digite abaixo com a nova senha.</p>
        <form id="aForm" novalidate>
          <label class="field big">Código<input id="aCode" class="code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="••••••" autofocus/></label>
          ${this.field('aPass', 'Nova senha (mínimo 8 caracteres)', 'password', 'autocomplete="new-password" required minlength="8"')}
          <div class="pw-meter" aria-hidden="true"><span></span></div>
          ${this.field('aPass2', 'Repita a nova senha', 'password', 'autocomplete="new-password" required')}
          <p class="auth-err" id="aErr" role="alert"></p>
          <button class="btn primary lg wide">Salvar nova senha e entrar</button>
        </form>
        <div class="auth-links"><button type="button" class="link" id="aResend">Reenviar código</button><button type="button" class="link" data-go="login">← Voltar</button></div>`,
      newpass: `${brand}<h1>Nova senha</h1><p class="muted">Escolha uma nova senha para a sua conta.</p>
        <form id="aForm" novalidate>
          ${this.field('aPass', 'Nova senha (mínimo 8 caracteres)', 'password', 'autocomplete="new-password" required minlength="8" autofocus')}
          <div class="pw-meter" aria-hidden="true"><span></span></div>
          ${this.field('aPass2', 'Repita a nova senha', 'password', 'autocomplete="new-password" required')}
          <p class="auth-err" id="aErr" role="alert"></p>
          <button class="btn primary lg wide">Salvar nova senha e entrar</button>
        </form>`,
    };
    $('#auth').innerHTML = `<div class="ob-card auth-card" data-view="${v}"><div class="ob-body">${views[v]}</div></div>`;
    setTimeout(() => $('#auth [autofocus]')?.focus(), 60);
    this.bind();
  },

  err(msg) { const e = $('#aErr'); if (!e) return; e.textContent = msg || ''; if (msg) { const f = $('#aForm'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); } },

  async run(btn, fn) {
    if (this.busy) return;
    this.busy = true; this.err('');
    const label = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Aguarde…';
    try { await fn(); } catch (e) { this.err(this.translate(e)); }
    finally { this.busy = false; if (btn.isConnected) { btn.disabled = false; btn.innerHTML = label; } }
  },

  passScore(p) { let s = 0; if (p.length >= 8) s++; if (p.length >= 12) s++; if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++; if (/\d/.test(p)) s++; if (/[^A-Za-z0-9]/.test(p)) s++; return Math.min(4, s); },

  checkNewPass() {
    const p = $('#aPass').value, p2 = $('#aPass2').value;
    if (p.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
    if (p !== p2) return 'As senhas não são iguais.';
    return '';
  },

  /** Na tela de verificação: tenta entrar de tempos em tempos (e ao voltar para a aba).
      Assim, se a pessoa clicar no link pelo celular, o computador entra sozinho. */
  watchConfirm() {
    this.stopWatch();
    if (!this.pending) return;
    const started = Date.now();
    const tick = () => { if (document.visibilityState === 'visible') this.tryPending(); };
    this.watchTimer = setInterval(() => { if (Date.now() - started > 15 * 60000) return this.stopWatch(); tick(); }, 10000);
    this.onFocus = () => tick();
    addEventListener('focus', this.onFocus);
    document.addEventListener('visibilitychange', this.onFocus);
  },
  stopWatch() {
    clearInterval(this.watchTimer); this.watchTimer = null;
    if (this.onFocus) { removeEventListener('focus', this.onFocus); document.removeEventListener('visibilitychange', this.onFocus); this.onFocus = null; }
  },
  async tryPending(manual = false) {
    if (!this.pending || this.checking || this.view !== 'verify') return false;
    this.checking = true;
    try {
      const { data, error } = await Cloud.client.auth.signInWithPassword(this.pending);
      if (error) { if (manual) this.err(/not confirmed/i.test(error.message) ? 'Ainda não confirmado. Clique no link do e-mail e tente de novo.' : this.translate(error)); return false; }
      this.pending = null; this.stopWatch();
      FX.toast('E-mail confirmado! 🎉'); this.close(); await Cloud.enterUser(data.user);
      setTimeout(() => FX.confetti(innerWidth / 2, innerHeight / 3), 400);
      return true;
    } finally { this.checking = false; }
  },

  startCooldown() {
    this.cooldownUntil = Date.now() + 60000;
    const tick = () => {
      const b = $('#aResend'); if (!b) return;
      const left = Math.ceil((this.cooldownUntil - Date.now()) / 1000);
      if (left > 0) { b.disabled = true; b.textContent = `Reenviar código (${left}s)`; setTimeout(tick, 1000); } else { b.disabled = false; b.textContent = 'Reenviar código'; }
    };
    tick();
  },

  bind() {
    const A = $('#auth'); const sb = Cloud.client?.auth;
    $$('[data-go]', A).forEach((b) => (b.onclick = () => { this.email = $('#aEmail')?.value.trim() || this.email; this.open(b.dataset.go); }));
    $('#aDemo', A)?.addEventListener('click', () => { this.close(); Cloud.enterDemo(); });
    $$('[data-pw]', A).forEach((b) => (b.onclick = () => { const i = $('#' + b.dataset.pw); i.type = i.type === 'password' ? 'text' : 'password'; b.classList.toggle('on', i.type === 'text'); }));
    const pass = $('#aPass', A); const meter = $('.pw-meter span', A);
    if (pass && meter) pass.addEventListener('input', () => { const s = this.passScore(pass.value); meter.style.width = `${(s / 4) * 100}%`; meter.dataset.s = s; });
    const code = $('#aCode', A);
    if (code) code.addEventListener('input', () => { code.value = code.value.replace(/\D/g, ''); });
    if (Date.now() < this.cooldownUntil) this.startCooldown();
    if (this.view === 'verify') this.watchConfirm();
    $('#aCheck', A)?.addEventListener('click', (e) => this.run(e.currentTarget, async () => {
      if (!this.pending) { this.open('login'); return this.err('Agora é só entrar com seu e-mail e senha.'); }
      await this.tryPending(true);
    }));

    $('#aResend', A)?.addEventListener('click', (e) => this.run(e.currentTarget, async () => {
      const { error } = this.view === 'reset' ? await sb.resetPasswordForEmail(this.email) : await sb.resend({ type: 'signup', email: this.email });
      if (error) throw error;
      FX.toast('Novo código enviado ✉️'); this.startCooldown();
    }));

    const form = $('#aForm', A); if (!form) return;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const btn = form.querySelector('button.primary');
      const email = $('#aEmail')?.value.trim().toLowerCase();
      if (email !== undefined) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return this.err('Digite um e-mail válido.');
        this.email = email;
      }
      const actions = {
        login: async () => {
          const { data, error } = await sb.signInWithPassword({ email, password: $('#aPass').value });
          if (error) {
            if (error.code === 'email_not_confirmed' || /not confirmed/i.test(error.message)) {
              await sb.resend({ type: 'signup', email });
              this.pending = { email, password: $('#aPass').value };
              this.open('verify'); this.startCooldown(); FX.toast('Enviamos um novo código para confirmar seu e-mail');
              return;
            }
            throw error;
          }
          this.close(); await Cloud.enterUser(data.user);
        },
        signup: async () => {
          const bad = this.checkNewPass(); if (bad) return this.err(bad);
          const name = $('#aName').value.trim();
          const { data, error } = await sb.signUp({ email, password: $('#aPass').value, options: { data: { name }, emailRedirectTo: location.origin + location.pathname } });
          if (error) throw error;
          if (data.user && data.user.identities && data.user.identities.length === 0) throw new Error('User already registered');
          if (data.session) { this.close(); await Cloud.enterUser(data.user); return; } // confirmação desativada no projeto
          this.pending = { email, password: $('#aPass').value };
          this.open('verify'); this.startCooldown();
        },
        verify: async () => {
          const token = $('#aCode').value.trim();
          if (token.length < 6) return this.err('Digite o código completo que chegou no e-mail.');
          let res = await sb.verifyOtp({ email: this.email, token, type: 'signup' });
          if (res.error) res = await sb.verifyOtp({ email: this.email, token, type: 'email' });
          if (res.error) throw res.error;
          this.pending = null; this.stopWatch();
          FX.toast('E-mail confirmado! 🎉'); this.close(); await Cloud.enterUser(res.data.user);
          setTimeout(() => FX.confetti(innerWidth / 2, innerHeight / 3), 400);
        },
        forgot: async () => {
          const { error } = await sb.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
          if (error) throw error;
          this.open('reset'); this.startCooldown();
        },
        newpass: async () => {
          const bad = this.checkNewPass(); if (bad) return this.err(bad);
          const u = await sb.updateUser({ password: $('#aPass').value });
          if (u.error) throw u.error;
          Cloud.recovery = false;
          FX.toast('Senha alterada ✓'); this.close(); await Cloud.enterUser(u.data.user);
        },
        reset: async () => {
          const token = $('#aCode').value.trim();
          if (token.length < 6) return this.err('Digite o código completo que chegou no e-mail.');
          const bad = this.checkNewPass(); if (bad) return this.err(bad);
          const v = await sb.verifyOtp({ email: this.email, token, type: 'recovery' });
          if (v.error) throw v.error;
          const u = await sb.updateUser({ password: $('#aPass').value });
          if (u.error) throw u.error;
          FX.toast('Senha alterada ✓'); this.close(); await Cloud.enterUser(u.data.user);
        },
      };
      this.run(btn, actions[this.view]);
    });
  },
};

/* ============================================================
   Inicialização
   ============================================================ */
const Boot = {
  started: false,
  initialHash: location.hash,
  /** Link do e-mail expirado/inválido volta com #error=...; mostra uma mensagem amigável. */
  readLinkError() {
    const h = new URLSearchParams(Boot.initialHash.replace(/^#/, ''));
    if (!h.get('error') && !h.get('error_code')) return '';
    history.replaceState(null, '', location.pathname);
    return /expired/i.test(h.get('error_code') + h.get('error_description')) ? 'Esse link expirou. Entre com sua senha ou peça um novo código.' : 'Não foi possível confirmar pelo link. Tente entrar com sua senha.';
  },
  async start() {
    Cloud.init();
    App.setup();
    const linkErr = Boot.readLinkError();
    const session = await Cloud.session();
    const fromLink = /access_token|type=/.test(Boot.initialHash) || /[?&]code=/.test(location.search);
    if (fromLink) history.replaceState(null, '', location.pathname + '#/dashboard');
    if (session?.user && (Cloud.recovery || /type=recovery/.test(Boot.initialHash))) { $('#bootLoader')?.remove(); return Auth.open('newpass'); }
    if (session?.user) {
      if (fromLink) setTimeout(() => FX.toast('E-mail confirmado! 🎉'), 600);
      return Cloud.enterUser(session.user);
    }
    if (linkErr) { $('#bootLoader')?.remove(); Auth.open('login'); return Auth.err(linkErr); }
    let demo = false; try { demo = sessionStorage.getItem('fluxo:mode') === 'demo'; } catch (e) { /* ok */ }
    if (demo) return Cloud.enterDemo();
    $('#bootLoader')?.remove();
    Auth.open('login');
  },
  enterApp() {
    $('#bootLoader')?.remove();
    document.documentElement.classList.toggle('demo', Cloud.mode === 'demo');
    App.start();
    Cloud.renderSide();
    Store.onChange(() => Cloud.renderSide());
  },
};

document.addEventListener('DOMContentLoaded', () => Boot.start());
