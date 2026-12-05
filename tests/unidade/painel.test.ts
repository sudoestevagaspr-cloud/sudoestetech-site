import { describe, expect, it } from "vitest";
import {
  FORMULARIO_VAZIO,
  completarEndereco,
  completarInstagram,
  completarLinkDeCandidatura,
  contar,
  dadosDaVagaParaOBanco,
  formatarTelefone,
  formularioDaVaga,
  lerValorEmReais,
  linkDeCandidaturaValido,
  mensagemDoErro,
  opcoesDaLista,
  situacaoDaVaga,
  somarDias,
  telefoneValido,
  textoDaSituacao,
  validarEmpresa,
  validarVaga,
  type FormularioVaga,
  type VagaDoPainel,
} from "@/lib/painel";

const HOJE = "2026-12-05";

const VAGA: VagaDoPainel = {
  id: "v1",
  slug: "analista-de-suporte-junior-empresa-teste-pato-branco",
  cargo: "Analista de Suporte Júnior",
  status: "ativa",
  origem: "empresa",
  encerra_em: "2026-12-20",
  publicada_em: "2026-12-01T13:00:00Z",
  saiu_do_ar_em: null,
  prazo_informado: true,
  cidade_id: "c1",
  area_principal_id: "a1",
  areas_secundarias: ["a2"],
  niveis: ["n1", "n2"],
  contratos: ["k1"],
  modalidades: ["m1"],
  atividades: "Atender chamados",
  requisitos: "Redes",
  link_candidatura: "https://empresa.com.br/vaga",
  salario_min: "2500.00",
  salario_max: null,
  salario_a_combinar: false,
  beneficios: null,
  pcd: true,
  como_se_candidatar: null,
  observacao: "Vaga de teste",
};

const PREENCHIDO: FormularioVaga = {
  ...FORMULARIO_VAZIO,
  cargo: "Analista de Suporte Júnior",
  areaPrincipal: "a1",
  niveis: ["n1"],
  contratos: ["k1"],
  modalidades: ["m1"],
  cidade: "c1",
  atividades: "Atender chamados",
  requisitos: "Redes",
  link: "https://empresa.com.br/vaga",
  encerraEm: "2026-12-30",
};

describe("datas e situação da vaga no painel", () => {
  it("soma dias atravessando o mês e o ano", () => {
    expect(somarDias("2026-12-05", 90)).toBe("2027-03-05");
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("vaga ativa com o prazo vencido aparece como expirada (a vitrine já escondeu)", () => {
    expect(situacaoDaVaga(VAGA, HOJE)).toBe("no_ar");
    expect(situacaoDaVaga({ ...VAGA, encerra_em: "2026-12-05" }, HOJE)).toBe("no_ar");
    expect(situacaoDaVaga({ ...VAGA, encerra_em: "2026-12-04" }, HOJE)).toBe("expirada");
    expect(situacaoDaVaga({ ...VAGA, status: "encerrada_empresa" }, HOJE)).toBe("encerrada");
    expect(situacaoDaVaga({ ...VAGA, status: "removida_admin" }, HOJE)).toBe("removida");
  });

  it("frase da situação no card", () => {
    expect(textoDaSituacao(VAGA, HOJE)).toBe("No ar até 20/12/2026");
    expect(textoDaSituacao({ ...VAGA, status: "encerrada_empresa", saiu_do_ar_em: "2026-12-04T23:30:00Z" }, HOJE)).toBe(
      "Encerrada em 04/12/2026",
    );
    expect(textoDaSituacao({ ...VAGA, encerra_em: "2026-12-03" }, HOJE)).toBe("Prazo terminou em 03/12/2026");
  });

  it("plural dos números", () => {
    expect(contar(1, "visualização", "visualizações")).toBe("1 visualização");
    expect(contar(0, "visualização", "visualizações")).toBe("0 visualizações");
    expect(contar(1234, "clique", "cliques")).toBe("1.234 cliques");
  });

  it("listas: itens ativos e os desativados que a vaga já usa", () => {
    const itens = [
      { id: "a", nome: "A", ativo: true },
      { id: "b", nome: "B", ativo: false },
      { id: "c", nome: "C", ativo: false },
    ];
    expect(opcoesDaLista(itens, ["b"]).map((i) => i.id)).toEqual(["a", "b"]);
  });
});

describe("formulário da vaga", () => {
  it("editar mantém o prazo; duplicar deixa o prazo em branco (decisão 6)", () => {
    const editar = formularioDaVaga(VAGA, "editar");
    expect(editar.encerraEm).toBe("2026-12-20");
    expect(editar.salario).toBe("faixa");
    expect(editar.salarioMin).toBe("2500");
    expect(editar.niveis).toEqual(["n1", "n2"]);
    expect(formularioDaVaga(VAGA, "duplicar").encerraEm).toBe("");
    expect(formularioDaVaga({ ...VAGA, salario_min: null, salario_a_combinar: true }, "editar").salario).toBe("a_combinar");
  });

  it("lê valores em reais como se escreve no Brasil", () => {
    expect(lerValorEmReais("3.500")).toBe(3500);
    expect(lerValorEmReais("R$ 4.500,50")).toBe(4500.5);
    expect(lerValorEmReais("2500")).toBe(2500);
    expect(lerValorEmReais("")).toBeNull();
    expect(lerValorEmReais("três mil")).toBeNaN();
  });

  it("link de candidatura: https, http ou mailto (decisão 14), e ajuda quem digita", () => {
    expect(linkDeCandidaturaValido("https://empresa.com.br/vagas")).toBe(true);
    expect(linkDeCandidaturaValido("mailto:rh@empresa.com.br")).toBe(true);
    expect(linkDeCandidaturaValido("javascript:alert(1)")).toBe(false);
    expect(linkDeCandidaturaValido("empresa.com.br")).toBe(false);
    expect(completarLinkDeCandidatura("rh@empresa.com.br")).toBe("mailto:rh@empresa.com.br");
    expect(completarLinkDeCandidatura("empresa.com.br/vagas")).toBe("https://empresa.com.br/vagas");
    expect(completarLinkDeCandidatura(" https://x.com ")).toBe("https://x.com");
  });

  it("confere os obrigatórios e mostra o erro ao lado de cada campo", () => {
    const erros = validarVaga(FORMULARIO_VAZIO, { hoje: HOJE });
    expect(Object.keys(erros).sort()).toEqual(
      ["areaPrincipal", "atividades", "cargo", "cidade", "contratos", "encerraEm", "link", "modalidades", "niveis", "requisitos"].sort(),
    );
    expect(validarVaga(PREENCHIDO, { hoje: HOJE })).toEqual({});
  });

  it("prazo: não no passado e até 90 dias depois da publicação (decisão 5)", () => {
    expect(validarVaga({ ...PREENCHIDO, encerraEm: "2026-12-04" }, { hoje: HOJE }).encerraEm).toMatch(/passado/);
    expect(validarVaga({ ...PREENCHIDO, encerraEm: "2027-03-05" }, { hoje: HOJE }).encerraEm).toBeUndefined();
    expect(validarVaga({ ...PREENCHIDO, encerraEm: "2027-03-06" }, { hoje: HOJE }).encerraEm).toMatch(/05\/03\/2027/);
    // Na edição, os 90 dias contam da publicação, não de hoje.
    expect(
      validarVaga({ ...PREENCHIDO, encerraEm: "2027-03-01" }, { hoje: HOJE, publicadaEm: "2026-12-01" }).encerraEm,
    ).toBeUndefined();
    expect(
      validarVaga({ ...PREENCHIDO, encerraEm: "2027-03-02" }, { hoje: HOJE, publicadaEm: "2026-12-01" }).encerraEm,
    ).toMatch(/90 dias/);
  });

  it("salário: faixa com números positivos e mínimo até o máximo", () => {
    const faixa = { ...PREENCHIDO, salario: "faixa" as const };
    expect(validarVaga({ ...faixa }, { hoje: HOJE }).salarioMin).toMatch(/mínimo, o máximo ou os dois/);
    expect(validarVaga({ ...faixa, salarioMin: "abc" }, { hoje: HOJE }).salarioMin).toMatch(/só números/);
    expect(validarVaga({ ...faixa, salarioMin: "5.000", salarioMax: "4.000" }, { hoje: HOJE }).salarioMax).toMatch(/menor/);
    expect(validarVaga({ ...faixa, salarioMin: "3.000" }, { hoje: HOJE })).toEqual({});
  });

  it("áreas secundárias: até 2 e diferentes da principal; nível vazio só na curada", () => {
    expect(validarVaga({ ...PREENCHIDO, areasSecundarias: ["a2", "a3", "a4"] }, { hoje: HOJE }).areasSecundarias).toMatch(/máximo 2/);
    expect(validarVaga({ ...PREENCHIDO, areasSecundarias: ["a1"] }, { hoje: HOJE }).areasSecundarias).toMatch(/igual à principal/);
    expect(validarVaga({ ...PREENCHIDO, niveis: [] }, { hoje: HOJE, curada: true }).niveis).toBeUndefined();
  });

  it("monta as colunas do banco sem empresa, origem nem status (quem decide é o banco)", () => {
    const dados = dadosDaVagaParaOBanco({
      ...PREENCHIDO,
      salario: "faixa",
      salarioMin: "3.000",
      salarioMax: "",
      beneficios: "  ",
      areasSecundarias: ["a1", "a2"],
    });
    expect(dados).toMatchObject({
      cargo: "Analista de Suporte Júnior",
      areas_secundarias: ["a2"],
      salario_min: 3000,
      salario_max: null,
      salario_a_combinar: false,
      beneficios: null,
    });
    expect(dados).not.toHaveProperty("empresa_id");
    expect(dados).not.toHaveProperty("origem");
    expect(dados).not.toHaveProperty("status");
    expect(dadosDaVagaParaOBanco({ ...PREENCHIDO, salario: "a_combinar", salarioMin: "3.000" })).toMatchObject({
      salario_min: null,
      salario_a_combinar: true,
    });
  });
});

describe("dados da empresa", () => {
  it("telefone: números com DDD, formatado quando é brasileiro", () => {
    expect(formatarTelefone("46999990000")).toBe("(46) 99999-0000");
    expect(formatarTelefone("4633330000")).toBe("(46) 3333-0000");
    expect(formatarTelefone("+55 46 99999-0000")).toBe("+55 46 99999-0000");
    expect(telefoneValido("(46) 99999-0000")).toBe(true);
    expect(telefoneValido("me chame no whats")).toBe(false);
    expect(telefoneValido("1234")).toBe(false);
  });

  it("completa site, LinkedIn e o @ do Instagram", () => {
    expect(completarEndereco("empresa.com.br")).toBe("https://empresa.com.br");
    expect(completarEndereco("http://empresa.com.br")).toBe("http://empresa.com.br");
    expect(completarInstagram("@empresa.ti")).toBe("https://www.instagram.com/empresa.ti/");
    expect(completarInstagram("instagram.com/empresa")).toBe("https://instagram.com/empresa");
  });

  it("confere os campos antes de salvar", () => {
    const certo = {
      descricao: "Fazemos sistemas.",
      site: "https://empresa.com.br",
      linkedin: "https://www.linkedin.com/company/empresa",
      instagram: "https://www.instagram.com/empresa/",
      telefone: "(46) 99999-0000",
    };
    expect(validarEmpresa(certo)).toEqual({});
    expect(validarEmpresa({ ...certo, site: "", linkedin: "", instagram: "", descricao: "" })).toEqual({});
    expect(validarEmpresa({ ...certo, linkedin: "https://www.facebook.com/empresa" }).linkedin).toBeDefined();
    expect(validarEmpresa({ ...certo, instagram: "https://instagram.com.golpe.com/x" }).instagram).toBeDefined();
    expect(validarEmpresa({ ...certo, descricao: "a".repeat(1001) }).descricao).toMatch(/1\.000/);
    // Obrigatório, como no pré-cadastro.
    expect(validarEmpresa({ ...certo, telefone: "" }).telefone).toMatch(/Informe/);
  });
});

describe("mensagens de erro do banco", () => {
  it("mostra a frase do gatilho e traduz as restrições", () => {
    expect(mensagemDoErro({ code: "42501", message: "A empresa não pode alterar este dado da vaga." })).toBe(
      "A empresa não pode alterar este dado da vaga.",
    );
    expect(mensagemDoErro({ code: "P0001", message: "Informe pelo menos um nível." })).toBe("Informe pelo menos um nível.");
    expect(
      mensagemDoErro({ code: "23514", message: 'new row for relation "empresas" violates check constraint "empresas_descricao_tamanho"' }),
    ).toMatch(/1\.000/);
    expect(mensagemDoErro({ code: "PGRST301", message: "JWT expired" })).toMatch(/login venceu/);
    expect(mensagemDoErro({ message: "TypeError: Failed to fetch" })).toMatch(/internet/);
    expect(mensagemDoErro({ code: "XX000", message: "erro interno" })).toMatch(/Algo deu errado/);
  });
});
