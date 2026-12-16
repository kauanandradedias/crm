# CRM para WhatsApp

Um CRM leve, em português, para quem vende pelo WhatsApp. Ele roda sobre a [Evolution API](https://github.com/EvolutionAPI/evolution-api) e junta num só lugar as conversas, o funil de vendas e as próximas ações, com uma IA que sugere respostas.

Não tem dependências: é um único `server.js` em Node 22 e uma interface em HTML, CSS e JavaScript puros.

## O que ele faz

- **Início:** mostra o que fazer agora. Aparecem a fila de quem espera sua resposta, as retomadas do dia, o valor em negociação, os fechados do mês, o volume de mensagens e os leads parados.
- **Conversas:**
  - Chat completo, com imagens, figurinhas, áudios e vídeos tocando na própria tela, e documentos para baixar.
  - Busca, também por `#etiqueta`, e filtros (Esperando você, Não lidas, No funil, Retomar).
  - Respostas rápidas com variáveis, atalhos de teclado (`J`/`K`, `/`, `Ctrl+Enter`) e envio pela Evolution.
- **Ficha do lead,** ao lado do chat: etapa, próxima ação, etiquetas, valor, sinal, origem, anotações, histórico e resumo da conversa feito pela IA.
- **Funil:** quadro com arrastar e soltar, visão em lista, filtro por etiqueta e importação de leads por planilha CSV.
- **Regras que evitam esquecimento:**
  - Toda etapa aberta ganha uma data de retomada.
  - Fechar pede o sinal, e perder pede o motivo.
  - Quem pediu para não ser contatado fica com envio e IA bloqueados no servidor.
- **IA:** sugere a próxima mensagem no tom das anteriores e resume negociações. Funciona com a API da Anthropic, com qualquer API compatível com a da OpenAI ou, rodando no seu computador, com o Claude Code da sua assinatura.
- **Análise:** taxas do funil (resposta, proposta, fechamento) e motivos de perda. Opcionalmente, também mostra um relatório em Markdown (`RELATORIO-*.md`) da pasta indicada em `CRM_ANALISE`.

## Requisitos

- Uma instância da Evolution API v2 conectada ao seu WhatsApp, com a chave da API.
- Node.js 22 ou Docker.

> A Evolution API usa o WhatsApp Web, que não é uma API oficial. Existe risco de bloqueio do número, principalmente com envios em massa. Use com moderação.

## Rodar no seu computador

```bash
cd crm
EVOLUTION_URL=http://127.0.0.1:8080 \
EVOLUTION_API_KEY=sua-chave \
EVOLUTION_INSTANCIA="Nome da instância" \
CRM_NOME=Ana \
node server.js
```

Abra http://127.0.0.1:3737. Localmente o CRM escuta só em `127.0.0.1` e não pede senha. O funil fica em `crm/dados/`, que não vai para o git.

Se a Evolution está num servidor, o `crm/iniciar.sh` abre um túnel SSH até ela e lê a chave do `.env` do servidor só para a memória do processo. Configure em `crm/.local.env`, que fica fora do git:

```bash
VPS=usuario@ip-do-servidor
EVOLUTION_INSTANCIA="Nome da instância"
CRM_NOME=Ana
CRM_NEGOCIO="vende sites para clínicas"
```

## Hospedar com Docker

O `docker-compose.yml` sobe a Evolution API, o Postgres dela e o CRM, com rede própria, limites de memória e CPU, contêineres somente leitura e portas abertas só em `127.0.0.1`.

1. Copie `.env.example` para `.env` e preencha os valores. Gere os segredos com `openssl rand -hex 32`.
2. Rode `docker compose up -d`.
3. Conecte o WhatsApp pelo painel da Evolution e crie a instância com o nome de `EVOLUTION_INSTANCIA`.
4. Publique a porta `127.0.0.1:3737` com um proxy reverso ou um Cloudflare Tunnel.

Hospedado, o CRM exige `CRM_SENHA`, com 12 caracteres ou mais, e não sobe sem ela. A proteção inclui:
- sessão de 30 dias em cookie `HttpOnly`, `Secure` e `SameSite=Strict`;
- bloqueio por tentativas erradas;
- checagem de `Host` e `Origin` em cada pedido;
- CSP sem script inline.

### Num subcaminho (`seu-dominio.com/crm`)

Se o domínio principal já serve outro site, use o Worker em `crm/cloudflare-worker/`. Ele encaminha `seu-dominio.com/crm*` para o hostname do tunnel:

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

A chave da IA é cadastrada na tela de Ajustes e fica em `crm/dados/ia.json`, que nunca vai para o git.

## Privacidade

O CRM não envia dados para terceiros por conta própria. A IA só recebe uma conversa quando você pede uma sugestão ou um resumo, e vai para o provedor que você escolheu. As conversas e o funil são dados pessoais dos seus contatos, então mantenha `crm/dados/` e o servidor protegidos.

## Licença

[MIT](LICENSE). As fontes incluídas têm licenças próprias, listadas no fim do arquivo LICENSE.
