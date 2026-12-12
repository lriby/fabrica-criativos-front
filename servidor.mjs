// Fábrica de criativos do Front: servidor local.
// Serve a tela, pede os criativos ao Claude Code do próprio usuário (claude -p) e exporta PNG pelo Chrome.
// Uso: node servidor.mjs [--abrir]

import http from "node:http";
import { spawn, execFile } from "node:child_process";
import { readFile, writeFile, mkdir, mkdtemp, rm, rename, access, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { MODELOS, MODELO, desenhar } from "./publico/modelos.js";

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const PUBLICO = path.join(RAIZ, "publico");
const PORTA = Number(process.env.FABRICA_PORTA || 4317);
const DADOS = process.env.FABRICA_DADOS || path.join(homedir(), "Documents", "Fábrica de Criativos");
const QUADRO = path.join(DADOS, "quadro.json");
const MODELO_CLAUDE = process.env.FABRICA_MODELO || ""; // vazio = o modelo padrão do Claude Code

const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".png": "image/png", ".json": "application/json" };

// ---------------------------------------------------------------- Claude

const REGRAS = `Você escreve anúncios estáticos (imagem) para o Meta Ads da Mentoria Nutri no Front, uma mentoria de negócios para nutricionistas, conduzida por Filipe Testoni, Lucas Ribeiro e Vini Borges.

Público: nutricionistas que atendem em consultório (presencial ou online) e querem mais pacientes, vender melhor, organizar o negócio. O anúncio fala com a nutri sobre o negócio dela, nunca com paciente, e não dá orientação de saúde.

Tom do Front: direto, conversa de colega, bem-humorado e um pouco irônico, sem jargão de marketing. Frases curtas. Português do Brasil; nos modelos que imitam conversa ou post, pode usar "pra", "tá".

Regras de cada peça:
- Uma ideia por peça. A arte se entende sozinha, sem a legenda.
- Manchetes curtas (respeite o limite de palavras de cada campo).
- Não afirme a condição pessoal de quem lê ("você está quebrada", "sua agenda está vazia"). Prefira pergunta ou terceira pessoa ("Quantas pacientes somem depois do preço?").
- Nenhuma promessa de resultado, de prazo ou de "agenda cheia". Número, preço, data, nome de aluna e depoimento só se vierem no pedido; se faltar, escreva [A COMPLETAR].
- Nada de chamada genérica ("segue aí", "salva esse post", "clique no link"). Nada de clichê de texto de IA.
- Destaque: escreva *entre asteriscos* o trecho que deve ganhar a cor de destaque. No máximo um destaque por campo.
- Selo (pílula verde) só quando o pedido trouxer um evento, um produto ou uma chamada clara; senão deixe vazio.
- A legenda (texto que vai fora da arte, no Meta) tem 2 a 4 frases, sem hashtags, e pode trazer o que não coube na arte.`;

function catalogo() {
  return MODELOS.map((m) => {
    const campos = m.campos.filter((c) => c.tipo !== "imagem").map((c) => `    - ${c.id}: ${c.rotulo}${c.dica ? ` (${c.dica})` : ""}`).join("\n");
    const ex = Object.fromEntries(Object.entries(m.exemplo).filter(([k]) => !k.startsWith("foto")));
    return `- estilo "${m.id}" — ${m.nome}: ${m.descricao}\n  campos:\n${campos}\n  exemplo de campos: ${JSON.stringify(ex)}`;
  }).join("\n\n");
}

const FORMATO = `Responda SÓ com um JSON válido, sem texto antes ou depois, neste formato:
{"criativos":[{"estilo":"<id do estilo>","angulo":"<dor | curiosidade | prova | comparação | humor | quebra de crença | convite>","ideia":"<a ideia central em até 12 palavras>","campos":{...campos do estilo...},"legenda":"<legenda para o Meta>"}]}
Linhas de campos do tipo lista vão separadas por \\n dentro da string.`;

function montarPedido({ modo, pedido, base, irmaos = [], existentes = [] }) {
  const escolhidos = (pedido.estilos || []).filter((e) => MODELO[e]);
  const contexto = `Pedido do Vini (head de marketing do Front):\n"""${pedido.prompt}"""`;
  if (modo === "refazer") {
    return `${contexto}

Refaça este criativo, mantendo o estilo "${base.estilo}". Escreva uma versão nova e melhor (outra manchete, outro texto), com a mesma intenção do pedido.
Criativo atual: ${JSON.stringify({ estilo: base.estilo, ideia: base.ideia, campos: limpar(base.campos) })}

Devolva exatamente 1 criativo.`;
  }
  if (modo === "semelhantes") {
    const usados = [base.estilo, ...irmaos].filter(Boolean);
    return `${contexto}

O Vini gostou deste criativo e quer 4 semelhantes:
${JSON.stringify({ estilo: base.estilo, angulo: base.angulo, ideia: base.ideia, campos: limpar(base.campos) })}

Regra dos semelhantes: a IDEIA PRINCIPAL é a mesma ("${base.ideia}"), mas os 4 criativos precisam ser BEM DIFERENTES entre si e do original, para o Meta não tratar como o mesmo anúncio. Use 4 estilos diferentes, evitando "${base.estilo}"${usados.length > 1 ? ` e, se der, também ${usados.slice(1).map((e) => `"${e}"`).join(", ")}` : ""}. Varie também a manchete e o ângulo de entrada.

Devolva exatamente 4 criativos.`;
  }
  const regraEstilo = escolhidos.length
    ? escolhidos.length >= 4
      ? `Use estes estilos, um diferente em cada criativo: ${escolhidos.join(", ")}.`
      : `Use só estes estilos: ${escolhidos.join(", ")}. Distribua os 4 criativos entre eles; quando repetir um estilo, mude bem o ângulo e a manchete.`
    : "Escolha os 4 estilos que mais combinam com o pedido, todos diferentes.";
  return `${contexto}

Crie 4 criativos para esse pedido. ${regraEstilo}
Cada criativo com um ângulo diferente (dor, curiosidade, prova, comparação, humor, quebra de crença, convite). Nada de 4 versões da mesma frase.${existentes.length ? `\nJá existem criativos com estas ideias; traga ideias novas: ${existentes.map((i) => `"${i}"`).join("; ")}.` : ""}

Devolva exatamente 4 criativos.`;
}

const limpar = (campos = {}) => Object.fromEntries(Object.entries(campos).filter(([k, v]) => !k.startsWith("foto") && typeof v === "string"));

async function chamarClaude(prompt) {
  const ctx = await lerContexto();
  const blocoCtx = ctx.texto
    ? `\n\nCONTEXTO DO NUTRI NO FRONT (fonte de verdade sobre a mentoria: use os fatos daqui e não invente outros; o que estiver marcado [VALIDAR] não vai para a arte):\n<contexto>\n${ctx.texto}\n</contexto>`
    : "";
  return new Promise((resolve, reject) => {
    const args = ["-p", "--output-format", "json", "--tools", "", "--strict-mcp-config", "--no-session-persistence", "--system-prompt", `${REGRAS}${blocoCtx}\n\nEstilos disponíveis:\n\n${catalogo()}\n\n${FORMATO}`];
    if (MODELO_CLAUDE) args.push("--model", MODELO_CLAUDE);
    const p = spawn("claude", args, { cwd: tmpdir(), env: process.env });
    let out = "", err = "";
    const limite = setTimeout(() => { p.kill(); reject(new Error("O Claude demorou mais de 4 minutos. Tente de novo.")); }, 240000);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => { clearTimeout(limite); reject(new Error(e.code === "ENOENT" ? "Não achei o Claude Code neste Mac (comando claude)." : e.message)); });
    p.on("close", () => {
      clearTimeout(limite);
      try {
        const r = JSON.parse(out);
        if (r.is_error) return reject(new Error(r.result || "O Claude devolveu um erro."));
        const txt = String(r.result || "");
        const json = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1));
        resolve(json.criativos || []);
      } catch {
        reject(new Error(`Não entendi a resposta do Claude. ${(err || out).slice(0, 300)}`));
      }
    });
    p.stdin.end(prompt);
  });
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

// Pede ao Claude e, se algum vier com defeito, pede de novo só os que faltaram (uma vez)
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
  return { criativos: bons, faltaram: qtd - bons.length };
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

function paginaRender(token) {
  const p = pendentes.get(token);
  if (!p) return "<!doctype html><p>Peça não encontrada.</p>";
  const html = desenhar(p.criativo, { formato: p.formato, pagina: p.pagina, base: "/" });
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><link rel="stylesheet" href="/modelos.css">
<style>html,body{margin:0;background:#0B0B0B}</style></head><body>${html}</body></html>`;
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

Use tudo o que você sabe: suas memórias, seus arquivos CLAUDE.md, as pastas deste Mac que forem do Front (procure por "Front", "Nutri no Front", "Lançamentos") e o site público nutrinofront.com.br. Só leia; não mude nada.

Escreva em markdown, no máximo 900 palavras, com estas seções:
1. O que é a mentoria (2 ou 3 frases) e para quem é (público, fase de carreira, dores).
2. A transformação que a mentoria entrega, sem promessa de prazo ou de resultado.
3. Método, pilares e o que a aluna recebe (encontros, aulas, materiais, comunidade).
4. Produtos e treinamentos que podem ser anunciados (ex.: Secretária Vendedora, aulas gratuitas), uma linha cada.
5. Os mentores (Filipe Testoni, Lucas Ribeiro, Vini Borges), uma linha cada.
6. Provas e números que podem ir para anúncio, cada um com a fonte. Nada de número interno (faturamento, conversão, custo).
7. Tom de voz: como o Front fala, palavras que usa e palavras que evita.
8. Objeções mais comuns de quem pensa em entrar.

Regras: não inclua preço, parcela, bônus nem condição de lançamento (mudam toda hora). O que não tiver certeza, marque [VALIDAR]. Nada de dado pessoal de aluno (nome, telefone, e-mail).
Responda só com o markdown do contexto, sem comentário antes ou depois.`;

function montarContexto() {
  if (montando && !montando.erro) return;
  montando = { inicio: Date.now(), erro: null };
  const args = ["-p", "--output-format", "json", "--no-session-persistence",
    "--allowedTools", "Read,Glob,Grep,WebFetch,WebSearch", "--disallowedTools", "Bash,Edit,Write,NotebookEdit"];
  if (MODELO_CLAUDE) args.push("--model", MODELO_CLAUDE);
  const p = spawn("claude", args, { cwd: homedir(), env: process.env });
  let out = "";
  const limite = setTimeout(() => p.kill(), 15 * 60 * 1000);
  p.stdout.on("data", (d) => (out += d));
  p.on("error", () => { clearTimeout(limite); montando.erro = "Não achei o Claude Code neste Mac."; });
  p.on("close", async () => {
    clearTimeout(limite);
    try {
      const r = JSON.parse(out);
      const txt = String(r.result || "").trim();
      if (r.is_error || !txt) throw new Error("vazio");
      await salvarContexto(txt.replace(/^```(markdown|md)?\s*/i, "").replace(/```\s*$/, ""));
      montando = null;
    } catch {
      montando = { ...montando, erro: "O Claude não conseguiu montar o contexto. Tente de novo." };
    }
  });
  p.stdin.end(PEDIDO_CONTEXTO);
}

// ---------------------------------------------------------------- quadro

async function lerQuadro() {
  try { return JSON.parse(await readFile(QUADRO, "utf8")); } catch { return { nos: [] }; }
}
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
    const { openSync } = await import("node:fs");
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

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (deFora(req)) return json(res, 403, { erro: "Pedido de fora da fábrica." });
  try {
    if (url.pathname === "/api/atualizacao") return json(res, 200, await verAtualizacao());
    if (url.pathname === "/api/atualizar" && req.method === "POST") return atualizarEReligar(res);
    if (url.pathname === "/api/modelos")return json(res, 200, MODELOS.map(({ id, nome, descricao, campos }) => ({ id, nome, descricao, campos })));
    if (url.pathname === "/api/quadro" && req.method === "GET") return json(res, 200, await lerQuadro());
    if (url.pathname === "/api/quadro" && req.method === "PUT") { await salvarQuadro(await corpo(req)); return json(res, 200, { ok: true }); }
    if (url.pathname === "/api/contexto" && req.method === "GET") return json(res, 200, { ...(await lerContexto()), montando: !!(montando && !montando.erro), erro: montando?.erro || null });
    if (url.pathname === "/api/contexto" && req.method === "PUT") { await salvarContexto((await corpo(req)).texto || ""); return json(res, 200, { ok: true }); }
    if (url.pathname === "/api/contexto/atualizar" && req.method === "POST") { montarContexto(); return json(res, 200, { ok: true }); }
    if (url.pathname === "/api/novo-quadro"&& req.method === "POST") { await arquivarQuadro(); return json(res, 200, { ok: true }); }
    if (url.pathname === "/api/gerar" && req.method === "POST") return json(res, 200, await gerarCriativos(await corpo(req)));
    if (url.pathname === "/api/png" && req.method === "POST") {
      const b = await corpo(req);
      const png = await gerarPng(b.criativo, b.formato || "feed", Number(b.pagina || 0));
      res.writeHead(200, { "content-type": "image/png" });
      return res.end(png);
    }
    if (url.pathname === "/render") { res.writeHead(200, { "content-type": TIPOS[".html"] }); return res.end(paginaRender(url.searchParams.get("t"))); }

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

servidor.listen(PORTA, "127.0.0.1", () => {
  console.log(`Fábrica de criativos ligada: http://localhost:${PORTA}`);
  console.log(`Quadro salvo em: ${QUADRO}`);
  mkdir(DADOS, { recursive: true }).then(() => writeFile(path.join(DADOS, ".pid"), String(process.pid))).catch(() => {});
  if (process.argv.includes("--abrir")) execFile("open", [`http://localhost:${PORTA}`]);
});
