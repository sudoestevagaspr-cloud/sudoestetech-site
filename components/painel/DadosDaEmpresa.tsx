"use client";

// Dados da empresa no painel (/painel/empresa): logo, perfil e exclusão da conta.
//
// A empresa altera só logo, descrição, site, LinkedIn, Instagram e telefone.
// CNPJ, razão social, nome fantasia e e-mail aparecem travados: quem barra a
// mudança é o gatilho do banco (Fase 1), não esta tela.

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { LogoEmpresa } from "@/components/LogoEmpresa";
import { formatarCnpj } from "@/lib/cnpj";
import { SITE, urlDoLogo } from "@/lib/config";
import { caminhoDoLogo, conferirArquivoDeLogo, prepararLogo, type LogoPronto } from "@/lib/logo";
import {
  LIMITES,
  completarEndereco,
  completarInstagram,
  formatarTelefone,
  mensagemDoErro,
  validarEmpresa,
  type DadosEditaveis,
  type ErrosDaEmpresa,
} from "@/lib/painel";
import { supabaseNoNavegador } from "@/lib/supabase-navegador";
import { iniciais } from "@/lib/texto";
import { usePainel } from "./AreaDaEmpresa";

type Empresa = {
  id: string;
  nome_fantasia: string;
  razao_social: string | null;
  cnpj: string | null;
  email_contato: string | null;
  telefone: string | null;
  descricao: string | null;
  site: string | null;
  linkedin: string | null;
  instagram: string | null;
  logo_path: string | null;
};

const COLUNAS = "id,nome_fantasia,razao_social,cnpj,email_contato,telefone,descricao,site,linkedin,instagram,logo_path";
const PALAVRA_DE_CONFIRMACAO = "EXCLUIR";

async function buscarEmpresa(id: string): Promise<{ empresa: Empresa } | { erro: string }> {
  const { data, error } = await supabaseNoNavegador().from("empresas").select(COLUNAS).eq("id", id).maybeSingle();
  if (error || !data) return { erro: error ? mensagemDoErro(error) : "Não encontramos os dados da empresa." };
  return { empresa: data as Empresa };
}

function editaveis(e: Empresa): DadosEditaveis {
  return {
    descricao: e.descricao ?? "",
    site: e.site ?? "",
    linkedin: e.linkedin ?? "",
    instagram: e.instagram ?? "",
    telefone: e.telefone ?? "",
  };
}

function Travado({ rotulo, valor }: { rotulo: string; valor: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="rotulo">
        {rotulo}
      </label>
      <input id={id} className="campo" readOnly value={valor || "—"} />
    </div>
  );
}

function CampoDoPerfil({
  campo,
  rotulo,
  ajuda,
  erro,
  valor,
  limite,
  longo,
  aoMudar,
  aoSair,
  ...resto
}: {
  campo: keyof DadosEditaveis;
  rotulo: string;
  ajuda?: React.ReactNode;
  erro?: string;
  valor: string;
  limite: number;
  longo?: boolean;
  aoMudar: (valor: string) => void;
  aoSair?: (valor: string) => void;
} & Pick<React.InputHTMLAttributes<HTMLInputElement>, "inputMode" | "placeholder" | "autoComplete" | "type">) {
  const id = useId();
  const comum = {
    id,
    "data-campo": campo,
    className: "campo",
    value: valor,
    maxLength: limite,
    "aria-invalid": Boolean(erro),
    "aria-describedby": `${id}-ajuda`,
    onBlur: aoSair ? (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => aoSair(e.target.value) : undefined,
  };
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="rotulo">
        {rotulo}
      </label>
      {longo ? (
        <textarea {...comum} rows={5} onChange={(e) => aoMudar(e.target.value)} />
      ) : (
        <input {...comum} {...resto} onChange={(e) => aoMudar(e.target.value)} />
      )}
      <div className="flex items-start justify-between gap-3">
        <span id={`${id}-ajuda`} className={erro ? "erro-campo" : "ajuda"}>
          {erro ?? ajuda}
        </span>
        {longo && (
          <span className="ajuda shrink-0 tabular-nums" aria-hidden="true">
            {valor.length.toLocaleString("pt-BR")}/{limite.toLocaleString("pt-BR")}
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Logo
// ---------------------------------------------------------------------

function SecaoDoLogo({ empresa, aoMudar }: { empresa: Empresa; aoMudar: () => Promise<void> }) {
  const [pronto, setPronto] = useState<LogoPronto | null>(null);
  const [previa, setPrevia] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const seletor = useRef<HTMLInputElement>(null);
  const atual = urlDoLogo(empresa.logo_path);

  // A prévia usa um endereço temporário (blob:) que precisa ser liberado.
  useEffect(() => {
    return () => {
      if (previa) URL.revokeObjectURL(previa);
    };
  }, [previa]);

  function limparEscolha() {
    setPronto(null);
    setPrevia(null);
    if (seletor.current) seletor.current.value = "";
  }

  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    setErro(null);
    setAviso(null);
    if (!arquivo) return;
    const problema = conferirArquivoDeLogo(arquivo);
    if (problema) {
      setErro(problema);
      limparEscolha();
      return;
    }
    setPreparando(true);
    try {
      const novo = await prepararLogo(arquivo);
      setPronto(novo);
      setPrevia(URL.createObjectURL(novo.arquivo));
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não conseguimos abrir esta imagem. Tente outra.");
      limparEscolha();
    } finally {
      setPreparando(false);
    }
  }

  async function salvar() {
    if (!pronto) return;
    setSalvando(true);
    setErro(null);
    const supabase = supabaseNoNavegador();
    const caminho = caminhoDoLogo(empresa.id, pronto.extensao);
    // 1. Envia o arquivo novo, com nome novo (o antigo continua no ar até o passo 2).
    const envio = await supabase.storage.from("logos").upload(caminho, pronto.arquivo, {
      contentType: pronto.tipo,
      cacheControl: "31536000",
      upsert: false,
    });
    if (envio.error) {
      setSalvando(false);
      setErro("Não conseguimos enviar o logo. Tente de novo em alguns minutos.");
      return;
    }
    // 2. Aponta a empresa para o arquivo novo (o banco avisa o site).
    const { error } = await supabase.from("empresas").update({ logo_path: caminho }).eq("id", empresa.id);
    if (error) {
      await supabase.storage.from("logos").remove([caminho]);
      setSalvando(false);
      setErro(mensagemDoErro(error));
      return;
    }
    // 3. Apaga o arquivo antigo, que ninguém mais usa.
    if (empresa.logo_path) await supabase.storage.from("logos").remove([empresa.logo_path]);
    setSalvando(false);
    limparEscolha();
    setAviso("Logo salvo. Ele já aparece nas suas vagas.");
    await aoMudar();
  }

  async function remover() {
    if (!empresa.logo_path) return;
    setSalvando(true);
    setErro(null);
    setAviso(null);
    const supabase = supabaseNoNavegador();
    const { error } = await supabase.from("empresas").update({ logo_path: null }).eq("id", empresa.id);
    if (error) {
      setSalvando(false);
      setErro(mensagemDoErro(error));
      return;
    }
    await supabase.storage.from("logos").remove([empresa.logo_path]);
    setSalvando(false);
    setAviso("Logo removido. As vagas mostram as iniciais da empresa no lugar.");
    await aoMudar();
  }

  const mostrado = previa ?? atual;

  return (
    <section className="cartao flex flex-col gap-4 p-5 min-[700px]:p-6" aria-labelledby="titulo-logo">
      <h2 id="titulo-logo" className="titulo-secao">
        Logo
      </h2>
      <div className="flex flex-col gap-2">
        <span className="ajuda">{previa ? "Prévia: assim o logo novo aparece nos cards." : "Assim aparece nos cards:"}</span>
        <div className="flex max-w-sm items-start gap-3 rounded-xl border border-borda bg-fundo p-4" data-teste="previa-do-logo">
          <LogoEmpresa logoUrl={mostrado} iniciais={iniciais(empresa.nome_fantasia)} />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-[17px] leading-tight font-extrabold text-white">Cargo da vaga</p>
            <p className="text-sm font-medium text-apoio">{empresa.nome_fantasia}</p>
          </div>
        </div>
      </div>

      {pronto ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="botao botao-cheio botao-pequeno" onClick={() => void salvar()} disabled={salvando}>
            {salvando ? "Salvando…" : "Salvar logo"}
          </button>
          <button type="button" className="botao botao-contorno botao-pequeno" onClick={limparEscolha} disabled={salvando}>
            Cancelar
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <label className="botao botao-contorno botao-pequeno focus-within:outline-3 focus-within:outline-amarelo">
            {preparando ? "Preparando a imagem…" : atual ? "Trocar logo" : "Enviar logo"}
            <input
              ref={seletor}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(e) => void escolher(e)}
              disabled={preparando || salvando}
            />
          </label>
          {atual && (
            <button type="button" className="botao botao-perigo botao-pequeno" onClick={() => void remover()} disabled={salvando}>
              {salvando ? "Removendo…" : "Remover logo"}
            </button>
          )}
        </div>
      )}
      <p className="ajuda">
        PNG, JPEG ou WebP, de preferência quadrado e com fundo claro ou transparente. O site reduz a imagem para no
        máximo 400 px antes de enviar.
      </p>
      {erro && (
        <p className="aviso aviso-atencao" role="alert">
          {erro}
        </p>
      )}
      {aviso && (
        <p className="aviso" role="status">
          {aviso}
        </p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------
// Perfil (descrição, site, redes e telefone)
// ---------------------------------------------------------------------

const ORDEM: (keyof DadosEditaveis)[] = ["descricao", "site", "linkedin", "instagram", "telefone"];

function SecaoDoPerfil({ empresa, aoMudar }: { empresa: Empresa; aoMudar: () => Promise<void> }) {
  const [d, setD] = useState<DadosEditaveis>(() => editaveis(empresa));
  const [erros, setErros] = useState<ErrosDaEmpresa>({});
  const [salvando, setSalvando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);

  function mudar(campo: keyof DadosEditaveis, valor: string) {
    setD((atual) => ({ ...atual, [campo]: valor }));
    setSalvo(false);
    if (erros[campo]) setErros((atual) => ({ ...atual, [campo]: undefined }));
  }

  async function salvar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFalha(null);
    setSalvo(false);
    const completo: DadosEditaveis = {
      descricao: d.descricao,
      site: completarEndereco(d.site),
      linkedin: completarEndereco(d.linkedin),
      instagram: completarInstagram(d.instagram),
      telefone: formatarTelefone(d.telefone),
    };
    setD(completo);
    const encontrados = validarEmpresa(completo);
    setErros(encontrados);
    const primeiro = ORDEM.find((campo) => encontrados[campo]);
    if (primeiro) {
      formulario.current?.querySelector<HTMLElement>(`[data-campo="${primeiro}"]`)?.focus();
      return;
    }
    setSalvando(true);
    const { data, error } = await supabaseNoNavegador()
      .from("empresas")
      .update({
        descricao: completo.descricao.trim() || null,
        site: completo.site.trim() || null,
        linkedin: completo.linkedin.trim() || null,
        instagram: completo.instagram.trim() || null,
        telefone: completo.telefone.trim() || null,
      })
      .eq("id", empresa.id)
      .select("id");
    setSalvando(false);
    if (error || !data?.length) {
      setFalha(error ? mensagemDoErro(error) : "Não conseguimos salvar. Atualize a página e tente de novo.");
      return;
    }
    setSalvo(true);
    await aoMudar();
  }

  return (
    <form
      ref={formulario}
      onSubmit={salvar}
      noValidate
      className="cartao flex flex-col gap-5 p-5 min-[700px]:p-6"
      aria-labelledby="titulo-perfil"
    >
      <h2 id="titulo-perfil" className="titulo-secao">
        Sobre a empresa
      </h2>
      <p className="ajuda -mt-2">Aparece na página de cada vaga, no quadro “Sobre a empresa”.</p>
      <CampoDoPerfil
        campo="descricao"
        rotulo="Descrição"
        longo
        valor={d.descricao}
        limite={LIMITES.descricaoEmpresa}
        erro={erros.descricao}
        ajuda="O que a empresa faz, em poucas linhas."
        aoMudar={(v) => mudar("descricao", v)}
      />
      <CampoDoPerfil
        campo="site"
        rotulo="Site"
        valor={d.site}
        limite={LIMITES.enderecoWeb}
        inputMode="url"
        placeholder="https://www.empresa.com.br"
        erro={erros.site}
        aoMudar={(v) => mudar("site", v)}
        aoSair={(v) => mudar("site", completarEndereco(v))}
      />
      <CampoDoPerfil
        campo="linkedin"
        rotulo="LinkedIn"
        valor={d.linkedin}
        limite={LIMITES.enderecoWeb}
        inputMode="url"
        placeholder="https://www.linkedin.com/company/empresa"
        erro={erros.linkedin}
        aoMudar={(v) => mudar("linkedin", v)}
        aoSair={(v) => mudar("linkedin", completarEndereco(v))}
      />
      <CampoDoPerfil
        campo="instagram"
        rotulo="Instagram"
        valor={d.instagram}
        limite={LIMITES.enderecoWeb}
        placeholder="@empresa"
        erro={erros.instagram}
        ajuda="Pode ser o @ do perfil."
        aoMudar={(v) => mudar("instagram", v)}
        aoSair={(v) => mudar("instagram", completarInstagram(v))}
      />
      <CampoDoPerfil
        campo="telefone"
        rotulo="Telefone com DDD"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        valor={d.telefone}
        limite={LIMITES.telefone}
        erro={erros.telefone}
        ajuda="Para a Sudoeste Tech falar com a empresa. Não aparece no site."
        aoMudar={(v) => mudar("telefone", v)}
        aoSair={(v) => mudar("telefone", formatarTelefone(v))}
      />
      {falha && (
        <p className="aviso aviso-atencao" role="alert">
          {falha}
        </p>
      )}
      {salvo && (
        <p className="aviso" role="status">
          Dados salvos. Eles já aparecem nas páginas das suas vagas.
        </p>
      )}
      <button type="submit" className="botao botao-cheio min-[700px]:self-start" disabled={salvando}>
        {salvando ? "Salvando…" : "Salvar dados"}
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------
// Excluir conta (LGPD)
// ---------------------------------------------------------------------

function SecaoExcluirConta({ empresa }: { empresa: Empresa }) {
  const { sair } = usePainel();
  const id = useId();
  const [aberta, setAberta] = useState(false);
  const [confirmacao, setConfirmacao] = useState("");
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const confirmado = confirmacao.trim().toUpperCase() === PALAVRA_DE_CONFIRMACAO;

  async function excluir(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!confirmado) return;
    setExcluindo(true);
    setErro(null);
    const supabase = supabaseNoNavegador();

    // 1. Logo: o banco não apaga arquivos, então o painel apaga antes (depois
    //    da exclusão, a empresa não tem mais permissão na pasta dela). Primeiro
    //    tira o logo do site, para nenhuma vaga ficar com imagem quebrada.
    if (empresa.logo_path) {
      const { error } = await supabase.from("empresas").update({ logo_path: null }).eq("id", empresa.id);
      if (error) {
        setExcluindo(false);
        setErro(mensagemDoErro(error));
        return;
      }
    }
    const { data: arquivos } = await supabase.storage.from("logos").list(empresa.id, { limit: 100 });
    if (arquivos?.length) {
      await supabase.storage.from("logos").remove(arquivos.map((a) => `${empresa.id}/${a.name}`));
    }

    // 2. Contato, perfil e login (o banco tira as vagas do ar e apaga o login).
    const { error } = await supabase.rpc("excluir_conta_empresa", { id_empresa: empresa.id });
    if (error) {
      setExcluindo(false);
      setErro(mensagemDoErro(error));
      return;
    }
    await sair("/entrar?conta=excluida");
  }

  return (
    <section className="cartao flex flex-col gap-4 border-perigo/60 p-5 min-[700px]:p-6" aria-labelledby="titulo-excluir">
      <h2 id="titulo-excluir" className="titulo-secao text-perigo">
        Excluir conta
      </h2>
      <p className="text-[15px]">
        Apaga o e-mail, o telefone, a descrição, os links, o logo e o login da empresa. Todas as vagas saem do ar na
        hora e ficam no histórico só com o nome da empresa. Não dá para desfazer: para voltar, a empresa faz um novo
        pré-cadastro.
      </p>
      {!aberta ? (
        <button type="button" className="botao botao-perigo botao-pequeno self-start" onClick={() => setAberta(true)}>
          Quero excluir a conta
        </button>
      ) : (
        <form onSubmit={excluir} className="aviso aviso-perigo flex flex-col gap-3">
          <label htmlFor={id} className="rotulo">
            Para confirmar, digite {PALAVRA_DE_CONFIRMACAO}
          </label>
          <input
            id={id}
            className="campo"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={confirmacao}
            onChange={(e) => setConfirmacao(e.target.value)}
          />
          {erro && (
            <p className="erro-campo" role="alert">
              {erro}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="botao botao-perigo botao-pequeno" disabled={!confirmado || excluindo}>
              {excluindo ? "Excluindo…" : "Excluir conta"}
            </button>
            <button
              type="button"
              className="botao botao-contorno botao-pequeno"
              onClick={() => {
                setAberta(false);
                setConfirmacao("");
              }}
              disabled={excluindo}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------

export function DadosDaEmpresa() {
  const { conta } = usePainel();
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const aplicar = useCallback((resultado: { empresa: Empresa } | { erro: string }) => {
    if ("erro" in resultado) {
      setErro(resultado.erro);
      return;
    }
    setErro(null);
    setEmpresa(resultado.empresa);
  }, []);

  const recarregar = useCallback(async () => aplicar(await buscarEmpresa(conta.empresaId)), [aplicar, conta.empresaId]);

  useEffect(() => {
    let ativo = true;
    buscarEmpresa(conta.empresaId).then((resultado) => {
      if (ativo) aplicar(resultado);
    });
    return () => {
      ativo = false;
    };
  }, [aplicar, conta.empresaId]);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] leading-tight font-extrabold text-white min-[700px]:text-[34px]">Dados da empresa</h1>
      {erro && (
        <div className="aviso aviso-atencao flex flex-col items-start gap-3" role="alert">
          <p>{erro}</p>
          <button type="button" className="botao botao-contorno botao-pequeno" onClick={() => void recarregar()}>
            Tentar de novo
          </button>
        </div>
      )}
      {!empresa && !erro && (
        <p className="text-apoio" role="status">
          Carregando…
        </p>
      )}
      {empresa && (
        <div className="grid max-w-[860px] gap-6">
          <section className="cartao flex flex-col gap-4 p-5 min-[700px]:p-6" aria-labelledby="titulo-cadastro">
            <h2 id="titulo-cadastro" className="titulo-secao">
              Cadastro
            </h2>
            <div className="grid gap-4 min-[700px]:grid-cols-2">
              <Travado rotulo="CNPJ" valor={empresa.cnpj ? formatarCnpj(empresa.cnpj) : ""} />
              <Travado rotulo="Razão social" valor={empresa.razao_social ?? ""} />
              <Travado rotulo="Nome fantasia" valor={empresa.nome_fantasia} />
              <Travado rotulo="E-mail" valor={empresa.email_contato ?? ""} />
            </div>
            <p className="ajuda">
              Para mudar estes dados, escreva para{" "}
              <a className="font-bold" href={`mailto:${SITE.email}`}>
                {SITE.email}
              </a>
              .
            </p>
          </section>
          <SecaoDoLogo empresa={empresa} aoMudar={recarregar} />
          <SecaoDoPerfil key={empresa.id} empresa={empresa} aoMudar={recarregar} />
          <SecaoExcluirConta empresa={empresa} />
        </div>
      )}
    </div>
  );
}
