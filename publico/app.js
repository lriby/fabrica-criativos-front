// Tela da fábrica: quadro em árvore (pedido → 4 criativos → 4 semelhantes → ...) e editor.
import { MODELOS, MODELO, desenhar, totalPaginas, definirExtras, cssDosExtras } from "./modelos.js";
import { revisar } from "./revisor.js";

const $ = (s) => document.querySelector(s);
const uid = () => crypto.randomUUID();
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let quadro = { nos: [], vista: { x: 40, y: 40, z: 0.8 } };
const ocupados = new Set(); // criativos sendo refeitos

// ---------------------------------------------------------------- salvar

let tSalvar;
function salvar() {
  clearTimeout(tSalvar);
  tSalvar = setTimeout(() => {
    const nos = quadro.nos.filter((n) => n.tipo === "pedido" || n.tipo === "criativo");
    fetch("/api/quadro", { method: "PUT", body: JSON.stringify({ ...quadro, nos }) }).catch(() => avisar("Não consegui salvar o quadro."));
  }, 500);
}

// acao (opcional): { rotulo, fazer } vira um botão no aviso, como o "Desfazer"
function avisar(txt, ms = 3500, acao) {
  const a = $("#aviso");
  a.textContent = txt;
  if (acao) {
    const b = Object.assign(document.createElement("button"), { textContent: acao.rotulo });
    b.onclick = () => { a.hidden = true; acao.fazer(); };
    a.append(b);
  }
  a.hidden = false;
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => (a.hidden = true), ms);
}

// ---------------------------------------------------------------- lateral

const escolhidos = new Set();
const LUPA = '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></svg>';
function montarEstilos() {
  for (const e of [...escolhidos]) if (!MODELO[e]) escolhidos.delete(e);
  $("#estilos").innerHTML =
    MODELOS.map((m) => `<span class="chip ${escolhidos.has(m.id) ? "on" : ""}"><button data-id="${m.id}">${esc(m.nome)}</button><button class="lupa" data-ver="${m.id}" title="Ver o modelo">${LUPA}</button></span>`).join("") +
    `<button class="novo-modelo" data-novo="1">+ Novo modelo</button>`;
}
$("#estilos").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.ver) return verModelo(b.dataset.ver);
  if (b.dataset.novo) return abrirNovoModelo();
  escolhidos.has(b.dataset.id) ? escolhidos.delete(b.dataset.id) : escolhidos.add(b.dataset.id);
  b.parentElement.classList.toggle("on", escolhidos.has(b.dataset.id));
});

// fase da campanha: muda o jeito de escrever (público frio, remarketing, última chamada, coringa)
const FASES = {
  captacao: ["Captação", "Público frio: quem ainda não conhece o Front."],
  remarketing: ["Remarketing", "Quem já viu ou se inscreveu e não avançou."],
  ultima: ["Última chamada", "Últimos dias: urgência real, sem drama."],
  coringa: ["Coringa", "Serve para qualquer fase: arte sem data nem preço."],
};
let fase = FASES[localStorage.getItem("fabrica-fase")] ? localStorage.getItem("fabrica-fase") : "captacao";
function mostrarFase() {
  $("#fases").innerHTML = Object.entries(FASES).map(([k, [nome]]) => `<button data-fase="${k}" class="${k === fase ? "on" : ""}">${nome}</button>`).join("");
  $("#faseAjuda").textContent = FASES[fase][1];
}
$("#fases").addEventListener("click", (e) => {
  const b = e.target.closest("[data-fase]");
  if (!b) return;
  fase = b.dataset.fase;
  localStorage.setItem("fabrica-fase", fase);
  mostrarFase();
});
mostrarFase();

$("#criar").addEventListener("click", () => {
  const prompt = $("#prompt").value.trim();
  if (!prompt) return $("#prompt").focus();
  const ficha = fichas.find((f) => f.id === fichaAtual);
  const ped = { id: uid(), tipo: "pedido", pai: null, prompt, estilos: [...escolhidos], fase, ficha: ficha ? { ...ficha } : null, criado: Date.now() };
  quadro.nos.push(ped);
  gerar(ped.id, { modo: "pedido", pedido: ped });
  $("#prompt").value = "";
  setTimeout(() => focar(ped.id), 50);
});

$("#novoQuadro").addEventListener("click", async () => {
  if (!quadro.nos.length) return;
  if (!confirm("Começar um quadro novo? O atual fica guardado na pasta Fábrica de Criativos/arquivo.")) return;
  await fetch("/api/novo-quadro", { method: "POST" });
  quadro = { nos: [], vista: { x: 40, y: 40, z: 0.8 } };
  desenharQuadro();
});

// ---------------------------------------------------------------- pedir ao Claude

const pedidoDe = (no) => {
  let n = no;
  while (n && n.tipo !== "pedido") n = quadro.nos.find((x) => x.id === n.pai);
  return n;
};
const filhos = (id) => quadro.nos.filter((n) => n.pai === id);

async function gerar(paiId, corpo) {
  const espera = [0, 1, 2, 3].map(() => ({ id: uid(), tipo: "carregando", pai: paiId, inicio: Date.now() }));
  quadro.nos.push(...espera);
  desenharQuadro();
  try {
    const r = await fetch("/api/gerar", { method: "POST", body: JSON.stringify(corpo) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.erro || "Erro ao criar.");
    quadro.nos = quadro.nos.filter((n) => !espera.includes(n));
    for (const c of d.criativos) quadro.nos.push({ ...c, variacao: c.tipo || "", tipo: "criativo", pai: paiId, criado: Date.now() });
    if (d.faltaram) avisar(`${d.faltaram === 1 ? "1 criativo veio" : `${d.faltaram} criativos vieram`} com defeito e ficou de fora. Use +4 para pedir mais.`, 7000);
  } catch (e) {
    quadro.nos = quadro.nos.filter((n) => !espera.includes(n));
    quadro.nos.push({ id: uid(), tipo: "erro", pai: paiId, msg: e.message, repetir: corpo });
  }
  desenharQuadro();
  salvar();
}

async function refazer(no, direcao = "") {
  ocupados.add(no.id);
  desenharQuadro();
  try {
    const r = await fetch("/api/gerar", { method: "POST", body: JSON.stringify({ modo: "refazer", pedido: pedidoDe(no), base: no, direcao }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.erro || "Erro ao refazer.");
    const novo = d.criativos[0];
    Object.assign(no, { estilo: novo.estilo, angulo: novo.angulo, ideia: novo.ideia, legenda: novo.legenda, campos: { ...fotosDe(no), ...novo.campos }, ajustes: {}, voto: 0 });
  } catch (e) {
    avisar(e.message, 6000);
  }
  ocupados.delete(no.id);
  desenharQuadro();
  salvar();
}

// fotos que o Vini colocou continuam depois de refazer
const fotosDe = (no) => Object.fromEntries(Object.entries(no.campos || {}).filter(([k]) => k.startsWith("foto")));

function semelhantes(no) {
  gerar(no.id, { modo: "semelhantes", pedido: pedidoDe(no), base: no, irmaos: filhos(no.id).filter((n) => n.estilo).map((n) => n.estilo) });
}

function maisDoPedido(ped) {
  gerar(ped.id, { modo: "pedido", pedido: ped, existentes: filhos(ped.id).filter((n) => n.ideia).map((n) => n.ideia) });
}

function apagar(no) {
  const desc = new Set([no.id]);
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const n of quadro.nos) if (desc.has(n.pai) && !desc.has(n.id)) { desc.add(n.id); mudou = true; }
  }
  const qtd = desc.size - 1;
  const antes = quadro.nos.slice();
  quadro.nos = quadro.nos.filter((n) => !desc.has(n.id));
  desenharQuadro();
  salvar();
  const txt = no.tipo === "pedido" ? "Pedido apagado." : qtd === 1 ? "Apagado com o que saía dele." : qtd ? `Apagado com os ${qtd} que saíam dele.` : "Criativo apagado.";
  avisar(txt, 8000, {
    rotulo: "Desfazer",
    fazer: () => {
      // volta cada um ao seu lugar, sem perder o que chegou depois de apagar
      const agora = new Set(quadro.nos);
      quadro.nos = [...antes.filter((n) => desc.has(n.id) || agora.has(n)), ...quadro.nos.filter((n) => !antes.includes(n))];
      desenharQuadro();
      salvar();
    },
  });
}

// ---------------------------------------------------------------- baixar

// Nome no padrão do lançamento (código da ficha, fase, estilo, código do criativo): o gestor de tráfego sobe com esse
// nome no Meta e dá para achar de volta qual criativo é qual.
const slug = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
function nomeBase(no) {
  const p = pedidoDe(no);
  return [slug(p?.ficha?.codigo) || "front", p?.fase, no.estilo, no.id.slice(0, 6)].filter(Boolean).join("_");
}

function salvarArquivo(blob, nome) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: nome }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function baixarArquivos(no) {
  const nome = nomeBase(no);
  const lista = no.estilo === "carrossel"
    ? Array.from({ length: totalPaginas(no) }, (_, p) => ({ formato: "feed", pagina: p, arq: `${nome}_card${p + 1}_1080x1350.png` }))
    : [{ formato: "feed", pagina: 0, arq: `${nome}_feed_1080x1350.png` }, { formato: "stories", pagina: 0, arq: `${nome}_stories_1080x1920.png` }];
  for (const it of lista) {
    const r = await fetch("/api/png", { method: "POST", body: JSON.stringify({ criativo: no, formato: it.formato, pagina: it.pagina }) });
    if (!r.ok) throw new Error((await r.json()).erro);
    salvarArquivo(await r.blob(), it.arq);
  }
  return lista.length;
}

async function baixar(no, botao) {
  if (botao) botao.disabled = true;
  avisar("Gerando as imagens…", 60000);
  try {
    avisar(`Pronto: ${await baixarArquivos(no)} imagens na pasta Downloads.`);
  } catch (e) {
    avisar(e.message || "Não consegui gerar a imagem.", 6000);
  }
  if (botao) botao.disabled = false;
}

// Todos os criativos com 👍 do quadro, mais um arquivo com as legendas (nome do arquivo + legenda)
async function baixarAprovados() {
  const lista = quadro.nos.filter((n) => n.tipo === "criativo" && n.voto === 1);
  if (!lista.length) return avisar("Nenhum criativo com 👍 ainda. Marque os que vão para o Meta.");
  const b = $("#baixarAprovados");
  b.disabled = true;
  try {
    for (const [i, no] of lista.entries()) {
      avisar(`Gerando ${i + 1} de ${lista.length}…`, 120000);
      await baixarArquivos(no);
    }
    const txt = lista.map((no) => `${nomeBase(no)}\n${no.legenda || ""}\n`).join("\n");
    salvarArquivo(new Blob([txt], { type: "text/plain;charset=utf-8" }), `legendas_${new Date().toLocaleDateString("sv-SE")}.txt`);
    avisar(`Pronto: ${lista.length === 1 ? "1 criativo" : `${lista.length} criativos`} e o arquivo de legendas na pasta Downloads.`, 6000);
  } catch (e) {
    avisar(e.message || "Não consegui gerar as imagens.", 6000);
  }
  b.disabled = false;
}
$("#baixarAprovados").onclick = baixarAprovados;

// ---------------------------------------------------------------- 👍 👎, avisos do revisor e janelinhas

function votar(no, v) {
  no.voto = no.voto === v ? 0 : v;
  desenharQuadro();
  salvar();
  const campos = Object.fromEntries(Object.entries(no.campos || {}).filter(([k]) => MODELO[no.estilo]?.campos.find((f) => f.id === k)?.tipo !== "imagem"));
  fetch("/api/aprendizado", { method: "POST", body: JSON.stringify({ tipo: "voto", id: no.id, voto: no.voto, estilo: no.estilo, ideia: no.ideia, campos }) }).catch(() => {});
  if (no.voto) avisar(no.voto > 0 ? "Anotado: os próximos puxam mais para esse lado." : "Anotado: os próximos evitam esse caminho.");
}

const avisosDe = (n) => {
  const p = pedidoDe(n);
  return revisar(n, { fase: p?.fase, publico: p?.ficha?.publico });
};

function abrirPop(ancora, html, montar) {
  const p = $("#pop");
  p.innerHTML = html;
  p.hidden = false;
  const r = ancora.getBoundingClientRect();
  p.style.left = Math.max(12, Math.min(innerWidth - p.offsetWidth - 12, r.right + 8)) + "px";
  p.style.top = Math.max(64, Math.min(innerHeight - p.offsetHeight - 12, r.top)) + "px";
  montar?.(p);
}
const fecharPop = () => ($("#pop").hidden = true);
document.addEventListener("pointerdown", (e) => {
  if (!$("#pop").hidden && !e.target.closest("#pop") && !e.target.closest("[data-acao]")) fecharPop();
});

const ATALHOS = ["Mais curto", "Mais direto", "Mais engraçado", "Outra manchete", "Outro ângulo", "Sem data"];
function popRefazer(no, botao) {
  abrirPop(
    botao,
    `<b>Refazer este criativo</b><input id="popDir" placeholder="O que mudar? (opcional)">
     <div class="atalhos">${ATALHOS.map((a) => `<button data-at="${a}">${a}</button>`).join("")}</div>
     <button class="principal" id="popOk">Refazer</button>`,
    (p) => {
      const inp = p.querySelector("#popDir");
      inp.focus();
      p.querySelectorAll("[data-at]").forEach((b) => (b.onclick = () => { inp.value = inp.value ? `${inp.value}; ${b.dataset.at.toLowerCase()}` : b.dataset.at; inp.focus(); }));
      const ir = () => { fecharPop(); refazer(no, inp.value.trim()); };
      p.querySelector("#popOk").onclick = ir;
      inp.onkeydown = (e) => { if (e.key === "Enter") ir(); if (e.key === "Escape") fecharPop(); };
    }
  );
}

function popAvisos(no, botao) {
  const av = avisosDe(no);
  const corrigiveis = av.filter((a) => a.nivel === "grave");
  abrirPop(
    botao,
    `<b>O revisor apontou</b><ul class="lista-avisos">${av.map((a) => `<li class="${a.nivel}">${esc(a.texto)}</li>`).join("")}</ul>
     ${corrigiveis.length ? `<button class="principal" id="popOk">Corrigir com o Claude</button>` : `<p class="pop-nota">Isto você confere e completa no editor.</p>`}`,
    (p) => {
      const ok = p.querySelector("#popOk");
      if (ok) ok.onclick = () => { fecharPop(); refazer(no, `Corrija estes problemas e mantenha o resto: ${corrigiveis.map((a) => a.texto).join(" ")}`); };
    }
  );
}

// ---------------------------------------------------------------- quadro (árvore)

const ICONES = {
  gostei: '<svg viewBox="0 0 24 24"><path d="M7 11v9H4v-9h3zm0 0l4-8c1.6 0 2.6 1.1 2.3 2.7L12.7 9H18a2 2 0 0 1 2 2.3l-1.1 6.4a2.5 2.5 0 0 1-2.5 2.3H7"/></svg>',
  editar: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',
  refazer: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
  semelhantes: '<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="2.5"/><path d="M8.5 12H12m0 0c2 0 2-6 5-6m-5 6c2 0 2 6 5 6m-5-6h5"/><path d="M19 4v4M17 6h4"/></svg>',
  baixar: '<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5"/><path d="M5 19h14"/></svg>',
  apagar: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

const TAM = { pedido: { w: 280, h: 170 }, criativo: { w: 276, h: 330 } };
const GAP_X = 110, GAP_Y = 30;
const tamanho = (n) => (n.tipo === "pedido" ? TAM.pedido : TAM.criativo);

function calcularPosicoes() {
  const pos = new Map();
  const altura = new Map();
  const alt = (n) => {
    const fs = filhos(n.id);
    const h = fs.length ? Math.max(tamanho(n).h, fs.reduce((s, f) => s + alt(f), 0) + GAP_Y * (fs.length - 1)) : tamanho(n).h;
    altura.set(n.id, h);
    return h;
  };
  const colocar = (n, x, y) => {
    const h = altura.get(n.id);
    pos.set(n.id, { x, y: y + (h - tamanho(n).h) / 2 });
    let yy = y + (h - (filhos(n.id).reduce((s, f) => s + altura.get(f.id), 0) + GAP_Y * Math.max(0, filhos(n.id).length - 1))) / 2;
    for (const f of filhos(n.id)) {
      colocar(f, x + tamanho(n).w + GAP_X, yy);
      yy += altura.get(f.id) + GAP_Y;
    }
  };
  let y = 0;
  for (const r of quadro.nos.filter((n) => n.tipo === "pedido")) {
    alt(r);
    colocar(r, 0, y);
    y += altura.get(r.id) + 90;
  }
  return pos;
}

function htmlNo(n) {
  if (n.tipo === "pedido") {
    const chips = n.estilos?.length ? `<div class="chips">${n.estilos.map((e) => `<span>${esc(MODELO[e]?.nome || e)}</span>`).join("")}</div>` : "";
    const info = [n.ficha?.nome, FASES[n.fase]?.[0]].filter(Boolean).map((t) => `<span class="info">${esc(t)}</span>`).join("");
    return `<div class="tag">Pedido</div><p>${esc(n.prompt)}</p>${info ? `<div class="chips">${info}</div>` : ""}${chips}
      <div class="acoes-ped"><button class="btn-t" data-acao="mais">+4 deste pedido</button><button class="btn-t" data-acao="apagar">Apagar</button></div>`;
  }
  if (n.tipo === "carregando") return `<div class="cartao"><div class="miniatura"><div class="espera"><b data-inicio="${n.inicio || Date.now()}">Criando…</b><small>costuma levar 1 a 3 min</small></div></div></div>`;
  if (n.tipo === "erro")
    return `<div class="cartao"><div class="miniatura"><div>${esc(n.msg)}<br><button data-acao="repetir">Tentar de novo</button></div></div></div>
      <div class="ferramentas"><button class="apagar" data-acao="apagar" title="Tirar">${ICONES.apagar}</button></div>`;
  const ocupado = ocupados.has(n.id);
  const av = avisosDe(n);
  const variacao = n.variacao === "mesmo-design" ? "mesmo design" : n.variacao === "mesma-copy" ? "mesma copy" : "";
  return `<div class="cartao">
      <div class="miniatura ${n.voto === 1 ? "aprovado" : n.voto === -1 ? "reprovado" : ""}" data-acao="editar">${desenhar(n)}</div>
      <div class="legenda-no"><b>${esc(MODELO[n.estilo]?.nome || n.estilo)}</b>${n.angulo ? ` · ${esc(n.angulo)}` : ""}${variacao ? `<span class="var">${variacao}</span>` : ""}${
        av.length ? `<button class="avisos ${av.some((a) => a.nivel === "grave") ? "grave" : ""}" data-acao="avisos" title="O que o revisor apontou">⚠ ${av.length}</button>` : ""
      }</div>
    </div>
    <div class="ferramentas">
      <button data-acao="editar" ${ocupado ? "disabled" : ""}>${ICONES.editar}Editar</button>
      <button data-acao="refazer" ${ocupado ? "disabled" : ""}>${ICONES.refazer}Refazer</button>
      <button data-acao="semelhantes" ${ocupado ? "disabled" : ""} title="Mesma ideia, 4 criativos bem diferentes">${ICONES.semelhantes}+4</button>
      <button data-acao="baixar" ${ocupado ? "disabled" : ""}>${ICONES.baixar}Baixar</button>
      <div class="votos"><button data-acao="gostei" class="${n.voto === 1 ? "on" : ""}" title="Gostei: a fábrica aprende">${ICONES.gostei}</button><button data-acao="nao" class="nao ${n.voto === -1 ? "on" : ""}" title="Não gostei: a fábrica aprende">${ICONES.gostei}</button></div>
      <button class="apagar" data-acao="apagar" title="Apagar este e o que sai dele">${ICONES.apagar}</button>
    </div>`;
}

function desenharQuadro() {
  const mundo = $("#mundo");
  const pos = calcularPosicoes();
  mundo.querySelectorAll(".no").forEach((e) => e.remove());
  let maxX = 0, maxY = 0, caminhos = "";
  for (const n of quadro.nos) {
    const p = pos.get(n.id);
    if (!p) continue;
    const d = document.createElement("div");
    d.className = `no no-${n.tipo === "pedido" ? "pedido" : n.tipo === "criativo" ? "cri" : "cri no-" + n.tipo}${ocupados.has(n.id) ? " ocupado" : ""}`;
    d.dataset.id = n.id;
    d.style.left = p.x + "px";
    d.style.top = p.y + "px";
    d.innerHTML = htmlNo(n);
    mundo.appendChild(d);
    const t = tamanho(n);
    maxX = Math.max(maxX, p.x + t.w);
    maxY = Math.max(maxY, p.y + t.h);
    if (n.pai && pos.get(n.pai)) {
      const pai = quadro.nos.find((x) => x.id === n.pai);
      const pp = pos.get(n.pai), tp = tamanho(pai);
      const x1 = pp.x + tp.w, y1 = pp.y + (pai.tipo === "pedido" ? tp.h / 2 : 135);
      const x2 = p.x - 6, y2 = p.y + 135;
      caminhos += `<path d="M${x1} ${y1} C${x1 + GAP_X / 2} ${y1}, ${x2 - GAP_X / 2} ${y2}, ${x2} ${y2}"/>`;
    }
  }
  const svg = $("#linhas");
  svg.setAttribute("width", maxX + 20);
  svg.setAttribute("height", maxY + 20);
  svg.innerHTML = caminhos;
  $("#vazio").hidden = quadro.nos.length > 0;
  aplicarVista();
}

$("#mundo").addEventListener("click", (e) => {
  const b = e.target.closest("[data-acao]");
  const el = e.target.closest(".no");
  if (!b || !el) return;
  const n = quadro.nos.find((x) => x.id === el.dataset.id);
  if (!n) return;
  const a = b.dataset.acao;
  if (a === "editar") abrirEditor(n);
  else if (a === "refazer") popRefazer(n, b);
  else if (a === "avisos") popAvisos(n, b);
  else if (a === "gostei") votar(n, 1);
  else if (a === "nao") votar(n, -1);
  else if (a === "semelhantes") semelhantes(n);
  else if (a === "baixar") baixar(n, b);
  else if (a === "apagar") apagar(n);
  else if (a === "mais") maisDoPedido(n);
  else if (a === "repetir") {
    quadro.nos = quadro.nos.filter((x) => x !== n);
    gerar(n.pai, n.repetir);
  }
});

setInterval(() => {
  document.querySelectorAll("[data-inicio]").forEach((e) => {
    const s = Math.floor((Date.now() - Number(e.dataset.inicio)) / 1000);
    e.textContent = `Criando… ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  });
}, 1000);

// ---------------------------------------------------------------- arrastar e zoom do quadro

function aplicarVista() {
  const v = quadro.vista;
  $("#mundo").style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.z})`;
  $("#zValor").textContent = Math.round(v.z * 100) + "%";
}
function zoomEm(z, cx, cy) {
  const v = quadro.vista;
  const nz = Math.min(1.6, Math.max(0.2, z));
  v.x = cx - ((cx - v.x) * nz) / v.z;
  v.y = cy - ((cy - v.y) * nz) / v.z;
  v.z = nz;
  aplicarVista();
  salvar();
}
const tela = $("#tela");
tela.addEventListener("wheel", (e) => {
  e.preventDefault();
  const r = tela.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey) zoomEm(quadro.vista.z * Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
  else {
    quadro.vista.x -= e.deltaX;
    quadro.vista.y -= e.deltaY;
    aplicarVista();
    salvar();
  }
}, { passive: false });

let arrasto = null;
tela.addEventListener("pointerdown", (e) => {
  if (e.target.closest(".no")) return;
  arrasto = { x: e.clientX, y: e.clientY, vx: quadro.vista.x, vy: quadro.vista.y };
  tela.setPointerCapture(e.pointerId);
  tela.classList.add("arrastando");
});
tela.addEventListener("pointermove", (e) => {
  if (!arrasto) return;
  quadro.vista.x = arrasto.vx + e.clientX - arrasto.x;
  quadro.vista.y = arrasto.vy + e.clientY - arrasto.y;
  aplicarVista();
});
tela.addEventListener("pointerup", () => {
  if (!arrasto) return;
  arrasto = null;
  tela.classList.remove("arrastando");
  salvar();
});

const centroTela = () => ({ x: tela.clientWidth / 2, y: tela.clientHeight / 2 });
$("#zMais").onclick = () => zoomEm(quadro.vista.z * 1.2, centroTela().x, centroTela().y);
$("#zMenos").onclick = () => zoomEm(quadro.vista.z / 1.2, centroTela().x, centroTela().y);
$("#zCentro").onclick = verTudo;

function verTudo() {
  const svg = $("#linhas");
  const w = Number(svg.getAttribute("width")) || 1, h = Number(svg.getAttribute("height")) || 1;
  const z = Math.min(1, Math.max(0.2, Math.min((tela.clientWidth - 80) / w, (tela.clientHeight - 80) / h)));
  quadro.vista = { x: 40, y: Math.max(40, (tela.clientHeight - h * z) / 2), z };
  aplicarVista();
  salvar();
}

function focar(id) {
  const pos = calcularPosicoes().get(id);
  if (!pos) return;
  const v = quadro.vista;
  v.x = 60 - pos.x * v.z;
  v.y = tela.clientHeight / 2 - (pos.y + 85) * v.z;
  aplicarVista();
}

// ---------------------------------------------------------------- editor

const ed = { no: null, formato: "feed", pagina: 0, sel: null, escala: 0.5 };
const chaveAjuste = () => `${ed.no.estilo === "carrossel" ? "feed" : ed.formato}:${ed.pagina}`;
const ajustesAtuais = () => ((ed.no.ajustes ||= {})[chaveAjuste()] ||= {});

const textosDe = (no) => Object.fromEntries(
  (MODELO[no.estilo]?.campos || []).filter((f) => f.tipo !== "imagem" && f.tipo !== "escolha").map((f) => [f.id, String(no.campos?.[f.id] ?? "")])
);

function mostrarAvisosEditor() {
  const av = avisosDe(ed.no);
  $("#edAvisos").hidden = !av.length;
  $("#edAvisos").innerHTML = `<div class="rot">O revisor apontou</div><ul class="lista-avisos">${av.map((a) => `<li class="${a.nivel}">${esc(a.texto)}</li>`).join("")}</ul>`;
}

function abrirEditor(no) {
  Object.assign(ed, { no, formato: "feed", pagina: 0, sel: null, antes: textosDe(no) });
  $("#editor").hidden = false;
  $("#edTitulo").textContent = MODELO[no.estilo]?.nome || "Editar";
  $("#edLegenda").value = no.legenda || "";
  const carrossel = no.estilo === "carrossel";
  $("#edFormatos").hidden = carrossel;
  $("#edPaginas").hidden = !carrossel;
  $("#edBaixar").textContent = carrossel ? "Baixar PNG (todos os cards)" : "Baixar PNG (feed e stories)";
  document.querySelectorAll("#edFormatos button").forEach((b) => b.classList.toggle("on", b.dataset.f === "feed"));
  montarCampos();
  desenharPalco();
  selecionar(null);
  mostrarAvisosEditor();
}

function fecharEditor() {
  // o que foi corrigido à mão ensina a fábrica (vai como exemplo nos próximos pedidos)
  const depois = textosDe(ed.no);
  const mudancas = Object.keys(depois).filter((k) => depois[k] !== ed.antes[k] && ed.antes[k]).map((campo) => ({ campo, antes: ed.antes[campo], depois: depois[campo] }));
  if (mudancas.length) fetch("/api/aprendizado", { method: "POST", body: JSON.stringify({ tipo: "edicao", id: ed.no.id, estilo: ed.no.estilo, mudancas }) }).catch(() => {});
  $("#editor").hidden = true;
  ed.no = null;
  desenharQuadro();
  salvar();
}
$("#edFechar").onclick = fecharEditor;
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("#pop").hidden) return fecharPop();
  if (ed.no) fecharEditor();
});

function desenharPalco() {
  const area = $("#edArea");
  const alto = ed.no.estilo !== "carrossel" && ed.formato === "stories" ? 1920 : 1350;
  ed.escala = Math.min((area.clientHeight - 48) / alto, (area.clientWidth - 48) / 1080);
  const q = $("#edQuadro");
  q.style.width = 1080 * ed.escala + "px";
  q.style.height = alto * ed.escala + "px";
  q.innerHTML = desenhar(ed.no, { formato: ed.formato, pagina: ed.pagina });
  q.firstElementChild.style.transform = `scale(${ed.escala})`;
  if (alto === 1920) {
    // faixas onde o Instagram põe a interface: nada importante ali
    q.insertAdjacentHTML("beforeend", `<div class="zona" style="top:0;height:${270 * ed.escala}px"></div><div class="zona" style="bottom:0;height:${380 * ed.escala}px"></div>`);
  }
  if (ed.sel) q.querySelector(`[data-campo="${ed.sel}"]`)?.classList.add("sel");
  $("#pgNum").textContent = `${ed.pagina + 1}/${totalPaginas(ed.no)}`;
}

let tPalco;
const redesenharLogo = () => { clearTimeout(tPalco); tPalco = setTimeout(desenharPalco, 120); };

window.addEventListener("resize", () => ed.no && desenharPalco());

document.querySelectorAll("#edFormatos button").forEach((b) =>
  b.addEventListener("click", () => {
    ed.formato = b.dataset.f;
    document.querySelectorAll("#edFormatos button").forEach((x) => x.classList.toggle("on", x === b));
    desenharPalco();
    selecionar(ed.sel);
  })
);
$("#pgAnt").onclick = () => { ed.pagina = Math.max(0, ed.pagina - 1); desenharPalco(); selecionar(null); };
$("#pgProx").onclick = () => { ed.pagina = Math.min(totalPaginas(ed.no) - 1, ed.pagina + 1); desenharPalco(); selecionar(null); };

$("#edReset").onclick = () => {
  delete ed.no.ajustes[chaveAjuste()];
  desenharPalco();
  selecionar(ed.sel);
  salvar();
};

// campo da tela → campo do formulário (alguns elementos agrupam vários campos)
const campoDoForm = (c) => (c.startsWith("card") ? "cards" : c === "fotos" ? "foto1" : c);

function nomeDoCampo(c) {
  if (c === "logo") return "Logo";
  if (c === "fotos") return "Fotos";
  if (c.startsWith("card")) return `Card ${c.slice(4)}`;
  return MODELO[ed.no.estilo].campos.find((f) => f.id === c)?.rotulo || c;
}

function selecionar(campo) {
  ed.sel = campo;
  document.querySelectorAll("#edQuadro .sel").forEach((e) => e.classList.remove("sel"));
  document.querySelectorAll("#edCampos .foco").forEach((e) => e.classList.remove("foco"));
  $("#edSelNome").textContent = campo ? nomeDoCampo(campo) : "nada (clique num elemento da arte)";
  $("#edTam").disabled = $("#edLugar").disabled = !campo;
  const esc = campo ? ajustesAtuais()[campo]?.escala || 1 : 1;
  $("#edTam").value = Math.round(esc * 100);
  $("#edTamV").textContent = Math.round(esc * 100) + "%";
  if (!campo) return;
  $(`#edQuadro [data-campo="${campo}"]`)?.classList.add("sel");
  const lab = $(`#edCampos [data-campo="${campoDoForm(campo)}"]`);
  if (lab) {
    lab.classList.add("foco");
    lab.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
}

function aplicarTransform(elm, a) {
  elm.style.transform = `translate(${a.dx || 0}px, ${a.dy || 0}px) scale(${a.escala || 1})`;
}

$("#edTam").addEventListener("input", (e) => {
  if (!ed.sel) return;
  const a = (ajustesAtuais()[ed.sel] ||= {});
  a.escala = Number(e.target.value) / 100;
  $("#edTamV").textContent = e.target.value + "%";
  const elm = $(`#edQuadro [data-campo="${ed.sel}"]`);
  if (elm) aplicarTransform(elm, a);
  salvar();
});
$("#edLugar").onclick = () => {
  if (!ed.sel) return;
  delete ajustesAtuais()[ed.sel];
  desenharPalco();
  selecionar(ed.sel);
  salvar();
};

// arrastar elementos na arte
let mover = null;
$("#edQuadro").addEventListener("pointerdown", (e) => {
  const elm = e.target.closest("[data-campo]");
  if (!elm) return selecionar(null);
  e.preventDefault();
  const campo = elm.dataset.campo;
  selecionar(campo);
  const a = (ajustesAtuais()[campo] ||= {});
  mover = { elm, a, x: e.clientX, y: e.clientY, dx: a.dx || 0, dy: a.dy || 0 };
  $("#edQuadro").setPointerCapture(e.pointerId);
});
$("#edQuadro").addEventListener("pointermove", (e) => {
  if (!mover) return;
  mover.a.dx = Math.round(mover.dx + (e.clientX - mover.x) / ed.escala);
  mover.a.dy = Math.round(mover.dy + (e.clientY - mover.y) / ed.escala);
  aplicarTransform(mover.elm, mover.a);
});
$("#edQuadro").addEventListener("pointerup", () => {
  if (!mover) return;
  mover = null;
  salvar();
});

function montarCampos() {
  const m = MODELO[ed.no.estilo];
  const c = (ed.no.campos ||= {});
  $("#edCampos").innerHTML = m.campos
    .map((f) => {
      const v = c[f.id] ?? "";
      const dica = f.dica ? ` <small>${esc(f.dica)}</small>` : "";
      if (f.tipo === "imagem")
        return `<label data-campo="${f.id}"><div class="rot">${esc(f.rotulo)}</div><div class="img">${v ? `<img src="${v}">` : ""}<input type="file" accept="image/*" data-f="${f.id}">${v ? `<button class="btn-t" data-tirar="${f.id}">Tirar</button>` : ""}</div></label>`;
      if (f.tipo === "escolha")
        return `<label data-campo="${f.id}"><div class="rot">${esc(f.rotulo)}</div><select data-f="${f.id}">${f.opcoes.map((o) => `<option ${o === v ? "selected" : ""}>${o}</option>`).join("")}</select></label>`;
      const linhas = f.tipo === "linhas" ? Math.max(3, String(v).split("\n").length + 1) : Math.max(1, Math.ceil(String(v).length / 38));
      return `<label data-campo="${f.id}"><div class="rot">${esc(f.rotulo)}${dica}</div><textarea data-f="${f.id}" rows="${linhas}">${esc(v)}</textarea></label>`;
    })
    .join("");
}

$("#edCampos").addEventListener("input", (e) => {
  const f = e.target.dataset.f;
  if (!f || e.target.type === "file") return;
  ed.no.campos[f] = e.target.value;
  redesenharLogo();
  mostrarAvisosEditor();
  salvar();
});
$("#edCampos").addEventListener("change", async (e) => {
  const f = e.target.dataset.f;
  if (!f || e.target.type !== "file" || !e.target.files[0]) return;
  ed.no.campos[f] = await reduzirFoto(e.target.files[0]);
  montarCampos();
  desenharPalco();
  salvar();
});
$("#edCampos").addEventListener("click", (e) => {
  const t = e.target.dataset.tirar;
  if (!t) return;
  e.preventDefault();
  delete ed.no.campos[t];
  montarCampos();
  desenharPalco();
  salvar();
});
$("#edCampos").addEventListener("focusin", (e) => {
  const lab = e.target.closest("label[data-campo]");
  if (lab && $(`#edQuadro [data-campo="${lab.dataset.campo}"]`)) selecionar(lab.dataset.campo);
});

function reduzirFoto(arquivo) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const lado = 1400, k = Math.min(1, lado / Math.max(img.width, img.height));
      const cv = Object.assign(document.createElement("canvas"), { width: img.width * k, height: img.height * k });
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      resolve(cv.toDataURL("image/jpeg", 0.88));
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(arquivo);
  });
}

$("#edLegenda").addEventListener("input", (e) => { ed.no.legenda = e.target.value; salvar(); });
$("#edCopiar").onclick = async () => {
  await navigator.clipboard.writeText($("#edLegenda").value);
  avisar("Legenda copiada.");
};
$("#edBaixar").onclick = (e) => baixar(ed.no, e.currentTarget);

// ---------------------------------------------------------------- contexto do Front

let ctx = { texto: "", atualizado: null, montando: false, erro: null };
let tCtx;

async function lerContexto() {
  try { ctx = await (await fetch("/api/contexto")).json(); } catch {}
  const st = $("#ctxStatus");
  st.classList.toggle("alerta", !!ctx.erro || (!ctx.texto && !ctx.montando));
  if (ctx.montando) st.textContent = "o Claude está montando… (uns minutos)";
  else if (ctx.erro) st.textContent = ctx.erro;
  else if (ctx.texto) st.textContent = `atualizado em ${new Date(ctx.atualizado).toLocaleDateString("pt-BR")}`;
  else st.textContent = "ainda não montado";
  $("#ctxAtualizar").disabled = $("#ctxCompletar").disabled = ctx.montando;
  $("#ctxMsg").textContent = ctx.montando ? "Montando… pode fechar esta janela." : "";
  clearTimeout(tCtx);
  if (ctx.montando) tCtx = setTimeout(async () => {
    const tinha = ctx.montando;
    await lerContexto();
    if (tinha && !ctx.montando && !ctx.erro) {
      avisar("Contexto do Front pronto.");
      if (!$("#ctxModal").hidden) $("#ctxTexto").value = ctx.texto;
    }
  }, 4000);
}

async function atualizarContexto(completar = false) {
  await fetch("/api/contexto/atualizar", { method: "POST", body: JSON.stringify({ completar }) });
  await lerContexto();
}

$("#ctxVer").onclick = () => {
  $("#ctxTexto").value = ctx.texto || "";
  $("#ctxTexto").placeholder = ctx.montando ? "O Claude está montando o contexto…" : "Ainda vazio. Clique em “Atualizar com o Claude” ou escreva aqui.";
  $("#ctxModal").hidden = false;
};
$("#ctxFechar").onclick = () => ($("#ctxModal").hidden = true);
$("#ctxSalvar").onclick = async () => {
  await fetch("/api/contexto", { method: "PUT", body: JSON.stringify({ texto: $("#ctxTexto").value }) });
  $("#ctxModal").hidden = true;
  await lerContexto();
  avisar("Contexto salvo.");
};
// arquivo de contexto mandado por alguém do Front: entra no lugar do texto (ainda sem salvar)
$("#ctxArquivo").onchange = async (e) => {
  const arq = e.target.files[0];
  if (!arq) return;
  $("#ctxTexto").value = await arq.text();
  e.target.value = "";
  $("#ctxMsg").textContent = "Arquivo aberto. Salve, ou peça para o seu Claude completar.";
};
$("#ctxCompletar").onclick = async () => {
  if (!$("#ctxTexto").value.trim()) return avisar("Abra um arquivo ou escreva o contexto antes de completar.");
  await fetch("/api/contexto", { method: "PUT", body: JSON.stringify({ texto: $("#ctxTexto").value }) });
  await atualizarContexto(true);
};
$("#ctxAtualizar").onclick = () => {
  if (ctx.texto && !confirm("O Claude vai montar o contexto de novo e substituir o texto atual. Continuar?")) return;
  atualizarContexto();
};


// ---------------------------------------------------------------- ficha do que está sendo anunciado
// Fatos confirmados (o que é, quando, tema, preço...) que vão em todo pedido com aquela ficha.

let fichas = [];
let fichaAtual = localStorage.getItem("fabrica-ficha") || "";
let fichaEditando = null;

async function lerFichas() {
  try { fichas = (await (await fetch("/api/fichas")).json()).fichas || []; } catch {}
  if (!fichas.some((f) => f.id === fichaAtual)) fichaAtual = "";
  montarFichas();
}
function montarFichas() {
  $("#fichaSel").innerHTML = `<option value="">Sem ficha</option>${fichas.map((f) => `<option value="${f.id}" ${f.id === fichaAtual ? "selected" : ""}>${esc(f.nome || "Sem nome")}</option>`).join("")}<option value="+">+ Nova ficha…</option>`;
  $("#fichaEditar").disabled = !fichaAtual;
}
$("#fichaSel").onchange = (e) => {
  if (e.target.value === "+") { e.target.value = fichaAtual; return abrirFicha(null); }
  fichaAtual = e.target.value;
  localStorage.setItem("fabrica-ficha", fichaAtual);
  montarFichas();
};
$("#fichaEditar").onclick = () => abrirFicha(fichas.find((f) => f.id === fichaAtual));

function abrirFicha(f) {
  fichaEditando = f || { id: uid() };
  document.querySelectorAll("#fichaModal [data-k]").forEach((el) => {
    el.value = fichaEditando[el.dataset.k] ?? (el.tagName === "SELECT" ? el.options[0].value : "");
  });
  $("#fcApagar").hidden = !f;
  $("#fichaModal").hidden = false;
  $('#fichaModal [data-k="nome"]').focus();
}
async function gravarFichas() {
  await fetch("/api/fichas", { method: "PUT", body: JSON.stringify({ fichas }) });
  montarFichas();
}
$("#fcFechar").onclick = () => ($("#fichaModal").hidden = true);
$("#fcSalvar").onclick = async () => {
  document.querySelectorAll("#fichaModal [data-k]").forEach((el) => (fichaEditando[el.dataset.k] = el.value.trim()));
  if (!fichaEditando.nome) return $('#fichaModal [data-k="nome"]').focus();
  fichas = [...fichas.filter((f) => f.id !== fichaEditando.id), fichaEditando];
  fichaAtual = fichaEditando.id;
  localStorage.setItem("fabrica-ficha", fichaAtual);
  await gravarFichas();
  $("#fichaModal").hidden = true;
  avisar("Ficha salva. Vai junto nos próximos pedidos.");
};
$("#fcApagar").onclick = async () => {
  const antes = fichas.slice();
  fichas = fichas.filter((f) => f.id !== fichaEditando.id);
  fichaAtual = "";
  await gravarFichas();
  $("#fichaModal").hidden = true;
  avisar("Ficha apagada.", 8000, { rotulo: "Desfazer", fazer: async () => { fichas = antes; fichaAtual = fichaEditando.id; await gravarFichas(); } });
};

// ---------------------------------------------------------------- modelos: lupa e modelos criados na tela

let extras = [];
async function carregarModelos() {
  try { extras = (await (await fetch("/api/modelos")).json()).extras || []; } catch {}
  mostrarExtras(extras);
}
function mostrarExtras(lista) {
  definirExtras(lista);
  $("#cssExtras").textContent = cssDosExtras(lista);
  montarEstilos();
}

function previa(cri, formato, escala) {
  const alto = formato === "stories" ? 1920 : 1350;
  return `<div class="previa" style="width:${1080 * escala}px;height:${alto * escala}px"><div style="transform:scale(${escala});transform-origin:0 0">${desenhar(cri, { formato })}</div><span>${formato === "stories" ? "Stories" : "Feed"}</span></div>`;
}
const previas = (m) => {
  const cri = { estilo: m.id, campos: m.exemplo || {}, ajustes: {} };
  return previa(cri, "feed", 0.26) + (m.id === "carrossel" ? "" : previa(cri, "stories", 0.2));
};

function verModelo(id) {
  const m = MODELO[id];
  if (!m) return;
  $("#mdNome").textContent = m.nome;
  $("#mdDesc").textContent = m.descricao;
  $("#mdPrevias").innerHTML = previas(m);
  $("#mdCampos").innerHTML = m.campos.map((f) => `<li><b>${esc(f.rotulo)}</b><small>${f.tipo === "imagem" ? "foto que você coloca no editor" : esc(f.dica || "")}</small></li>`).join("");
  $("#mdAcoes").innerHTML = `${m.extra ? `<button class="btn-t" id="mdApagar">Apagar modelo</button><button class="btn-t" id="mdAjustar">Ajustar com o Claude</button>` : `<small class="md-fabrica">Modelo de fábrica</small>`}<span></span><button class="principal" id="mdUsar">${escolhidos.has(id) ? "Tirar do próximo pedido" : "Usar no próximo pedido"}</button>`;
  $("#mdUsar").onclick = () => {
    escolhidos.has(id) ? escolhidos.delete(id) : escolhidos.add(id);
    montarEstilos();
    $("#modeloModal").hidden = true;
  };
  if (m.extra) {
    $("#mdApagar").onclick = async () => {
      const def = extras.find((d) => d.id === id);
      await fetch("/api/modelos/apagar", { method: "POST", body: JSON.stringify({ id }) });
      $("#modeloModal").hidden = true;
      await carregarModelos();
      desenharQuadro();
      avisar(`Modelo "${m.nome}" apagado.`, 8000, { rotulo: "Desfazer", fazer: async () => { await fetch("/api/modelos", { method: "POST", body: JSON.stringify({ modelo: def }) }); await carregarModelos(); desenharQuadro(); } });
    };
    $("#mdAjustar").onclick = () => {
      $("#modeloModal").hidden = true;
      abrirNovoModelo(extras.find((d) => d.id === id));
    };
  }
  $("#modeloModal").hidden = false;
}
$("#mdFechar").onclick = () => ($("#modeloModal").hidden = true);

// Novo modelo: quem usa descreve (e pode anexar um print), o Claude desenha, dá para ajustar e salvar
let rascunho = null;
function abrirNovoModelo(def = null) {
  rascunho = def ? { ...def } : null;
  $("#nmDesc").value = "";
  $("#nmImg").value = "";
  $("#nmAjuste").value = "";
  $("#nmMsg").textContent = "";
  mostrarPassoModelo();
  $("#novoModal").hidden = false;
  if (!def) $("#nmDesc").focus();
}
function mostrarPassoModelo() {
  const tem = !!rascunho;
  $("#nmPasso1").hidden = tem;
  $("#nmPasso2").hidden = !tem;
  $("#nmAjustar").hidden = !tem;
  $("#nmCriar").textContent = tem ? "Salvar modelo" : "Criar com o Claude";
  $("#nmTitulo").textContent = tem ? rascunho.nome : "Novo modelo";
  if (!tem) return;
  mostrarExtras([...extras.filter((d) => d.id !== rascunho.id), rascunho]);
  const m = MODELO[rascunho.id];
  $("#nmPrevias").innerHTML = m ? previas(m) : "";
  $("#nmDescModelo").textContent = rascunho.descricao;
  $("#nmCamposModelo").innerHTML = (m?.campos || []).map((f) => `<li><b>${esc(f.rotulo)}</b><small>${esc(f.dica || "")}</small></li>`).join("");
}
const lerArquivo = (arq) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(arq); });

async function pedirRascunho(corpo) {
  const botoes = [$("#nmCriar"), $("#nmAjustar")];
  botoes.forEach((b) => (b.disabled = true));
  const inicio = Date.now();
  const relogio = setInterval(() => { const s = Math.floor((Date.now() - inicio) / 1000); $("#nmMsg").textContent = `O Claude está desenhando… ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} (costuma levar 1 a 4 min)`; }, 1000);
  try {
    const r = await fetch("/api/modelos/rascunho", { method: "POST", body: JSON.stringify(corpo) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.erro);
    rascunho = d.modelo;
    $("#nmMsg").textContent = "";
    $("#nmAjuste").value = "";
    mostrarPassoModelo();
  } catch (e) {
    $("#nmMsg").textContent = e.message || "Não deu certo. Tente de novo.";
  }
  clearInterval(relogio);
  botoes.forEach((b) => (b.disabled = false));
}

$("#nmCriar").onclick = async () => {
  if (!rascunho) {
    const descricao = $("#nmDesc").value.trim();
    if (!descricao) return $("#nmDesc").focus();
    const arq = $("#nmImg").files[0];
    return pedirRascunho({ descricao, imagem: arq ? await reduzirFoto(arq) : "" });
  }
  const r = await fetch("/api/modelos", { method: "POST", body: JSON.stringify({ modelo: rascunho }) });
  if (!r.ok) return ($("#nmMsg").textContent = (await r.json()).erro);
  $("#novoModal").hidden = true;
  await carregarModelos();
  desenharQuadro();
  avisar(`Modelo "${rascunho.nome}" salvo. Já aparece nos estilos e o Claude pode usar.`, 6000);
  rascunho = null;
};
$("#nmAjustar").onclick = () => {
  const ajuste = $("#nmAjuste").value.trim();
  if (!ajuste) return $("#nmAjuste").focus();
  pedirRascunho({ atual: rascunho, ajuste });
};
$("#nmFechar").onclick = () => {
  $("#novoModal").hidden = true;
  rascunho = null;
  mostrarExtras(extras); // descarta o rascunho que não foi salvo
};

// ---------------------------------------------------------------- tema claro / escuro

const SOL = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const LUA = '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>';
function mostrarTema() {
  const escuro = document.documentElement.dataset.tema === "escuro";
  $("#tema").innerHTML = escuro ? `${SOL} Claro` : `${LUA} Escuro`;
}
$("#tema").onclick = () => {
  const novo = document.documentElement.dataset.tema === "escuro" ? "claro" : "escuro";
  document.documentElement.dataset.tema = novo;
  localStorage.setItem("fabrica-tema", novo);
  mostrarTema();
};
mostrarTema();

// ---------------------------------------------------------------- boas-vindas

const BV = "fabrica-boas-vindas-v1";
function abrirBoasVindas() {
  $("#bvCtx").innerHTML = ctx.texto
    ? "<b>Contexto do Front:</b> já montado. Ele vai junto em todo pedido; dá para ver e corrigir no topo da lateral."
    : "<b>Contexto do Front:</b> o seu Claude está montando agora um resumo do Front (mentoria, método, produtos, provas, tom de voz), com o que ele já sabe. Leva 1 a 2 minutos e vai junto em todo pedido. Dá para ver e corrigir no topo da lateral.";
  $("#boasVindas").hidden = false;
}
$("#bvComecar").onclick = () => {
  $("#boasVindas").hidden = true;
  localStorage.setItem(BV, "1");
  $("#prompt").focus();
};
$("#comoFunciona").onclick = abrirBoasVindas;

// ---------------------------------------------------------------- versão nova

async function verAtualizacao() {
  try {
    const a = await (await fetch("/api/atualizacao")).json();
    if (!a.disponivel) return;
    $("#atuLista").innerHTML = (a.mudancas || []).map((m) => `<li>${esc(m)}</li>`).join("");
    $("#atualizacao").hidden = false;
  } catch {}
}
$("#atuDepois").onclick = () => ($("#atualizacao").hidden = true);
$("#atuSim").onclick = async () => {
  const b = $("#atuSim");
  b.disabled = true;
  b.textContent = "Atualizando…";
  const r = await fetch("/api/atualizar", { method: "POST" }).catch(() => null);
  if (!r || !r.ok) {
    b.disabled = false;
    b.textContent = "Atualizar";
    return avisar((r && (await r.json()).erro) || "Não consegui atualizar.", 6000);
  }
  // espera a fábrica religar com a versão nova e recarrega a tela
  await new Promise((ok) => setTimeout(ok, 1200));
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch("/api/modelos")).ok) return location.reload(); } catch {}
    await new Promise((ok) => setTimeout(ok, 500));
  }
  avisar("A fábrica não voltou. Feche e abra de novo com /fabrica.", 8000);
};

// ---------------------------------------------------------------- início

(async () => {
  verAtualizacao();
  await Promise.all([carregarModelos(), lerFichas()]);
  await lerContexto();
  if (!localStorage.getItem(BV)) setTimeout(abrirBoasVindas, 0);
  if (!ctx.texto && !ctx.montando && !ctx.erro) atualizarContexto(); // primeiro uso: monta sozinho

  try {
    const q = await (await fetch("/api/quadro")).json();
    quadro = { vista: { x: 40, y: 40, z: 0.8 }, ...q, nos: (q.nos || []).filter((n) => n.tipo === "pedido" || n.tipo === "criativo") };
  } catch {}
  await document.fonts.ready;
  desenharQuadro();
})();
