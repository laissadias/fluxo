# Configurar o login do Fluxo no Supabase

Leva uns 10 minutos e é gratuito.

## 1. Criar o projeto
1. Entre em https://supabase.com e crie uma conta (pode usar o login do GitHub).
2. Clique em **New project**, dê o nome `fluxo`, crie uma senha de banco (guarde-a) e escolha a região **South America (São Paulo)**.

## 2. Criar a tabela
1. No menu lateral, abra **SQL Editor → New query**.
2. Cole todo o conteúdo do arquivo [`schema.sql`](schema.sql) e clique em **Run**.

## 3. Fazer o e-mail mandar um CÓDIGO (não só um link)
> O Supabase só libera editar os modelos depois que o SMTP próprio (passo 5) estiver ligado. Até lá o e-mail chega com um **link**, e o site também aceita: é só clicar.

Em **Authentication → Emails** (ou *Email Templates*):

- **Confirm signup**: troque o corpo por:
  ```html
  <h2>Bem-vindo(a) ao Fluxo!</h2>
  <p>Seu código de confirmação é:</p>
  <h1 style="letter-spacing:6px">{{ .Token }}</h1>
  <p>Digite esse código na tela do Fluxo. Ele expira em 1 hora.</p>
  ```
  Assunto sugerido: `Seu código do Fluxo`.
- **Reset password**: mesmo modelo, com o texto "Seu código para criar uma nova senha é:".

## 4. Endereço do site
Em **Authentication → URL Configuration**:
- **Site URL**: `https://laissadias.github.io/fluxo/`

## 5. Envio de e-mails para qualquer pessoa (importante)
> ⏸️ SMTP desligado por enquanto: o Gmail novo (fluxo.controller@gmail.com) ainda não libera a senha de app. Quando liberar, religue com smtp.gmail.com, porta 465, e cole os modelos de [emails/](emails/) de novo (desligar o SMTP apaga os modelos).

O e-mail que vem de fábrica no Supabase **só entrega para os membros do seu projeto** e manda poucos e-mails por hora. Serve para você testar, mas não para outras pessoas se cadastrarem.

Para liberar para todo mundo, ligue um provedor de e-mail gratuito, por exemplo o **Resend** (3.000 e-mails/mês grátis):
1. Crie conta em https://resend.com e gere uma API key.
2. No Supabase: **Authentication → Emails → SMTP Settings → Enable custom SMTP**.
   - Host `smtp.resend.com` · Porta `465` · Usuário `resend` · Senha: a API key.
   - Remetente: `onboarding@resend.dev` para testar, ou um domínio seu verificado no Resend.

## 6. Passar as chaves para o site
> ✅ Já feito: projeto `fluxo` (São Paulo), chaves em `js/config.js`.

Em **Project Settings → API** (ou *Data API / API Keys*), copie:
- **Project URL** (ex.: `https://abcdxyz.supabase.co`)
- **anon / publishable key**

Elas vão no arquivo `js/config.js`. Essas duas são públicas por natureza; **nunca** use a `service_role` / `secret`.
