# 〰️ Fluxo — controle financeiro pessoal

> Seu dinheiro, em fluxo. Um app de finanças pessoais com interface animada, planejamento mensal que "congela" os meses passados e exportação de planilhas.

**🔗 Demo:** [laissadias.github.io/fluxo](https://laissadias.github.io/fluxo/)

<!-- Dica: coloque um print ou GIF aqui → ![Fluxo](docs/preview.gif) -->

---

## ✨ Funcionalidades

| | |
|---|---|
| 🫧 **Painel com orbe líquido** | O saldo disponível vira um orbe com "água" animada que baixa conforme você gasta — e muda de cor (verde → âmbar → vermelho). |
| 📅 **Meses congelados** | Cada mês guarda a própria renda, gastos fixos e orçamentos. Quando o mês acaba, os valores ficam travados: mudar a renda do mês seguinte **não altera o passado**. |
| 🧾 **Cadastro em várias categorias** | Mercado, Uber, restaurantes, assinaturas… e um mesmo gasto pode ser **dividido entre várias categorias** (ex.: compra no atacado = mercado + casa). |
| 💳 **Formas de pagamento + parcelas** | Crédito, débito, Pix, dinheiro, boleto, vale. Compras no crédito podem ser **parceladas**, e cada parcela cai no mês certo. |
| 📊 **Exportação de planilhas** | `.xlsx` **mensal, semanal, por período ou anual**, com abas de resumo, movimentações, categorias e formas de pagamento (e "mês a mês" no anual). Fallback em `.csv`. |
| 📈 **Gráficos em SVG puro** | Ritmo de gastos vs. ritmo ideal, rosca por categoria, 12 meses entradas × saídas e mapa de calor diário estilo GitHub. |
| 🧠 **Insights automáticos** | Projeção de fim de mês, comparação com o mês anterior, orçamento estourado, contas em aberto. |
| 🎯 **Metas** | Anéis de progresso, depósitos/retiradas e confete quando você bate a meta. |
| 🌗 **Tema claro/escuro**, 📱 **responsivo**, ⌨️ atalho `N` para novo lançamento, 💾 backup em JSON. |

## 🛠️ Tecnologias

- **HTML, CSS e JavaScript puros** — sem framework, sem build.
- Gráficos desenhados à mão em **SVG**; animações em **CSS** + `requestAnimationFrame`.
- [SheetJS](https://sheetjs.com/) para gerar `.xlsx` no navegador.
- Dados salvos no **localStorage** (nada sai do seu navegador).
- Deploy automático com **GitHub Actions → GitHub Pages**.

## 🧩 Como funciona a regra dos meses

```
dezembro (encerrado)  ── congelado ──►  renda R$ 5.000 (não muda mais)
janeiro  (atual)      ── editado   ──►  renda R$ 6.000
fevereiro (futuro)    ── herda janeiro se ainda não existir
```

- Um mês novo nasce como **cópia do mês anterior** (renda, fixos, orçamentos).
- Ao abrir o app, todos os meses até o atual são materializados — por isso um mês encerrado nunca é afetado por mudanças posteriores.
- No planejamento você escolhe se a alteração vale **só para o mês** ou **também para os meses seguintes**.

## 🚀 Rodando localmente

É um site estático — basta servir a pasta:

```bash
npx serve .
# ou
python -m http.server 8000
```

Ou simplesmente abra o `index.html` no navegador.

## 🌐 Publicando no GitHub Pages

1. Suba este repositório para o GitHub (branch `main`).
2. Em **Settings → Pages**, em *Build and deployment*, escolha **Source: GitHub Actions**.
3. A cada push, o workflow em `.github/workflows/deploy.yml` publica o site.

## 📁 Estrutura

```
├── index.html
├── css/styles.css
└── js/
    ├── utils.js     # formatação, datas, helpers
    ├── store.js     # dados, regra dos meses, cálculos, dados de exemplo
    ├── charts.js    # orbe, rosca, ritmo, 12 meses, mapa de calor (SVG)
    ├── fx.js        # contadores, spotlight, tilt 3D, botões magnéticos, confete
    ├── export.js    # planilhas .xlsx/.csv
    └── app.js       # telas, modais e onboarding
```

## 📄 Licença

MIT
