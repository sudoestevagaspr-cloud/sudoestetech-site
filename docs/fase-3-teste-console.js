// =====================================================================
// Teste da Fase 3: uma empresa tentando mexer nos dados de outra
// =====================================================================
//
// Para que serve: provar que o banco barra uma empresa mal-intencionada,
// mesmo que ela use o console do navegador (onde dá para mandar qualquer
// pedido direto ao Supabase, sem passar pelas telas do site).
//
// Como usar (o passo a passo completo está em docs/fase-3-empresa.md):
//   1. Entre no painel com a SEGUNDA empresa de teste.
//   2. Abra o console (F12 > Console), cole tudo e aperte Enter.
//   3. Na janelinha que abrir, cole o link de uma vaga no ar da PRIMEIRA
//      empresa de teste e clique em OK.
//
// O comando usa o login que já está neste navegador (o da segunda empresa)
// e a chave publishable, a mesma que está no código do site para qualquer
// pessoa ver. Ele não usa nenhuma chave secreta.
//
// Resultado esperado: todas as linhas com "RECUSADO (certo)". Se alguma
// disser "PASSOU (problema!)", pare o teste e me mande um print.
//
// Este mesmo arquivo roda nos testes automáticos (tests/navegador/empresa.spec.ts).
// =====================================================================

(async () => {
  // O teste automático troca o texto abaixo pelo link; no seu navegador, a
  // janelinha pede o link.
  let link = "COLE-AQUI-O-LINK-DA-VAGA-DA-PRIMEIRA-EMPRESA";
  if (link.startsWith("COLE-AQUI")) {
    link = prompt("Cole aqui o link de uma vaga no ar da PRIMEIRA empresa de teste:") ?? "";
  }
  const slug = link.trim().split("/vagas/").pop().split(/[?#]/)[0].replace(/\/+$/, "");
  if (!slug) {
    console.error("Faltou o link da vaga. Rode de novo e cole o link na janelinha.");
    return { erro: "sem link" };
  }

  // Endereço do Supabase e chave publishable: os mesmos que o site usa.
  let url = null;
  let chave = null;
  for (const script of document.querySelectorAll("script[src]")) {
    const codigo = await (await fetch(script.src)).text();
    url ??= codigo.match(/https:\/\/[a-z0-9]{20}\.supabase\.co|http:\/\/(?:127\.0\.0\.1|localhost):54321/)?.[0] ?? null;
    chave ??= codigo.match(/sb_publishable_[A-Za-z0-9_-]+/)?.[0] ?? null;
    if (url && chave) break;
  }
  const sessao = JSON.parse(localStorage.getItem("sudoestetech:sessao") ?? "null");
  if (!url || !chave || !sessao?.access_token) {
    console.error("Abra o painel (/painel) logado com a segunda empresa e rode de novo.");
    return { erro: "sem login" };
  }

  async function api(caminho, opcoes = {}) {
    const resposta = await fetch(`${url}/rest/v1/${caminho}`, {
      ...opcoes,
      headers: {
        apikey: chave,
        Authorization: `Bearer ${sessao.access_token}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
    });
    const texto = await resposta.text();
    let corpo = texto;
    try {
      corpo = texto ? JSON.parse(texto) : null;
    } catch {
      // Resposta que não é JSON: fica o texto, para aparecer no detalhe.
    }
    return { status: resposta.status, corpo };
  }

  // Barrado = erro do banco, ou nenhuma linha lida/alterada.
  const barrado = (r) => r.status >= 400 || (Array.isArray(r.corpo) && r.corpo.length === 0);
  const detalhe = (r) =>
    r.status >= 400
      ? `erro ${r.status}: ${r.corpo?.message ?? JSON.stringify(r.corpo)}`
      : `${Array.isArray(r.corpo) ? r.corpo.length : "?"} linha(s)`;

  // A vaga da primeira empresa, como qualquer visitante vê no site.
  const publica = await api(`vagas_publicas?select=id,empresa_id,cargo&slug=eq.${encodeURIComponent(slug)}`);
  const vaga = Array.isArray(publica.corpo) ? publica.corpo[0] : null;
  if (!vaga) {
    console.error("Não achei essa vaga no site. Confira o link e se a vaga está no ar.");
    return { erro: "vaga não encontrada" };
  }
  const minha = (await api("rpc/minha_conta", { method: "POST", body: "{}" })).corpo;
  if (!minha?.empresa_id || minha.empresa_id === vaga.empresa_id) {
    console.error("Entre com a SEGUNDA empresa: a vaga do link precisa ser da outra.");
    return { erro: "mesma empresa" };
  }

  const tentativas = [
    ["Ler a vaga da outra empresa direto na tabela", () => api(`vagas?select=id,cargo&id=eq.${vaga.id}`)],
    ["Mudar o cargo da vaga da outra empresa", () =>
      api(`vagas?id=eq.${vaga.id}`, { method: "PATCH", body: JSON.stringify({ cargo: "Vaga invadida" }) })],
    ["Encerrar a vaga da outra empresa", () =>
      api(`vagas?id=eq.${vaga.id}`, { method: "PATCH", body: JSON.stringify({ status: "encerrada_empresa" }) })],
    ["Apagar a vaga da outra empresa", () => api(`vagas?id=eq.${vaga.id}`, { method: "DELETE" })],
    ["Ler o e-mail e o telefone da outra empresa", () =>
      api(`empresas?select=email_contato,telefone&id=eq.${vaga.empresa_id}`)],
    ["Mudar a descrição da outra empresa", () =>
      api(`empresas?id=eq.${vaga.empresa_id}`, { method: "PATCH", body: JSON.stringify({ descricao: "Invadida" }) })],
    ["Excluir a conta da outra empresa", () =>
      api("rpc/excluir_conta_empresa", { method: "POST", body: JSON.stringify({ id_empresa: vaga.empresa_id }) })],
    ["Ler os pré-cadastros (e-mails e telefones de todas)", () => api("pedidos_cadastro?select=email,telefone")],
    ["Mudar o próprio CNPJ", () =>
      api(`empresas?id=eq.${minha.empresa_id}`, { method: "PATCH", body: JSON.stringify({ cnpj: "11222333000181" }) })],
    ["Mudar a própria razão social", () =>
      api(`empresas?id=eq.${minha.empresa_id}`, { method: "PATCH", body: JSON.stringify({ razao_social: "OUTRA LTDA" }) })],
    ["Aumentar o próprio limite de vagas", () =>
      api(`empresas?id=eq.${minha.empresa_id}`, { method: "PATCH", body: JSON.stringify({ limite_personalizado: 50 }) })],
    ["Liberar mais vagas pela função do admin", () =>
      api("rpc/definir_limite_personalizado", {
        method: "POST",
        body: JSON.stringify({ id_empresa: minha.empresa_id, novo_limite: 50, motivo: "teste" }),
      })],
    ["Virar administrador", () =>
      api(`usuarios?id=eq.${sessao.user.id}`, { method: "PATCH", body: JSON.stringify({ papel: "admin", empresa_id: null }) })],
    ["Ver os planos", () => api("planos?select=*")],
  ];

  const resultados = [];
  for (const [tentativa, executar] of tentativas) {
    const r = await executar();
    resultados.push({ tentativa, resultado: barrado(r) ? "RECUSADO (certo)" : "PASSOU (problema!)", detalhe: detalhe(r) });
  }

  // No fim, a vaga da outra empresa continua igual no site.
  const depois = await api(`vagas_publicas?select=cargo&id=eq.${vaga.id}`);
  const intacta = Array.isArray(depois.corpo) && depois.corpo[0]?.cargo === vaga.cargo;
  resultados.push({
    tentativa: "A vaga da outra empresa continua igual no site",
    resultado: intacta ? "RECUSADO (certo)" : "PASSOU (problema!)",
    detalhe: intacta ? `cargo: ${vaga.cargo}` : JSON.stringify(depois.corpo),
  });

  console.table(resultados);
  const problemas = resultados.filter((r) => r.resultado !== "RECUSADO (certo)").length;
  if (problemas === 0) {
    console.log(`%cTudo certo: as ${resultados.length} tentativas foram barradas pelo banco.`, "color:#22d3ee;font-weight:bold");
  } else {
    console.error(`${problemas} tentativa(s) passaram. Pare o teste e mande um print desta tela.`);
  }
  return { total: resultados.length, problemas, resultados };
})();
