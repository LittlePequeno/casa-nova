/**
 * TESTE: simula a passagem dos dias, só nas reservas feitas com EMAIL_TESTE.
 * Rode na ordem: teste1_Confirmacao, teste2_Aviso, teste3_Liberacao.
 * Depois dos testes, apague este arquivo.
 */

const EMAIL_TESTE = "raphapequeno@gmail.com";

function teste1_Confirmacao() {
  // finge que a reserva foi feita há 6 dias e manda o email de confirmação
  mudarData_("criado_em", 6, "email_enviado_em=is.null");
  enviarConfirmacoes_();
}

function teste2_Aviso() {
  // finge que a confirmação saiu há 4 dias sem resposta e avisa vocês
  mudarData_("email_enviado_em", 4, "email_enviado_em=not.is.null&aviso_enviado_em=is.null");
  avisarCasal_();
}

function teste3_Liberacao() {
  // finge que o aviso saiu há 2 dias e libera o item
  mudarData_("aviso_enviado_em", 2, "aviso_enviado_em=not.is.null");
  liberarExpiradas_();
}

function mudarData_(campo, dias, filtro) {
  const data = new Date(Date.now() - dias * 86400000).toISOString();
  const email = encodeURIComponent(EMAIL_TESTE.toLowerCase());
  let n = 0;
  ["reservas", "cotas"].forEach(t => {
    n += sb_("patch", `${t}?email=eq.${email}&status=eq.pendente&${filtro}`, { [campo]: data }).length;
  });
  Logger.log(`${n} reserva(s) de teste ajustada(s).`);
}
