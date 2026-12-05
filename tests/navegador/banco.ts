// Acesso ao Supabase LOCAL para os testes conferirem o que chegou ao banco.
// A chave vem do "supabase status" (é a chave padrão do banco local, que
// só existe no seu computador); nada fica escrito no código.

import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

let config: { url: string; chave: string; mailpit: string } | null = null;

function supabaseLocal() {
  if (!config) {
    const saida = execSync("npx supabase status -o json", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      env: { ...process.env, NO_PROXY: "127.0.0.1,localhost" },
    });
    const status = JSON.parse(saida.slice(saida.indexOf("{")));
    config = { url: status.API_URL, chave: status.SECRET_KEY, mailpit: status.MAILPIT_URL ?? status.INBUCKET_URL };
  }
  return config;
}

/** Chama um serviço do Supabase local (rest, auth, storage) como servidor (sem RLS). */
async function servico<T>(caminho: string, init: RequestInit = {}): Promise<T> {
  const { url, chave } = supabaseLocal();
  const resposta = await fetch(`${url}/${caminho}`, {
    ...init,
    headers: { apikey: chave, "Content-Type": "application/json", ...init.headers },
  });
  if (!resposta.ok) throw new Error(`Supabase ${resposta.status} em ${caminho}: ${await resposta.text()}`);
  const texto = await resposta.text();
  return (texto ? JSON.parse(texto) : null) as T;
}

/** Chama a API REST do Supabase local como servidor (sem RLS). */
export async function api<T = unknown>(caminho: string, init: RequestInit = {}): Promise<T> {
  return servico<T>(`rest/v1/${caminho}`, { ...init, headers: { Prefer: "return=representation", ...init.headers } });
}

// ---------------------------------------------------------------------
// Logins, e-mails e SQL (testes da área da empresa, Fase 3)
// ---------------------------------------------------------------------

/** Convida o e-mail, como o Luan faz no painel do Supabase (Add user > Send invitation). */
export async function convidar(email: string): Promise<void> {
  await servico("auth/v1/invite", { method: "POST", body: JSON.stringify({ email }) });
}

/** Cria um login já confirmado e com senha (Add user > Create new user, com Auto Confirm). */
export async function criarLogin(email: string, senha: string): Promise<void> {
  await servico("auth/v1/admin/users", {
    method: "POST",
    body: JSON.stringify({ email, password: senha, email_confirm: true }),
  });
}

/** Entra com e-mail e senha pela API, como um segundo aparelho; devolve o refresh token da sessão. */
export async function entrarEmOutroAparelho(email: string, senha: string): Promise<string> {
  const sessao = await servico<{ refresh_token: string }>("auth/v1/token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({ email, password: senha }),
  });
  return sessao.refresh_token;
}

/** Tenta renovar uma sessão pelo refresh token; devolve o status HTTP (200 = a sessão continua viva). */
export async function renovarSessao(refreshToken: string): Promise<number> {
  const { url, chave } = supabaseLocal();
  const resposta = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: chave, "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  return resposta.status;
}

/**
 * Roda SQL no banco local como dono do banco, igual ao SQL Editor do
 * Supabase. Devolve a saída do psql (só os valores, uma linha por resultado).
 */
export function sql(script: string): string {
  try {
    return execSync(
      "docker exec -i supabase_db_sudoestetech-site psql -U postgres -d postgres -X -q -A -t -v ON_ERROR_STOP=1 -P pager=off",
      { input: script, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
    );
  } catch (erro) {
    const stderr = (erro as { stderr?: string }).stderr ?? "";
    throw new Error(`Erro no SQL: ${stderr.trim() || String(erro)}`);
  }
}

const textoSql = (valor: string) => `'${valor.replaceAll("'", "''")}'`;

/** Roda um comando de supabase/scripts, trocando o exemplo do arquivo pelo valor do teste. */
function rodarScript(arquivo: string, exemplo: string, valor: string): string {
  const texto = readFileSync(`supabase/scripts/${arquivo}`, "utf8");
  if (!texto.includes(exemplo)) throw new Error(`O exemplo ${exemplo} sumiu de supabase/scripts/${arquivo}.`);
  return sql(texto.replace(exemplo, valor));
}

/** Aprova o pré-cadastro com o comando que o Luan usa no SQL Editor (supabase/scripts). */
export function aprovarPreCadastro(email: string): string {
  return rodarScript("aprovar-pre-cadastro.sql", "'TROQUE-PELO-EMAIL@exemplo.com.br'", textoSql(email));
}

/**
 * Apaga as empresas de teste com o comando que o Luan usa no fim do teste
 * (supabase/scripts/apagar-dados-de-teste.sql), mais os logos no Storage
 * (o SQL não apaga arquivos) e os logins convidados que não chegaram a ser
 * ligados a uma empresa (teste interrompido no meio).
 */
export async function apagarDadosDeTeste(cnpjs: string[], emails: string[]): Promise<void> {
  const empresas = await api<{ id: string }[]>(`empresas?select=id&cnpj=in.(${cnpjs.join(",")})`);
  for (const { id } of empresas) {
    const arquivos = await logosNoStorage(id);
    if (arquivos.length) {
      await servico("storage/v1/object/logos", { method: "DELETE", body: JSON.stringify({ prefixes: arquivos }) });
    }
  }
  rodarScript(
    "apagar-dados-de-teste.sql",
    "array['TESTEA00000120', 'TESTEB00000156']",
    `array[${cnpjs.map(textoSql).join(", ")}]`,
  );
  sql(`delete from auth.users where lower(email) = any (array[${emails.map(textoSql).join(", ")}]);`);
}

/** Arquivos do logo da empresa no Storage. */
export async function logosNoStorage(idEmpresa: string): Promise<string[]> {
  const arquivos = await servico<{ name: string }[]>("storage/v1/object/list/logos", {
    method: "POST",
    body: JSON.stringify({ prefix: idEmpresa, limit: 100 }),
  });
  return arquivos.map((a) => `${idEmpresa}/${a.name}`);
}

const buscaDoEmail = (email: string) => `api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`;

/** Apaga do Mailpit (a caixa de e-mails do Supabase local) os e-mails para este endereço. */
export async function apagarEmails(email: string): Promise<void> {
  await fetch(`${supabaseLocal().mailpit}/${buscaDoEmail(email)}`, { method: "DELETE" });
}

/**
 * Espera o e-mail de convite (invite) ou de nova senha (recovery) chegar ao
 * Mailpit e devolve o link do botão, sem o endereço do site (/senha?...).
 */
export async function linkDoEmail(email: string, tipo: "invite" | "recovery"): Promise<string> {
  const { mailpit } = supabaseLocal();
  const prazo = Date.now() + 20_000;
  while (Date.now() < prazo) {
    const busca = (await (await fetch(`${mailpit}/${buscaDoEmail(email)}`)).json()) as { messages?: { ID: string }[] };
    for (const { ID } of busca.messages ?? []) {
      const mensagem = (await (await fetch(`${mailpit}/api/v1/message/${ID}`)).json()) as { HTML?: string };
      const achado = mensagem.HTML?.match(/href="([^"]*\/senha\?token_hash=[^"]+)"/);
      if (!achado) continue;
      const link = new URL(achado[1].replaceAll("&amp;", "&"));
      if (link.searchParams.get("type") === tipo) return `${link.pathname}${link.search}`;
    }
    await new Promise((pronto) => setTimeout(pronto, 500));
  }
  throw new Error(`Não chegou e-mail (${tipo}) para ${email} no Mailpit (${mailpit}).`);
}

export async function vagaPorSlug(slug: string): Promise<{ id: string; cargo: string }> {
  const [vaga] = await api<{ id: string; cargo: string }[]>(`vagas?select=id,cargo&slug=eq.${slug}`);
  if (!vaga) throw new Error(`Vaga ${slug} não encontrada. Rode "npm run db:reset" para recriar as vagas de exemplo.`);
  return vaga;
}

export async function metricasDeHoje(idVaga: string): Promise<{ visualizacoes: number; cliques: number }> {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const [linha] = await api<{ visualizacoes: number; cliques_candidatura: number }[]>(
    `metricas_vaga_dia?select=visualizacoes,cliques_candidatura&vaga_id=eq.${idVaga}&dia=eq.${hoje}`,
  );
  return { visualizacoes: linha?.visualizacoes ?? 0, cliques: linha?.cliques_candidatura ?? 0 };
}

/** Pede ao site para descartar o cache, como o banco faz depois de uma mudança. */
export async function revalidar(baseURL: string): Promise<Response> {
  const segredo = process.env.REVALIDAR_SEGREDO;
  if (!segredo) throw new Error("Falta REVALIDAR_SEGREDO no .env.local.");
  return fetch(`${baseURL}/api/revalidar`, { method: "POST", headers: { Authorization: `Bearer ${segredo}` } });
}
