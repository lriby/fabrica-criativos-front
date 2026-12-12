// Fábrica de criativos do Front: servidor local.
// Serve a tela, pede os criativos ao Claude Code do próprio usuário (claude -p) e exporta PNG pelo Chrome.
// Uso: node servidor.mjs [--abrir]

import http from "node:http";
import { spawn, execFile } from "node:child_process";
import { readFile, writeFile, mkdir, mkdtemp, rm, rename, access, stat, readdir, unlink } from "node:fs/promises";
import { existsSync, openSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { MODELOS, MODELO, desenhar, definirExtras, cssDosExtras, conferirDefinicao } from "./publico/modelos.js";
import { revisar, graves } from "./publico/revisor.js";

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const PUBLICO = path.join(RAIZ, "publico");
const PORTA = Number(process.env.FABRICA_PORTA || 4317);
const DADOS = process.env.FABRICA_DADOS || path.join(homedir(), "Documents", "Fábrica de Criativos");
const QUADRO = path.join(DADOS, "quadro.json");
const FICHAS = path.join(DADOS, "fichas.json");
const APRENDIZADO = path.join(DADOS, "aprendizado.json");
const PASTA_MODELOS = path.join(DADOS, "modelos");
// Escrever anúncio pede o melhor modelo; se a assinatura de quem usa não tiver, cai no padrão do Claude Code
const MODELO_CLAUDE = process.env.FABRICA_MODELO ?? "opus";

const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".png": "image/png", ".json": "application/json" };

const lerJson = async (arq, padrao) => { try { return JSON.parse(await readFile(arq, "utf8")); } catch { return padrao; } };
async function gravarJson(arq, obj) {
  await mkdir(path.dirname(arq), { recursive: true });
  await writeFile(arq + ".tmp", JSON.stringify(obj, null, 1));
  await rename(arq + ".tmp", arq);
}

// ---------------------------------------------------------------- Claude

// Roda o claude -p e devolve o texto da resposta. Se o modelo pedido não existir na assinatura, tenta com o padrão.
function rodarClaude(args, entrada, { cwd = tmpdir(), limiteMs = 300000, comModelo = true } = {}) {
  const todos = comModelo && MODELO_CLAUDE ? [...args, "--model", MODELO_CLAUDE] : args;
  return new Promise((resolve, reject) => {
    const p = spawn("claude", todos, { cwd, env: process.env });
    let out = "", err = "";
    const limite = setTimeout(() => { p.kill(); reject(new Error(`O Claude demorou mais de ${Math.round(limiteMs / 60000)} minutos. Tente de novo.`)); }, limiteMs);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => { clearTimeout(limite); reject(new Error(e.code === "ENOENT" ? "Não achei o Claude Code neste Mac (comando claude)." : e.message)); });
    p.on("close", () => {
      clearTimeout(limite);
      let r;
      try { r = JSON.parse(out); } catch { r = null; }
      const msg = r ? String(r.result || "") : (err || out);
      if (comModelo && MODELO_CLAUDE && (!r || r.is_error) && /model/i.test(msg + err)) {
        return rodarClaude(args, entrada, { cwd, limiteMs, comModelo: false }).then(resolve, reject);
      }
      if (!r) return reject(new Error(`Não entendi a resposta do Claude. ${(err || out).slice(0, 300)}`));
      if (r.is_error) return reject(new Error(r.result || "O Claude devolveu um erro."));
      resolve(msg);
    });
    p.stdin.end(entrada);
  });
}

const jsonDoTexto = (txt) => JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1));

// Regras de copy: um arquivo só (regras.md), lido a cada pedido. A skill estaticos-front do Lucas aponta para ele.
const lerRegras = () => readFile(path.join(RAIZ, "regras.md"), "utf8");

function catalogo() {
  return MODELOS.map((m) => {
    const campos = m.campos.filter((c) => c.tipo !== "imagem").map((c) => `    - ${c.id}: ${c.rotulo}${c.dica ? ` (${c.dica})` : ""}${c.opcoes ? ` [opções: ${c.opcoes.join(", ")}]` : ""}`).join("\n");
    const ex = Object.fromEntries(Object.entries(m.exemplo).filter(([k]) => !k.startsWith("foto")));
    return `- estilo "${m.id}" — ${m.nome}: ${m.descricao}\n  campos:\n${campos}\n  exemplo de campos (só o formato; não use o assunto): ${JSON.stringify(ex)}`;
  }).join("\n\n");
}

const FASES = {
  captacao: "CAPTAÇÃO, para público frio: gente que ainda não conhece o Front. Explique em palavras simples o que é e por que importa; nada de nome interno sem explicação.",
  remarketing: "REMARKETING: quem já viu, visitou ou se inscreveu e não avançou. Lembre o essencial, responda uma objeção, traga prova do contexto.",
  ultima: "ÚLTIMA CHAMADA: os últimos dias. Urgência só com o que é verdade e está na ficha (o que acaba e quando), sem drama.",
  coringa: "CORINGA: serve para qualquer fase e qualquer público. A arte não cita data, preço nem fase; o que muda vai só na legenda e no selo.",
};

function blocoFicha(ficha, fase) {
  const linhas = [];
  if (ficha) {
    const itens = [
      ["O que é", ficha.nome], ["Tipo", ficha.tipo], ["Quando", ficha.quando], ["Tema", ficha.tema],
      ["O que a pessoa leva", ficha.leva], ["Para quem é", ficha.publico], ["Destino do clique", ficha.destino],
      ["Preço e condição (só na legenda, nunca na arte)", ficha.preco], ["Observações", ficha.obs],
    ].filter(([, v]) => String(v || "").trim());
    if (itens.length) linhas.push(`FICHA DO QUE ESTÁ SENDO ANUNCIADO (fatos confirmados: use estes e não invente outros):\n${itens.map(([k, v]) => `- ${k}: ${v}`).join("\n")}`);
  }
  if (FASES[fase]) linhas.push(`FASE DA CAMPANHA: ${FASES[fase]}`);
  return linhas.join("\n\n");
}

// O gosto de quem usa: 👍, 👎 e o que corrigiu à mão. Vai em todo pedido, para a fábrica aprender.
async function blocoGosto() {
  const a = await lerJson(APRENDIZADO, { votos: {}, edicoes: [] });
  const votos = Object.values(a.votos || {}).sort((x, y) => y.quando - x.quando);
  const resumo = (v) => `[${v.estilo}] ${Object.entries(v.campos || {}).filter(([, t]) => t).map(([k, t]) => `${k}: "${String(t).replace(/\n/g, " / ")}"`).join("; ")}`;
  const gostou = votos.filter((v) => v.voto > 0).slice(0, 5);
  const naoGostou = votos.filter((v) => v.voto < 0).slice(0, 5);
  const edicoes = (a.edicoes || []).slice(-8).reverse();
  if (!gostou.length && !naoGostou.length && !edicoes.length) return "";
  const partes = ["O GOSTO DE QUEM USA (aprenda o padrão; não copie as frases):"];
  if (gostou.length) partes.push(`Aprovou (👍):\n${gostou.map((v) => `- ${resumo(v)}`).join("\n")}`);
  if (naoGostou.length) partes.push(`Reprovou (👎), não volte a esses caminhos:\n${naoGostou.map((v) => `- ${resumo(v)}`).join("\n")}`);
  if (edicoes.length) partes.push(`Correções que fez à mão (antes → depois):\n${edicoes.map((e) => `- [${e.estilo}] ${e.campo}: "${e.antes}" → "${e.depois}"`).join("\n")}`);
  return partes.join("\n");
}

const limpar = (campos = {}) => Object.fromEntries(Object.entries(campos).filter(([k, v]) => !k.startsWith("foto") && typeof v === "string"));

function montarPedido({ modo, pedido, base, irmaos = [], existentes = [], direcao = "" }) {
  const escolhidos = (pedido.estilos || []).filter((e) => MODELO[e]);
  const cabeca = [blocoFicha(pedido.ficha, pedido.fase), `Pedido de quem usa a fábrica (time de marketing do Front):\n"""${pedido.prompt}"""`].filter(Boolean).join("\n\n");
  if (modo === "refazer") {
    return `${cabeca}

Refaça este criativo, mantendo o estilo "${base.estilo}".${direcao ? `\nO QUE MUDAR (pedido de quem usa; é a prioridade): ${direcao}` : " Escreva uma versão nova e melhor (outra manchete, outro texto), com a mesma intenção do pedido."}
Criativo atual: ${JSON.stringify({ estilo: base.estilo, ideia: base.ideia, campos: limpar(base.campos), legenda: base.legenda })}

No rascunho, liste 5 caminhos. Devolva exatamente 1 criativo.`;
  }
  if (modo === "semelhantes") {
    const evitar = [base.estilo, ...irmaos].filter(Boolean);
    return `${cabeca}

Quem usa gostou deste criativo e quer 4 semelhantes:
${JSON.stringify({ estilo: base.estilo, angulo: base.angulo, ideia: base.ideia, campos: limpar(base.campos) })}

Faça exatamente assim:
- 2 criativos com O MESMO DESIGN: estilo "${base.estilo}", com as mesmas escolhas de fundo e de formato, e COPY NOVA: outra manchete e outro texto, mantendo a ideia ("${base.ideia}"). Os dois diferentes entre si. Marque "tipo":"mesmo-design".
- 2 criativos com A MESMA COPY em DESIGNS DIFERENTES: use a manchete e os textos do original, adaptados aos campos de outro estilo (corte ou divida só o necessário para caber nos limites). Dois estilos diferentes entre si e diferentes de ${evitar.map((e) => `"${e}"`).join(", ")}. Marque "tipo":"mesma-copy".

No rascunho, liste 6 caminhos. Devolva exatamente 4 criativos, nesta ordem: os 2 de mesmo design e depois os 2 de mesma copy.`;
  }
  const regraEstilo = escolhidos.length
    ? escolhidos.length >= 4
      ? `Use estes estilos, um diferente em cada criativo: ${escolhidos.join(", ")}.`
      : `Use só estes estilos: ${escolhidos.join(", ")}. Distribua os 4 criativos entre eles; quando repetir um estilo, mude bem a ideia e a manchete.`
    : "Escolha os 4 estilos que mais combinam com o pedido, todos diferentes.";
  return `${cabeca}

Crie 4 criativos para esse pedido. ${regraEstilo}
Cada criativo com uma IDEIA central diferente e um ângulo diferente (dor, curiosidade, prova, comparação, humor, quebra de crença, convite). Nada de 4 jeitos de dizer a mesma coisa.${existentes.length ? `\nJá existem criativos com estas ideias; traga ideias novas: ${existentes.map((i) => `"${i}"`).join("; ")}.` : ""}

No rascunho, liste 12 ideias. Devolva exatamente 4 criativos.`;
}

const FORMATO = `COMO TRABALHAR
1. Rascunho: antes de escrever, liste ideias de verdade diferentes entre si (não variações de uma frase), cada uma como "ângulo — manchete". Não use como ideia os exemplos que aparecem no contexto ou nos estilos: eles mostram o formato, não o assunto.
2. Escolha: fique com as mais fortes e mais distintas entre si. Forte = a nutri se reconhece em um segundo e quer saber o resto.
3. Escreva os criativos e confira cada um antes de responder: manchete dentro do limite; data só no selo; preço só na legenda; sem promessa; sem afirmar a condição de quem lê; sem nome interno para público frio; sem clichê; selo sem repetir outro texto.

Responda SÓ com um JSON válido, sem texto antes ou depois, neste formato:
{"rascunho":["<ângulo — manchete>", ...],"criativos":[{"estilo":"<id do estilo>","tipo":"<só nos semelhantes: mesmo-design | mesma-copy>","angulo":"<dor | curiosidade | prova | comparação | humor | quebra de crença | convite>","ideia":"<a ideia central em até 12 palavras>","campos":{...campos do estilo...},"legenda":"<legenda para o Meta>"}]}
Linhas de campos do tipo lista vão separadas por \\n dentro da string.`;

async function sistemaCriativos() {
  const ctx = await lerContexto();
  const blocoCtx = ctx.texto
    ? `\n\nCONTEXTO DO NUTRI NO FRONT (fonte de verdade sobre a mentoria: use os fatos daqui e não invente outros; o que estiver marcado [VALIDAR] não vai para a arte):\n<contexto>\n${ctx.texto}\n</contexto>`
    : "";
  const gosto = await blocoGosto();
  return `${await lerRegras()}${blocoCtx}${gosto ? `\n\n${gosto}` : ""}\n\nEstilos disponíveis:\n\n${catalogo()}\n\n${FORMATO}`;
}

async function chamarClaude(prompt) {
  const args = ["-p", "--output-format", "json", "--tools", "", "--strict-mcp-config", "--no-session-persistence", "--system-prompt", await sistemaCriativos()];
  const txt = await rodarClaude(args, prompt);
  try {
    return jsonDoTexto(txt).criativos || [];
  } catch {
    throw new Error(`Não entendi a resposta do Claude. ${txt.slice(0, 200)}`);
  }
}

// Acha o estilo mesmo quando o Claude escreve o nome em vez do id; em último caso, pelo nome dos campos
const simples = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
function acharModelo(c) {
  const alvo = simples(c.estilo);
  const porNome = MODELOS.find((m) => simples(m.id) === alvo || simples(m.nome) === alvo);
  if (porNome) return porNome;
  const chaves = Object.keys(c.campos || {});
  const [melhor] = MODELOS.map((m) => ({ m, n: m.campos.filter((f) => chaves.includes(f.id)).length })).sort((a, b) => b.n - a.n);
  return melhor.n ? melhor.m : null;
}

// Devolve null quando o criativo veio sem texto suficiente para virar peça
function normalizar(c) {
  const m = acharModelo(c);
  if (!m) return null;
  const campos = {};
  for (const f of m.campos) if (typeof c.campos?.[f.id] === "string") campos[f.id] = c.campos[f.id];
  const textos = m.campos.filter((f) => f.tipo !== "imagem" && f.tipo !== "escolha" && f.id !== "selo");
  if (textos.filter((f) => campos[f.id]?.trim()).length < Math.ceil(textos.length / 2)) return null;
  return { id: randomUUID(), estilo: m.id, angulo: String(c.angulo || ""), ideia: String(c.ideia || ""), legenda: String(c.legenda || ""), campos, ajustes: {} };
}

// Pede ao Claude, completa o que veio com defeito, aplica a regra dos semelhantes e passa no revisor
async function gerarCriativos(b) {
  const qtd = b.modo === "refazer" ? 1 : 4;
  const prompt = montarPedido(b);
  const bons = (await chamarClaude(prompt)).map(normalizar).filter(Boolean).slice(0, qtd);
  const falta = qtd - bons.length;
  if (falta > 0) {
    const ja = bons.length ? ` Já tenho estes, não repita: ${bons.map((c) => `"${c.estilo}: ${c.ideia}"`).join("; ")}.` : "";
    const extra = await chamarClaude(`${prompt}\n\nATENÇÃO: a resposta anterior veio incompleta. Devolva exatamente ${falta} criativo(s), com o id do estilo escrito exatamente como na lista e todos os campos daquele estilo preenchidos.${ja}`).catch(() => []);
    bons.push(...extra.map(normalizar).filter(Boolean).slice(0, falta));
  }
  if (!bons.length) throw new Error("O Claude devolveu os criativos com defeito. Tente de novo.");

  if (b.modo === "semelhantes") marcarSemelhantes(bons, b.base);
  const opcoes = { fase: b.pedido?.fase, publico: b.pedido?.ficha?.publico };
  const revisados = await corrigirGraves(bons, prompt, opcoes);
  return { criativos: revisados, faltaram: qtd - revisados.length };
}

// Mesmo design = mesmo estilo, com o fundo e as fotos do original; mesma copy = outro estilo. Os de mesmo design vêm antes.
function marcarSemelhantes(lista, base) {
  for (const c of lista) {
    c.tipo = c.estilo === base.estilo ? "mesmo-design" : "mesma-copy";
    if (c.tipo === "mesmo-design") {
      for (const f of MODELO[c.estilo].campos) if ((f.tipo === "escolha" || f.tipo === "imagem") && base.campos?.[f.id]) c.campos[f.id] = base.campos[f.id];
    }
  }
  lista.sort((x, y) => (x.tipo === y.tipo ? 0 : x.tipo === "mesmo-design" ? -1 : 1));
}

// Segunda leitura: o que quebra regra volta ao Claude uma vez, com o problema apontado. Fica a versão com menos problemas.
async function corrigirGraves(lista, prompt, opcoes) {
  const comProblema = lista.map((c, i) => ({ c, i, g: graves(revisar(c, opcoes)) })).filter((x) => x.g.length);
  if (!comProblema.length) return lista;
  const pedidoCorrecao = `${prompt}

REVISÃO: o revisor apontou problemas nestes criativos. Corrija só o que foi apontado, mantendo o estilo, a ideia e o que está bom. Devolva exatamente ${comProblema.length} criativo(s), na mesma ordem, sem rascunho.
${comProblema.map((x, n) => `${n + 1}. ${JSON.stringify({ estilo: x.c.estilo, angulo: x.c.angulo, ideia: x.c.ideia, campos: limpar(x.c.campos), legenda: x.c.legenda })}\n   Problemas: ${x.g.map((a) => a.texto).join(" ")}`).join("\n")}`;
  const corrigidos = await chamarClaude(pedidoCorrecao).catch(() => []);
  const saida = lista.slice();
  comProblema.forEach((x, n) => {
    const novo = corrigidos[n] && normalizar({ ...corrigidos[n], estilo: x.c.estilo });
    if (!novo) return;
    for (const f of MODELO[x.c.estilo].campos) if (f.tipo === "imagem" && x.c.campos[f.id]) novo.campos[f.id] = x.c.campos[f.id];
    if (graves(revisar(novo, opcoes)).length <= x.g.length) saida[x.i] = { ...novo, id: x.c.id, ...(x.c.tipo ? { tipo: x.c.tipo } : {}) };
  });
  return saida;
}

// ---------------------------------------------------------------- modelos criados na tela

async function lerExtras() {
  try {
    const arqs = (await readdir(PASTA_MODELOS)).filter((a) => a.endsWith(".json"));
    return (await Promise.all(arqs.map((a) => lerJson(path.join(PASTA_MODELOS, a), null)))).filter(Boolean);
  } catch {
    return [];
  }
}
async function carregarExtras() {
  const defs = await lerExtras();
  definirExtras(defs);
  return defs;
}

const GUIA_MODELO = `Você desenha MODELOS de anúncio estático para a fábrica de criativos do Nutri no Front (mentoria de negócios para nutricionistas). Um modelo é um molde: campos de texto que outro Claude preenche depois e um desenho em HTML + CSS com a identidade do Front.

IDENTIDADE (já carregada na página; use as variáveis):
- Cores: --bg (#0B0B0B, preto), --text (#F5F5F5), --muted (#A3A3A3), --neon (#b7ff06, verde de destaque: no máximo uma ou duas áreas), --line (#3c3c3b).
- Fontes: --serif (Instrument Serif, manchetes; itálico destaca), --cond (Barlow Condensed Black, caixa alta forte), --sans (Barlow, texto), --ios (fonte do sistema, para imitar telas de celular).
- Peça: 1080 de largura; feed 1350 de altura, stories 1920. O elemento raiz do seu HTML é <div class="art">, que já é flex em coluna com respiro (80px 72px no feed; 300px 72px 400px no stories, porque o Instagram cobre o topo e o pé). Use margin-top:auto para empurrar o rodapé para baixo.
- Classes prontas que pode usar: titulo (manchete serif), kicker (linha pequena em caixa alta), apoio (texto de apoio 40px), selo (pílula verde), rodape (selo + logo). <em> dentro de qualquer texto vira verde.
- Sempre termine com {{rodape}} (ou {{rodape:preto}} sobre fundo verde, {{rodape:claro}} sobre fundo branco), que põe o selo e o logo.

MARCAÇÕES DO HTML:
- {{campo}}: o texto do campo (com *destaque* virando verde).
- {{linhas:campo}}: uma <div class="linha"> por linha do campo (campo do tipo "linhas").
- {{img:campo}}: foto (campo do tipo "imagem"); quem usa coloca no editor.
- {{tam:campo:G:P}}: número para font-size que vai de G (texto curto) a P (texto longo). Ex.: style="font-size:{{tam:frase:200:120}}px".
- {{se:campo}} ... {{/se}}: só aparece se o campo estiver preenchido.
- {{selo}}, {{logo}}, {{hoje}} (data de hoje).
- Todo elemento que mostra um campo leva data-campo="<id do campo>", para quem usa poder mover e aumentar no editor.

REGRAS:
- CSS: todo seletor começa com .m-<id> (ex.: .m-agenda-semanal .x-bloco). Para mudar algo só no stories: .m-<id>.stories .x-bloco. Classes novas sempre com o prefixo x- (para não colidir com a tela da fábrica).
- Nada de <script>, imagem da internet, fonte de fora ou link. Desenhe com HTML e CSS (formas, telas de celular, cartões).
- Pense nos dois formatos: o mesmo HTML tem de ficar bom no feed e no stories.
- Campos: id em camelCase sem acento (ex.: titulo, itens, fecho), rotulo em português, dica com o limite ("até 10 palavras; *trecho* verde"). Tipos: texto (sem tipo), "linhas", "escolha" (com opcoes) ou "imagem". Inclua um campo selo (opcional).
- descricao: para que serve o modelo e quando usar (é o que o outro Claude lê para escolher).
- exemplo: campos preenchidos com um exemplo real de anúncio do Front, para mostrar o modelo.

EXEMPLO (o modelo "frase" da fábrica, escrito neste formato):
{"id":"frase-exemplo","nome":"Frase de impacto","descricao":"Só tipografia: uma frase forte e grande. Para afirmações provocadoras.","campos":[{"id":"kicker","rotulo":"Linha de cima","dica":"curta"},{"id":"frase","rotulo":"Frase","dica":"até 8 palavras; *trecho* destacado"},{"id":"apoio","rotulo":"Apoio","dica":"uma linha"},{"id":"selo","rotulo":"Selo","dica":"opcional"}],"exemplo":{"kicker":"Mentoria Nutri no Front","frase":"Secretária simpática *não vende.*","apoio":"Vende a que sabe o que perguntar antes do preço.","selo":""},"html":"<div class=\\"art\\"><div class=\\"kicker\\" data-campo=\\"kicker\\">{{kicker}}</div><h1 class=\\"x-frase\\" data-campo=\\"frase\\" style=\\"font-size:{{tam:frase:220:130}}px\\">{{frase}}</h1>{{se:apoio}}<p class=\\"apoio x-apoio\\" data-campo=\\"apoio\\">{{apoio}}</p>{{/se}}{{rodape}}</div>","css":".m-frase-exemplo .x-frase { font-family: var(--cond); font-weight: 900; text-transform: uppercase; line-height: .86; margin-top: auto; }\\n.m-frase-exemplo .x-apoio { margin-top: 44px; max-width: 900px; }\\n.m-frase-exemplo .rodape { margin-top: 64px; }"}

Responda SÓ com o JSON do modelo, nesse formato, sem texto antes ou depois.`;

async function rascunhoDeModelo({ descricao = "", imagem = "", atual = null, ajuste = "" }) {
  const pasta = await mkdtemp(path.join(tmpdir(), "fabrica-modelo-"));
  try {
    let pedido = atual
      ? `Este é o modelo atual:\n${JSON.stringify({ ...atual, extra: undefined })}\n\nAjuste pedido por quem usa: ${ajuste || "melhore o desenho"}\nDevolva o modelo inteiro, com o mesmo id.`
      : `Crie um modelo novo a partir desta descrição de quem usa:\n"""${descricao}"""`;
    const args = ["-p", "--output-format", "json", "--strict-mcp-config", "--no-session-persistence", "--system-prompt", GUIA_MODELO];
    if (imagem.startsWith("data:image/")) {
      const ext = imagem.slice(11, imagem.indexOf(";")).replace("jpeg", "jpg");
      await writeFile(path.join(pasta, `referencia.${ext}`), Buffer.from(imagem.split(",")[1], "base64"));
      pedido += `\n\nHá uma imagem de referência em ${path.join(pasta, `referencia.${ext}`)}: leia com a ferramenta Read e use como inspiração do layout (com a identidade do Front, não a da imagem).`;
      args.push("--tools", "Read", "--allowedTools", "Read", "--add-dir", pasta);
    } else {
      args.push("--tools", "");
    }
    const txt = await rodarClaude(args, pedido, { cwd: pasta, limiteMs: 420000 });
    let def;
    try { def = conferirDefinicao(jsonDoTexto(txt)); } catch { def = null; }
    if (!def) throw new Error("O Claude não devolveu um modelo que dê para usar. Tente descrever de novo.");
    if (atual?.id) def.id = atual.id;
    else if (MODELO[def.id]) def.id = `${def.id}-${randomUUID().slice(0, 4)}`;
    return def; // o CSS é preso ao id certo na hora de desenhar (prefixarCss)
  } finally {
    rm(pasta, { recursive: true, force: true });
  }
}

async function salvarModelo(def) {
  const d = conferirDefinicao(def);
  if (!d) throw new Error("Modelo inválido.");
  if (MODELO[d.id] && !MODELO[d.id].extra) throw new Error("Já existe um modelo de fábrica com esse nome.");
  await gravarJson(path.join(PASTA_MODELOS, `${d.id}.json`), { ...d, extra: undefined, salvo: Date.now() });
  await carregarExtras();
}

async function apagarModelo(id) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error("Modelo inválido.");
  await unlink(path.join(PASTA_MODELOS, `${id}.json`)).catch(() => {});
  await carregarExtras();
}

// ---------------------------------------------------------------- aprendizado (👍 👎 e correções à mão)

async function registrarAprendizado(ev) {
  const a = await lerJson(APRENDIZADO, { votos: {}, edicoes: [] });
  a.votos ||= {};
  a.edicoes ||= [];
  if (ev.tipo === "voto" && ev.id) {
    if (!ev.voto) delete a.votos[ev.id];
    else a.votos[ev.id] = { voto: ev.voto > 0 ? 1 : -1, estilo: ev.estilo, ideia: ev.ideia, campos: limpar(ev.campos), quando: Date.now() };
    const ids = Object.keys(a.votos).sort((x, y) => a.votos[y].quando - a.votos[x].quando);
    for (const id of ids.slice(60)) delete a.votos[id];
  }
  if (ev.tipo === "edicao" && Array.isArray(ev.mudancas)) {
    for (const m of ev.mudancas) {
      if (typeof m.antes !== "string" || typeof m.depois !== "string" || m.antes === m.depois) continue;
      a.edicoes = a.edicoes.filter((e) => !(e.id === ev.id && e.campo === m.campo));
      a.edicoes.push({ id: ev.id, estilo: ev.estilo, campo: m.campo, antes: m.antes.slice(0, 300), depois: m.depois.slice(0, 300), quando: Date.now() });
    }
    a.edicoes = a.edicoes.slice(-80);
  }
  await gravarJson(APRENDIZADO, a);
}

// ---------------------------------------------------------------- PNG pelo Chrome

const CHROMES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  path.join(homedir(), "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
];
const pendentes = new Map();

async function gerarPng(criativo, formato, pagina) {
  const chrome = CHROMES.find((c) => existsSync(c));
  if (!chrome) throw new Error("Para baixar o PNG, instale o Google Chrome.");
  const token = randomUUID();
  pendentes.set(token, { criativo, formato, pagina });
  const pasta = await mkdtemp(path.join(tmpdir(), "fabrica-"));
  const saida = path.join(pasta, "peca.png");
  const altura = formato === "stories" && criativo.estilo !== "carrossel" ? 1920 : 1350;
  try {
    await new Promise((resolve, reject) => {
      execFile(chrome, [
        "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "--no-first-run",
        `--user-data-dir=${path.join(pasta, "perfil")}`, "--virtual-time-budget=5000",
        `--window-size=1080,${altura}`, `--screenshot=${saida}`, `http://127.0.0.1:${PORTA}/render?t=${token}`,
      ], { timeout: 60000 }, (e) => (e && !existsSync(saida) ? reject(new Error("O Chrome não conseguiu gerar a imagem.")) : resolve()));
    });
    return await readFile(saida);
  } finally {
    pendentes.delete(token);
    rm(pasta, { recursive: true, force: true });
  }
}

async function paginaRender(token) {
  const p = pendentes.get(token);
  if (!p) return "<!doctype html><p>Peça não encontrada.</p>";
  const html = desenhar(p.criativo, { formato: p.formato, pagina: p.pagina, base: "/" });
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><link rel="stylesheet" href="/modelos.css">
<style>html,body{margin:0;background:#0B0B0B}${cssDosExtras(await lerExtras())}</style></head><body>${html}</body></html>`;
}

// ---------------------------------------------------------------- contexto do Front
// Montado pelo Claude Code de quem usa (com as memórias e arquivos dele) e salvo só neste Mac.

const CONTEXTO = path.join(DADOS, "contexto.md");
let montando = null; // { inicio, erro }

async function lerContexto() {
  try {
    const [texto, info] = await Promise.all([readFile(CONTEXTO, "utf8"), stat(CONTEXTO)]);
    return { texto, atualizado: info.mtime.toISOString() };
  } catch {
    return { texto: "", atualizado: null };
  }
}
async function salvarContexto(texto) {
  await mkdir(DADOS, { recursive: true });
  await writeFile(CONTEXTO, String(texto).trim() + "\n");
}

const PEDIDO_CONTEXTO = `Monte o CONTEXTO DO NUTRI NO FRONT, que vai ser usado por uma fábrica de anúncios estáticos para o Meta Ads.

Use tudo o que você sabe: suas memórias, seus arquivos CLAUDE.md, as pastas deste Mac que forem do Front (procure por "Front", "Nutri no Front", "Lançamentos": histórico de eventos, aprendizados e arquivos de anúncios dos lançamentos) e o site público nutrinofront.com.br. Só leia; não mude nada.

Escreva em markdown, no máximo 1300 palavras, com estas seções:
1. O que é a mentoria (2 ou 3 frases) e para quem é (público, fase de carreira, dores).
2. A transformação que a mentoria entrega, sem promessa de prazo ou de resultado.
3. Método, pilares e o que a aluna recebe (encontros, aulas, materiais, comunidade).
4. Produtos e treinamentos que podem ser anunciados (ex.: Secretária Vendedora, aulas gratuitas), uma linha cada.
5. Eventos e lançamentos: o que é cada um (Guerrilha, Frontweek, aula aberta e outros), formato (pago ou gratuito, duração, ao vivo ou presencial) e o tema das últimas edições. Uma linha cada.
6. Os mentores (Filipe Testoni, Lucas Ribeiro, Vini Borges), uma linha cada.
7. Provas e números que podem ir para anúncio, cada um com a fonte. Nada de número interno (faturamento, conversão, custo).
8. O que já se sabe de anúncio: ângulos e formatos que funcionaram ou não nos lançamentos, e o que isso ensina (sem números internos de faturamento).
9. Tom de voz: como o Front fala, palavras que usa e palavras que evita.
10. Termos internos que quem não conhece o Front não entende (para não irem para a arte de público frio).
11. Objeções mais comuns de quem pensa em entrar.

Regras: não inclua preço, parcela, bônus nem condição de lançamento (mudam toda hora). O que não tiver certeza, marque [VALIDAR]. Nada de dado pessoal de aluno (nome, telefone, e-mail).
Responda só com o markdown do contexto, sem comentário antes ou depois.`;

// base: um contexto que já existe (ex.: o que o Lucas mandou); o Claude mantém tudo e só completa
async function montarContexto({ completar = false } = {}) {
  if (montando && !montando.erro) return;
  montando = { inicio: Date.now(), erro: null };
  const base = completar ? (await lerContexto()).texto.trim() : "";
  const pedido = base
    ? `${PEDIDO_CONTEXTO}

JÁ EXISTE UM CONTEXTO, feito por um dos mentores do Front, que é a base. Mantenha tudo o que está nele (não apague nem troque fatos dele) e só complete: acrescente o que você souber e estiver faltando, na seção certa, e marque [VALIDAR] o que for dúvida. Se passar do limite de palavras, pode passar. Devolva o contexto inteiro, já completado.
<contexto-base>
${base}
</contexto-base>`
    : PEDIDO_CONTEXTO;
  const args = ["-p", "--output-format", "json", "--no-session-persistence",
    "--allowedTools", "Read,Glob,Grep,WebFetch,WebSearch", "--disallowedTools", "Bash,Edit,Write,NotebookEdit"];
  rodarClaude(args, pedido, { cwd: homedir(), limiteMs: 15 * 60 * 1000 })
    .then(async (txt) => {
      if (!txt.trim()) throw new Error("vazio");
      await salvarContexto(txt.trim().replace(/^```(markdown|md)?\s*/i, "").replace(/```\s*$/, ""));
      montando = null;
    })
    .catch(() => { montando = { ...montando, erro: "O Claude não conseguiu montar o contexto. Tente de novo." }; });
}

// ---------------------------------------------------------------- quadro

const lerQuadro = () => lerJson(QUADRO, { nos: [] });
async function salvarQuadro(q) {
  await mkdir(DADOS, { recursive: true });
  const tmp = QUADRO + ".tmp";
  await writeFile(tmp, JSON.stringify(q));
  await rename(tmp, QUADRO);
}
async function arquivarQuadro() {
  const q = await lerQuadro();
  if (q.nos?.length) {
    const d = new Date();
    const nome = `quadro-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}.json`;
    await mkdir(path.join(DADOS, "arquivo"), { recursive: true });
    await writeFile(path.join(DADOS, "arquivo", nome), JSON.stringify(q));
  }
  await salvarQuadro({ nos: [] });
}

// ---------------------------------------------------------------- HTTP

const corpo = (req) => new Promise((resolve, reject) => {
  let d = "";
  req.on("data", (c) => (d += c));
  req.on("end", () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); } });
});
const json = (res, status, obj) => { res.writeHead(status, { "content-type": "application/json; charset=utf-8" }); res.end(JSON.stringify(obj)); };

// ---------------------------------------------------------------- atualização pelo GitHub

const git = (args, timeout = 20000) =>
  new Promise((resolve, reject) =>
    execFile("git", ["-C", RAIZ, ...args], { timeout }, (e, out, err) => (e ? reject(new Error(err || e.message)) : resolve(String(out).trim())))
  );

async function verAtualizacao() {
  try {
    await git(["fetch", "-q"]);
    const n = Number(await git(["rev-list", "--count", "HEAD..@{u}"]));
    if (!n) return { disponivel: false };
    const log = await git(["log", "--format=%s", "HEAD..@{u}"]);
    return { disponivel: true, mudancas: log.split("\n").filter(Boolean).slice(0, 8) };
  } catch {
    return { disponivel: false }; // sem internet ou sem git: segue normal
  }
}

// Baixa a versão nova e religa: abre um servidor novo e este sai
async function atualizarEReligar(res) {
  try {
    await git(["pull", "--ff-only", "-q"], 60000);
  } catch {
    return json(res, 500, { erro: "Não consegui atualizar (há mudanças locais na pasta da fábrica?)." });
  }
  json(res, 200, { ok: true });
  setTimeout(async () => {
    await mkdir(DADOS, { recursive: true });
    const log = openSync(path.join(DADOS, "servidor.log"), "a");
    servidor.close();
    servidor.closeAllConnections?.();
    spawn(process.execPath, [fileURLToPath(import.meta.url)], { detached: true, stdio: ["ignore", log, log], env: { ...process.env, FABRICA_REINICIO: "1" } }).unref();
    process.exit(0);
  }, 300);
}

// Só a própria tela pode dar ordens: barra outros sites abertos no navegador
// (pedido vindo de outra origem) e endereços disfarçados que apontam para este Mac (Host diferente).
const ENDERECOS = new Set([`localhost:${PORTA}`, `127.0.0.1:${PORTA}`]);
function deFora(req) {
  if (!ENDERECOS.has(req.headers.host)) return true;
  const origem = req.headers.origin;
  if (origem && !ENDERECOS.has(origem.replace(/^http:\/\//, ""))) return true;
  return req.headers["sec-fetch-site"] === "cross-site";
}

const ROTAS = {
  "GET /api/atualizacao": async () => verAtualizacao(),
  "GET /api/modelos": async () => {
    const defs = await carregarExtras();
    return { modelos: MODELOS.map(({ id, nome, descricao, campos, exemplo, extra }) => ({ id, nome, descricao, campos, exemplo, extra: !!extra })), extras: defs };
  },
  "POST /api/modelos/rascunho": async (b) => ({ modelo: await rascunhoDeModelo(b) }),
  "POST /api/modelos": async (b) => { await salvarModelo(b.modelo); return { ok: true }; },
  "POST /api/modelos/apagar": async (b) => { await apagarModelo(String(b.id || "")); return { ok: true }; },
  "GET /api/quadro": async () => lerQuadro(),
  "PUT /api/quadro": async (b) => { await salvarQuadro(b); return { ok: true }; },
  "GET /api/fichas": async () => lerJson(FICHAS, { fichas: [] }),
  "PUT /api/fichas": async (b) => { await gravarJson(FICHAS, { fichas: Array.isArray(b.fichas) ? b.fichas : [] }); return { ok: true }; },
  "POST /api/aprendizado": async (b) => { await registrarAprendizado(b); return { ok: true }; },
  "GET /api/contexto": async () => ({ ...(await lerContexto()), montando: !!(montando && !montando.erro), erro: montando?.erro || null }),
  "PUT /api/contexto": async (b) => { await salvarContexto(b.texto || ""); return { ok: true }; },
  "POST /api/contexto/atualizar": async (b) => { await montarContexto({ completar: !!b.completar }); return { ok: true }; },
  "POST /api/novo-quadro": async () => { await arquivarQuadro(); return { ok: true }; },
  "POST /api/gerar": async (b) => gerarCriativos(b),
};

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (deFora(req)) return json(res, 403, { erro: "Pedido de fora da fábrica." });
  try {
    if (url.pathname === "/api/atualizar" && req.method === "POST") return atualizarEReligar(res);
    const rota = ROTAS[`${req.method} ${url.pathname}`];
    if (rota) return json(res, 200, await rota(req.method === "GET" ? {} : await corpo(req)));
    if (url.pathname === "/api/png" && req.method === "POST") {
      const b = await corpo(req);
      const png = await gerarPng(b.criativo, b.formato || "feed", Number(b.pagina || 0));
      res.writeHead(200, { "content-type": "image/png" });
      return res.end(png);
    }
    if (url.pathname === "/render") { res.writeHead(200, { "content-type": TIPOS[".html"] }); return res.end(await paginaRender(url.searchParams.get("t"))); }

    // arquivos da tela
    const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
    const arq = path.normalize(path.join(PUBLICO, rel));
    if (!arq.startsWith(PUBLICO)) return json(res, 403, { erro: "proibido" });
    await access(arq);
    res.writeHead(200, { "content-type": TIPOS[path.extname(arq)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(await readFile(arq));
  } catch (e) {
    if (e.code === "ENOENT") return json(res, 404, { erro: "não encontrado" });
    json(res, 500, { erro: e.message });
  }
});

let tentativas = 0;
servidor.on("error", (e) => {
  if (e.code === "EADDRINUSE" && process.env.FABRICA_REINICIO && tentativas++ < 30) {
    return setTimeout(() => servidor.listen(PORTA, "127.0.0.1"), 300); // a versão antiga ainda está saindo
  }
  if (e.code === "EADDRINUSE") {
    console.log(`A fábrica já está ligada: http://localhost:${PORTA}`);
    if (process.argv.includes("--abrir")) execFile("open", [`http://localhost:${PORTA}`]);
    process.exit(0);
  }
  throw e;
});

await carregarExtras();
servidor.listen(PORTA, "127.0.0.1", () => {
  console.log(`Fábrica de criativos ligada: http://localhost:${PORTA}`);
  console.log(`Quadro salvo em: ${QUADRO}`);
  mkdir(DADOS, { recursive: true }).then(() => writeFile(path.join(DADOS, ".pid"), String(process.pid))).catch(() => {});
  if (process.argv.includes("--abrir")) execFile("open", [`http://localhost:${PORTA}`]);
});
