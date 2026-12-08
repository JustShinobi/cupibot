# CupiBot

[![CI](https://github.com/KevinAndrey96/cupibot/actions/workflows/ci.yml/badge.svg)](https://github.com/KevinAndrey96/cupibot/actions/workflows/ci.yml)
[![Licença: AGPL v3](https://img.shields.io/badge/Licen%C3%A7a-AGPL%20v3-blue.svg)](LICENSE)
[![Electron](https://img.shields.io/badge/Electron-43-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vitest](https://img.shields.io/badge/Tests-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)

<p align="center">
  <strong>Idioma:</strong> Português (BR) | <a href="README.es.md">Español</a>
</p>

<p align="center">
  <img src="desktop/renderer/public/branding/banner1.png" alt="CupiBot - Seu match inteligente" width="720" />
</p>

<p align="center">
  <strong>Automação inteligente para Tinder e Bumble com IA local (Ollama) ou API externa (Google Gemini).</strong><br />
  Filtra perfis com visão computacional, responde conversas e gera relatórios estratégicos direto do seu computador.
</p>

<p align="center">
  Se o CupiBot for útil para você, <a href="https://github.com/KevinAndrey96/cupibot">deixe uma estrela no GitHub</a> - não custa nada e ajuda mais pessoas a conhecerem o projeto.
</p>

---

## O que é o CupiBot?

O CupiBot é um aplicativo desktop (com interface em **Português BR** por padrão e suporte a **Espanhol**) que ajuda você a:

- **Fazer swipes com critério** - a IA analisa fotos e bio antes de decidir entre like ou pass.
- **Conversar por você** - responde matches com tom casual e personalizado conforme seus prompts.
- **Combinar ambos** - sessões de swipe com pausas automáticas para responder conversas ativas.
- **Analisar seu histórico** - sincroniza conversas e gera um relatório com métricas e recomendações práticas.

Você escolhe como executar a IA:
- **Local com Ollama (padrão offline)** - roda 100% na sua máquina, sem enviar fotos ou conversas para a nuvem. O CupiBot instala e gerencia o Ollama automaticamente.
- **API externa com Google Gemini** - carrega dinamicamente os modelos disponíveis na sua conta Google (incluindo a família Gemini 4 e Gemini 3) e permite escolher tanto o modelo quanto o `thinkingLevel`, sem precisar baixar modelos locais nem exigir GPU dedicada.

---

## Prévia da interface

### Executar uma sessão

Escolha um modo, confira o status do navegador e do provedor de IA (Ollama ou Gemini), e clique em **Executar**. Os logs e o progresso aparecem em tempo real.

<p align="center">
  <img src="desktop/renderer/public/branding/screenshot1.png" alt="Tela Executar - modos e status do sistema" width="800" />
</p>

### Resumo ao finalizar

Ao concluir (ou parar) uma sessão, você visualiza métricas claras: swipes, likes, passes, matches, mensagens enviadas e detalhamento de cada filtro aplicado.

<p align="center">
  <img src="desktop/renderer/public/branding/screenshot2.png" alt="Tela Resumo - estatísticas da sessão" width="800" />
</p>

### Setup inicial

Na aba **Setup** você prepara tudo em um só lugar: copiar configurações de exemplo, instalar dependências e verificar o ambiente.

<p align="center">
  <img src="desktop/renderer/public/branding/screenshot3.png" alt="Tela Setup - configuração inicial" width="800" />
</p>

---

## Baixar e instalar

### Requisitos

- **macOS** ou **Windows** (o app desktop é a forma recomendada de usar o CupiBot; também roda via código-fonte no Linux)
- Conta ativa no **Tinder** e/ou **Bumble**
- Conexão com a internet (na primeira execução para baixar o Chromium e, se usar Gemini, durante as sessões)

### Opção A - Instalador (recomendado)

1. Acesse a página de [**Releases**](https://github.com/KevinAndrey96/cupibot/releases) do repositório.
2. Baixe o instalador da versão mais recente para **macOS** (`.dmg`) ou **Windows** (`.exe`).
3. Instale e abra o CupiBot.

#### macOS: "CupiBot is damaged and can't be opened"

Isso **não significa que o arquivo está corrompido**. O macOS bloqueia apps baixados da internet que ainda não possuem certificado pago de Apple Developer. Tente nesta ordem:

**Opção 1: clique com o botão direito**
1. Arraste o CupiBot para Aplicativos a partir do `.dmg`.
2. Clique com o botão direito em **CupiBot** -> **Abrir** -> **Abrir** (não use duplo clique na primeira vez).

**Opção 2: terminal** (remove a quarentena do macOS)

```bash
xattr -cr /Applications/CupiBot.app
```

> Também é possível baixar builds recentes na aba [**Actions**](https://github.com/KevinAndrey96/cupibot/actions) (artefatos `cupibot-mac` / `cupibot-win`), mas Releases é o caminho mais prático.

### Opção B - A partir do código-fonte

```bash
git clone https://github.com/KevinAndrey96/cupibot.git
cd cupibot
npm run install:local
npm run desktop:dev
```

`install:local` instala as dependências Node, prepara o Chromium do Playwright e cria seus arquivos de configuração locais a partir dos exemplos.

---

## Primeiros passos

Siga esta ordem na primeira vez que abrir o CupiBot:

### 1. Escolher o Provedor de IA (Ollama Local ou Google Gemini)

Vá até a aba **Variáveis .env**:

- **Para usar Google Gemini (API externa, sem baixar modelos locais)**:
  1. Selecione **Google Gemini (API Externa)** (`AI_PROVIDER=gemini`).
  2. Gere uma chave no [Google AI Studio](https://aistudio.google.com/apikey) e cole em `GEMINI_API_KEY`.
  3. O aplicativo carregará automaticamente direto da API do Google todos os modelos compatíveis da sua conta (ou clique em **Carregar modelos**).
  4. Escolha nos seletores o **Modelo de visão / swipe** (`GEMINI_SWIPE_MODEL`), o **Modelo de chat / análise** (`GEMINI_CHAT_MODEL`) e o **Nível de raciocínio** (`GEMINI_THINKING_LEVEL`: padrão do modelo, `minimal`, `low`, `medium`, `high` ou `xhigh`, conforme suportado pelo modelo escolhido) e clique em **Salvar alterações**.
- **Para usar Ollama Local (100% offline)**:
  1. Mantenha **Ollama (Local)** (`AI_PROVIDER=ollama`).
  2. Na aba **Setup**, clique em **Instalar dependências** para garantir que o Chromium e o Ollama estejam prontos.

### 2. Fazer login no Tinder / Bumble

1. Na aba **Executar**, selecione **Tinder** ou **Bumble** no cartão de login e clique em **Fazer login**.
2. Quando o Chromium abrir, faça login manualmente na sua conta.
3. Clique em **Concluir** no aplicativo. Sua sessão ficará salva localmente para as próximas execuções.

### 3. Personalizar seus gostos e prompts

Antes de iniciar sessões longas, revise a aba **Gostos / prompts** (arquivos locais em `config/ai/`):

| Arquivo | Função |
|---------|--------|
| `beauty-filter.json` | Preferências visuais para nota das fotos |
| `gender-filter.json` | Filtros de gênero e tipo físico |
| `excluded-names.json` | Lista de nomes descartados automaticamente |
| `{AI_LANGUAGE}/chat.json` | Persona, tom, Instagram e regras de conversa |
| `{AI_LANGUAGE}/openers.json` | Mensagens iniciais enviadas ao dar match |
| `{AI_LANGUAGE}/personal-context.json` | Respostas sobre você (idade, cidade, trabalho, hobbies) |
| `{AI_LANGUAGE}/analysis.json` | Prompt usado na geração do relatório de análise |

Os arquivos `.json` reais e o `.env` **não são enviados ao Git** - permanecem privados apenas na sua máquina.

---

## Modos de execução

| Modo | O que faz | Quando usar |
|------|-----------|-------------|
| **Swipe Tinder** | Swipes com filtro visual de IA no Tinder | Sessões automatizadas de like/pass |
| **Chat Tinder** | Responde conversas existentes | Manter conversas ativas com seus matches |
| **Swipe Bumble** | Swipes com filtro visual de IA no Bumble | Mesma lógica do Tinder aplicada ao Bumble |
| **Swipe + Chat** | Swipes com pausas periódicas (`CHAT_BREAK_INTERVAL`) para responder chats | Combinar prospecção e conversa na mesma sessão |
| **Análise** | Sincroniza chats e gera relatório estratégico em Markdown | Avaliar métricas, taxa de resposta, unmatches e conversão para Instagram |

---

## Variáveis principais (`.env`)

| Variável | Descrição | Padrão |
|----------|-----------|--------|
| `UI_LANGUAGE` | Idioma da interface e mensagens (`pt-BR` ou `es`) | `pt-BR` |
| `AI_PROVIDER` | Provedor de IA (`ollama` local ou `gemini` externo) | `ollama` |
| `GEMINI_API_KEY` | Chave da API do Google Gemini (obrigatória se `AI_PROVIDER=gemini`) | *(vazio)* |
| `GEMINI_SWIPE_MODEL` | Modelo multimodal Gemini escolhido na lista da API | *(escolhido pelo usuário)* |
| `GEMINI_CHAT_MODEL` | Modelo Gemini de chat/análise escolhido na lista da API | *(escolhido pelo usuário)* |
| `GEMINI_THINKING_LEVEL` | Nível de raciocínio (`default`, `minimal`, `low`, `medium`, `high`, `xhigh`) | `default` |
| `OLLAMA_URL` | Endpoint do servidor Ollama local | `http://127.0.0.1:11434` |
| `SWIPE_MODEL` | Modelo de visão no Ollama | `llava:7b` |
| `CHAT_MODEL` | Modelo de chat no Ollama | `qwen2.5:7b` |
| `HEADLESS` | `false` mostra a janela do navegador; `true` oculta | `false` |
| `BEAUTY_MIN_SCORE` | Nota mínima (1-10) para aprovar o perfil | `8` |
| `CHAT_DRY_RUN` | `true` gera respostas nos logs sem enviar de verdade | `false` |

> **Privacidade**: Com `AI_PROVIDER=ollama`, 100% das imagens e mensagens permanecem no seu computador. Com `AI_PROVIDER=gemini`, as capturas de perfil e o contexto das conversas são enviados diretamente à API do Google Gemini usando sua própria `GEMINI_API_KEY` (enviada via cabeçalho HTTP seguro e armazenada apenas no seu `.env` local com permissão restrita).

---

## Guia rápido da interface

- **Seletor `PT-BR | ES` e Som**: Na barra lateral você alterna instantaneamente entre Português (BR) e Espanhol, além de ativar ou silenciar efeitos sonoros.
- **Executar**: Login inicial do navegador, status do Chromium e do provedor de IA, escolha de modo, progresso a cada swipe e logs em tempo real.
- **Resumo**: Estatísticas consolidadas da última sessão e detalhamento dos filtros.
- **Variáveis .env**: Seleção rápida entre Ollama e Gemini (com campo de chave mascarado) e edição validada de todas as variáveis.
- **Gostos / prompts**: Editor JSON integrado com validação automática.
- **Dados**: Histórico de conversas, Instagrams coletados, unmatches, perguntas pendentes e relatório de análise.

---

## Uso via terminal (CLI) e Desenvolvimento

```bash
npm run setup              # criar .env e configs locais a partir dos exemplos
npm start                  # menu interativo no terminal

npm run typecheck          # verificar tipos (core)
npm run typecheck:desktop  # verificar tipos (desktop Electron + React)
npm test                   # suíte de testes unitários (Vitest)
npm run test:coverage      # relatório de cobertura
npm run desktop:build      # compilar core + app Electron
npm run desktop:dist       # gerar instalador Mac/Windows em release/
```

---

## Uso responsável e Licença

O CupiBot automatiza interações no Tinder e no Bumble. **Use por sua própria conta e risco** - plataformas de relacionamento podem restringir ou suspender contas que utilizem automação. O software é fornecido sem garantias de qualquer tipo.

Distribuído gratuitamente sob a licença **[GNU AGPL v3](LICENSE)**. Se o projeto ajudou você, **[deixe uma estrela no repositório](https://github.com/KevinAndrey96/cupibot)**.
