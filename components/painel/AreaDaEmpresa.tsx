"use client";

// Moldura de todas as páginas do painel (/painel/...): confere o login, pergunta
// ao banco quem é a conta (rpc minha_conta) e mostra o nome da empresa e o menu.
//
// As páginas do painel chegam prontas e vazias da Cloudflare, iguais para
// todos. Tudo o que é da empresa vem daqui, direto do Supabase, com o login
// dela, e o banco (RLS e gatilhos) decide o que ela pode ler e gravar.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { SITE } from "@/lib/config";
import { mensagemDoErro } from "@/lib/painel";
import { supabaseNoNavegador } from "@/lib/supabase-navegador";

export type ContaDaEmpresa = {
  empresaId: string;
  nomeFantasia: string;
  /** Vagas no ar que contam no limite (as curadas não contam). */
  vagasNoAr: number;
  limite: number;
};

/** O que public.minha_conta() devolve (migration 20261205120000). */
type RespostaDaConta =
  | { papel: "admin" }
  | {
      papel: "empresa";
      empresa_id: string | null;
      nome_fantasia: string | null;
      status: "ativa" | "suspensa" | "excluida" | null;
      vagas_no_ar: number | null;
      limite: number | null;
    }
  | null;

type Estado =
  | { tipo: "carregando" }
  | { tipo: "erro"; mensagem: string }
  | { tipo: "sem_cadastro" }
  | { tipo: "admin" }
  | { tipo: "bloqueada"; nome: string }
  | { tipo: "pronta"; conta: ContaDaEmpresa };

type Painel = {
  conta: ContaDaEmpresa;
  /** Lê de novo a conta (ex.: depois de publicar ou encerrar, para atualizar "Vagas no ar"). */
  recarregarConta: () => Promise<void>;
  /** Sai deste navegador e vai para o login (ou para o endereço dado). */
  sair: (destino?: string) => Promise<void>;
};

const ContextoDoPainel = createContext<Painel | null>(null);

/** Pergunta ao banco quem é o login. "sem_login": não há login válido neste navegador. */
async function buscarConta(): Promise<Estado | "sem_login"> {
  const supabase = supabaseNoNavegador();
  const { data: sessao } = await supabase.auth.getSession();
  if (!sessao.session) return "sem_login";
  const { data, error } = await supabase.rpc("minha_conta");
  if (error) {
    // Login que não vale mais (venceu sem poder renovar): entra de novo.
    if (error.code === "PGRST301" || error.code === "PGRST303" || /jwt/i.test(error.message)) {
      await supabase.auth.signOut({ scope: "local" });
      return "sem_login";
    }
    return { tipo: "erro", mensagem: mensagemDoErro(error) };
  }
  const conta = data as RespostaDaConta;
  if (!conta) return { tipo: "sem_cadastro" };
  if (conta.papel === "admin") return { tipo: "admin" };
  if (conta.status !== "ativa" || !conta.empresa_id) return { tipo: "bloqueada", nome: conta.nome_fantasia ?? "" };
  return {
    tipo: "pronta",
    conta: {
      empresaId: conta.empresa_id,
      nomeFantasia: conta.nome_fantasia ?? "",
      vagasNoAr: conta.vagas_no_ar ?? 0,
      limite: conta.limite ?? 0,
    },
  };
}

export function usePainel(): Painel {
  const painel = useContext(ContextoDoPainel);
  if (!painel) throw new Error("usePainel só funciona dentro de <AreaDaEmpresa>.");
  return painel;
}

function Moldura({ children }: { children: React.ReactNode }) {
  return (
    <div className="conteudo pt-7 pb-12 lg:pt-10">
      <div className="flex flex-col gap-4">{children}</div>
    </div>
  );
}

function Contato() {
  return (
    <a className="font-bold" href={`mailto:${SITE.email}`}>
      {SITE.email}
    </a>
  );
}

function LinkDoMenu({ href, atual, children }: { href: string; atual: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={atual ? "page" : undefined}
      className={`link-seta border-b-2 ${atual ? "border-ciano text-white" : "border-transparent"}`}
    >
      {children}
    </Link>
  );
}

export function AreaDaEmpresa({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const caminho = usePathname();
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  const saindo = useRef(false);

  const sair = useCallback(
    async (destino = "/entrar") => {
      saindo.current = true;
      // scope "local": sai só deste navegador. Se a empresa usa o painel em
      // outro computador, lá ela continua conectada.
      await supabaseNoNavegador().auth.signOut({ scope: "local" });
      router.replace(destino);
    },
    [router],
  );

  const aplicar = useCallback(
    (resultado: Estado | "sem_login") => {
      if (resultado === "sem_login") router.replace("/entrar");
      else setEstado(resultado);
    },
    [router],
  );

  const lerConta = useCallback(async () => aplicar(await buscarConta()), [aplicar]);

  useEffect(() => {
    let ativo = true;
    buscarConta().then((resultado) => {
      if (ativo) aplicar(resultado);
    });
    // Saiu em outra aba, ou o login deixou de valer: volta para o login.
    const { data } = supabaseNoNavegador().auth.onAuthStateChange((evento) => {
      if (evento === "SIGNED_OUT" && !saindo.current) router.replace("/entrar");
    });
    return () => {
      ativo = false;
      data.subscription.unsubscribe();
    };
  }, [aplicar, router]);

  if (estado.tipo === "carregando") {
    return (
      <Moldura>
        <span className="sobretitulo">Área da empresa</span>
        <p className="text-apoio" role="status">
          Carregando…
        </p>
      </Moldura>
    );
  }

  if (estado.tipo !== "pronta") {
    let titulo: string;
    let texto: React.ReactNode;
    if (estado.tipo === "erro") {
      titulo = "Não conseguimos abrir o painel";
      texto = estado.mensagem;
    } else if (estado.tipo === "sem_cadastro") {
      titulo = "Seu login ainda não está ligado a uma empresa";
      texto = (
        <>
          Se o cadastro da sua empresa acabou de ser aprovado, espere alguns minutos e atualize a página. Se continuar
          assim, escreva para <Contato />.
        </>
      );
    } else if (estado.tipo === "admin") {
      titulo = "Esta é a área das empresas";
      texto = "Você entrou com a conta de administrador. O painel do administrador chega na próxima fase do site.";
    } else {
      titulo = "Acesso bloqueado";
      texto = (
        <>
          O acesso {estado.nome ? <>da empresa <strong>{estado.nome}</strong></> : "desta empresa"} está bloqueado, e
          as vagas dela saíram do site. Para saber mais, escreva para <Contato />.
        </>
      );
    }
    return (
      <Moldura>
        <span className="sobretitulo">Área da empresa</span>
        <h1 className="text-[28px] leading-tight font-extrabold text-white">{titulo}</h1>
        <p className={estado.tipo === "bloqueada" || estado.tipo === "erro" ? "aviso aviso-atencao" : "text-apoio"} role="alert">
          {texto}
        </p>
        <div className="flex flex-wrap gap-3">
          {estado.tipo === "erro" && (
            <button type="button" className="botao botao-contorno botao-pequeno" onClick={() => void lerConta()}>
              Tentar de novo
            </button>
          )}
          <button type="button" className="botao botao-contorno botao-pequeno" onClick={() => void sair()}>
            Sair
          </button>
        </div>
      </Moldura>
    );
  }

  const painel: Painel = { conta: estado.conta, recarregarConta: lerConta, sair };
  const emVagas = caminho === "/painel" || caminho.startsWith("/painel/vaga");

  return (
    <ContextoDoPainel.Provider value={painel}>
      <Moldura>
        <div className="flex flex-col gap-2 border-b border-borda pb-3 min-[700px]:flex-row min-[700px]:items-end min-[700px]:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="sobretitulo">Área da empresa</span>
            <p className="text-[22px] leading-tight font-extrabold text-white min-[700px]:text-[26px]">
              {estado.conta.nomeFantasia}
            </p>
          </div>
          <nav aria-label="Menu da área da empresa" className="flex flex-wrap items-center gap-x-5">
            <LinkDoMenu href="/painel" atual={emVagas}>
              Vagas
            </LinkDoMenu>
            <LinkDoMenu href="/painel/empresa" atual={caminho.startsWith("/painel/empresa")}>
              Dados da empresa
            </LinkDoMenu>
            <button type="button" className="link-seta" onClick={() => void sair()}>
              Sair
            </button>
          </nav>
        </div>
        {children}
      </Moldura>
    </ContextoDoPainel.Provider>
  );
}
