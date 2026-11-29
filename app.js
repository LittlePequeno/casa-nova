const C = window.CONFIG;
C.itens = C.itens.filter(i => !i.oculto); // itens com oculto: true ficam guardados no config, mas não aparecem
C.itens.forEach(i => { if (i.pix) i.cotas = 1; }); // item via Pix funciona como uma cota única
C.itens.sort((a, b) => b.preco - a.preco); // mais caro primeiro
const ONLINE = Boolean(C.supabaseUrl && C.supabaseAnonKey);
const TEM_COTAS = C.itens.some(i => i.cotas > 1);

// ---------- armazenamento local (tokens de quem reservou neste navegador) ----------
const ls = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let meusTokens = ls.get("meusTokens", {});    // { item_id: token }
let minhasCotas = ls.get("minhasCotas", []);  // [{ id, item, qtd, token }]

const novoToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, "0")).join("");

// ---------- camada de dados: Supabase (REST) ou modo teste ----------
const api = ONLINE ? {
  headers() {
    const h = { apikey: C.supabaseAnonKey, "Content-Type": "application/json" };
    // chave legada (JWT) também vai no Authorization; a publishable nova só no apikey
    if (C.supabaseAnonKey.startsWith("eyJ")) h.Authorization = `Bearer ${C.supabaseAnonKey}`;
    return h;
  },
  async get(path) {
    const r = await fetch(`${C.supabaseUrl}/rest/v1/${path}`, { headers: this.headers() });
    if (!r.ok) throw new Error("Não deu pra carregar a lista. Recarrega a página.");
    return r.json();
  },
  async reservados() { return new Set((await this.get("reservas?select=item_id")).map(x => x.item_id)); },
  async cotas() {
    const soma = {};
    (await this.get("cotas?select=item_id,qtd")).forEach(x => (soma[x.item_id] = (soma[x.item_id] || 0) + x.qtd));
    return soma;
  },
  async rpc(fn, body) {
    const r = await fetch(`${C.supabaseUrl}/rest/v1/rpc/${fn}`, { method: "POST", headers: this.headers(), body: JSON.stringify(body) });
    if (!r.ok) throw new Error("Falha na comunicação. Tenta de novo.");
    return r.json();
  },
  reservar(item, r) {
    return this.rpc("reservar", { p_item: item.id, p_item_nome: item.nome, p_nome: r.nome, p_email: r.email, p_token: r.token, p_comprado: r.comprado });
  },
  cancelar(item, token) { return this.rpc("cancelar", { p_item: item, p_token: token }); },
  reservarCota(item, r) {
    return this.rpc("reservar_cota", { p_item: item.id, p_item_nome: item.nome, p_total: item.cotas, p_qtd: r.qtd, p_nome: r.nome, p_email: r.email, p_token: r.token, p_pago: r.comprado });
  },
  cancelarCota(id, token) { return this.rpc("cancelar_cota", { p_id: id, p_token: token }); },
} : {
  async reservados() { return new Set(Object.keys(ls.get("demoReservas", {}))); },
  async reservar({ id: item }, { nome }) {
    const d = ls.get("demoReservas", {}); if (d[item]) return false;
    d[item] = nome; ls.set("demoReservas", d); return true;
  },
  async cancelar(item) { const d = ls.get("demoReservas", {}); delete d[item]; ls.set("demoReservas", d); return true; },
  async cotas() {
    const soma = {};
    ls.get("demoCotas", []).forEach(x => (soma[x.item] = (soma[x.item] || 0) + x.qtd));
    return soma;
  },
  async reservarCota(item, { qtd }) {
    const d = ls.get("demoCotas", []);
    const usadas = d.filter(x => x.item === item.id).reduce((s, x) => s + x.qtd, 0);
    if (usadas + qtd > item.cotas) return null;
    const id = novoToken(); d.push({ id, item: item.id, qtd }); ls.set("demoCotas", d); return id;
  },
  async cancelarCota(id) { ls.set("demoCotas", ls.get("demoCotas", []).filter(x => x.id !== id)); return true; },
};

// ---------- estado e render ----------
let reservados = new Set();
let cotasUsadas = {}; // { item_id: qtd }
let aberto = null;
let filtro = "Tudo";
const fmt = v => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const ehCota = i => i.cotas > 1 || Boolean(i.pix);
const valorCota = i => Math.ceil(i.preco / i.cotas);
const usadas = i => Math.min(cotasUsadas[i.id] || 0, i.cotas);
const inteiro = i => i.cotas > 1 && !i.pix && Boolean(i.url); // item com cotas que também pode ser dado inteiro na loja
const completo = i => reservados.has(i.id) || (ehCota(i) && usadas(i) >= i.cotas);

function erro(msg) { $("erro").textContent = msg || ""; $("erro").hidden = !msg; }
function aviso(msg) { $("aviso").textContent = msg || ""; $("aviso").hidden = !msg; if (msg) $("aviso").scrollIntoView({ block: "nearest", behavior: "smooth" }); }

function render() {
  // filtros por cômodo
  const comodos = ["Tudo", ...new Set(C.itens.map(i => i.comodo))];
  $("filters").replaceChildren(...comodos.map(c => {
    const b = el("button", null, c); b.type = "button"; b.setAttribute("aria-pressed", c === filtro);
    b.onclick = () => { filtro = c; render(); };
    return b;
  }));

  // grade
  $("grid").replaceChildren(...C.itens.filter(i => filtro === "Tudo" || i.comodo === filtro).map(card));

  // progresso pelo valor: item reservado conta o preço inteiro, cota conta a parte já pega
  const total = C.itens.length;
  const valorTotal = C.itens.reduce((s, i) => s + i.preco, 0);
  const valorFeito = C.itens.reduce((s, i) => s + (reservados.has(i.id) ? i.preco : ehCota(i) ? i.preco * usadas(i) / i.cotas : 0), 0);
  const prontos = C.itens.filter(completo).length;
  const cotasPegas = C.itens.filter(i => i.cotas > 1 && !reservados.has(i.id)).reduce((s, i) => s + usadas(i), 0);
  const pct = valorTotal ? Math.round(valorFeito / valorTotal * 100) : 0;
  $("pct").textContent = pct + "%";
  $("fill").style.width = pct + "%";
  $("count").textContent = `${prontos} de ${total} presentes` + (cotasPegas ? ` · ${cotasPegas} ${cotasPegas > 1 ? "cotas" : "cota"}` : "");
  $("joke").textContent = (C.piadas.filter(p => pct >= p[0]).pop() || [0, ""])[1];
}

function formulario(i, { qtdMax, botao, nota, enviar }) {
  const visitante = ls.get("visitante", {});
  const f = el("form", "form");
  const nome = el("input"); nome.id = `nome-${i.id}`; nome.placeholder = "Seu nome"; nome.required = true; nome.maxLength = 80; nome.autocomplete = "name"; nome.value = visitante.nome || "";
  const email = el("input"); email.id = `email-${i.id}`; email.type = "email"; email.placeholder = "Seu email"; email.required = true; email.maxLength = 120; email.autocomplete = "email"; email.value = visitante.email || "";
  f.append(nome, email);

  let sel = null;
  if (qtdMax) {
    const wrap = el("label", "qtd");
    sel = el("select"); sel.id = `qtd-${i.id}`;
    for (let n = 1; n <= qtdMax; n++) {
      const o = el("option", null, `${n} ${n > 1 ? "cotas" : "cota"} · ${fmt(n * valorCota(i))}`); o.value = n; sel.append(o);
    }
    wrap.append(el("span", null, "Quantas cotas?"), sel);
    f.append(wrap);
  }

  const p = el("p", "nota", visitante.email ? "" : nota); p.hidden = !p.textContent;

  const ok = el("button", "btn", botao);
  const cancel = el("button", "btn ghost", "Voltar"); cancel.type = "button";
  cancel.onclick = () => { aberto = null; render(); };
  const btns = el("div", "actions"); btns.append(ok, cancel);
  f.append(p, btns);

  f.onsubmit = e => {
    e.preventDefault();
    const r = { nome: nome.value.trim(), email: email.value.trim(), comprado: false, token: novoToken(), qtd: sel ? Number(sel.value) : 1 };
    if (!r.nome || !email.checkValidity()) return;
    ls.set("visitante", { nome: r.nome, email: r.email });
    acao(ok, () => enviar(r));
  };
  setTimeout(() => (visitante.nome ? ok : nome).focus());
  return f;
}

// a mesma <img> é reaproveitada a cada render, pra foto não piscar quando a lista redesenha
const fotos = new Map();
function fotoDe(i) {
  if (!fotos.has(i.id)) { const img = el("img"); img.src = i.foto; img.alt = i.nome; img.loading = "lazy"; img.decoding = "async"; fotos.set(i.id, img); }
  return fotos.get(i.id);
}

function card(i) {
  const cota = ehCota(i);
  const cheio = completo(i);
  const art = el("article", "card" + (cheio ? " taken" : ""));

  const thumb = el("div", "thumb");
  if (i.foto) thumb.append(fotoDe(i));
  else thumb.textContent = i.sigla || i.nome.slice(0, 2).toUpperCase();

  const body = el("div", "body");
  body.append(el("div", "room", i.comodo), el("h3", null, i.nome));
  if (i.variante) body.append(el("p", "variante", `Na loja, escolha: ${i.variante}`));
  body.append(el("p", "quip", i.frase || ""));
  const row = el("div", "row");
  row.append(el("span", "price", fmt(i.preco)));
  body.append(row);

  if (cota && !i.pix && !reservados.has(i.id)) {
    const box = el("div", "cota");
    const topo = el("div", "cota-top");
    topo.append(el("span", null, `${usadas(i)} de ${i.cotas} cotas`), el("span", null, `${fmt(valorCota(i))} cada`));
    const bar = el("div", "bar mini"); const fill = el("i"); fill.style.width = `${usadas(i) / i.cotas * 100}%`; bar.append(fill);
    box.append(topo, bar);
    body.append(box);
  }

  // reservas/cotas feitas neste navegador
  const minhas = minhasCotas.filter(c => c.item === i.id);

  if (cheio && (!cota || reservados.has(i.id))) {
    row.append(el("span", "stamp", "esse já está reservado!"));
  } else if (cheio && cota) {
    row.append(el("span", "stamp", i.pix ? "esse já está reservado!" : "cotas completas!"));
  }

  if (reservados.has(i.id) && meusTokens[i.id]) {
    const b = el("button", "btn ghost", "Cancelar minha reserva"); b.type = "button";
    b.onclick = () => acao(b, async () => {
      await api.cancelar(i.id, meusTokens[i.id]);
      delete meusTokens[i.id]; ls.set("meusTokens", meusTokens);
    });
    body.append(b);
  }

  if (cota && minhas.length) {
    const qtd = minhas.reduce((s, c) => s + c.qtd, 0);
    const b = el("button", "btn ghost", i.pix ? "Cancelar minha reserva" : `Cancelar ${qtd > 1 ? "minhas cotas" : "minha cota"}`); b.type = "button";
    b.onclick = () => acao(b, async () => {
      for (const c of minhas) await api.cancelarCota(c.id, c.token);
      minhasCotas = minhasCotas.filter(c => c.item !== i.id); ls.set("minhasCotas", minhasCotas);
    });
    body.append(b);
  }

  if (cheio) { art.append(thumb, body); return art; }

  if (aberto === i.id && cota) {
    body.append(formulario(i, {
      qtdMax: i.pix ? null : i.cotas - usadas(i),
      botao: i.pix ? "Reservar e ver o Pix" : "Reservar cota",
      nota: "Usamos o email só pra confirmar o Pix depois.",
      enviar: async r => {
        const id = await api.reservarCota(i, r);
        if (!id) throw new Error("Essas cotas acabaram de ser pegas. Escolhe uma quantidade menor.");
        minhasCotas.push({ id, item: i.id, qtd: r.qtd, token: r.token }); ls.set("minhasCotas", minhasCotas); aberto = null;
        Pix.abrir(r.qtd * valorCota(i), i.pix ? i.nome : `${r.qtd} ${r.qtd > 1 ? "cotas" : "cota"} · ${i.nome}`);
      },
    }));
  } else if (aberto === i.id || aberto === i.id + ":inteiro") {
    body.append(formulario(i, {
      botao: "Reservar",
      nota: "Usamos o email pra te mandar o endereço de entrega e confirmar a compra depois.",
      enviar: async r => {
        const deu = await api.reservar(i, r);
        if (!deu) throw new Error("Alguém reservou esse item agora há pouco.");
        meusTokens[i.id] = r.token; ls.set("meusTokens", meusTokens); aberto = null;
        if (C.emailUrl) fetch(C.emailUrl, { mode: "no-cors" }).catch(() => {}); // dispara o email do endereço na hora
        obrigado(r.email, i);
      },
    }));
  } else {
    const a = el("div", "actions");
    const b = el("button", "btn", i.pix ? "Eu dou esse via Pix" : cota ? "Quero dar uma cota" : "Eu dou esse"); b.type = "button";
    b.onclick = () => { aberto = i.id; erro(); aviso(); render(); };
    a.append(b);
    // item com cotas: um botão principal e as outras opções como links discretos
    const extras = el("div", "extras");
    if (inteiro(i) && usadas(i) === 0) {
      const t = el("button", "link", "ou dar o item inteiro"); t.type = "button";
      t.onclick = () => { aberto = i.id + ":inteiro"; erro(); aviso(); render(); };
      extras.append(t);
    }
    if (cota && i.url) { const l = el("a", "link", "ver o modelo"); l.href = i.url; l.target = "_blank"; l.rel = "noopener"; extras.append(l); }
    else if (!cota && i.url) { const l = el("a", "btn ghost", "Ver na loja"); l.href = i.url; l.target = "_blank"; l.rel = "noopener"; a.append(l); }
    else if (!cota) { const l = el("button", "btn ghost", "Dar via Pix"); l.type = "button"; l.onclick = () => Pix.abrir(i.preco, i.nome); a.append(l); }
    body.append(a);
    if (extras.children.length) body.append(extras);
  }

  art.append(thumb, body);
  return art;
}

function obrigado(email, i) {
  const d = el("dialog", "pixdlg");
  const box = el("div", "pix-box");
  const x = el("button", "pix-x", "×"); x.type = "button"; x.setAttribute("aria-label", "Fechar"); x.onclick = () => d.close();
  const ok = el("button", i && i.url ? "btn ghost" : "btn", "Fechou!"); ok.type = "button"; ok.onclick = () => d.close();
  const acoes = el("div", "actions pix-acoes");
  if (i && i.url) {
    const l = el("a", "btn", `Comprar ${!i.loja ? "na loja" : (i.loja === "Mercado Livre" ? "no " : "na ") + i.loja}`); l.href = i.url; l.target = "_blank"; l.rel = "noopener";
    acoes.append(l);
  }
  acoes.append(ok);
  box.append(x, el("h2", null, "Boa, valeu!"),
    el("p", "pix-desc", "Dá uma olhadinha no email que você cadastrou aqui pra mais detalhes!"),
    el("p", "pix-label", email),
    el("p", "pix-desc", "Se não aparecer em alguns minutos, olha o spam."));
  if (i && i.variante) box.append(el("p", "variante", `Na loja, escolha: ${i.variante}`));
  box.append(acoes);
  d.append(box); document.body.append(d);
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", e => { if (e.target === d) d.close(); });
  d.showModal();
}

async function acao(btn, fn) {
  btn.disabled = true; erro();
  try { await fn(); } catch (e) { erro(e.message); aberto = null; }
  await atualizar();
}

async function atualizar() {
  try {
    const [r, c] = await Promise.all([api.reservados(), TEM_COTAS ? api.cotas() : {}]);
    reservados = r; cotasUsadas = c; erro();
  } catch (e) { erro(e.message); }
  render();
}

// ---------- init ----------
$("demo").hidden = ONLINE;
$("titulo").textContent = C.titulo;
$("mensagem").textContent = C.mensagem;
$("casal").textContent = C.casal;
$("foto").src = C.foto;
$("legenda").textContent = C.legenda;
document.querySelectorAll("#pilha figcaption").forEach(f => (f.textContent = C.legenda));

// pilha de fotos: a da frente voa pro lado e volta pro fundo
(() => {
  const pilha = $("pilha"); let ocupado = false;
  const trocar = () => {
    if (ocupado) return; ocupado = true;
    const fotos = [...pilha.querySelectorAll(".photo")];
    const frente = fotos.find(f => f.dataset.pos === "0");
    frente.classList.add("voando");
    setTimeout(() => {
      fotos.forEach(f => (f.dataset.pos = (Number(f.dataset.pos) + fotos.length - 1) % fotos.length));
      frente.classList.remove("voando");
      setTimeout(() => (ocupado = false), 450);
    }, 320);
  };
  pilha.addEventListener("click", trocar);
  pilha.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); trocar(); } });
})();
$("pixvalores").replaceChildren(
  ...(C.pixValores || [50, 100, 200, 500, 1000]).map(v => {
    const b = el("button", "btn", fmt(v)); b.type = "button";
    b.onclick = () => Pix.abrir(v, "Muito obrigado pela ajuda!");
    return b;
  }),
  (() => { const b = el("button", "btn ghost-light", "Outro valor"); b.type = "button"; b.onclick = () => Pix.abrir(null, "Você digita o valor no app do banco."); return b; })()
);
atualizar();
setInterval(() => { if (!aberto) atualizar(); }, 20000); // pega reservas feitas por outras pessoas
