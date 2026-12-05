// Cliente do Supabase (supabase-js) para o navegador: login, painel da
// empresa e envio do logo. O servidor do site continua lendo o banco por
// fetch, em lib/dados.ts, sem esta biblioteca.
//
// Usa só a chave publishable, a mesma que já aparece no código do site. Quem
// protege os dados é o banco (RLS e gatilhos): com o login de uma empresa,
// esta biblioteca só consegue ler e gravar o que as regras da Fase 1 deixam.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { configSupabase } from "./config";

/**
 * Onde a sessão fica guardada no navegador (localStorage). Não é cookie: o
 * servidor do site não precisa saber quem está logado, porque as páginas do
 * painel chegam prontas e vazias e os dados vêm direto do Supabase.
 */
export const CHAVE_DA_SESSAO = "sudoestetech:sessao";

let cliente: SupabaseClient | null = null;

export function supabaseNoNavegador(): SupabaseClient {
  if (!cliente) {
    const { url, chave } = configSupabase();
    cliente = createClient(url, chave, {
      auth: {
        storageKey: CHAVE_DA_SESSAO,
        persistSession: true,
        // Renova o login sozinho antes de vencer (o token vale 1 hora).
        autoRefreshToken: true,
        // Os links dos e-mails são tratados pela página /senha, só depois de
        // um clique (veja app/senha). A biblioteca não lê nada do endereço.
        detectSessionInUrl: false,
      },
    });
  }
  return cliente;
}
