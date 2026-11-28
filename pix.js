// Gera o "Pix copia e cola" (padrão BR Code do Banco Central) e o QR Code, com ou sem valor.
// O dinheiro cai direto na conta da chave em config.js. Nenhum serviço intermediário.
window.Pix = (() => {
  const C = window.CONFIG;
  const tlv = (id, v) => id + String(v.length).padStart(2, "0") + v;
  const limpa = (s, n) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 ]/g, "").toUpperCase().trim().slice(0, n).trim();

  function crc16(s) {
    let crc = 0xffff;
    for (let i = 0; i < s.length; i++) {
      crc ^= s.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) crc = ((crc & 0x8000) ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  function payload(valor) {
    let s = tlv("00", "01")
      + tlv("26", tlv("00", "br.gov.bcb.pix") + tlv("01", C.pix))
      + tlv("52", "0000") + tlv("53", "986");
    if (valor) s += tlv("54", Number(valor).toFixed(2));
    s += tlv("58", "BR") + tlv("59", limpa(C.pixNome, 25) || "RECEBEDOR") + tlv("60", limpa(C.pixCidade, 15) || "RIO DE JANEIRO")
      + tlv("62", tlv("05", "***")) + "6304";
    return s + crc16(s);
  }

  function qrImg(texto) {
    if (typeof window.qrcode !== "function") return null;
    const qr = window.qrcode(0, "M"); qr.addData(texto); qr.make();
    const img = document.createElement("img");
    img.src = qr.createDataURL(6, 3); img.alt = "QR Code do Pix"; img.className = "pix-qr";
    return img;
  }

  const brl = v => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  /** Abre a janela do Pix. valor = null deixa o valor em aberto. */
  function abrir(valor, descricao) {
    let dlg = document.getElementById("pixdlg");
    if (!dlg) { dlg = el("dialog", "pixdlg"); dlg.id = "pixdlg"; document.body.append(dlg); dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); }); }
    const codigo = payload(valor);
    const fechar = el("button", "pix-x", "×"); fechar.type = "button"; fechar.setAttribute("aria-label", "Fechar"); fechar.onclick = () => dlg.close();
    const titulo = el("h2", null, valor ? `Pix de ${brl(valor)}` : "Pix, valor livre");
    const box = el("div", "pix-box");
    box.append(fechar, titulo);
    if (descricao) box.append(el("p", "pix-desc", descricao));
    const img = qrImg(codigo);
    if (img) box.append(img);
    box.append(el("p", "pix-label", "Ou copia o código e cola no app do banco, em Pix copia e cola:"));
    const area = el("textarea", "pix-code"); area.readOnly = true; area.rows = 3; area.value = codigo; area.id = "pix-code";
    const copiar = el("button", "btn", "Copiar código"); copiar.type = "button";
    copiar.onclick = async () => {
      try { await navigator.clipboard.writeText(codigo); copiar.textContent = "Copiado!"; }
      catch { area.select(); copiar.textContent = "Selecionado, copie"; }
      setTimeout(() => (copiar.textContent = "Copiar código"), 2000);
    };
    box.append(area, copiar, el("p", "pix-desc", `O pagamento cai direto pra ${C.casal}. Confere o nome no app antes de confirmar.`));
    dlg.replaceChildren(box);
    if (!dlg.open) dlg.showModal();
  }

  return { payload, abrir };
})();
