// Tudo que vocês precisam editar fica aqui.

window.CONFIG = {
  // Supabase > Project Settings > API Keys. A publishable key é pública por design.
  // Deixe vazio pra rodar em modo teste (reservas só no navegador).
  supabaseUrl: "https://huudphjocixwzccaqnak.supabase.co",
  supabaseAnonKey: "sb_publishable_E6CBzHHLm95v9OLTil62Ng_DHVrMjs6",

  casal: "Raphael & Deborah",
  titulo: "A casa tá pronta. Os móveis, nem tanto.",
  mensagem: "Chegou a hora! A casa é nossa, mas ainda tá meio vazia. Bora ajudar a encher? Escolhe um presente e manda pro nosso endereço, ou ajuda com uma cota dos itens maiores via Pix!",
  foto: "img/casal.jpg",
  legenda: "os novos moradores",
  pix: "1ce89018-af64-4c67-84a3-0d5a5eec5792",
  pixNome: "Raphael",          // nome que aparece no QR (o app do banco mostra o nome real da conta)
  pixCidade: "Rio de Janeiro",
  pixValores: [50, 100, 200, 500, 1000], // botões de valor no fim da página
  emailUrl: "https://script.google.com/macros/s/AKfycbxwVYS-Rr9RhXwDChzCholea-jp2FrodxeLOmDQK0ppDfTlTEoZdF93BcNorpFq85zqkw/exec", // URL do App da Web do Apps Script (Implantar > Nova implantação). Faz o email do endereço sair na hora.
  // O endereço não fica aqui: ele vai só por email, configurado no Apps Script (propriedade ENDERECO).

  // Frase da barra de progresso: a partir de qual % aparece
  piadas: [
    [0,  "Ainda dá pra ouvir eco na sala."],
    [30, "Já tem onde sentar. Progresso."],
    [60, "Quase dá pra receber visita sem pedir desculpa."],
    [90, "Casa montada. Agora só falta a gente arrumar."],
  ],

  // id: único e fixo (vai pro banco, não mude depois que alguém reservar)
  // url: link do produto na loja (null = só via Pix)
  // foto: link da imagem do produto (null = mostra a sigla)
  // variante: texto que aparece em destaque no card, pra pessoa escolher a cor/tamanho certo na loja
  // oculto: true -> item fica guardado aqui, mas não aparece no site (pra decidir depois)
  // pix: true -> sem link de compra: a pessoa reserva e paga o valor via Pix (QR abre com o valor certo)
  // cotas: 4 -> divide o preço em 4 partes pagas via Pix, com barra própria no card (sem esse campo = item normal)
  itens: [
    { id: "tv65c6k", comodo: "Sala", nome: "Smart TV TCL 65\" QD-Mini LED 144 Hz", preco: 4700, cotas: 20,
      loja: "Mercado Livre", url: "https://www.mercadolivre.com.br/smart-tv-tcl-65-polegadas-qd-mini-led-4k-c6k-wifi-bluetooth-google-tv-4-hdmi-144hz-hdr10-65c6k/p/MLB50368907",
      foto: "img/tv-65c6k.jpg", sigla: "TV",
      frase: "Dividida em 20 partes. Cada cota é um pedacinho da tela." },
    { id: "sofa", comodo: "Sala", nome: "Sofá retrátil e reclinável Vêneto 2,15 m veludo verde", preco: 2600, cotas: 20,
      loja: "Madeira Madeira", url: "https://www.madeiramadeira.com.br/sofa-retratil-reclinavel-para-sala-de-estar-living-215cm-veneto-f04-veludo-verde-lyam-decor-522225865.html",
      foto: "img/sofa-veneto.jpg", sigla: "SF",
      frase: "Pra visita parar de sentar no chão. E a gente também." },
    { id: "cadeiras", comodo: "Sala", nome: "Kit 6 cadeiras de jantar Floripa, madeira estofada", preco: 2200, cotas: 20,
      variante: "Desenho e cor: Courino Caramelo | Madeira Mel, kit 6",
      loja: "Mercado Livre", url: "https://www.mercadolivre.com.br/kit-6-cadeira-de-jantar-floripa-madeira-estofada-di-franco/up/MLBU4331553045",
      foto: "img/cadeiras-floripa.jpg", sigla: "CD",
      frase: "Seis lugares. Agora só falta convidar gente pra jantar." },
    { id: "mesajantar", comodo: "Sala", nome: "Mesa de jantar Elegance 6 lugares, madeira maciça", preco: 560,
      variante: "largura 180 cm, cor Cinamomo",
      loja: "Madeira Madeira", url: "https://www.madeiramadeira.com.br/mesa-de-jantar-madeira-macica-retangular-6-lugares-elegance-marrom-cinamomo-855822.html",
      foto: "img/mesa-jantar.jpg", sigla: "MJ",
      frase: "As cadeiras precisam de alguém pra rodear. Hoje a gente janta no sofá." },
    { id: "rack", comodo: "Sala", nome: "Rack ripado Logan 180 cm", preco: 660,
      variante: "largura 180 cm, cor Naturalle",
      loja: "Madeira Madeira", url: "https://www.madeiramadeira.com.br/rack-ripado-para-tv-ate-75-polegadas-100-mdf-180cm-2-portas-logan-823022.html",
      foto: "img/rack-logan.jpg", sigla: "RK",
      frase: "A TV não pode morar no chão. A gente já mora." },
    { id: "mesacentro", comodo: "Sala", nome: "Mesa de centro orgânica pés palito 90 x 52 cm", preco: 136,
      variante: "cor Mel",
      loja: "Madeira Madeira", url: "https://www.madeiramadeira.com.br/mesa-de-centro-organica-pes-palito-em-madeira-90x52cm-455972864.html",
      foto: "img/mesa-centro-organica.jpg", sigla: "MC",
      frase: "Lugar oficial do controle remoto, do café e dos pés de quem a gente não tá olhando." },
    { id: "luminaria", comodo: "Sala", nome: "Luminária de chão com mesinha", preco: 307,
      variante: "estrutura preta, cúpula bege",
      loja: "Mercado Livre", url: "https://www.mercadolivre.com.br/luminaria-de-chao-de-pretaled-led-moderna-com-mesa-para-sala/up/MLBU4179055462",
      foto: "img/luminaria-chao.jpg", sigla: "LM",
      frase: "Luz amarelinha pra fingir que a sala tá decorada." },
    { id: "tapete", comodo: "Sala", nome: "Tapete para sala 2,00 x 2,50 m", preco: 500, pix: true,
      foto: "img/tapete-sala.jpg", sigla: "TP",
      frase: "Pra sala parar de ecoar e o pé parar de gelar." },
    { id: "microondas", comodo: "Cozinha", nome: "Micro-ondas Mondial 1400W espelhado (MO-02-34-E)", preco: 499,
      variante: "cor Espelhado, voltagem 127V",
      loja: "Mercado Livre", url: "https://www.mercadolivre.com.br/micro-ondas-mondial-1400w-mo-02-34-e-espelhado-110v/p/MLB19104024",
      foto: "img/microondas-mondial.jpg", sigla: "MO",
      frase: "Espelhado e 1400W. Esquentar marmita nunca foi tão chique." },
    { id: "copos", comodo: "Cozinha", nome: "Jogo de copos (12 unidades)", preco: 70, pix: true,
      foto: "img/copos.jpg", sigla: "CP",
      frase: "Hoje a gente bebe água em pote de requeijão. Ajuda." },
    { id: "mesaposta", comodo: "Cozinha", nome: "Jogo americano (4 lugares) + panos de prato", preco: 180, pix: true,
      foto: "img/jogo-americano.jpg", sigla: "JA",
      frase: "Mesa arrumada e louça seca. O básico que ainda não temos." },
    { id: "toalhamesa", comodo: "Cozinha", nome: "Toalha de mesa 6 lugares, linho e algodão", preco: 260, pix: true,
      foto: "img/toalha-mesa.jpg", sigla: "TM",
      frase: "Pra mesa de jantar ter cara de jantar." },
    { id: "tabua", comodo: "Cozinha", nome: "Tábua de corte em teca com canaleta", preco: 162, pix: true,
      foto: "img/tabua-corte.jpg", sigla: "TB",
      frase: "Hoje a gente corta cebola no prato. Não recomendamos." },
    { id: "ventilador", comodo: "Quarto", nome: "Ventilador de teto Arno Ultimate VX13 branco", preco: 574,
      loja: "Amazon", url: "https://www.amazon.com.br/dp/B0CP4CXPPM",
      foto: "img/ventilador-arno-vx13.jpg", sigla: "VT",
      frase: "Os outros dois já chegaram. Esse aqui fecha o trio." },
    { id: "arcond", comodo: "Quarto", nome: "Ar-condicionado de janela Hisense 10.000 BTU/h", preco: 1440, cotas: 12,
      variante: "cor Branco, voltagem 110V",
      loja: "Mercado Livre", url: "https://www.mercadolivre.com.br/ar-condicionado-janela-hisense-10000-btuh-frio-eletronico-w/up/MLBU5204757075",
      foto: "img/ar-hisense.jpg", sigla: "AR",
      frase: "Verão no Rio sem ar não é verão, é teste de resistência." },
    { id: "cortinas", comodo: "Quarto", nome: "Cortinas dos 2 quartos: voil de linho + blackout", preco: 1600, cotas: 16,
      foto: "img/cortinas.jpg", sigla: "CT",
      frase: "Uma pra cada quarto, trilho de 3 m. Dormir até mais tarde vai ser possível." },
    { id: "jogocama", comodo: "Quarto", nome: "Jogo de cama casal 100% algodão (percal 200 fios)", preco: 400, pix: true,
      foto: "img/jogo-cama.jpg", sigla: "JC",
      frase: "Algodão de verdade, porque o lençol atual já pediu aposentadoria." },
    { id: "edredom", comodo: "Quarto", nome: "Edredom casal 100% algodão", preco: 420, pix: true,
      foto: "img/edredom.jpg", sigla: "ED",
      frase: "Pros três dias de frio do Rio. Mas que sejam três dias quentinhos." },
    { id: "banheiro", comodo: "Banheiro", nome: "Jogo de tapetes + acessórios de banheiro", preco: 160, pix: true,
      foto: "img/banheiro.jpg", sigla: "BN",
      frase: "O banheiro ainda está na fase só o essencial." },
    { id: "ferro", comodo: "Área de serviço", nome: "Ferro de passar a vapor 127V + tábua de passar", preco: 200, pix: true,
      foto: "img/ferro-tabua.jpg", sigla: "FR",
      frase: "Pra camisa amassada deixar de ser estilo." },
    { id: "limpeza", comodo: "Área de serviço", nome: "Kit limpeza: mop giratório + balde", preco: 180, pix: true,
      foto: "img/limpeza.jpg", sigla: "LP",
      frase: "Casa nova, chão novo. A gente quer que continue assim." },
  ],
};
