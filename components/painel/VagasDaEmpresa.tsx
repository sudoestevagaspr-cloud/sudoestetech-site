"use client";

// Lista de vagas da empresa no painel (/painel): as que estão no ar e as que
// saíram, com visualizações e cliques em "Candidatar-se" de cada uma.
//
// O RLS do banco só entrega as vagas da própria empresa: mesmo que alguém
// mude o código no navegador, a consulta não traz vagas de outra.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { diaEmBrasilia, formatarData } from "@/lib/datas";
import {
  NOMES_DAS_SITUACOES,
  contar,
  mensagemDoErro,
  situacaoDaVaga,
  textoDaSituacao,
  type VagaDoPainel,
} from "@/lib/painel";
import { supabaseNoNavegador } from "@/lib/supabase-navegador";
import { usePainel } from "./AreaDaEmpresa";

type VagaDaLista = Pick<
  VagaDoPainel,
  "id" | "slug" | "cargo" | "status" | "origem" | "encerra_em" | "publicada_em" | "saiu_do_ar_em" | "prazo_informado" | "cidade_id"
>;

const COLUNAS = "id,slug,cargo,status,origem,encerra_em,publicada_em,saiu_do_ar_em,prazo_informado,cidade_id";

type Numeros = { visualizacoes: number; cliques: number };

type Dados = {
  vagas: VagaDaLista[];
  numeros: Map<string, Numeros>;
  cidades: Map<string, string>;
};

const SLUG = /^[a-z0-9-]{1,200}$/;

/** Lê as vagas da empresa, os números de cada uma e os nomes das cidades. */
async function buscarVagas(): Promise<{ dados: Dados } | { erro: string }> {
  const supabase = supabaseNoNavegador();
  const [vagas, metricas, cidades] = await Promise.all([
    supabase.from("vagas").select(COLUNAS).order("publicada_em", { ascending: false }),
    supabase.from("metricas_por_vaga").select("vaga_id,visualizacoes,cliques_candidatura"),
    supabase.from("cidades").select("id,nome"),
  ]);
  const falha = vagas.error ?? metricas.error ?? cidades.error;
  if (falha) return { erro: mensagemDoErro(falha) };
  return {
    dados: {
      vagas: vagas.data as VagaDaLista[],
      numeros: new Map(
        (metricas.data ?? []).map((m) => [
          m.vaga_id as string,
          { visualizacoes: Number(m.visualizacoes) || 0, cliques: Number(m.cliques_candidatura) || 0 },
        ]),
      ),
      cidades: new Map((cidades.data ?? []).map((c) => [c.id as string, c.nome as string])),
    },
  };
}

function CartaoDaVaga({
  vaga,
  cidade,
  numeros,
  hoje,
  aoMudar,
}: {
  vaga: VagaDaLista;
  cidade: string;
  numeros: Numeros;
  hoje: string;
  aoMudar: (aviso: string) => void;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const [encerrando, setEncerrando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const situacao = situacaoDaVaga(vaga, hoje);
  const noAr = situacao === "no_ar";
  const curada = vaga.origem === "curada";

  async function encerrar() {
    setEncerrando(true);
    setErro(null);
    const { data, error } = await supabaseNoNavegador()
      .from("vagas")
      .update({ status: "encerrada_empresa" })
      .eq("id", vaga.id)
      .select("id");
    setEncerrando(false);
    if (error || !data?.length) {
      setErro(error ? mensagemDoErro(error) : "Não conseguimos encerrar esta vaga. Atualize a página e tente de novo.");
      return;
    }
    setConfirmando(false);
    aoMudar(`A vaga "${vaga.cargo}" foi encerrada e saiu do site.`);
  }

  return (
    <li className="cartao flex flex-col gap-2.5 p-[18px]" data-vaga={vaga.slug}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={noAr ? "chip" : "chip chip-apagado"}>{NOMES_DAS_SITUACOES[situacao]}</span>
        {curada && <span className="chip chip-apagado">Cadastrada pela Sudoeste Tech · não conta no limite</span>}
      </div>
      <h3 className="text-[19px] leading-tight font-extrabold text-white">{vaga.cargo}</h3>
      <p className="text-sm text-apoio">
        {cidade ? `${cidade} · ` : ""}Publicada em {formatarData(diaEmBrasilia(vaga.publicada_em))}
      </p>
      <p className="text-[15px] font-semibold">{textoDaSituacao(vaga, hoje)}</p>
      <p className="text-[15px]">
        <span className="font-bold text-amarelo">{contar(numeros.visualizacoes, "visualização", "visualizações")}</span>
        {" · "}
        <span className="font-bold text-amarelo">
          {contar(numeros.cliques, "clique em “Candidatar-se”", "cliques em “Candidatar-se”")}
        </span>
      </p>

      <div className="mt-1 flex flex-wrap gap-2 border-t border-borda pt-3">
        {noAr && (
          <Link className="botao botao-contorno botao-pequeno" href={`/vagas/${vaga.slug}`} prefetch={false} target="_blank">
            Ver no site
          </Link>
        )}
        {noAr && !curada && (
          <Link className="botao botao-contorno botao-pequeno" href={`/painel/vaga?editar=${vaga.id}`} prefetch={false}>
            Editar
          </Link>
        )}
        <Link className="botao botao-contorno botao-pequeno" href={`/painel/vaga?duplicar=${vaga.id}`} prefetch={false}>
          Duplicar
        </Link>
        {noAr && !confirmando && (
          <button
            type="button"
            className="botao botao-perigo botao-pequeno"
            onClick={() => {
              setConfirmando(true);
              setErro(null);
            }}
          >
            Encerrar
          </button>
        )}
      </div>

      {confirmando && (
        <div className="aviso aviso-perigo flex flex-col gap-3" role="group" aria-label="Confirmar encerramento">
          <p>
            Encerrar <strong>{vaga.cargo}</strong>? Ela sai do site na hora e não volta ao ar. Para anunciar de novo
            depois, use “Duplicar”.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="botao botao-perigo botao-pequeno" onClick={() => void encerrar()} disabled={encerrando}>
              {encerrando ? "Encerrando…" : "Sim, encerrar"}
            </button>
            <button type="button" className="botao botao-contorno botao-pequeno" onClick={() => setConfirmando(false)} disabled={encerrando}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      {erro && (
        <p className="aviso aviso-atencao" role="alert">
          {erro}
        </p>
      )}
    </li>
  );
}

export function VagasDaEmpresa() {
  const { conta, recarregarConta } = usePainel();
  const parametros = useSearchParams();
  const publicada = parametros.get("publicada");
  const salva = parametros.get("salva");
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const avisoRef = useRef<HTMLParagraphElement>(null);
  const hoje = diaEmBrasilia();

  const aplicar = useCallback((resultado: { dados: Dados } | { erro: string }) => {
    if ("erro" in resultado) {
      setErro(resultado.erro);
      return;
    }
    setErro(null);
    setDados(resultado.dados);
  }, []);

  const carregar = useCallback(async () => aplicar(await buscarVagas()), [aplicar]);

  useEffect(() => {
    let ativo = true;
    buscarVagas().then((resultado) => {
      if (ativo) aplicar(resultado);
    });
    return () => {
      ativo = false;
    };
  }, [aplicar]);

  useEffect(() => {
    if (aviso) avisoRef.current?.focus();
  }, [aviso]);

  async function aoMudar(texto: string) {
    setAviso(texto);
    await Promise.all([carregar(), recarregarConta()]);
  }

  const noAr = dados?.vagas.filter((v) => situacaoDaVaga(v, hoje) === "no_ar") ?? [];
  const foraDoAr = dados?.vagas.filter((v) => situacaoDaVaga(v, hoje) !== "no_ar") ?? [];
  const temCuradas = dados?.vagas.some((v) => v.origem === "curada") ?? false;
  const zero = { visualizacoes: 0, cliques: 0 };

  function lista(vagas: VagaDaLista[]) {
    return (
      <ul className="grid gap-4 min-[900px]:grid-cols-2">
        {vagas.map((vaga) => (
          <CartaoDaVaga
            key={vaga.id}
            vaga={vaga}
            cidade={dados?.cidades.get(vaga.cidade_id) ?? ""}
            numeros={dados?.numeros.get(vaga.id) ?? zero}
            hoje={hoje}
            aoMudar={(texto) => void aoMudar(texto)}
          />
        ))}
      </ul>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-tight font-extrabold text-white min-[700px]:text-[34px]">Suas vagas</h1>

      {publicada && SLUG.test(publicada) && !aviso && (
        <p className="aviso" role="status">
          <strong>Vaga publicada!</strong> Ela já está no site.{" "}
          <Link href={`/vagas/${publicada}`} prefetch={false} target="_blank" className="font-bold">
            Ver a vaga
          </Link>
        </p>
      )}
      {salva && SLUG.test(salva) && !aviso && (
        <p className="aviso" role="status">
          <strong>Alterações salvas.</strong> Elas já aparecem no site.{" "}
          <Link href={`/vagas/${salva}`} prefetch={false} target="_blank" className="font-bold">
            Ver a vaga
          </Link>
        </p>
      )}
      {aviso && (
        <p ref={avisoRef} tabIndex={-1} className="aviso outline-none" role="status">
          {aviso}
        </p>
      )}

      <section className="cartao flex flex-col gap-3 p-5 min-[700px]:flex-row min-[700px]:items-center min-[700px]:justify-between min-[700px]:p-6">
        <div className="flex flex-col gap-1">
          <p className="text-xl font-extrabold text-white" data-teste="vagas-no-ar">
            Vagas no ar: {conta.vagasNoAr} de {conta.limite}
          </p>
          {temCuradas && <p className="ajuda">As vagas cadastradas pela Sudoeste Tech não entram nessa conta.</p>}
        </div>
        <Link className="botao botao-cheio" href="/painel/vaga" prefetch={false}>
          Nova vaga
        </Link>
      </section>

      {erro && (
        <div className="aviso aviso-atencao flex flex-col items-start gap-3" role="alert">
          <p>{erro}</p>
          <button type="button" className="botao botao-contorno botao-pequeno" onClick={() => void carregar()}>
            Tentar de novo
          </button>
        </div>
      )}

      {!dados && !erro && (
        <p className="text-apoio" role="status">
          Carregando as vagas…
        </p>
      )}

      {dados && (
        <>
          <section aria-labelledby="vagas-no-ar" className="flex flex-col gap-3">
            <h2 id="vagas-no-ar" className="titulo-secao">
              No ar ({noAr.length})
            </h2>
            {noAr.length ? (
              lista(noAr)
            ) : (
              <p className="text-apoio">Nenhuma vaga no ar agora. Clique em “Nova vaga” para publicar.</p>
            )}
          </section>

          {foraDoAr.length > 0 && (
            <section aria-labelledby="vagas-fora-do-ar" className="flex flex-col gap-3">
              <h2 id="vagas-fora-do-ar" className="titulo-secao">
                Fora do ar ({foraDoAr.length})
              </h2>
              <p className="ajuda">
                Vaga encerrada ou expirada não volta ao ar. Para anunciar de novo, use “Duplicar”: o formulário abre
                preenchido.
              </p>
              {lista(foraDoAr)}
            </section>
          )}
        </>
      )}
    </div>
  );
}
