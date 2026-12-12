// Os 12 modelos de criativo do Front.
// Cada modelo diz ao Claude quais campos preencher (descricao + campos) e desenha a peça (render).
// O mesmo arquivo roda no navegador (prévia e editor) e no servidor (lista para o Claude).

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// *palavra* vira destaque; quebra de linha vira <br>
export const fmt = (s) => esc(s).replace(/\*([^*]+)\*/g, "<em>$1</em>").replace(/\n/g, "<br>");

const linhas = (s) => String(s ?? "").split("\n").map((l) => l.trim()).filter(Boolean);

const hoje = () => {
  const d = new Date();
  const meses = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return { curta: `${d.getDate()} ${meses[d.getMonth()]} ${d.getFullYear()}`, hora: "21:14" };
};

// Tamanho do texto pelo comprimento: frase curta fica grande, longa encolhe
const porTamanho = (texto, grande, pequeno, curto = 20, longo = 90) => {
  const n = String(texto ?? "").replace(/\*/g, "").length;
  const t = Math.min(1, Math.max(0, (n - curto) / (longo - curto)));
  return Math.round(grande - (grande - pequeno) * t);
};

// Todo elemento editável passa por aqui: recebe o deslocamento e o tamanho que o Vini ajustou
function el(ctx, campo, html, cls = "", tag = "div", estiloExtra = "") {
  const a = (ctx.ajustes || {})[campo] || {};
  const dx = a.dx || 0, dy = a.dy || 0, s = a.escala || 1;
  const t = dx || dy || s !== 1 ? `transform:translate(${dx}px,${dy}px) scale(${s});` : "";
  return `<${tag} class="${cls}" data-campo="${campo}" style="${t}${estiloExtra}">${html}</${tag}>`;
}

const logo = (ctx, variante = "") =>
  el(ctx, "logo", `<img src="${ctx.base}logo${variante}.svg" alt="Nutri no Front">`, "logo");

const selo = (ctx, c, cls = "selo") => (c.selo ? el(ctx, "selo", esc(c.selo), cls, "span") : "");

const rodape = (ctx, c, variante = "") => `<div class="rodape">${selo(ctx, c)}${logo(ctx, variante)}</div>`;

// ---------------------------------------------------------------- modelos

const whatsapp = {
  id: "whatsapp",
  nome: "Conversa de WhatsApp",
  descricao:
    "Print de conversa de WhatsApp entre paciente e nutri/secretária, com uma manchete em cima. Bom para mostrar um erro de atendimento ou de venda que a nutri reconhece na hora (preço seco, 'vou ver e te aviso', silêncio depois do preço).",
  campos: [
    { id: "titulo", rotulo: "Manchete", dica: "até 10 palavras; uma palavra entre *asteriscos* fica verde" },
    { id: "contato", rotulo: "Nome do contato", dica: "primeiro nome fictício de paciente (ex.: Juliana)" },
    { id: "etiqueta", rotulo: "Etiqueta no topo do print", dica: "opcional, 1 ou 2 palavras em caixa alta (ex.: SÓ ATENDE)" },
    { id: "mensagens", rotulo: "Mensagens", tipo: "linhas", dica: "uma por linha, começando com 'ela:' (paciente) ou 'eu:' (nutri ou secretária); 2 a 5 mensagens curtas" },
    { id: "selo", rotulo: "Selo", dica: "opcional; pílula verde no rodapé" },
  ],
  exemplo: {
    titulo: "Quantas pacientes somem *depois do preço?*",
    contato: "Juliana",
    etiqueta: "",
    mensagens: "ela: Oi! Vi o perfil da Dra. Helena. Quanto custa a consulta?\neu: R$ 350\nela: Ah, tá. Vou ver e te aviso",
    selo: "",
  },
  render(c, ctx) {
    let min = 2;
    const msgs = linhas(c.mensagens).map((l) => {
      const m = l.match(/^(ela|eu|paciente|nutri|secretária|secretaria)\s*:\s*(.*)$/i);
      const minha = m ? /^(eu|nutri|secret)/i.test(m[1]) : false;
      const texto = m ? m[2] : l;
      min += minha ? 18 : 3;
      const hora = `14:${String(min % 60).padStart(2, "0")}`;
      return `<div class="bolha ${minha ? "eu" : "ela"}">${fmt(texto)}<i>${hora}${minha ? ' <b>✓✓</b>' : ""}</i></div>`;
    });
    const nome = c.contato || "Juliana";
    return `
      <div class="art">
        ${el(ctx, "titulo", fmt(c.titulo), "titulo", "h1", `font-size:${porTamanho(c.titulo, 96, 70)}px`)}
        ${el(
          ctx,
          "mensagens",
          `<div class="topo"><span class="volta">‹</span><span class="av">${esc(nome[0])}</span><span class="nome">${esc(nome)}<small>online</small></span>${
            c.etiqueta ? `<span class="etq">${esc(c.etiqueta)}</span>` : ""
          }</div><div class="chat">${msgs.join("")}</div>`,
          "celular"
        )}
        ${rodape(ctx, c)}
      </div>`;
  },
};

const comparacao = {
  id: "comparacao",
  nome: "Lado a lado",
  descricao:
    "Duas metades: em cima o jeito errado (cinza, riscado), embaixo o jeito certo (preto com verde). Para 'só atende × vende', 'antes × depois', 'o que te falaram × o que funciona'.",
  campos: [
    { id: "rotuloRuim", rotulo: "Rótulo de cima", dica: "curto, ex.: O que te falaram / SÓ ATENDE" },
    { id: "textoRuim", rotulo: "Texto de cima", dica: "até 8 palavras; vai riscado" },
    { id: "rotuloBom", rotulo: "Rótulo de baixo", dica: "curto, ex.: O que funciona / VENDE" },
    { id: "textoBom", rotulo: "Texto de baixo", dica: "até 8 palavras; *trecho* ganha tarja verde" },
    { id: "apoio", rotulo: "Apoio", dica: "opcional, uma linha" },
    { id: "selo", rotulo: "Selo", dica: "opcional" },
  ],
  exemplo: {
    rotuloRuim: "Secretária que só atende",
    textoRuim: "Passa o preço e espera.",
    rotuloBom: "Secretária que vende",
    textoBom: "Pergunta o motivo *antes do preço.*",
    apoio: "A diferença está no roteiro, não no salário.",
    selo: "",
  },
  render(c, ctx) {
    return `
      <div class="art">
        <div class="metade ruim">
          ${el(ctx, "rotuloRuim", esc(c.rotuloRuim), "rotulo")}
          ${el(ctx, "textoRuim", fmt(c.textoRuim), "fala", "div", `font-size:${porTamanho(c.textoRuim, 112, 78, 12, 50)}px`)}
        </div>
        <div class="metade boa">
          <span class="vs">VS</span>
          ${el(ctx, "rotuloBom", esc(c.rotuloBom), "rotulo")}
          ${el(ctx, "textoBom", fmt(c.textoBom), "fala", "div", `font-size:${porTamanho(c.textoBom, 112, 78, 12, 50)}px`)}
          ${c.apoio ? el(ctx, "apoio", fmt(c.apoio), "apoio", "p") : ""}
          ${rodape(ctx, c)}
        </div>
      </div>`;
  },
};

const notas = {
  id: "notas",
  nome: "App de Notas",
  descricao:
    "Imita uma nota do iPhone, sem cara de anúncio. Lista do que não funciona (riscado) e do que funciona. Linhas com [oculto] viram tarja preta (curiosidade).",
  campos: [
    { id: "titulo", rotulo: "Título da nota", dica: "até 10 palavras" },
    { id: "riscados", rotulo: "Riscados", tipo: "linhas", dica: "2 a 4 itens curtos do que não funciona; um por linha" },
    { id: "lista", rotulo: "Lista", tipo: "linhas", dica: "itens do que funciona; o 1º fica marcado e grifado; escreva [oculto] para esconder um item" },
    { id: "fecho", rotulo: "Fecho", dica: "uma linha no pé da nota; *trecho* ganha marca verde" },
  ],
  exemplo: {
    titulo: "O que faz a secretária vender",
    riscados: "passar o preço de cara\nresponder só em horário comercial\n'vou ver e te aviso'",
    lista: "1. perguntar o motivo antes do preço\n2. [oculto]\n3. [oculto]",
    fecho: "o resto está no *roteiro de vendas* 👇",
  },
  render(c, ctx) {
    const h = hoje();
    const itens = linhas(c.lista).map((l, i) => {
      const oculto = /\[oculto\]/i.test(l);
      const n = l.match(/^(\d+\.)\s*/)?.[1] || "";
      const corpo = oculto
        ? `${n} <span class="tarja" style="width:${300 + ((i * 70) % 160)}px"></span>`
        : i === 0
        ? `<span class="grifo">${fmt(l)}</span>`
        : fmt(l);
      return `<li><i class="chk ${i === 0 ? "on" : ""}"></i><span>${corpo}</span></li>`;
    });
    return `
      <div class="art">
        <div class="barra"><span>‹ Notas</span><span>•••</span></div>
        <div class="data">${h.curta} às ${h.hora}</div>
        ${el(ctx, "titulo", fmt(c.titulo), "titulo", "h1")}
        ${el(ctx, "riscados", `<ul>${linhas(c.riscados).map((l) => `<li class="x">${fmt(l)}</li>`).join("")}</ul>`, "riscados")}
        <div class="linha"></div>
        ${el(ctx, "lista", `<ul>${itens.join("")}</ul>`, "lista")}
        ${el(ctx, "fecho", fmt(c.fecho), "fecho", "p")}
      </div>`;
  },
};

const post = {
  id: "post",
  nome: "Post de texto",
  descricao:
    "Parece um post de texto escrito por um dos mentores (Lucas Ribeiro, Vini Borges ou Filipe Testoni), sem cara de anúncio. Primeira pessoa, frases curtas, 2 a 4 parágrafos.",
  campos: [
    { id: "autor", rotulo: "Autor", dica: "Vini Borges, Lucas Ribeiro ou Filipe Testoni" },
    { id: "arroba", rotulo: "@", dica: "deixe vazio se não souber o @ real" },
    { id: "texto", rotulo: "Texto", tipo: "linhas", dica: "2 a 4 parágrafos curtos separados por linha; no máximo 45 palavras no total; *trecho* ganha marca verde" },
  ],
  exemplo: {
    autor: "Vini Borges",
    arroba: "",
    texto: "A maioria das nutris perde paciente no WhatsApp, não no Instagram.\nE quase sempre no mesmo ponto: logo depois do preço.\nA secretária não precisa de mais simpatia. Precisa de *um roteiro.*",
  },
  render(c, ctx) {
    const h = hoje();
    const nome = c.autor || "Vini Borges";
    const ini = nome.split(" ").map((p) => p[0]).slice(0, 2).join("");
    const paras = linhas(c.texto);
    const total = paras.join(" ").length;
    return `
      <div class="art">
        <div class="cab"><span class="av">${esc(ini)}</span><div><b>${esc(nome)}</b>${c.arroba ? `<small>${esc(c.arroba)}</small>` : ""}</div></div>
        ${el(ctx, "texto", paras.map((p) => `<p>${fmt(p)}</p>`).join(""), "texto", "div", `font-size:${porTamanho("x".repeat(total), 54, 40, 120, 300)}px`)}
        <div class="meta">${h.hora} · ${h.curta}</div>
        <div class="acoes"><span>💬 Responder</span><span>🔁 Repostar</span><span>♡ Curtir</span><span>↗ Enviar</span></div>
      </div>`;
  },
};

const frase = {
  id: "frase",
  nome: "Frase de impacto",
  descricao:
    "Só tipografia: uma frase forte, grande. Fundo verde neon, preto ou claro (editorial). Para afirmações provocadoras e quebras de crença.",
  campos: [
    { id: "fundo", rotulo: "Fundo", tipo: "escolha", opcoes: ["neon", "preto", "claro"], dica: "neon, preto ou claro" },
    { id: "kicker", rotulo: "Linha de cima", dica: "curta, caixa alta automática (ex.: Mentoria Nutri no Front)" },
    { id: "frase", rotulo: "Frase", dica: "até 8 palavras; *trecho* destacado" },
    { id: "apoio", rotulo: "Apoio", dica: "uma ou duas linhas" },
    { id: "selo", rotulo: "Selo", dica: "opcional" },
  ],
  exemplo: {
    fundo: "neon",
    kicker: "Mentoria Nutri no Front",
    frase: "Secretária simpática não vende.",
    apoio: "Vende a que sabe o que perguntar antes de passar o preço.",
    selo: "",
  },
  render(c, ctx) {
    const f = ["neon", "preto", "claro"].includes(c.fundo) ? c.fundo : "neon";
    const claro = f === "claro";
    const tam = claro ? porTamanho(c.frase, 170, 104, 12, 60) : porTamanho(c.frase, 230, 132, 12, 60);
    return `
      <div class="art f-${f}">
        ${el(ctx, "kicker", esc(c.kicker), "kicker")}
        ${el(ctx, "frase", fmt(c.frase), "frase", "h1", `font-size:${tam}px`)}
        ${claro ? '<div class="regua"></div>' : ""}
        ${c.apoio ? el(ctx, "apoio", fmt(c.apoio), "apoio", "p") : ""}
        ${rodape(ctx, c, f === "neon" ? "-preto" : claro ? "-claro" : "")}
      </div>`;
  },
};

const ranking = {
  id: "ranking",
  nome: "Ranking com bloqueados",
  descricao:
    "Painel de dados com um ranking em barras: só o 1º item aparece, os outros ficam borrados. Gera curiosidade. Bom quando há uma lista (estratégias, erros, passos).",
  campos: [
    { id: "titulo", rotulo: "Manchete", dica: "até 12 palavras; *trecho* verde" },
    { id: "cabecalho", rotulo: "Nome do painel", dica: "ex.: Ranking 2026 · Mentoria" },
    { id: "itens", rotulo: "Itens", tipo: "linhas", dica: "3 a 5 itens, um por linha; só o 1º fica visível" },
    { id: "rodapePainel", rotulo: "Rodapé do painel", dica: "ex.: 🔒 lista completa: no treinamento" },
    { id: "selo", rotulo: "Selo", dica: "opcional" },
  ],
  exemplo: {
    titulo: "Onde a secretária mais *perde venda* no WhatsApp.",
    cabecalho: "Ranking · conversas analisadas",
    itens: "Preço passado de cara\nDemora na resposta\nSem follow-up\nDesconto sem ninguém pedir",
    rodapePainel: "🔒 lista completa: no treinamento",
    selo: "",
  },
  render(c, ctx) {
    const its = linhas(c.itens);
    const larg = [100, 82, 68, 55, 44, 36];
    const rows = its
      .map(
        (l, i) =>
          `<div class="r ${i === 0 ? "top" : ""}"><em>${i + 1}</em><div><div class="lbl ${i ? "borrado" : ""}">${fmt(l)}</div><div class="trilho"><div class="cheio" style="width:${larg[i] || 30}%"></div></div></div></div>`
      )
      .join("");
    return `
      <div class="art">
        <div class="tag">// MENTORIA NUTRI NO FRONT</div>
        ${el(ctx, "titulo", fmt(c.titulo), "titulo", "h1", `font-size:${porTamanho(c.titulo, 100, 76, 30, 80)}px`)}
        ${el(
          ctx,
          "itens",
          `<div class="painel-h"><b>${esc(c.cabecalho)}</b><span>atualizado</span></div>${rows}<div class="painel-f"><span class="cad">${esc(c.rodapePainel)}</span></div>`,
          "painel"
        )}
        ${rodape(ctx, c)}
      </div>`;
  },
};

const enquete = {
  id: "enquete",
  nome: "Enquete de stories",
  descricao:
    "Figurinha de enquete do Instagram sobre fundo de stories desfocado, com uma frase embaixo. Faz a nutri responder mentalmente. Pergunta concreta, 2 a 3 opções.",
  campos: [
    { id: "pergunta", rotulo: "Pergunta", dica: "até 8 palavras" },
    { id: "opcoes", rotulo: "Opções", tipo: "linhas", dica: "2 a 3 opções curtas; termine com * a opção destacada" },
    { id: "frase", rotulo: "Frase embaixo", dica: "até 12 palavras; *trecho* verde" },
    { id: "selo", rotulo: "Selo", dica: "opcional" },
  ],
  exemplo: {
    pergunta: "Quem responde seu WhatsApp?",
    opcoes: "Eu mesma\nMinha secretária\nQuem estiver livre 😬*",
    frase: "Se a resposta foi a última, *a venda depende da sorte.*",
    selo: "",
  },
  render(c, ctx) {
    const ops = linhas(c.opcoes);
    const temMarca = ops.some((o) => o.endsWith("*"));
    const html = ops
      .map((o, i) => {
        const hot = o.endsWith("*") || (!temMarca && i === ops.length - 1);
        return `<div class="op ${hot ? "hot" : ""}">${esc(o.replace(/\*$/, ""))}</div>`;
      })
      .join("");
    return `
      <div class="art">
        <div class="progresso"><i></i><i></i><i></i></div>
        <div class="usuario"><b>NNF</b>nutrinofront <span>· agora</span></div>
        ${el(ctx, "pergunta", `<div class="q">${fmt(c.pergunta)}</div>${html}`, "enq")}
        ${el(ctx, "frase", fmt(c.frase), "frase", "p")}
        ${selo(ctx, c)}
      </div>`;
  },
};

const mentores = {
  id: "mentores",
  nome: "Mentores com foto",
  descricao:
    "Autoridade: fotos dos mentores (Filipe Testoni, Lucas Ribeiro, Vini Borges) com uma manchete. As fotos o Vini coloca no editor. Use 2 ou 3 mentores conforme o pedido.",
  campos: [
    { id: "titulo", rotulo: "Manchete", dica: "até 12 palavras; *trecho* verde" },
    { id: "nome1", rotulo: "Mentor 1", dica: "ex.: Vini Borges" },
    { id: "foto1", rotulo: "Foto 1", tipo: "imagem" },
    { id: "nome2", rotulo: "Mentor 2", dica: "ex.: Lucas Ribeiro" },
    { id: "foto2", rotulo: "Foto 2", tipo: "imagem" },
    { id: "nome3", rotulo: "Mentor 3", dica: "opcional; vazio = só 2 fotos" },
    { id: "foto3", rotulo: "Foto 3", tipo: "imagem" },
    { id: "apoio", rotulo: "Apoio", dica: "uma linha; número só se o Vini deu" },
    { id: "selo", rotulo: "Selo", dica: "opcional" },
  ],
  exemplo: {
    titulo: "A gente lê *as conversas* da sua secretária.",
    nome1: "Vini Borges",
    nome2: "Lucas Ribeiro",
    nome3: "",
    apoio: "Mentores do Nutri no Front.",
    selo: "",
  },
  render(c, ctx) {
    const ms = [1, 2, 3]
      .filter((i) => c[`nome${i}`])
      .map(
        (i) => `<div class="foto">${
          c[`foto${i}`] ? `<img src="${c[`foto${i}`]}">` : `<span class="falta">foto de ${esc(c[`nome${i}`].split(" ")[0])}</span>`
        }<div class="nome"><b>${esc(c[`nome${i}`])}</b>mentor do Nutri no Front</div></div>`
      );
    return `
      <div class="art">
        <div class="kicker">Mentoria Nutri no Front</div>
        ${el(ctx, "titulo", fmt(c.titulo), "titulo", "h1", `font-size:${porTamanho(c.titulo, 100, 76, 30, 80)}px`)}
        ${el(ctx, "fotos", ms.join(""), `fotos n${ms.length}`)}
        ${c.apoio ? el(ctx, "apoio", fmt(c.apoio), "apoio", "p") : ""}
        ${rodape(ctx, c)}
      </div>`;
  },
};

const ingresso = {
  id: "ingresso",
  nome: "Ingresso / convite",
  descricao: "Ingresso verde com picote e código de barras, para evento, aula ou encontro com data. Só use se o pedido trouxer o evento e a data.",
  campos: [
    { id: "titulo", rotulo: "Manchete", dica: "até 8 palavras; *trecho* verde" },
    { id: "chamada", rotulo: "Nome no ingresso", dica: "até 12 palavras, ex.: o tema da aula" },
    { id: "data", rotulo: "Data", dica: "só se veio no pedido; senão [A COMPLETAR]" },
    { id: "hora", rotulo: "Hora", dica: "só se veio no pedido" },
    { id: "local", rotulo: "Local", dica: "ex.: ao vivo, online" },
    { id: "entrada", rotulo: "Entrada", dica: "ex.: gratuita" },
    { id: "nota", rotulo: "Nota embaixo", dica: "uma linha" },
  ],
  exemplo: {
    titulo: "Seu lugar na *aula de terça.*",
    chamada: "Como treinar a secretária para vender",
    data: "[A COMPLETAR]",
    hora: "19h",
    local: "ao vivo, online",
    entrada: "gratuita",
    nota: "O link sai só no grupo do WhatsApp.",
  },
  render(c, ctx) {
    return `
      <div class="art">
        ${el(ctx, "titulo", fmt(c.titulo), "titulo", "h1")}
        ${el(
          ctx,
          "chamada",
          `<div class="princ"><div class="t-k">Nutri no Front</div><div class="t-h">${fmt(c.chamada)}</div><div class="campos">
            <div>Data<b>${esc(c.data)}</b></div><div>Hora<b>${esc(c.hora)}</b></div><div>Local<b>${esc(c.local)}</b></div><div>Entrada<b>${esc(c.entrada)}</b></div>
          </div></div><div class="canhoto"><span class="adm">Admite 1</span><i class="barras"></i></div>`,
          "bilhete"
        )}
        ${c.nota ? el(ctx, "nota", fmt(c.nota), "nota", "p") : ""}
        <div class="logo-c">${logo(ctx)}</div>
      </div>`;
  },
};

const meme = {
  id: "meme",
  nome: "Meme",
  descricao:
    "Formato de meme de texto ('Ninguém: / Nutri às 23h: ...'), fundo branco, com um emoji de reação. Humor leve sobre uma situação que toda nutri vive.",
  campos: [
    { id: "setup", rotulo: "Começo", tipo: "linhas", dica: "1 a 2 linhas curtas, ex.: Ninguém: / Absolutamente ninguém:" },
    { id: "punch", rotulo: "Desfecho", dica: "até 16 palavras; *trecho* com tarja verde" },
    { id: "emoji", rotulo: "Emoji", dica: "um emoji" },
    { id: "rodapeTexto", rotulo: "Linha final", dica: "opcional, uma linha curta que liga o meme ao Front" },
  ],
  exemplo: {
    setup: "Ninguém:\nAbsolutamente ninguém:",
    punch: "A secretária às 18h01: *'amanhã eu respondo essa paciente'*",
    emoji: "🫠",
    rodapeTexto: "Paciente que espera, procura outra nutri.",
  },
  render(c, ctx) {
    return `
      <div class="art">
        ${el(ctx, "setup", linhas(c.setup).map((l) => `<div>${fmt(l)}</div>`).join(""), "setup")}
        ${el(ctx, "punch", fmt(c.punch), "punch", "div", `font-size:${porTamanho(c.punch, 88, 62, 30, 110)}px`)}
        ${el(ctx, "emoji", esc(c.emoji || "🫠"), "emoji")}
        <div class="rodape">${c.rodapeTexto ? el(ctx, "rodapeTexto", fmt(c.rodapeTexto), "linha-final", "span") : "<span></span>"}${logo(ctx, "-claro")}</div>
      </div>`;
  },
};

const resultado = {
  id: "resultado",
  nome: "Print de resultado",
  descricao:
    "Mensagem de uma mentorada contando um resultado, em formato de print. SÓ com depoimento real que o Vini colou no pedido; se não houver, preencha o depoimento com [A COMPLETAR: print real, com autorização].",
  campos: [
    { id: "titulo", rotulo: "Manchete", dica: "até 10 palavras; *trecho* verde" },
    { id: "depoimento", rotulo: "Depoimento", dica: "texto real da mentorada, sem inventar" },
    { id: "autora", rotulo: "Quem disse", dica: "ex.: Mentorada do Front · [nome]" },
    { id: "detalhe", rotulo: "Detalhe", dica: "opcional, ex.: nutri em Curitiba" },
    { id: "selo", rotulo: "Selo", dica: "opcional" },
  ],
  exemplo: {
    titulo: "O que acontece quando a secretária *tem roteiro.*",
    depoimento: "[A COMPLETAR: print real, com autorização]",
    autora: "Mentorada do Front",
    detalhe: "",
    selo: "",
  },
  render(c, ctx) {
    return `
      <div class="art">
        ${el(ctx, "titulo", fmt(c.titulo), "titulo", "h1", `font-size:${porTamanho(c.titulo, 100, 76, 30, 80)}px`)}
        ${el(
          ctx,
          "depoimento",
          `<div class="cab"><span class="av">${esc((c.autora || "M")[0])}</span><b>${esc(c.autora)}</b></div><div class="msg">${fmt(c.depoimento)}<i>20:41</i></div>${
            c.detalhe ? `<div class="det">${esc(c.detalhe)}</div>` : ""
          }`,
          "print"
        )}
        ${rodape(ctx, c)}
      </div>`;
  },
};

const carrossel = {
  id: "carrossel",
  nome: "Carrossel",
  descricao:
    "Carrossel de feed: capa que funciona sozinha, um card por item e um card final com o fecho. Bom para listas e passo a passo (3 a 5 cards no meio).",
  campos: [
    { id: "titulo", rotulo: "Capa", dica: "até 10 palavras; *trecho* com tarja verde" },
    { id: "apoioCapa", rotulo: "Apoio da capa", dica: "uma linha" },
    { id: "cards", rotulo: "Cards", tipo: "linhas", dica: "3 a 5 linhas no formato 'Título | uma frase do que é'" },
    { id: "fecho", rotulo: "Card final", dica: "até 14 palavras; *trecho* verde" },
    { id: "selo", rotulo: "Selo", dica: "opcional; vai no card final" },
  ],
  exemplo: {
    titulo: "4 frases que *fazem a secretária vender*",
    apoioCapa: "Copie e cole no WhatsApp do consultório.",
    cards: "Antes do preço | Pergunte o que fez a paciente procurar você.\nDepois do preço | Ofereça dois horários, não um 'qualquer dúvida'.\nNo silêncio | Retome no dia seguinte com uma pergunta simples.\nNo desconto | Não ofereça. Mostre o que está incluído.",
    fecho: "Secretária que vende *segue um roteiro.*",
    selo: "",
  },
  paginas(c) {
    return linhas(c.cards).length + 2;
  },
  render(c, ctx) {
    const cards = linhas(c.cards).map((l) => l.split("|").map((p) => p.trim()));
    const total = cards.length + 2;
    const p = Math.min(ctx.pagina || 0, total - 1);
    const cont = `<div class="cont">${p + 1}/${total}</div>`;
    if (p === 0)
      return `<div class="art capa">${cont}
        <div class="kicker">Mentoria Nutri no Front</div>
        ${el(ctx, "titulo", fmt(c.titulo), "titulo", "h1", `font-size:${porTamanho(c.titulo, 150, 104, 20, 70)}px`)}
        ${c.apoioCapa ? el(ctx, "apoioCapa", fmt(c.apoioCapa), "apoio", "p") : ""}
        <div class="rodape"><span class="seta">→</span>${logo(ctx)}</div></div>`;
    if (p === total - 1)
      return `<div class="art final">${cont}
        ${el(ctx, "fecho", fmt(c.fecho), "fecho", "h1")}
        ${rodape(ctx, c)}</div>`;
    const [t, d] = cards[p - 1] || ["", ""];
    return `<div class="art card">${cont}
      <div class="num">${String(p).padStart(2, "0")}</div>
      ${el(ctx, `card${p}`, `<h2>${fmt(t)}</h2><p>${fmt(d || "")}</p>`, "corpo")}
      <div class="rodape"><span></span>${logo(ctx)}</div></div>`;
  },
};

export const MODELOS = [whatsapp, comparacao, notas, post, frase, ranking, enquete, mentores, ingresso, meme, resultado, carrossel];
export const MODELO = Object.fromEntries(MODELOS.map((m) => [m.id, m]));

export function totalPaginas(cri) {
  const m = MODELO[cri.estilo];
  return m && m.paginas ? m.paginas(cri.campos || {}) : 1;
}

// Devolve o HTML completo de uma peça (1080 de largura) pronta para pôr na tela
export function desenhar(cri, { formato = "feed", pagina = 0, base = "/" } = {}) {
  const m = MODELO[cri.estilo] || MODELO.frase;
  const fmtFinal = m.id === "carrossel" ? "feed" : formato;
  const ctx = { ajustes: (cri.ajustes || {})[`${fmtFinal}:${pagina}`] || {}, pagina, base };
  return `<div class="peca m-${m.id} ${fmtFinal}">${m.render(cri.campos || {}, ctx)}</div>`;
}
