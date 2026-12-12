// Tela da fábrica: quadro em árvore (pedido → 4 criativos → 4 semelhantes → ...) e editor.
import { MODELOS, MODELO, desenhar, totalPaginas } from "./modelos.js";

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
$("#estilos").innerHTML = MODELOS.map((m) => `<button data-id="${m.id}" title="${esc(m.descricao)}">${esc(m.nome)}</button>`).join("");
$("#estilos").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  b.classList.toggle("on");
  b.classList.contains("on") ? escolhidos.add(b.dataset.id) : escolhidos.delete(b.dataset.id);
});

$("#criar").addEventListener("click", () => {
  const prompt = $("#prompt").value.trim();
  if (!prompt) return $("#prompt").focus();
  const ped = { id: uid(), tipo: "pedido", pai: null, prompt, estilos: [...escolhidos], criado: Date.now() };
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
  const espera = [0, 1, 2, 3].map(() => ({ id: uid(), tipo: "carregando", pai: paiId }));
  quadro.nos.push(...espera);
  desenharQuadro();
  try {
    const r = await fetch("/api/gerar", { method: "POST", body: JSON.stringify(corpo) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.erro || "Erro ao criar.");
    quadro.nos = quadro.nos.filter((n) => !espera.includes(n));
    for (const c of d.criativos) quadro.nos.push({ ...c, tipo: "criativo", pai: paiId, criado: Date.now() });
    if (d.faltaram) avisar(`${d.faltaram === 1 ? "1 criativo veio" : `${d.faltaram} criativos vieram`} com defeito e ficou de fora. Use +4 para pedir mais.`, 7000);
  } catch (e) {
    quadro.nos = quadro.nos.filter((n) => !espera.includes(n));
    quadro.nos.push({ id: uid(), tipo: "erro", pai: paiId, msg: e.message, repetir: corpo });
  }
  desenharQuadro();
  salvar();
}

async function refazer(no) {
  ocupados.add(no.id);
  desenharQuadro();
  try {
    const r = await fetch("/api/gerar", { method: "POST", body: JSON.stringify({ modo: "refazer", pedido: pedidoDe(no), base: no }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.erro || "Erro ao refazer.");
    const novo = d.criativos[0];
    Object.assign(no, { estilo: novo.estilo, angulo: novo.angulo, ideia: novo.ideia, legenda: novo.legenda, campos: { ...fotosDe(no), ...novo.campos }, ajustes: {} });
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

async function baixar(no, botao) {
  if (botao) botao.disabled = true;
  avisar("Gerando as imagens…", 60000);
  try {
    const nome = `front_${no.estilo}_${no.id.slice(0, 6)}`;
    const lista = no.estilo === "carrossel"
      ? Array.from({ length: totalPaginas(no) }, (_, p) => ({ formato: "feed", pagina: p, arq: `${nome}_card${p + 1}_1080x1350.png` }))
      : [{ formato: "feed", pagina: 0, arq: `${nome}_feed_1080x1350.png` }, { formato: "stories", pagina: 0, arq: `${nome}_stories_1080x1920.png` }];
    for (const it of lista) {
      const r = await fetch("/api/png", { method: "POST", body: JSON.stringify({ criativo: no, formato: it.formato, pagina: it.pagina }) });
      if (!r.ok) throw new Error((await r.json()).erro);
      const url = URL.createObjectURL(await r.blob());
      const a = Object.assign(document.createElement("a"), { href: url, download: it.arq });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
    avisar(`Pronto: ${lista.length} imagens na pasta Downloads.`);
  } catch (e) {
    avisar(e.message || "Não consegui gerar a imagem.", 6000);
  }
  if (botao) botao.disabled = false;
}

// ---------------------------------------------------------------- quadro (árvore)

const ICONES = {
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
    return `<div class="tag">Pedido</div><p>${esc(n.prompt)}</p>${chips}
      <div class="acoes-ped"><button class="btn-t" data-acao="mais">+4 deste pedido</button><button class="btn-t" data-acao="apagar">Apagar</button></div>`;
  }
  if (n.tipo === "carregando") return `<div class="cartao"><div class="miniatura">Criando…</div></div>`;
  if (n.tipo === "erro")
    return `<div class="cartao"><div class="miniatura"><div>${esc(n.msg)}<br><button data-acao="repetir">Tentar de novo</button></div></div></div>
      <div class="ferramentas"><button class="apagar" data-acao="apagar" title="Tirar">${ICONES.apagar}</button></div>`;
  const ocupado = ocupados.has(n.id);
  return `<div class="cartao">
      <div class="miniatura" data-acao="editar">${desenhar(n)}</div>
      <div class="legenda-no"><b>${esc(MODELO[n.estilo]?.nome || n.estilo)}</b>${n.angulo ? ` · ${esc(n.angulo)}` : ""}</div>
    </div>
    <div class="ferramentas">
      <button data-acao="editar" ${ocupado ? "disabled" : ""}>${ICONES.editar}Editar</button>
      <button data-acao="refazer" ${ocupado ? "disabled" : ""}>${ICONES.refazer}Refazer</button>
      <button data-acao="semelhantes" ${ocupado ? "disabled" : ""} title="Mesma ideia, 4 criativos bem diferentes">${ICONES.semelhantes}+4</button>
      <button data-acao="baixar" ${ocupado ? "disabled" : ""}>${ICONES.baixar}Baixar</button>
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
  else if (a === "refazer") refazer(n);
  else if (a === "semelhantes") semelhantes(n);
  else if (a === "baixar") baixar(n, b);
  else if (a === "apagar") apagar(n);
  else if (a === "mais") maisDoPedido(n);
  else if (a === "repetir") {
    quadro.nos = quadro.nos.filter((x) => x !== n);
    gerar(n.pai, n.repetir);
  }
});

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

function abrirEditor(no) {
  Object.assign(ed, { no, formato: "feed", pagina: 0, sel: null });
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
}

function fecharEditor() {
  $("#editor").hidden = true;
  ed.no = null;
  desenharQuadro();
  salvar();
}
$("#edFechar").onclick = fecharEditor;
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && ed.no) fecharEditor();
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
  $("#ctxAtualizar").disabled = ctx.montando;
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

async function atualizarContexto() {
  await fetch("/api/contexto/atualizar", { method: "POST" });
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
$("#ctxAtualizar").onclick = () => {
  if (ctx.texto && !confirm("O Claude vai montar o contexto de novo e substituir o texto atual. Continuar?")) return;
  atualizarContexto();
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
