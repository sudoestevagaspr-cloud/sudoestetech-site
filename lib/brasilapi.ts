// Consulta do CNPJ na BrasilAPI, direto do navegador de quem faz o
// pré-cadastro. Serve só para preencher a razão social sozinha e evitar erro
// de digitação: o que sai do navegador pode ser alterado por quem envia, então
// a conferência que vale (razão social e situação na Receita) fica com o admin
// na aprovação (Fase 4). Se a BrasilAPI não responder ou não achar o CNPJ, a
// empresa digita a razão social (plano da Fase 3).

import { normalizarCnpj } from "./cnpj";

export type DadosDaReceita = {
  razaoSocial: string;
  nomeFantasia: string | null;
  /** "ATIVA", "BAIXADA", "INAPTA", "SUSPENSA"... O pré-cadastro aceita qualquer uma (decisão 33). */
  situacao: string | null;
};

const ENDERECO = "https://brasilapi.com.br/api/cnpj/v1/";
const ESPERA_MAXIMA_MS = 6000;

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

/** Lê a resposta da BrasilAPI. Separado da busca para ter teste (tests/unidade). */
export function lerRespostaDaReceita(json: unknown): DadosDaReceita | null {
  if (!json || typeof json !== "object") return null;
  const dados = json as Record<string, unknown>;
  const razaoSocial = texto(dados.razao_social);
  if (!razaoSocial) return null;
  return {
    razaoSocial,
    nomeFantasia: texto(dados.nome_fantasia),
    situacao: texto(dados.descricao_situacao_cadastral),
  };
}

/**
 * Busca o CNPJ na BrasilAPI. Devolve null quando não achar, quando a
 * BrasilAPI estiver fora do ar ou demorar mais de 6 segundos: o formulário
 * nunca depende dela.
 */
export async function consultarCnpj(cnpj: string, sinal?: AbortSignal): Promise<DadosDaReceita | null> {
  // Cancela a busca depois de 6 segundos ou quando a pessoa muda o CNPJ.
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), ESPERA_MAXIMA_MS);
  const cancelar = () => controle.abort();
  sinal?.addEventListener("abort", cancelar);
  try {
    const resposta = await fetch(`${ENDERECO}${normalizarCnpj(cnpj)}`, {
      signal: controle.signal,
      headers: { Accept: "application/json" },
      // Não manda de onde veio a consulta (a página do pré-cadastro).
      referrerPolicy: "no-referrer",
    });
    if (!resposta.ok) return null;
    return lerRespostaDaReceita(await resposta.json());
  } catch {
    return null;
  } finally {
    clearTimeout(relogio);
    sinal?.removeEventListener("abort", cancelar);
  }
}
