/**
 * Fonte única de verdade do conteúdo comercial do JurisMind.
 *
 * Consumido por:
 *  - `src/routes/index.tsx` (homepage pública)
 *  - `src/assets/jurismind-apresentacao.pdf.asset.json` (apresentação 16:9 em PDF servida em `/api/public/deck`)
 *
 * Regra: qualquer texto comercial exibido na homepage deve morar aqui,
 * para que a apresentação enviada aos clientes nunca fique defasada.
 */

export interface PitchItem {
  /** Chave estável usada para mapear ícones na UI. */
  key: string;
  t: string;
  d?: string;
  n?: string;
}

export const PITCH = {
  brand: {
    name: "JurisMind AI",
    tagline: "Tecnologia da B2B Consulting para o trabalho jurídico",
    company: "B2B Consulting",
    site: "https://jurismind.b2bconsulting.com.br/",
    contact: "contato@b2bconsulting.com.br",
  },

  hero: {
    eyebrow: "B2B Consulting / Tecnologia",
    title: "Dos autos à minuta, com a fonte à vista.",
    subtitle:
      "O JurisMind AI compara documentos, aponta onde conferir cada informação e prepara uma minuta para sua revisão. A equipe acompanha prazos e tarefas no mesmo caso.",
    highlight: "Um agente com o contexto do caso. O advogado sempre no controle.",
  },

  flow: {
    title: "O mesmo caso atravessa cinco etapas, sem trocar de ferramenta.",
    subtitle:
      "Localizar, organizar, produzir, apresentar e conduzir acontecem sobre a mesma base documental, dentro do caso.",
    items: [
      {
        key: "localizar",
        n: "01",
        t: "Localizar",
        d: "O JurisMind lê os documentos do caso e aponta o trecho exato, com página e origem.",
      },
      {
        key: "organizar",
        n: "02",
        t: "Organizar",
        d: "Datas, valores e obrigações viram apuração comparável em planilha.",
      },
      {
        key: "produzir",
        n: "03",
        t: "Produzir",
        d: "Peças e documentos são redigidos com base nos autos e abertos no editor.",
      },
      {
        key: "apresentar",
        n: "04",
        t: "Apresentar",
        d: "O caso é resumido em apresentação executiva para cliente e sócios.",
      },
      {
        key: "conduzir",
        n: "05",
        t: "Conduzir",
        d: "Tarefas, prazos e agenda ficam vinculados ao mesmo caso e à equipe.",
      },
  ] satisfies PitchItem[],
},

  guideHighlight: {
    eyebrow: "Guia prático",
    title: "Como automatizar petições jurídicas com IA",
    subtitle:
      "Reduza o tempo de produção de peças sem abrir mão da revisão final. Veja como o JurisMind transforma documentos em minutas editáveis.",
    steps: [
      {
        key: "subir",
        n: "01",
        t: "Suba os documentos do caso",
        d: "Petições, contratos, notificações e provas são indexados para consulta.",
      },
      {
        key: "pedir",
        n: "02",
        t: "Peça a minuta no chat",
        d: "Contestação, embargos, execução ou ação de cobrança: a IA usa os autos como base.",
      },
      {
        key: "revisar",
        n: "03",
        t: "Revise as fontes citadas",
        d: "Cada afirmação vem com referência ao documento e página de origem.",
      },
      {
        key: "exportar",
        n: "04",
        t: "Exporte e finalize",
        d: "A minuta abre em editor e sai em .docx ou PDF para os ajustes finais.",
      },
    ] satisfies PitchItem[],
    ctaPrimary: "Ver o guia completo",
    ctaSecondary: "Solicitar convite",
  },

  deliverables: {
    title: "Escolha uma etapa e veja o resultado.",
    subtitle:
      "Um único caso, cinco entregas. Análise com fontes, planilha, peça, apresentação e a tarefa que mantém o trabalho andando.",
    items: [
      {
        key: "analise",
        t: "Análise com fontes",
        d: "Resposta ligada ao trecho de origem no documento.",
      },
      { key: "peca", t: "Peça jurídica", d: "Minuta editável, exportável em Word e PDF." },
      { key: "planilha", t: "Planilha", d: "Apuração comparativa exportável em Excel." },
      {
        key: "apresentacao",
        t: "Apresentação",
        d: "Deck executivo do caso exportável em PowerPoint.",
      },
      { key: "tarefa", t: "Tarefa e prazo", d: "Ação vinculada ao caso, à agenda e ao responsável." },
      {
        key: "jurisprudencia",
        t: "Jurisprudência",
        d: "Precedentes de sites oficiais de tribunais, com link.",
      },
    ] satisfies PitchItem[],
  },

  intelligence: {
    title: "Por que a resposta vem com página e origem.",
    subtitle:
      "Antes de escrever, o JurisMind procura nos documentos do caso os trechos que respondem ao pedido — e devolve a referência junto com a resposta.",
    items: [
      {
        key: "significado",
        t: "Busca por significado",
        d: "Encontra conteúdos relacionados à ideia da pergunta, mesmo quando usam palavras diferentes.",
      },
      {
        key: "textual",
        t: "Busca textual em português",
        d: "Identifica termos, nomes, valores, expressões e referências específicas.",
      },
      {
        key: "fusao",
        t: "Combinação dos resultados",
        d: "Reúne os resultados das duas buscas e prioriza os trechos mais relacionados.",
      },
      {
        key: "rerank",
        t: "Reavaliação do contexto",
        d: "Nos modos avançados, a pergunta e os trechos podem ser refinados antes da resposta.",
      },
    ] satisfies PitchItem[],
    ragTitle: "O nome dessa tecnologia é RAG.",
    ragBody:
      "RAG permite que a inteligência artificial consulte uma base documental antes de responder. No JurisMind, essa base é formada pelos documentos selecionados para cada caso — inclusive arquivos longos, digitalizados ou com texto em imagem.",
    ragNote: "É como permitir que a IA abra e consulte os autos antes de responder ao advogado.",
    glossary: [
      {
        key: "hibrida",
        t: "Busca híbrida",
        d: "uso combinado da busca por significado com a busca textual em português.",
      },
      {
        key: "fusao",
        t: "Fusão",
        d: "união dos resultados das diferentes buscas em uma única lista priorizada.",
      },
      {
        key: "rerank",
        t: "Reranqueamento",
        d: "nova classificação dos trechos encontrados antes de a resposta ser gerada.",
      },
    ] satisfies PitchItem[],
  },

  jurisprudence: {
    badge: "Pesquisa em fontes oficiais",
    title: "Jurisprudência com link do tribunal, separada da prova dos autos.",
    subtitle:
      "No chat do caso, o advogado pode pedir precedentes. A pesquisa consulta apenas sites oficiais de tribunais (STF, STJ, TST, TSE e tribunais estaduais) e devolve tribunal, órgão julgador, data e link para o inteiro teor.",
    bullets: [
      "Referências [F] são os documentos do caso; [J] são precedentes externos — nunca se misturam.",
      "Resultados fora dos domínios oficiais são descartados.",
      "Se a pesquisa estiver indisponível, o sistema informa em vez de inventar julgados.",
    ],
    exampleLabel: "Exemplo de retorno (fictício)",
    examples: [
      {
        ref: "J1",
        court: "STJ",
        panel: "Terceira Turma",
        date: "12/03/2024",
        title: "Responsabilidade objetiva do transportador",
      },
      {
        ref: "J2",
        court: "TST",
        panel: "Segunda Turma",
        date: "20/05/2024",
        title: "Validade do controle de ponto por exceção",
      },
    ],
    disclaimer:
      "Jurisprudência é apoio argumentativo e deve ser conferida no inteiro teor. Ela não substitui a prova dos autos.",
  },

  differentiation: {
    title: "A diferença não é o modelo. É a estrutura em volta dele.",
    subtitle:
      "GPT e Gemini fornecem os modelos. O JurisMind define sobre quais documentos eles trabalham, o que produzem e como isso volta para a operação do escritório.",
    genericTitle: "Chat genérico usado isoladamente",
    generic: [
      "Contexto colado manualmente a cada conversa.",
      "Documentos soltos, fora da gestão do caso.",
      "Resposta sem indicação da página de origem.",
      "Resultado que não se transforma em tarefa, prazo ou entrega do escritório.",
    ],
    jurismindTitle: "JurisMind",
    jurismind: [
      "Base documental organizada e indexada por caso.",
      "Busca automática dos trechos relevantes antes da resposta.",
      "Referência ao documento e à página que sustentam cada afirmação.",
      "Peça, planilha, apresentação, tarefa e prazo gerados no mesmo lugar.",
    ],
  },

  platform: {
    title: "Inteligência documental conectada à operação do escritório.",
    items: [
      {
        key: "inteligencia",
        t: "Inteligência",
        d: "Consulta documental por caso, análise, produção jurídica e pesquisa de jurisprudência.",
      },
      {
        key: "operacao",
        t: "Operação",
        d: "Casos, documentos, tarefas, agenda, propostas, comunicação interna e publicações.",
      },
      {
        key: "governanca",
        t: "Governança",
        d: "Usuários, permissões, modelos, histórico de uso, consumo e custos estimados.",
      },
    ] satisfies PitchItem[],
  },

  governance: {
    title: "Controle profissional do uso da IA.",
    subtitle:
      "O escritório acompanha quem utiliza os recursos de inteligência artificial, os modelos acionados, o consumo registrado e os custos estimados, com orçamento mensal por organização.",
    items: [
      { key: "usuarios", t: "Usuários e permissões" },
      { key: "historico", t: "Histórico de utilização da IA" },
      { key: "tokens", t: "Tokens e custos estimados" },
      { key: "orcamento", t: "Orçamento mensal" },
    ] satisfies PitchItem[],
  },

  cta: {
    title: "Experimente o JurisMind no seu escritório.",
    subtitle:
      "Cadastre seu interesse. A equipe da B2B Consulting analisará o pedido e usará seu e-mail para tratar do acesso por convite.",
    button: "Experimentar o JurisMind",
    note: "Acesso por convite. O cadastro não gera cobrança.",
    authenticatedTitle: "Continue seu trabalho no JurisMind.",
    authenticatedSubtitle: "Acesse seus casos, documentos e recursos de inteligência jurídica.",
  },

  footer: {
    about:
      "Organização e análise de documentos para escritórios de advocacia.",
    company: "Uma solução B2B Consulting.",
  },
} as const;

export type Pitch = typeof PITCH;

export const OFFICE = {
  label: "IA para escritórios de advocacia",
  demo: {
    title: "Reclamação trabalhista",
    question: "As horas extras registradas foram pagas?",
    summary: "Os cartões de ponto registram 67h30 de horas extras. Os recibos indicam o pagamento de 20h.",
    caption: "Diferença a conferir",
    gap: "47h30",
    period: "Jan a mar de 2024",
    sources: [
      ["Cartões de ponto", "Horas extras registradas", "22h30", "18h20", "26h40", "67h30"],
      ["Recibos de pagamento", "Horas extras pagas", "8h00", "6h00", "6h00", "20h00"],
    ],
    differences: ["14h30", "12h20", "20h40", "47h30"],
    months: ["Janeiro", "Fevereiro", "Março", "Total"],
    brief: "Entre janeiro e março de 2024, o confronto dos cartões de ponto com os recibos de pagamento indica uma diferença de 47 horas e 30 minutos. Antes de concluir pela existência de saldo, cabe verificar se houve compensação ou pagamento em outra competência.",
    task: "Conferir o banco de horas e os recibos dos meses seguintes.",
  },
  work: [
    ["Radar de processos", "Consulte publicações do DJEN pela OAB e identifique processos para acompanhar. A consulta cobre as comunicações públicas do período selecionado."],
    ["Análise e redação", "Compare versões de um contrato, localize trechos nos autos e prepare peças editáveis. Confira os precedentes nos links dos tribunais."],
    ["Prazos e equipe", "Vincule tarefas ao caso, defina responsáveis e acompanhe a agenda. Controle quem pode consultar cada caso."],
    ["Propostas e clientes", "Organize oportunidades comerciais, prepare propostas de honorários e acompanhe as versões enviadas ao cliente."],
    ["Comunicação do escritório", "Prepare apresentações para reuniões e rascunhos de conteúdo para os canais do escritório. Revise o material antes de divulgar."],
    ["Gestão do uso de IA", "Acompanhe o consumo por usuário, os custos estimados e o orçamento mensal do escritório."],
  ],
  faq: [
    ["Como começo a experimentar?", "Explore o exemplo interativo nesta página. Para usar o JurisMind com o seu escritório, solicite um convite. Após a aprovação, o link enviado ao e-mail informado permite concluir o cadastro."],
    ["Preciso enviar um processo para pedir o convite?", "Não. Basta informar seu nome e e-mail profissional. O nome do escritório é opcional. A demonstração usa dados fictícios."],
    ["Como confiro uma resposta da IA?", "Abra as referências da resposta e leia os trechos nos documentos do caso. Confira também as páginas citadas e os cálculos antes de usar o conteúdo em uma peça."],
    ["O Radar encontra todos os processos da minha OAB?", "O Radar pesquisa publicações do DJEN no período consultado. Processos sem publicação nesse intervalo podem ficar de fora. Mantenha a conferência nos canais oficiais."],
  ],
} as const;
