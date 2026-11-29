/**
 * Casa Nova: painel de acompanhamento (só leitura).
 * Projeto separado do script dos emails. Implantar como App da Web com acesso "Somente eu".
 *
 * Propriedades do script (Configurações do projeto > Propriedades do script):
 *   SUPABASE_URL     mesmo valor do projeto dos emails
 *   SUPABASE_SECRET  mesmo valor do projeto dos emails (nunca coloque no site)
 *   SITE_URL         https://littlepequeno.github.io/casa-nova
 */

function doGet() {
  return HtmlService.createHtmlOutput(montarPainel_())
    .setTitle("Painel · Casa Nova")
    .setFaviconUrl(`${cfgPainel_().site}/img/favicon-32.png`)
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

// ---------- dados ----------

function cfgPainel_() {
  const p = PropertiesService.getScriptProperties();
  const c = { url: p.getProperty("SUPABASE_URL"), key: p.getProperty("SUPABASE_SECRET"), site: (p.getProperty("SITE_URL") || "").replace(/\/$/, "") };
  Object.keys(c).forEach(k => { if (!c[k]) throw new Error(`Falta a propriedade do script: ${k}`); });
  return c;
}

function ler_(tabela, campos) {
  const c = cfgPainel_();
  const headers = { apikey: c.key };
  if (c.key.startsWith("eyJ")) headers.Authorization = `Bearer ${c.key}`;
  const res = UrlFetchApp.fetch(`${c.url}/rest/v1/${tabela}?select=${campos}&order=criado_em.desc`, { headers, muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error(`Supabase ${res.getResponseCode()}: ${res.getContentText()}`);
  return JSON.parse(res.getContentText());
}

function itensDoSite_() {
  const res = UrlFetchApp.fetch(`${cfgPainel_().site}/config.js?v=${Date.now()}`, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error("Não consegui ler o config.js do site.");
  const window = {};
  new Function("window", res.getContentText())(window); // o config.js do próprio site só define window.CONFIG
  return window.CONFIG.itens.filter(i => !i.oculto).map(i => Object.assign({}, i, { cotas: i.pix ? 1 : (i.cotas || 0) }));
}

// ---------- página ----------

function montarPainel_() {
  const itens = itensDoSite_();
  const reservas = ler_("reservas", "item_id,item_nome,nome,email,status,criado_em,endereco_enviado_em,email_enviado_em,aviso_enviado_em");
  const todasCotas = ler_("cotas", "item_id,qtd,valor,nome,email,status,criado_em,email_enviado_em,aviso_enviado_em");
  const cotas = todasCotas.filter(c => c.item_id !== "pix-livre");      // cotas e Pix de itens
  const pixLivres = todasCotas.filter(c => c.item_id === "pix-livre");  // botões de valor do fim do site

  const brl = v => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: Math.round(v * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 });
  const quando = s => Utilities.formatDate(new Date(s), "America/Sao_Paulo", "dd/MM HH:mm");
  // item com opções: o id da reserva vem como "item.opcao.n"
  const item = id => {
    const [base, opId] = String(id).split(".");
    const pai = itens.find(i => i.id === base);
    const op = pai && pai.opcoes && pai.opcoes.find(o => o.id === opId);
    if (op) return { id, nome: `${pai.nome}: ${op.nome}`, preco: op.preco, cotas: 1, comodo: pai.comodo };
    return pai || { id, nome: id, preco: 0, cotas: 1 };
  };
  const valorCota = i => Math.ceil(i.preco / Math.max(i.cotas, 1));
  const sim = t => `<span class="tag ok">${t}</span>`, espera = t => `<span class="tag meio">${t}</span>`, nada = t => `<span class="tag livre">${t}</span>`, alerta = t => `<span class="tag alerta">${t}</span>`;

  // uma linha por reserva: item inteiro, cota ou Pix
  const linhas = reservas.map(r => ({ r, i: Object.assign({}, item(r.item_id), r.item_nome ? { nome: r.item_nome } : {}), tipo: "item inteiro", valor: item(r.item_id).preco, endereco: true }))
    .concat(cotas.map(r => { const i = item(r.item_id); return { r, i, tipo: i.pix ? "Pix" : `${r.qtd} ${r.qtd > 1 ? "cotas" : "cota"}`, valor: r.qtd * valorCota(i), endereco: false }; }))
    .sort((a, b) => b.r.criado_em.localeCompare(a.r.criado_em));

  const situacao = ({ r }) => {
    if (r.status === "confirmado") return sim("confirmou");
    if (r.aviso_enviado_em) return alerta("libera amanhã");
    if (r.email_enviado_em) return espera("esperando resposta");
    return espera("pendente");
  };

  const tabela = linhas.map(l => { const r = l.r; return `<tr>` +
    `<td><b>${esc_(r.nome)}</b><br><span class="muted">${esc_(r.email || "")}</span></td>` +
    `<td>${esc_(l.i.nome)}<br><span class="muted">${l.tipo} · ${brl(l.valor)}</span></td>` +
    `<td>${quando(r.criado_em)}</td>` +
    `<td>${l.endereco ? (r.endereco_enviado_em ? sim("enviado") : espera("na fila")) : nada("não precisa")}</td>` +
    `<td>${r.status === "confirmado" && !r.email_enviado_em ? nada("não precisou") : r.email_enviado_em ? sim("enviado") : espera("na fila")}</td>` +
    `<td>${situacao(l)}</td>` +
  `</tr>`; }).join("");

  // números do topo
  const confirmados = linhas.filter(l => l.r.status === "confirmado");
  const pendentes = linhas.filter(l => l.r.status !== "confirmado");
  const soma = ls => ls.reduce((s, l) => s + l.valor, 0);
  const pix = ls => ls.filter(l => !l.endereco);
  const pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const atencao = linhas.filter(l => l.r.status !== "confirmado" && l.r.aviso_enviado_em);

  // situação de cada presente
  const resumo = itens.map(i => {
    if (i.opcoes) {
      const total = i.opcoes.reduce((s, o) => s + (o.max || 1), 0);
      const feitos = reservas.filter(x => String(x.item_id).split(".")[0] === i.id).length;
      const precos = i.opcoes.map(o => o.preco);
      return `<tr><td>${esc_(i.nome)}<br><span class="muted">${esc_(i.comodo)} · ${i.opcoes.length > 1 ? `${i.opcoes.length} opções, ` : ""}${brl(Math.min(...precos))}${precos.length > 1 ? ` a ${brl(Math.max(...precos))}` : ""}</span></td>` +
        `<td class="barra"><div class="mini"><i style="width:${feitos / total * 100}%"></i></div><span class="muted">${feitos} de ${total} reservados</span></td></tr>`;
    }
    const r = reservas.find(x => x.item_id === i.id);
    const usadas = cotas.filter(x => x.item_id === i.id).reduce((s, x) => s + x.qtd, 0);
    const total = i.cotas > 1 ? i.cotas : 1;
    const feito = r ? total : Math.min(usadas, total);
    const txt = r ? "item inteiro" : i.cotas > 1 ? `${usadas} de ${i.cotas} cotas` : i.pix ? (usadas ? "via Pix" : "livre") : "livre";
    return `<tr><td>${esc_(i.nome)}<br><span class="muted">${esc_(i.comodo)} · ${brl(i.preco)}</span></td>` +
      `<td class="barra"><div class="mini"><i style="width:${feito / total * 100}%"></i></div><span class="muted">${txt}</span></td></tr>`;
  }).join("");

  const agora = Utilities.formatDate(new Date(), "America/Sao_Paulo", "dd/MM/yyyy 'às' HH:mm");
  return `<style>${CSS_PAINEL}</style><main>` +
    `<header><h1>Painel da lista</h1><p class="muted">Atualizado em ${agora}. Recarregue a página pra ver as novidades.</p></header>` +
    `<div class="cards">` +
      card_("Reservas", `${linhas.length}`, `${pl(confirmados.length, "confirmada", "confirmadas")} · ${pl(pendentes.length, "pendente", "pendentes")}`) +
      card_("Pix confirmado", brl(soma(pix(confirmados))), pl(pix(confirmados).length, "pagamento", "pagamentos")) +
      card_("Pix a receber", brl(soma(pix(pendentes))), pl(pix(pendentes).length, "pendente", "pendentes")) +
      card_("Itens de loja", pl(linhas.filter(l => l.endereco && l.r.status === "confirmado").length, "comprado", "comprados"), `de ${linhas.filter(l => l.endereco).length} reservados`) +
      card_("Pix livre (geral)", brl(pixLivres.reduce((s, p) => s + Number(p.valor || 0), 0)), pl(pixLivres.length, "pessoa", "pessoas")) +
    `</div>` +
    (atencao.length ? `<div class="aviso"><b>Precisa de atenção:</b> ${atencao.map(l => `${esc_(l.r.nome)} (${esc_(l.i.nome)})`).join(", ")}. Sem resposta, a reserva é liberada amanhã. Vale mandar um zap.</div>` : "") +
    `<h2>Quem reservou o quê</h2>` +
    (linhas.length ? `<div class="rolagem"><table class="grande"><thead><tr><th>Pessoa</th><th>Presente</th><th>Reservou em</th><th>Email do endereço</th><th>Email de confirmação</th><th>Situação</th></tr></thead><tbody>${tabela}</tbody></table></div>`
      : `<p class="muted">Ninguém reservou nada ainda.</p>`) +
    `<h2>Pix livre (geral)</h2>` +
    (pixLivres.length
      ? `<p class="muted">Pix dos botões de valor no fim do site. Não é de nenhum item. Confere no extrato do Nubank se caiu.</p>` +
        `<div class="rolagem"><table class="grande"><thead><tr><th>Pessoa</th><th>Valor</th><th>Quando</th></tr></thead><tbody>` +
        pixLivres.map(p => `<tr><td><b>${esc_(p.nome)}</b><br><span class="muted">${esc_(p.email || "sem email")}</span></td><td>${brl(Number(p.valor || 0))}</td><td>${quando(p.criado_em)}</td></tr>`).join("") +
        `</tbody></table></div>`
      : `<p class="muted">Ninguém mandou Pix livre ainda.</p>`) +
    `<h2>Situação de cada presente</h2><div class="rolagem"><table class="grande">${resumo}</table></div>` +
    `</main>`;
}

function card_(rotulo, valor, detalhe) {
  return `<div class="card"><div class="muted">${rotulo}</div><div class="num">${valor}</div>${detalhe ? `<div class="muted">${detalhe}</div>` : ""}</div>`;
}

function esc_(s) {
  return String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

const CSS_PAINEL = `
:root{--bg:#f6efe4;--surface:#fffaf2;--ink:#2b2420;--muted:#6f6158;--accent:#3f5e3a;--warm:#d9a441;--line:#e4d6c3}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 Arial,Helvetica,sans-serif}
main{max-width:860px;margin:0 auto;padding:28px max(16px,env(safe-area-inset-left)) 60px}
h1{font:400 2rem/1.1 Georgia,serif;margin:0 0 4px}
h2{font:400 1.4rem Georgia,serif;margin:32px 0 12px}
h3{margin:0;font-size:1rem}
.muted{color:var(--muted);font-size:.88rem}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-top:20px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.num{font:400 1.5rem Georgia,serif;margin-top:4px}
.ativ{list-style:none;padding:0;margin:0;background:var(--surface);border:1px solid var(--line);border-radius:14px}
.ativ li{padding:10px 16px;border-top:1px solid var(--line)}
.ativ li:first-child{border-top:0}
.item{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin-bottom:10px}
.topo{display:flex;justify-content:space-between;gap:12px;align-items:start}
.tag{display:inline-block;font-size:.78rem;font-weight:700;padding:2px 9px;border-radius:99px;white-space:nowrap}
.tag.ok{background:#e3ecdf;color:var(--accent)}
.tag.meio{background:#f6e7c4;color:#7a5a12}
.tag.livre{background:var(--bg);color:var(--muted)}
.tag.alerta{background:#f4d9d3;color:#a3352a}
.aviso{margin-top:16px;background:#f4d9d3;color:#5c1f17;border-radius:12px;padding:12px 16px}
.rolagem{overflow-x:auto;background:var(--surface);border:1px solid var(--line);border-radius:14px}
.grande{margin:0;min-width:640px}
.grande th{text-align:left;font-size:.8rem;color:var(--muted);font-weight:700;padding:10px 12px;border-bottom:1px solid var(--line)}
.grande td{padding:10px 12px;text-align:left}
.grande td:last-child{text-align:left}
.grande tr:first-child td{border-top:0}
.barra{width:40%}
.grande td.barra{padding-right:16px}
.mini{height:8px;background:var(--line);border-radius:99px;overflow:hidden;margin:10px 0 2px}
.mini i{display:block;height:100%;background:var(--accent)}
table{width:100%;border-collapse:collapse;margin-top:10px}
td{border-top:1px solid var(--line);padding:8px 8px 8px 0;vertical-align:top}
td:last-child{text-align:right;padding-right:0}
`;
