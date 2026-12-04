# KZN SYSTEM — site do bot do Telegram

Site em preto e vermelho com landing, login/cadastro, aprovação manual pelo administrador e aba **Telegram** para usar o bot pelo site.
Sem dependências externas: só Node 18+.

## Rodar local
```
ADMIN_USER=admin ADMIN_PASS=suasenhaforte npm start
```
Abra http://localhost:3000

## Subir no Railway
1. Suba esta pasta num repositório do GitHub e crie o serviço no Railway a partir dele.
2. Crie um **Volume** montado em `/data` (senão os usuários somem a cada deploy) e defina `DATA_DIR=/data`.
3. Variáveis de ambiente:

| Variável | Para quê |
|---|---|
| `ADMIN_USER` / `ADMIN_PASS` | Seu login de administrador (obrigatório definir a senha) |
| `SESSION_SECRET` | Texto aleatório longo (opcional, é gerado sozinho) |
| `DATA_DIR` | Pasta do banco (use o volume, ex.: `/data`) |
| `BOT_TOKEN` | Token do bot (mostra "Bot conectado" na aba Telegram) |
| `BOT_USERNAME` | Usuário do bot sem @ |
| `BOT_API_URL` / `BOT_API_KEY` | Endereço do seu bot que recebe os comandos do site (veja abaixo) |
| `ADMIN_CHAT_ID` | Alternativa: o site avisa você no Telegram a cada pedido |
| `SUPPORT_TELEGRAM` / `SUPPORT_WHATSAPP` | Contatos de suporte (também editáveis no painel) |

## Como o site "usa" o bot
Um bot do Telegram não recebe mensagem dele mesmo, então o site chama o seu bot por HTTP.
No código do seu bot, crie uma rota que receba:

```
POST BOT_API_URL
Authorization: Bearer BOT_API_KEY
{ "user": "nome_no_site", "command": "/dados" }
```
e responda `{ "reply": "texto que aparece no site" }`.
Sem `BOT_API_URL`, o site só envia o pedido para você via `ADMIN_CHAT_ID`.

## Personalizar
- Textos das abas de explicação: `public/features.json`
- Botões do menu do bot, bot e suporte: painel **Configurações** (logado como admin)
- Cores: variáveis no topo de `public/style.css`

## Fluxo de acesso
Cadastro → conta **Pendente** → você aprova em **Painel ADM / Usuários** → a pessoa passa a usar a aba Telegram.
