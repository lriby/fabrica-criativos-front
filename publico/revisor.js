// Revisor: confere cada criativo contra as regras de regras.md antes de ir para o Meta.
// Roda na tela (avisos no cartão e no editor) e no servidor (corrige sozinho os graves logo depois de criar).
// grave = quebra regra (o servidor pede correção); atencao = só avisa quem usa.
import { MODELO } from "./modelos.js";

const MESES = "janeiro|fevereiro|março|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro";
const RE_DATA = new RegExp(`\\b\\d{1,2}\\s*/\\s*\\d{1,2}\\b|\\b\\d{1,2}\\s+de\\s+(${MESES})\\b`, "i"); // só datas: horário solto costuma ser parte da cena ("às 9h")
const SEM_DATA = new Set(["selo", "data", "hora", "dia", "horarios", "mensagens"]);
const RE_PRECO = /R\$\s?\d|\b\d+\s?reais\b|\bparcel/i;
const RE_PROMESSA = /agenda cheia|lotar|lotad|garantid|garanto|fature|faturar|em \d+ dias|f[oó]rmula|segredo|r[aá]pido e f[aá]cil|resultado certo/i;
const RE_CONDICAO = /\bvoc[eê] (est[aá]|n[aã]o consegue|n[aã]o tem|vive|nunca)\b|\bsua agenda (est[aá]|vive|anda) vazia/i;
const RE_CLICHE = /ningu[eé]m:|absolutamente ningu[eé]m|n[aã]o [eé] sobre|e t[aá] tudo bem|spoiler|plot twist|\bpov\b|vem comigo|o que ningu[eé]m te conta|bora l[aá]/i;
const RE_GENERICA = /segue a[ií]|me segue|salva esse|salve esse|salva este|clique no link|link na bio|comenta a[ií]|marca uma amiga/i;
const RE_INTERNO = /\b(destraves?|plant[aã]o|plant[oõ]es|squad|alavancas?|alfa|bravo|frontcampers?|aspiras?|ex-guerrilhas?|virada de lote|escada de recompensas?)\b/i;
const RE_MENTOR = /\b(lucas|vini|filipe)\b/i;

const sem = (s) => String(s ?? "").replace(/\*/g, "");
const palavras = (s) => sem(s).trim().split(/\s+/).filter(Boolean).length;
const igual = (a, b) => sem(a).trim().toLowerCase() === sem(b).trim().toLowerCase();

// opcoes: { fase, publico } do pedido (ficha)
export function revisar(cri, opcoes = {}) {
  const m = MODELO[cri.estilo];
  if (!m) return [];
  const c = cri.campos || {};
  const textos = m.campos.filter((f) => f.tipo !== "imagem" && f.tipo !== "escolha" && String(c[f.id] ?? "").trim());
  const rot = (f) => f.rotulo.toLowerCase();
  const avisos = [];
  const add = (nivel, texto) => avisos.push({ nivel, texto });
  const onde = (re, lista = textos) => lista.filter((f) => re.test(c[f.id]));
  const frio = opcoes.fase === "captacao" || opcoes.fase === "coringa" || !opcoes.fase;

  const falta = onde(/\[A COMPLETAR/i);
  if (falta.length) add("atencao", `Falta completar: ${falta.map(rot).join(", ")}.`);

  const datas = textos.filter((f) => !SEM_DATA.has(f.id) && RE_DATA.test(c[f.id]));
  if (datas.length) add("grave", `Data ou hora na arte fora do selo (${datas.map(rot).join(", ")}). Vai no selo ou na legenda.`);
  if (opcoes.fase === "coringa" && c.selo && RE_DATA.test(c.selo)) add("grave", "Anúncio coringa com data no selo: a arte do coringa não cita data.");

  const precos = onde(RE_PRECO, textos.filter((f) => f.id !== "mensagens")); // preço dentro da conversa é o assunto do print
  if (precos.length) add("grave", `Preço ou condição na arte (${precos.map(rot).join(", ")}). Vai na legenda.`);

  for (const f of textos) {
    const lim = Number(f.dica?.match(/at[eé] (\d+) palavras/)?.[1]);
    if (lim && palavras(c[f.id]) > lim) add("grave", `${f.rotulo} com ${palavras(c[f.id])} palavras (máximo ${lim}). Fica difícil de ler no feed.`);
  }

  if (c.selo) {
    const repetido = textos.find((f) => f.id !== "selo" && (igual(c[f.id], c.selo) || sem(c[f.id]).toLowerCase().includes(sem(c.selo).trim().toLowerCase())));
    if (repetido) add("grave", `O selo repete ${rot(repetido)}.`);
  }

  const todos = [...textos.map((f) => c[f.id]), cri.legenda || ""].join("\n");
  if (RE_PROMESSA.test(todos)) add("grave", `Promessa de resultado ("${todos.match(RE_PROMESSA)[0]}").`);
  if (RE_CONDICAO.test(todos)) add("grave", `Afirma a condição de quem lê ("${todos.match(RE_CONDICAO)[0]}"). Prefira pergunta ou terceira pessoa.`);
  if (RE_CLICHE.test(todos)) add("grave", `Clichê ("${todos.match(RE_CLICHE)[0]}").`);
  if (RE_GENERICA.test(todos)) add("grave", `Chamada genérica ("${todos.match(RE_GENERICA)[0]}").`);

  const interno = textos.map((f) => c[f.id]).join("\n").match(RE_INTERNO);
  if (interno) add(frio ? "grave" : "atencao", `Termo interno na arte ("${interno[0]}"): quem não conhece o Front não entende.`);

  const autor = c.autor || c.quem || "";
  if (RE_MENTOR.test(autor)) add("atencao", `Texto em nome de ${sem(autor).trim()}: confirmar com ele antes de subir.`);

  return avisos;
}

export const graves = (avisos) => avisos.filter((a) => a.nivel === "grave");
