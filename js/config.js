/* ============================================================
   Fluxo · configuração do Supabase
   Preencha com os dados do seu projeto (Project Settings → API):
   - supabaseUrl:     "Project URL"
   - supabaseAnonKey: chave "anon" / "publishable"

   Essas duas chaves são PÚBLICAS por natureza (vão para o navegador
   de qualquer forma). Quem protege os dados é a Row Level Security
   configurada em supabase/schema.sql — cada usuário só lê o que é seu.
   Nunca coloque aqui a chave "service_role" / "secret".
   ============================================================ */
window.FLUXO_CONFIG = {
  supabaseUrl: '',
  supabaseAnonKey: '',
};
