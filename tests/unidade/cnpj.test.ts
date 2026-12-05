import { describe, expect, it } from "vitest";
import { lerRespostaDaReceita } from "@/lib/brasilapi";
import { cnpjValido, formatarCnpj, normalizarCnpj } from "@/lib/cnpj";

describe("CNPJ (a mesma conta do banco, privado.cnpj_valido)", () => {
  it("aceita o CNPJ numérico com ou sem pontuação", () => {
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjValido("11222333000181")).toBe(true);
  });

  it("aceita o CNPJ novo, com letras (cada caractere vale o código menos 48)", () => {
    expect(cnpjValido("TE.STE.A00/0001-20")).toBe(true);
    expect(cnpjValido("testea00000120")).toBe(true);
    expect(cnpjValido("12.ABC.345/01DE-35")).toBe(true);
  });

  it("recusa dígitos verificadores errados, tamanho errado e números repetidos", () => {
    expect(cnpjValido("11.222.333/0001-82")).toBe(false);
    expect(cnpjValido("TESTEA00000121")).toBe(false);
    expect(cnpjValido("1122233300018")).toBe(false);
    expect(cnpjValido("00.000.000/0000-00")).toBe(false);
    expect(cnpjValido("11111111111111")).toBe(false);
    // Os dois últimos são sempre números.
    expect(cnpjValido("TESTEA000001AB")).toBe(false);
  });

  it("normaliza e formata enquanto a pessoa digita", () => {
    expect(normalizarCnpj(" 12.abc.345/01de-35 ")).toBe("12ABC34501DE35");
    expect(formatarCnpj("11")).toBe("11");
    expect(formatarCnpj("11222")).toBe("11.222");
    expect(formatarCnpj("112223330001")).toBe("11.222.333/0001");
    expect(formatarCnpj("11222333000181")).toBe("11.222.333/0001-81");
    expect(formatarCnpj("11.222.333/0001-81999")).toBe("11.222.333/0001-81");
  });
});

describe("resposta da BrasilAPI", () => {
  it("lê razão social, nome fantasia e situação na Receita", () => {
    expect(
      lerRespostaDaReceita({
        razao_social: " EMPRESA EXEMPLO LTDA ",
        nome_fantasia: "Exemplo",
        descricao_situacao_cadastral: "ATIVA",
      }),
    ).toEqual({ razaoSocial: "EMPRESA EXEMPLO LTDA", nomeFantasia: "Exemplo", situacao: "ATIVA" });
  });

  it("devolve vazio quando falta a razão social ou a resposta é estranha", () => {
    expect(lerRespostaDaReceita({ nome_fantasia: "Sem razão" })).toBeNull();
    expect(lerRespostaDaReceita({ razao_social: "   " })).toBeNull();
    expect(lerRespostaDaReceita(null)).toBeNull();
    expect(lerRespostaDaReceita("erro")).toBeNull();
    expect(lerRespostaDaReceita({ razao_social: "X LTDA", nome_fantasia: "" })).toEqual({
      razaoSocial: "X LTDA",
      nomeFantasia: null,
      situacao: null,
    });
  });
});
