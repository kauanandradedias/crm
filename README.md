# CRM para WhatsApp

CRM em português para quem vende pelo WhatsApp. Roda em cima da [Evolution API](https://github.com/EvolutionAPI/evolution-api) e mostra as conversas, o funil de vendas e as próximas ações na mesma tela. Se você quiser, uma IA sugere as respostas.

São só um `server.js` em Node 22 e uma interface em HTML, CSS e JavaScript puros. Não precisa de `npm install`.

## O que ele faz

A tela de início mostra quem está esperando resposta, as retomadas do dia e os leads parados. Também traz o valor em negociação, os fechados do mês e o volume de mensagens.

Nas conversas, você:

- vê imagens e figurinhas, ouve áudios, assiste a vídeos e baixa documentos;
- busca por nome, número ou `#etiqueta` e filtra por Esperando você, Não lidas, No funil ou Retomar;
- responde pela própria tela, com respostas rápidas que aceitam variáveis e atalhos de teclado (`J`/`K`, `/`, `Ctrl+Enter`).

Ao lado do chat fica a ficha do lead, com etapa, próxima ação, etiquetas, valor, sinal, origem, anotações e histórico. A IA também pode resumir a conversa ali.

O funil é um quadro de arrastar e soltar, com opção de ver em lista e filtrar por etiqueta. Dá para importar leads de uma planilha CSV.

Algumas regras existem para nenhum lead ser esquecido:

- toda etapa aberta ganha uma data de retomada;
- para fechar, é preciso informar o sinal; para marcar como perdido, o motivo;
- se a pessoa pediu para não receber mais contato, o servidor bloqueia o envio e a IA para ela.

A IA escreve a sugestão no tom das suas mensagens anteriores. Funciona com a API da Anthropic ou com qualquer API compatível com a da OpenAI. No seu computador, também dá para usar o Claude Code da sua assinatura.

A aba Análise mostra as taxas de resposta, proposta e fechamento e os motivos de perda. Se você tiver um relatório em Markdown (`RELATORIO-*.md`) na pasta indicada em `CRM_ANALISE`, ele aparece ali também.

## Requisitos

- Uma instância da Evolution API v2 conectada ao seu WhatsApp, com a chave da API.
- Node.js 22 ou Docker.

> A Evolution API se conecta pelo WhatsApp Web, sem usar a API oficial. O WhatsApp pode bloquear seu número, principalmente se você fizer envios em massa.

## Rodar no seu computador

```bash
cd crm
EVOLUTION_URL=http://127.0.0.1:8080 \
EVOLUTION_API_KEY=sua-chave \
EVOLUTION_INSTANCIA="Nome da instância" \
CRM_NOME=Ana \
node server.js
```

Abra http://127.0.0.1:3737. Rodando assim, o CRM só aceita acesso do próprio computador (`127.0.0.1`) e não pede senha. O funil fica em `crm/dados/`, que não vai para o git.

Se a sua Evolution está num servidor, use o `crm/iniciar.sh`. Ele abre um túnel SSH e lê a chave no `.env` do servidor, sem gravar a chave no seu computador. Os dados de acesso ficam em `crm/.local.env`, fora do git:

```bash
VPS=usuario@ip-do-servidor
EVOLUTION_INSTANCIA="Nome da instância"
CRM_NOME=Ana
CRM_NEGOCIO="vende sites para clínicas"
```

## Hospedar com Docker

O `docker-compose.yml` sobe a Evolution API, o Postgres dela e o CRM numa rede própria, com limite de memória e CPU. As portas abrem só em `127.0.0.1`, e o contêiner do CRM é somente leitura.

1. Copie `.env.example` para `.env` e preencha os valores. Gere os segredos com `openssl rand -hex 32`.
2. Rode `docker compose up -d`.
3. Conecte o WhatsApp pelo painel da Evolution e crie a instância com o nome de `EVOLUTION_INSTANCIA`.
4. Publique a porta `127.0.0.1:3737` com um proxy reverso ou um Cloudflare Tunnel.

Hospedado, o CRM só sobe com uma `CRM_SENHA` de 12 caracteres ou mais. Além da senha, ele tem:

- sessão de 30 dias em cookie `HttpOnly`, `Secure` e `SameSite=Strict`;
- bloqueio depois de várias senhas erradas;
- checagem de `Host` e `Origin` em cada pedido;
- CSP sem script inline.

### Num subcaminho (`seu-dominio.com/crm`)

Se o seu domínio já tem outro site, use o Worker em `crm/cloudflare-worker/`. Ele encaminha `seu-dominio.com/crm*` para o endereço do túnel:

```bash
cd crm/cloudflare-worker
cp wrangler.exemplo.toml wrangler.toml   # troque seu-dominio.com
npx wrangler deploy
```

## Configuração

| Variável | Para quê |
|---|---|
| `EVOLUTION_URL` | Endereço da Evolution API (padrão `http://127.0.0.1:18080`) |
| `EVOLUTION_API_KEY` | Chave da Evolution API (obrigatória) |
| `EVOLUTION_INSTANCIA` | Nome da instância (obrigatório) |
| `CRM_NOME` / `CRM_NEGOCIO` | Seu nome e o que você vende, usados na saudação e pela IA |
| `CRM_PORTA` / `CRM_ESCUTA` | Porta (3737) e endereço de escuta (`127.0.0.1`) |
| `CRM_SENHA` | Senha de login; obrigatória quando hospedado |
| `CRM_HOSTS` / `CRM_ORIGENS` | Hosts e origens públicos aceitos; definir `CRM_HOSTS` liga o modo hospedado |
| `CRM_BASE` | Subcaminho, por exemplo `/crm` |
| `CRM_ANALISE` | Pasta com relatórios `RELATORIO-*.md` para a aba Análise |

Você cadastra a chave da IA na tela de Ajustes. Ela fica em `crm/dados/ia.json`, que não vai para o git.

## Privacidade

Uma conversa só vai para a IA quando você pede uma sugestão ou um resumo, e apenas para o provedor que você escolheu. Se houver um relatório em `CRM_ANALISE`, ele vai junto. Fora isso, o CRM não manda dados para terceiros. As conversas e o funil têm dados pessoais dos seus contatos, então cuide do acesso ao servidor e à pasta `crm/dados/`.

## Licença

[MIT](LICENSE). As fontes incluídas têm licenças próprias, listadas no fim do arquivo LICENSE.
