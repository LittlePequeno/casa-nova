const C = window.CONFIG;
C.itens = C.itens.filter(i => !i.oculto); // itens com oculto: true ficam guardados no config, mas não aparecem
C.itens.forEach(i => { if (i.pix) i.cotas = 1; }); // item via Pix funciona como uma cota única
// item com opções: cada opção tem até "max" kits; cada kit é uma reserva própria (id "item.opcao.n")
C.itens.forEach(i => {
  if (!i.opcoes) return;
  i.opcoes.forEach(o => (o.max = o.max || 1));
  i.preco = Math.min(...i.opcoes.map(o => o.preco));
  i.foto = i.foto || i.opcoes[0].foto;
});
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
  pixLivre(r) { return this.rpc("reservar_pix_livre", { p_nome: r.nome, p_email: r.email || null, p_valor: r.valor, p_token: novoToken() }); },
} : {
  async pixLivre() { return null; },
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
// preço redondo sem centavos (R$ 660); quebrado com centavos (R$ 33,90)
const fmt = v => { const c = Math.round(v * 100) % 100 !== 0; return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: c ? 2 : 0, maximumFractionDigits: c ? 2 : 0 }); };
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const ehCota = i => i.cotas > 1 || Boolean(i.pix);
const valorCota = i => Math.ceil(i.preco / i.cotas);
const usadas = i => Math.min(cotasUsadas[i.id] || 0, i.cotas);
const inteiro = i => i.cotas > 1 && !i.pix && Boolean(i.url); // item com cotas que também pode ser dado inteiro na loja
const unidades = (i, o) => Array.from({ length: o.max }, (_, k) => `${i.id}.${o.id}.${k + 1}`);
const livres = (i, o) => unidades(i, o).filter(u => !reservados.has(u));
const todasUnidades = i => i.opcoes.flatMap(o => unidades(i, o));
const completo = i => i.opcoes ? todasUnidades(i).every(u => reservados.has(u))
  : reservados.has(i.id) || (ehCota(i) && usadas(i) >= i.cotas);
// valor total e valor já reservado de cada item (base da barra de progresso)
const valorTotal = i => i.opcoes ? i.opcoes.reduce((s, o) => s + o.preco * o.max, 0) : i.preco;
const valorFeito = i => i.opcoes ? i.opcoes.reduce((s, o) => s + o.preco * (o.max - livres(i, o).length), 0)
  : reservados.has(i.id) ? i.preco : ehCota(i) ? i.preco * usadas(i) / i.cotas : 0;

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
  const vTotal = C.itens.reduce((s, i) => s + valorTotal(i), 0);
  const vFeito = C.itens.reduce((s, i) => s + valorFeito(i), 0);
  const prontos = C.itens.filter(completo).length;
  const cotasPegas = C.itens.filter(i => i.cotas > 1 && !reservados.has(i.id)).reduce((s, i) => s + usadas(i), 0);
  const pct = vTotal ? Math.round(vFeito / vTotal * 100) : 0;
  $("pct").textContent = pct + "%";
  $("fill").style.width = pct + "%";
  $("count").textContent = `${prontos} de ${total} presentes` + (cotasPegas ? ` · ${cotasPegas} ${cotasPegas > 1 ? "cotas" : "cota"}` : "");
  $("joke").textContent = (C.piadas.filter(p => pct >= p[0]).pop() || [0, ""])[1];
}

function formulario(i, { qtdMax, botao, nota, enviar, loja }) {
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
    const aba = abaDaLoja(loja);
    acao(ok, async () => {
      try { await enviar(r); aba.ir(); } catch (e) { aba.fechar(); throw e; }
    });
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
  if (i.opcoes) return cardOpcoes(i);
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
      loja: i.url,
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

// ---------- itens com opções ----------
function cardOpcoes(i) {
  const cheio = completo(i);
  const art = el("article", "card" + (cheio ? " taken" : ""));
  const thumb = el("div", "thumb");
  if (i.foto) thumb.append(fotoDe(i)); else thumb.textContent = i.sigla || i.nome.slice(0, 2).toUpperCase();
  const body = el("div", "body");
  body.append(el("div", "room", i.comodo), el("h3", null, i.nome), el("p", "quip", i.frase || ""));
  const precos = [...new Set(i.opcoes.map(o => o.preco))];
  const row = el("div", "row");
  row.append(el("span", "price", precos.length > 1 ? `a partir de ${fmt(Math.min(...precos))}` : fmt(precos[0])));
  body.append(row);
  const total = todasUnidades(i).length, restam = todasUnidades(i).filter(u => !reservados.has(u)).length;
  if (i.opcoes.length > 1 || total > 1) {
    body.append(el("p", "nota", restam === total ? `${i.opcoes.length > 1 ? i.opcoes.length + " opções" : total + " kits"} pra escolher`
      : `${restam} de ${total} ainda ${restam === 1 ? "disponível" : "disponíveis"}`));
  }
  if (cheio) row.append(el("span", "stamp", "esse já está reservado!"));

  const minhas = todasUnidades(i).filter(u => reservados.has(u) && meusTokens[u]);
  if (minhas.length) {
    const b = el("button", "btn ghost", minhas.length > 1 ? "Cancelar minhas reservas" : "Cancelar minha reserva"); b.type = "button";
    b.onclick = () => acao(b, async () => {
      for (const u of minhas) { await api.cancelar(u, meusTokens[u]); delete meusTokens[u]; }
      ls.set("meusTokens", meusTokens);
    });
    body.append(b);
  }
  if (!cheio) {
    const a = el("div", "actions");
    const b = el("button", "btn", i.opcoes.length > 1 ? "Ver as opções" : "Eu dou esse"); b.type = "button";
    b.onclick = () => { erro(); aviso(); escolher(i); };
    a.append(b);
    body.append(a);
  }
  art.append(thumb, body);
  return art;
}

// janela com as opções; depois de escolher, pede nome e email
function escolher(i) {
  const d = el("dialog", "pixdlg opdlg");
  const box = el("div", "pix-box op-box");
  const fechar = () => d.close();
  const x = el("button", "pix-x", "×"); x.type = "button"; x.setAttribute("aria-label", "Fechar"); x.onclick = fechar;

  const lista = () => {
    const ul = el("div", "op-lista");
    i.opcoes.forEach(o => {
      const resta = livres(i, o).length;
      const li = el("div", "op" + (resta ? "" : " esgotada"));
      const pic = el("div", "op-pic");
      if (o.foto) { const im = el("img"); im.src = o.foto; im.alt = o.nome; pic.append(im); }
      const info = el("div", "op-info");
      info.append(el("b", null, o.nome), el("span", "op-preco", fmt(o.preco) + (o.loja ? ` · ${o.loja}` : "")));
      if (o.variante) info.append(el("span", "op-var", `Na loja, escolha: ${o.variante}`));
      if (o.max > 1) info.append(el("span", "op-var", resta ? `${resta} de ${o.max} kits disponíveis` : "kits esgotados"));
      const acoes = el("div", "op-acoes");
      if (o.url) { const l = el("a", "link", "ver na loja"); l.href = o.url; l.target = "_blank"; l.rel = "noopener"; acoes.append(l); }
      if (resta) { const b = el("button", "btn", "Quero esse"); b.type = "button"; b.onclick = () => form(o); acoes.append(b); }
      else acoes.append(el("span", "stamp mini-stamp", "já reservado!"));
      info.append(acoes);
      li.append(pic, info); ul.append(li);
    });
    box.replaceChildren(x, el("h2", null, i.nome), el("p", "pix-desc", "Escolhe uma das opções. Cada uma pode ser dada por uma pessoa diferente."), ul);
  };

  const form = o => {
    const resta = livres(i, o);
    const visitante = ls.get("visitante", {});
    const f = el("form", "form op-form");
    const nome = el("input"); nome.placeholder = "Seu nome"; nome.required = true; nome.maxLength = 80; nome.autocomplete = "name"; nome.value = visitante.nome || "";
    const email = el("input"); email.type = "email"; email.placeholder = "Seu email"; email.required = true; email.maxLength = 120; email.autocomplete = "email"; email.value = visitante.email || "";
    f.append(nome, email);
    let sel = null;
    if (resta.length > 1) {
      const w = el("label", "qtd"); sel = el("select");
      for (let n = 1; n <= resta.length; n++) { const op = el("option", null, `${n} ${n > 1 ? "kits" : "kit"} · ${fmt(n * o.preco)}`); op.value = n; sel.append(op); }
      w.append(el("span", null, "Quantos kits?"), sel); f.append(w);
    }
    if (!visitante.email) f.append(el("p", "nota", "Usamos o email pra te mandar o endereço de entrega e confirmar a compra depois."));
    const ok = el("button", "btn", "Reservar");
    const volta = el("button", "btn ghost", "Voltar"); volta.type = "button"; volta.onclick = lista;
    const btns = el("div", "actions"); btns.append(ok, volta); f.append(btns);
    const msg = el("p", "erro"); msg.hidden = true; f.append(msg);
    f.onsubmit = async e => {
      e.preventDefault();
      const r = { nome: nome.value.trim(), email: email.value.trim(), comprado: false };
      if (!r.nome || !email.checkValidity()) return;
      ls.set("visitante", { nome: r.nome, email: r.email });
      ok.disabled = true; msg.hidden = true;
      const aba = abaDaLoja(o.url);
      const quero = sel ? Number(sel.value) : 1;
      let feitos = 0;
      try {
        for (const u of livres(i, o)) {
          if (feitos >= quero) break;
          const n = u.split(".").pop();
          const nomeUnidade = `${i.nome}: ${o.nome}` + (o.max > 1 ? ` (kit ${n})` : "");
          const token = novoToken();
          if (await api.reservar({ id: u, nome: nomeUnidade }, { ...r, token })) { meusTokens[u] = token; feitos++; }
        }
      } catch (err) { msg.textContent = err.message; msg.hidden = false; }
      ls.set("meusTokens", meusTokens);
      if (feitos) aba.ir(); else aba.fechar();
      if (!feitos) { msg.textContent = msg.textContent || "Alguém acabou de reservar essa opção. Escolhe outra."; msg.hidden = false; ok.disabled = false; await atualizar(); lista(); return; }
      d.close();
      if (C.emailUrl) fetch(C.emailUrl, { mode: "no-cors" }).catch(() => {});
      obrigado(r.email, o);
      atualizar();
    };
    box.replaceChildren(x, el("h2", null, o.nome), el("p", "pix-desc", `${i.nome} · ${fmt(o.preco)}${o.max > 1 ? " cada kit" : ""}`), f);
    setTimeout(() => (visitante.nome ? ok : nome).focus());
  };

  lista();
  d.append(box); document.body.append(d);
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", e => { if (e.target === d) d.close(); });
  d.showModal();
}

// Abre a aba da loja já no clique (o navegador bloqueia abas abertas depois de esperar o servidor).
// A aba nasce com "Reservando…" e vai pra loja quando a reserva dá certo; se der errado, ela fecha.
function abaDaLoja(url) {
  if (!url) return { ir() {}, fechar() {} };
  let w = null;
  try { w = window.open("", "_blank"); } catch {}
  if (w) { try { w.opener = null; w.document.title = "Reservando…"; w.document.body.innerHTML = '<p style="font:16px system-ui;padding:24px">Reservando seu presente…</p>'; } catch {} }
  return {
    ir() { if (w && !w.closed) w.location.href = url; },
    fechar() { if (w && !w.closed) w.close(); },
  };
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
// Pix livre: pede o nome antes do QR pra registrar no painel como "Pix livre" (separado dos itens)
function pixLivre(valorFixo) {
  const d = el("dialog", "pixdlg");
  const box = el("div", "pix-box op-box");
  const x = el("button", "pix-x", "×"); x.type = "button"; x.setAttribute("aria-label", "Fechar"); x.onclick = () => d.close();
  const visitante = ls.get("visitante", {});
  const f = el("form", "form op-form");
  const nome = el("input"); nome.placeholder = "Seu nome"; nome.required = true; nome.maxLength = 80; nome.autocomplete = "name"; nome.value = visitante.nome || "";
  const email = el("input"); email.type = "email"; email.placeholder = "Seu email (opcional)"; email.maxLength = 120; email.autocomplete = "email"; email.value = visitante.email || "";
  f.append(nome, email);
  let valor = null;
  if (!valorFixo) {
    valor = el("input"); valor.type = "number"; valor.min = "1"; valor.step = "0.01"; valor.inputMode = "decimal"; valor.required = true; valor.placeholder = "Valor em R$";
    f.append(valor);
  }
  f.append(el("p", "nota", "É só pra gente saber quem mandou e agradecer."));
  const ok = el("button", "btn", "Ver o Pix");
  const btns = el("div", "actions"); btns.append(ok); f.append(btns);
  f.onsubmit = async e => {
    e.preventDefault();
    const v = valorFixo || Number(valor.value);
    if (!nome.value.trim() || !email.checkValidity() || !(v >= 1)) return;
    ls.set("visitante", { nome: nome.value.trim(), email: email.value.trim() || visitante.email || "" });
    ok.disabled = true;
    try { await api.pixLivre({ nome: nome.value.trim(), email: email.value.trim(), valor: v }); } catch {} // se falhar, o Pix abre mesmo assim
    d.close();
    Pix.abrir(v, "Muito obrigado pela ajuda!");
  };
  box.append(x, el("h2", null, valorFixo ? `Pix de ${fmt(valorFixo)}` : "Pix de outro valor"), el("p", "pix-desc", "Antes do QR, conta pra gente quem tá mandando."), f);
  d.append(box); document.body.append(d);
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", ev => { if (ev.target === d) d.close(); });
  d.showModal();
  setTimeout(() => (nome.value ? (valor || ok) : nome).focus());
}

$("pixvalores").replaceChildren(
  ...(C.pixValores || [50, 100, 200, 500, 1000]).map(v => {
    const b = el("button", "btn", fmt(v)); b.type = "button";
    b.onclick = () => pixLivre(v);
    return b;
  }),
  (() => { const b = el("button", "btn ghost-light", "Outro valor"); b.type = "button"; b.onclick = () => pixLivre(null); return b; })()
);
atualizar();
setInterval(() => { if (!aberto) atualizar(); }, 20000); // pega reservas feitas por outras pessoas
