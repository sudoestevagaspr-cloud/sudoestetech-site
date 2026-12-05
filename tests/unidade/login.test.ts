import { describe, expect, it } from "vitest";
import { caminhoDoLogo, conferirArquivoDeLogo, medidasReduzidas } from "@/lib/logo";
import { conferirSenha, mensagemDaSenha, mensagemDoLink, mensagemDoLogin, mensagemDoPedidoDeLink } from "@/lib/login";

describe("mensagens do login", () => {
  it("explica cada erro do Supabase Auth em português", () => {
    expect(mensagemDoLogin({ code: "invalid_credentials", status: 400 })).toBe("E-mail ou senha incorretos.");
    expect(mensagemDoLogin({ code: "email_not_confirmed", status: 400 })).toMatch(/ainda não tem senha/);
    expect(mensagemDoLogin({ status: 429, code: "over_request_rate_limit" })).toMatch(/Muitas tentativas/);
    expect(mensagemDoLogin({ name: "AuthRetryableFetchError", message: "Failed to fetch" })).toMatch(/internet/);
  });

  it("'Esqueci minha senha' responde igual tenha o e-mail conta ou não", () => {
    expect(mensagemDoPedidoDeLink(null)).toBeNull();
    expect(mensagemDoPedidoDeLink({ code: "user_not_found", status: 400 })).toBeNull();
    expect(mensagemDoPedidoDeLink({ code: "validation_failed", status: 400 })).toBeNull();
    // Só avisa o que a pessoa precisa saber para agir: sem internet ou e-mails demais.
    expect(mensagemDoPedidoDeLink({ status: 429, code: "over_email_send_rate_limit" })).toMatch(/daqui a uma hora/);
    expect(mensagemDoPedidoDeLink({ message: "Failed to fetch" })).toMatch(/internet/);
  });

  it("link vencido ou já usado oferece um novo, com a validade de 3 horas (decisão 31)", () => {
    expect(mensagemDoLink({ code: "otp_expired", status: 403 })).toMatch(/3 horas/);
  });

  it("erros ao gravar a senha", () => {
    expect(mensagemDaSenha({ code: "same_password", status: 422 })).toMatch(/diferente da anterior/);
    expect(mensagemDaSenha({ code: "weak_password", status: 422 })).toMatch(/8 caracteres/);
    expect(mensagemDaSenha({ code: "session_not_found", status: 403 })).toMatch(/link novo/);
  });

  it("confere a senha antes de enviar", () => {
    expect(conferirSenha("1234567", "1234567")).toMatch(/pelo menos 8/);
    expect(conferirSenha("senha-boa-1", "senha-boa-2")).toMatch(/não são iguais/);
    expect(conferirSenha("a".repeat(73), "a".repeat(73))).toMatch(/até 72/);
    expect(conferirSenha("senha-boa-1", "senha-boa-1")).toBeNull();
  });
});

describe("logo", () => {
  it("aceita PNG, JPEG e WebP e recusa SVG e arquivo enorme", () => {
    expect(conferirArquivoDeLogo({ type: "image/png", size: 200_000 })).toBeNull();
    expect(conferirArquivoDeLogo({ type: "image/jpeg", size: 3_000_000 })).toBeNull();
    expect(conferirArquivoDeLogo({ type: "image/webp", size: 50_000 })).toBeNull();
    expect(conferirArquivoDeLogo({ type: "image/svg+xml", size: 2_000 })).toMatch(/PNG, JPEG ou WebP/);
    expect(conferirArquivoDeLogo({ type: "image/png", size: 6 * 1024 * 1024 })).toMatch(/5 MB/);
  });

  it("reduz para no máximo 400 px de lado, sem aumentar imagem pequena", () => {
    expect(medidasReduzidas(1600, 800)).toEqual({ largura: 400, altura: 200 });
    expect(medidasReduzidas(600, 1200)).toEqual({ largura: 200, altura: 400 });
    expect(medidasReduzidas(120, 80)).toEqual({ largura: 120, altura: 80 });
  });

  it("cada logo novo ganha um nome novo, na pasta da empresa", () => {
    const id = "6f1c2b9e-0000-4000-8000-000000000001";
    expect(caminhoDoLogo(id, "webp", new Date("2026-12-05T14:03:09Z"))).toBe(`${id}/logo-20261205140309.webp`);
  });
});
