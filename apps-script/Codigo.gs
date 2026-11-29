/**
 * Casa Nova: rotina diária de confirmação das reservas.
 * Roda no Google Apps Script da sua conta e envia emails pelo seu Gmail.
 *
 * Configuração (Projeto > Configurações > Propriedades do script):
 *   SUPABASE_URL     https://huudphjocixwzccaqnak.supabase.co
 *   SUPABASE_SECRET  sua Secret key do Supabase (sb_secret_...). Nunca coloque no site.
 *   SITE_URL         https://littlepequeno.github.io/casa-nova
 *   EMAIL_CASAL      emails que recebem os avisos, separados por vírgula
 *   ENDERECO         endereço de entrega completo (só existe aqui, não vai pro site)
 *   PIX              chave Pix (vai no email de confirmação das cotas)
 *
 * Depois rode a função instalar() uma vez.
 */

const MIN_ATE_EMAIL_ITEM = 60; // item inteiro pendente há X minutos: manda o email de confirmação
const MIN_ATE_EMAIL_PIX = 20; // cota ou Pix pendente há X minutos: manda o email de confirmação
const DIAS_ATE_AVISO = 3;   // email sem resposta há X dias: avisa vocês
const DIAS_ATE_LIBERAR = 1; // aviso feito há X dias e ainda sem resposta: libera o item
const ASSINATURA = "Raphael & Deborah";
const MAX_EMAILS_POR_DIA = 30; // trava de segurança

// ---------- entrada ----------

/** A cada 5 minutos: manda o endereço pra quem acabou de reservar (reserva, caso o aviso do site falhe). */
function rodarRapido() {
  comTrava_(() => {
    enviarEnderecos_();
    enviarConfirmacoes_([FONTES[0]], `criado_em=lt.${minutosAtras_(MIN_ATE_EMAIL_ITEM)}`); // itens inteiros
    enviarConfirmacoes_([FONTES[1]], `criado_em=lt.${minutosAtras_(MIN_ATE_EMAIL_PIX)}`); // cotas e Pix
  });
}

/**
 * O site chama este endereço logo depois de uma reserva (Implantar > App da Web).
 * Não recebe nenhum dado: só manda os endereços pendentes que já estão no banco.
 */
function doGet() {
  comTrava_(enviarEnderecos_);
  return ContentService.createTextOutput("ok");
}

function comTrava_(fn) {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(25000)) return; // outra execução já está mandando
  try { fn(); } finally { trava.releaseLock(); }
}

/** Uma vez por dia: confirmações, avisos e liberações. */
function rodar() {
  avisarCasal_();
  liberarExpiradas_();
}

function instalar() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("rodar").timeBased().everyDays(1).atHour(10).inTimezone("America/Sao_Paulo").create();
  ScriptApp.newTrigger("rodarRapido").timeBased().everyMinutes(5).create();
  Logger.log("Agendado: endereços a cada 5 min, confirmações todo dia às 10h.");
}

/** Manda pra vocês um exemplo do email que os convidados recebem. */
function testarEmail() {
  const p = cfg_();
  const exemplo = [{ nome: "Fulano", item_nome: "Air fryer", link_token: "exemplo", _f: FONTES[0] }];
  enviarPara_(p.casal.split(",")[0].trim(), exemplo);
  Logger.log("Email de teste enviado.");
}

// ---------- etapas ----------

function enviarEnderecos_() {
  const validos = idsDoSite_();
  const linhas = sb_("get", "reservas?select=item_id,item_nome,nome,email&endereco_enviado_em=is.null&email=not.is.null")
    .filter(r => validos.has(String(r.item_id).split(".")[0])) // "item.opcao.n" conta como o item
    .slice(0, MAX_EMAILS_POR_DIA);
  const porEmail = {};
  linhas.forEach(r => (porEmail[r.email] = porEmail[r.email] || []).push(r));
  Object.keys(porEmail).forEach(email => {
    const itens = porEmail[email];
    enviarEndereco_(email, itens);
    marcar_(FONTES[0], itens, { endereco_enviado_em: new Date().toISOString() });
  });
  if (linhas.length) Logger.log(`Endereços enviados: ${linhas.length} itens.`);
}

// Reservas de item e cotas passam pelo mesmo fluxo de confirmação.
const FONTES = [
  { tabela: "reservas", chave: "item_id", tipo: "item", campos: "item_id,item_nome,nome,email,link_token" },
  { tabela: "cotas",    chave: "id",      tipo: "cota", campos: "id,item_id,item_nome,qtd,nome,email,link_token" },
];

function buscar_(filtro, fontes = FONTES) {
  return fontes.flatMap(f => sb_("get", `${f.tabela}?select=${f.campos}&${filtro}`).map(r => Object.assign(r, { _f: f })));
}

function marcarTodos_(linhas, campos) {
  FONTES.forEach(f => { const l = linhas.filter(r => r._f === f); if (l.length) marcar_(f, l, campos); });
}

function rotulo_(r) {
  const nome = r.item_nome || r.item_id;
  return r._f.tipo === "cota" ? `${nome} (${r.qtd} ${r.qtd > 1 ? "cotas" : "cota"})` : nome;
}

function enviarConfirmacoes_(fontes, filtroTempo) {
  // Só itens que existem na lista do site: ninguém usa a função de reserva pra disparar email do seu Gmail pra terceiros.
  const validos = idsDoSite_();
  const linhas = buscar_(`status=eq.pendente&email_enviado_em=is.null&email=not.is.null&${filtroTempo}`, fontes)
    .filter(r => validos.has(String(r.item_id).split(".")[0])) // "item.opcao.n" conta como o item
    .slice(0, MAX_EMAILS_POR_DIA);
  const porEmail = {};
  linhas.forEach(r => (porEmail[r.email] = porEmail[r.email] || []).push(r));
  Object.keys(porEmail).forEach(email => {
    const itens = porEmail[email];
    enviarPara_(email, itens);
    marcarTodos_(itens, { email_enviado_em: new Date().toISOString() });
  });
  if (linhas.length) Logger.log(`Confirmações enviadas: ${linhas.length} itens.`);
}

function avisarCasal_() {
  const linhas = buscar_(`status=eq.pendente&aviso_enviado_em=is.null&email_enviado_em=lt.${diasAtras_(DIAS_ATE_AVISO)}`);
  if (!linhas.length) return;
  const lista = linhas.map(r => `- ${rotulo_(r)}: ${r.nome} (${r.email})`).join("\n");
  GmailApp.sendEmail(cfg_().casal, `Casa Nova: ${linhas.length} reserva(s) sem resposta`,
    `Essas reservas não responderam o email de confirmação:\n\n${lista}\n\n` +
    `Se ninguém responder até amanhã, voltam pra lista. Vale mandar um zap antes.`);
  marcarTodos_(linhas, { aviso_enviado_em: new Date().toISOString() });
}

function liberarExpiradas_() {
  const linhas = buscar_(`status=eq.pendente&aviso_enviado_em=lt.${diasAtras_(DIAS_ATE_LIBERAR)}`);
  if (!linhas.length) return;
  FONTES.forEach(f => {
    const l = linhas.filter(r => r._f === f);
    if (l.length) sb_("delete", `${f.tabela}?${f.chave}=${emLista_(l, f.chave)}&status=eq.pendente`);
  });
  const lista = linhas.map(r => `- ${rotulo_(r)} (era de ${r.nome})`).join("\n");
  GmailApp.sendEmail(cfg_().casal, `Casa Nova: ${linhas.length} reserva(s) liberada(s)`,
    `Essas reservas voltaram pra lista por falta de resposta:\n\n${lista}`);
}

// ---------- emails do convidado ----------

function enviarEndereco_(email, itens) {
  const p = cfg_();
  const primeiroNome = String(itens[0].nome).split(" ")[0];
  const nomes = itens.map(i => i.item_nome || i.item_id);
  const listaTxt = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;

  const texto =
    `Oi, ${primeiroNome}!\n\n` +
    `Valeu por reservar ${listaTxt}! Segue o endereço pra entrega:\n\n${p.endereco}\n\n` +
    `É só usar esse endereço no checkout da loja.\n\n${ASSINATURA}`;

  const html = layout_(p, `Oi, ${esc_(primeiroNome)}!`,
    par_(`Valeu por reservar <b>${esc_(listaTxt)}</b>! Segue o endereço pra entrega:`) +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px"><tr>` +
    `<td style="background:#f6efe4;border-left:4px solid #3f5e3a;border-radius:10px;padding:16px 18px;font:600 16px/1.6 Arial,Helvetica,sans-serif;color:#2b2420">` +
    `<div style="font:800 11px/1 Arial,Helvetica,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#6f6158;margin-bottom:8px">Endereço de entrega</div>` +
    `${esc_(p.endereco).replace(/\n/g, "<br>")}</td></tr></table>` +
    par_("É só usar esse endereço no checkout da loja."), "casal-endereco.jpg");

  GmailApp.sendEmail(email, "Chá de casa nova Raphael & Deborah: endereço de entrega", texto, { htmlBody: html, name: ASSINATURA });
}

function enviarPara_(email, itens) {
  const p = cfg_();
  const primeiroNome = String(itens[0].nome).split(" ")[0];
  const nomes = itens.map(rotulo_);
  const listaTxt = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
  const link = i => `${p.site}/confirmar.html?t=${encodeURIComponent(i.link_token)}`;
  const temCota = itens.some(i => i._f.tipo === "cota"), temItem = itens.some(i => i._f.tipo === "item");
  const pergunta = temCota && !temItem ? "você já conseguiu fazer o Pix?"
    : temCota ? "você realmente efetuou a compra (e o Pix, no caso das cotas)?"
    : "você realmente efetuou a compra?";
  const verbo = temCota && !temItem ? "ajudou com" : "reservou";

  const texto =
    `Oi, ${primeiroNome}!\n\n` +
    `Eu e Deborah adoramos que você ${verbo} ${listaTxt}! Vai nos ajudar à beça!\n\n` +
    `Só pra gente se organizar: ${pergunta} Dessa forma mantemos tudo atualizado e marcado certinho lá no site!\n\n` +
    itens.map(i => `${rotulo_(i)}: ${link(i)}` + (i._f.tipo === "cota" ? `\nVer o Pix de novo: ${link(i)}&pix=1` : "")).join("\n") +
    `\n\n${temCota ? `Chave Pix: ${p.pix}\n\n` : ""}Se não der notícia em alguns dias, a reserva volta pra lista.\n\n${ASSINATURA}`;

  // um bloco por item: nome do presente e os botões lado a lado
  const botoes = itens.map(i =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;background:#f6efe4;border-radius:12px"><tr><td style="padding:14px 16px">` +
    `<div style="font:800 15px/1.4 Arial,Helvetica,sans-serif;color:#2b2420;margin-bottom:10px">${esc_(rotulo_(i))}</div>` +
    `<table role="presentation" cellpadding="0" cellspacing="0"><tr>` +
    `<td style="padding:0 8px 0 0">${botao_(link(i), "Responder", true)}</td>` +
    (i._f.tipo === "cota" ? `<td>${botao_(link(i) + "&pix=1", "Ver o Pix de novo", false)}</td>` : "") +
    `</tr></table></td></tr></table>`
  ).join("");

  const html = layout_(p, `Oi, ${esc_(primeiroNome)}!`,
    par_(`Eu e Deborah adoramos que você ${verbo} <b>${esc_(listaTxt)}</b>! Vai nos ajudar à beça!`) +
    par_(`Só pra gente se organizar: ${pergunta} Dessa forma mantemos tudo atualizado e marcado certinho lá no site!`) +
    botoes +
    (temCota ? `<p style="margin:16px 0 0;font:14px/1.5 Arial,Helvetica,sans-serif;color:#6f6158">Chave Pix: <b style="color:#2b2420">${esc_(p.pix)}</b></p>` : "") +
    `<p style="margin:12px 0 0;font:14px/1.5 Arial,Helvetica,sans-serif;color:#6f6158">Se não der notícia em alguns dias, a reserva volta pra lista.</p>`, "casal-confirmacao.jpg");

  GmailApp.sendEmail(email, "Chá de casa nova Raphael & Deborah: confirmação do presente", texto, { htmlBody: html, name: ASSINATURA });
}

// ---------- visual dos emails (tabelas e estilo inline: é o que os apps de email entendem) ----------

function layout_(p, titulo, corpo, arquivoFoto = "casal.jpg") {
  const foto = `${p.site}/img/${arquivoFoto}`;
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f6efe4">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6efe4"><tr><td align="center" style="padding:28px 12px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fffaf2;border:1px solid #e4d6c3;border-radius:18px">` +
    // topo: assinatura do chá
    `<tr><td style="padding:22px 28px 0;font:800 11px/1 Arial,Helvetica,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#3f5e3a">Chá de casa nova</td></tr>` +
    `<tr><td style="padding:6px 28px 0;font:400 22px/1.3 Georgia,'Times New Roman',serif;color:#2b2420">Raphael &amp; Deborah</td></tr>` +
    // foto estilo polaroid
    `<tr><td align="center" style="padding:22px 28px 6px">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e4d6c3;border-radius:4px"><tr><td style="padding:10px 10px 0">` +
    `<img src="${foto}" width="200" alt="Raphael e Deborah" style="display:block;width:200px;max-width:100%;height:auto;border:0">` +
    `</td></tr><tr><td align="center" style="padding:8px 10px 10px;font:italic 14px/1 Georgia,'Times New Roman',serif;color:#6f6158">os novos moradores</td></tr></table>` +
    `</td></tr>` +
    // conteúdo
    `<tr><td style="padding:16px 28px 0;font:400 26px/1.25 Georgia,'Times New Roman',serif;color:#2b2420">${titulo}</td></tr>` +
    `<tr><td style="padding:12px 28px 4px">${corpo}</td></tr>` +
    // assinatura
    `<tr><td style="padding:18px 28px 24px;font:italic 17px/1.4 Georgia,'Times New Roman',serif;color:#3f5e3a">Com carinho,<br>Raphael &amp; Deborah</td></tr>` +
    `</table>` +
    // rodapé
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td align="center" style="padding:16px 12px 0;font:12px/1.5 Arial,Helvetica,sans-serif;color:#8a7b70">` +
    `Você recebeu este email porque reservou um presente na nossa <a href="${p.site}" style="color:#3f5e3a">lista de casa nova</a>.` +
    `</td></tr></table>` +
    `</td></tr></table></body></html>`;
}

function par_(html) {
  return `<p style="margin:0 0 14px;font:16px/1.6 Arial,Helvetica,sans-serif;color:#2b2420">${html}</p>`;
}

function botao_(href, texto, cheio) {
  const cor = cheio ? "background:#3f5e3a;color:#fffaf2;border:2px solid #3f5e3a" : "background:#fffaf2;color:#3f5e3a;border:2px solid #3f5e3a";
  return `<a href="${href}" style="display:inline-block;${cor};font:700 14px/1 Arial,Helvetica,sans-serif;text-decoration:none;padding:11px 18px;border-radius:99px;white-space:nowrap">${texto}</a>`;
}

// ---------- utilitários ----------

function cfg_() {
  const props = PropertiesService.getScriptProperties();
  const c = {
    url: props.getProperty("SUPABASE_URL"),
    key: props.getProperty("SUPABASE_SECRET"),
    site: (props.getProperty("SITE_URL") || "").replace(/\/$/, ""),
    casal: props.getProperty("EMAIL_CASAL"),
    endereco: props.getProperty("ENDERECO"),
    pix: props.getProperty("PIX") || "",
  };
  Object.keys(c).forEach(k => { if (!c[k] && k !== "pix") throw new Error(`Falta a propriedade do script: ${k}`); });
  return c;
}

function sb_(method, path, body) {
  const c = cfg_();
  const headers = { apikey: c.key, Prefer: "return=representation" };
  if (c.key.startsWith("eyJ")) headers.Authorization = `Bearer ${c.key}`;
  const res = UrlFetchApp.fetch(`${c.url}/rest/v1/${path}`, {
    method, headers, contentType: "application/json",
    payload: body ? JSON.stringify(body) : undefined, muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code >= 300) throw new Error(`Supabase ${code}: ${res.getContentText()}`);
  const txt = res.getContentText();
  return txt ? JSON.parse(txt) : [];
}

function idsDoSite_() {
  const res = UrlFetchApp.fetch(`${cfg_().site}/config.js`, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error("Não consegui ler o config.js do site.");
  const ids = new Set();
  res.getContentText().replace(/\bid:\s*"([^"]+)"/g, (_, id) => ids.add(id));
  return ids;
}

function marcar_(fonte, linhas, campos) {
  sb_("patch", `${fonte.tabela}?${fonte.chave}=${emLista_(linhas, fonte.chave)}`, campos);
}

function emLista_(linhas, chave = "item_id") {
  return encodeURIComponent(`in.(${linhas.map(r => `"${r[chave]}"`).join(",")})`);
}

function minutosAtras_(n) {
  return encodeURIComponent(new Date(Date.now() - n * 60000).toISOString());
}

function diasAtras_(n) {
  return encodeURIComponent(new Date(Date.now() - n * 86400000).toISOString());
}

function esc_(s) {
  return String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}
