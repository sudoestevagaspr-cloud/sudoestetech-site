// Mensagens do login da empresa, a partir dos códigos de erro do Supabase
// Auth (https://supabase.com/docs/guides/auth/debugging/error-codes).
// Funções puras, com testes em tests/unidade/login.test.ts.

import { MINIMO_DA_SENHA } from "./painel";

export type ErroDoLogin = { code?: string; status?: number; message?: string; name?: string } | null | undefined;

/** Tempo de validade dos links de convite e de nova senha (decisão 31). */
export const VALIDADE_DO_LINK = "3 horas";

function semConexao(erro: NonNullable<ErroDoLogin>): boolean {
  return erro.name === "AuthRetryableFetchError" || /failed to fetch|networkerror|load failed/i.test(erro.message ?? "");
}

function muitasTentativas(erro: NonNullable<ErroDoLogin>): boolean {
  return erro.status === 429 || /rate_limit/.test(erro.code ?? "");
}

export function mensagemDoLogin(erro: ErroDoLogin): string {
  if (!erro) return "Não conseguimos entrar. Tente de novo.";
  if (semConexao(erro)) return "Não conseguimos falar com o servidor. Confira sua internet e tente de novo.";
  if (muitasTentativas(erro)) return "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.";
  if (erro.code === "invalid_credentials") return "E-mail ou senha incorretos.";
  if (erro.code === "email_not_confirmed") {
    return "Este login ainda não tem senha. Use o link do e-mail de convite ou peça um link novo em \"Esqueci minha senha\".";
  }
  if (erro.code === "user_banned") return "Este login está bloqueado. Fale com a gente pelo e-mail de contato.";
  return "Não conseguimos entrar. Tente de novo em alguns minutos.";
}

/** Erros ao pedir o link de nova senha. A resposta não diz se o e-mail tem conta. */
export function mensagemDoPedidoDeLink(erro: ErroDoLogin): string | null {
  if (!erro) return null;
  if (semConexao(erro)) return "Não conseguimos falar com o servidor. Confira sua internet e tente de novo.";
  if (muitasTentativas(erro)) {
    return "Já mandamos muitos e-mails agora há pouco. Tente de novo daqui a uma hora.";
  }
  // Qualquer outro erro recebe a mesma resposta de sucesso, para não revelar
  // quais e-mails têm conta.
  return null;
}

/** Erros ao usar o link do e-mail (verifyOtp). */
export function mensagemDoLink(erro: ErroDoLogin): string {
  if (erro && semConexao(erro)) return "Não conseguimos falar com o servidor. Confira sua internet e tente de novo.";
  return `Este link venceu ou já foi usado. Cada link vale por ${VALIDADE_DO_LINK} e funciona uma vez só. Peça um novo abaixo.`;
}

/** Erros ao gravar a senha nova (updateUser). */
export function mensagemDaSenha(erro: ErroDoLogin): string {
  if (!erro) return "Não conseguimos salvar a senha. Tente de novo.";
  if (semConexao(erro)) return "Não conseguimos falar com o servidor. Confira sua internet e tente de novo.";
  if (erro.code === "same_password") return "A senha nova precisa ser diferente da anterior.";
  if (erro.code === "weak_password") {
    return `Senha fraca. Use pelo menos ${MINIMO_DA_SENHA} caracteres, misturando letras e números.`;
  }
  if (erro.code === "session_not_found" || erro.code === "session_expired" || erro.status === 401) {
    return "O tempo para criar a senha acabou. Peça um link novo abaixo.";
  }
  return "Não conseguimos salvar a senha. Tente de novo em alguns minutos.";
}

/** Confere a senha antes de enviar. Devolve a mensagem de erro ou null. */
export function conferirSenha(senha: string, repeticao: string): string | null {
  if (senha.length < MINIMO_DA_SENHA) return `A senha precisa ter pelo menos ${MINIMO_DA_SENHA} caracteres.`;
  if (senha.length > 72) return "A senha pode ter até 72 caracteres.";
  if (senha !== repeticao) return "As duas senhas não são iguais.";
  return null;
}
