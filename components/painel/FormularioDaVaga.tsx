"use client";

// Formulário da vaga no painel (/painel/vaga):
//   /painel/vaga                 vaga nova
//   /painel/vaga?editar=<id>     editar uma vaga no ar (vai ao ar na hora, sem aprovação)
//   /painel/vaga?duplicar=<id>   vaga nova, com o formulário preenchido (decisão 6)
//
// Antes de abrir o formulário de vaga nova, o painel pergunta ao banco se
// ainda cabe uma vaga (rpc checar_limite_de_vagas). No limite, aparece só a
// mensagem dos requisitos, e o banco registra a tentativa. A trava de verdade
// continua no banco: publicar além do limite é barrado do mesmo jeito.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { SITE } from "@/lib/config";
import { diaEmBrasilia, formatarData } from "@/lib/datas";
import {
  COLUNAS_DA_VAGA,
  FORMULARIO_VAZIO,
  LIMITES,
  MAXIMO_AREAS_SECUNDARIAS,
  MAXIMO_DIAS_NO_AR,
  completarLinkDeCandidatura,
  dadosDaVagaParaOBanco,
  formularioDaVaga,
  mensagemDoErro,
  opcoesDaLista,
  situacaoDaVaga,
  somarDias,
  validarVaga,
  type ErrosDaVaga,
  type FormularioVaga,
  type ItemDaLista,
  type VagaDoPainel,
} from "@/lib/painel";
import { supabaseNoNavegador } from "@/lib/supabase-navegador";
import { usePainel } from "./AreaDaEmpresa";

type Modo = { tipo: "nova" } | { tipo: "editar"; id: string } | { tipo: "duplicar"; id: string };

type Listas = {
  areas: ItemDaLista[];
  niveis: ItemDaLista[];
  contratos: ItemDaLista[];
  modalidades: (ItemDaLista & { remota: boolean })[];
  cidades: (ItemDaLista & { uf: string })[];
};

type Carga =
  | { estado: "carregando" }
  | { estado: "erro"; mensagem: string }
  | { estado: "limite"; mensagem: string }
  | { estado: "nao_encontrada" }
  | { estado: "nao_editavel"; vaga: VagaDoPainel; motivo: "fora_do_ar" | "curada" }
  | { estado: "pronto"; listas: Listas; vaga: VagaDoPainel | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ordem dos campos na tela: o primeiro com erro recebe o foco. */
const ORDEM: (keyof FormularioVaga)[] = [
  "cargo", "areaPrincipal", "areasSecundarias", "niveis", "contratos", "modalidades", "cidade",
  "atividades", "requisitos", "beneficios", "salarioMin", "salarioMax", "link", "comoSeCandidatar",
  "encerraEm", "observacao",
];

/** A mensagem do limite vem do banco; o e-mail vira link. */
function MensagemDoLimite({ mensagem }: { mensagem: string }) {
  const partes = mensagem.split(SITE.email);
  return (
    <>
      {partes.map((parte, i) => (
        <span key={i}>
          {parte}
          {i < partes.length - 1 && (
            <a className="font-bold" href={`mailto:${SITE.email}`}>
              {SITE.email}
            </a>
          )}
        </span>
      ))}
    </>
  );
}

function Titulo({ children }: { children: React.ReactNode }) {
  return <h1 className="text-[28px] leading-tight font-extrabold text-white min-[700px]:text-[34px]">{children}</h1>;
}

function Opcional() {
  return <span className="font-medium text-apoio"> (opcional)</span>;
}

// ---------------------------------------------------------------------
// Peças do formulário
// ---------------------------------------------------------------------

function CampoDeTexto({
  campo,
  rotulo,
  opcional,
  ajuda,
  erro,
  valor,
  limite,
  longo,
  aoMudar,
  aoSair,
  ...resto
}: {
  campo: keyof FormularioVaga;
  rotulo: string;
  opcional?: boolean;
  ajuda?: React.ReactNode;
  erro?: string;
  valor: string;
  limite: number;
  longo?: boolean;
  aoMudar: (valor: string) => void;
  aoSair?: (valor: string) => void;
} & Pick<React.InputHTMLAttributes<HTMLInputElement>, "inputMode" | "placeholder" | "autoComplete" | "type" | "min" | "max">) {
  const id = useId();
  const comum = {
    id,
    "data-campo": campo,
    className: "campo",
    value: valor,
    maxLength: limite,
    "aria-invalid": Boolean(erro),
    "aria-describedby": ajuda || erro ? `${id}-ajuda` : undefined,
    onBlur: aoSair ? (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => aoSair(e.target.value) : undefined,
  };
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="rotulo">
        <span>
          {rotulo}
          {opcional && <Opcional />}
        </span>
      </label>
      {longo ? (
        <textarea {...comum} rows={6} onChange={(e) => aoMudar(e.target.value)} />
      ) : (
        <input {...comum} {...resto} onChange={(e) => aoMudar(e.target.value)} />
      )}
      {(ajuda || erro || longo) && (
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
      )}
    </div>
  );
}

function GrupoDeOpcoes({
  campo,
  legenda,
  opcional,
  ajuda,
  erro,
  itens,
  marcados,
  maximo,
  aoMudar,
}: {
  campo: keyof FormularioVaga;
  legenda: string;
  opcional?: boolean;
  ajuda?: React.ReactNode;
  erro?: string;
  itens: ItemDaLista[];
  marcados: string[];
  maximo?: number;
  aoMudar: (marcados: string[]) => void;
}) {
  const id = useId();
  const cheio = maximo !== undefined && marcados.length >= maximo;
  return (
    <fieldset data-campo={campo} className="flex flex-col gap-1" aria-describedby={ajuda || erro ? `${id}-ajuda` : undefined}>
      <legend className="rotulo mb-1">
        <span>
          {legenda}
          {opcional && <Opcional />}
        </span>
      </legend>
      <div className="grid grid-cols-1 gap-x-5 min-[500px]:grid-cols-2 min-[900px]:grid-cols-3">
        {itens.map((item) => {
          const marcado = marcados.includes(item.id);
          return (
            <label key={item.id} className={`opcao ${cheio && !marcado ? "opacity-50" : ""}`}>
              <input
                type="checkbox"
                checked={marcado}
                disabled={cheio && !marcado}
                aria-invalid={Boolean(erro)}
                onChange={(e) =>
                  aoMudar(e.target.checked ? [...marcados, item.id] : marcados.filter((m) => m !== item.id))
                }
              />
              {item.nome}
            </label>
          );
        })}
      </div>
      {(ajuda || erro) && (
        <span id={`${id}-ajuda`} className={erro ? "erro-campo" : "ajuda"}>
          {erro ?? ajuda}
        </span>
      )}
    </fieldset>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-5 border-t border-borda pt-5 first:border-t-0 first:pt-0">
      <h2 className="titulo-secao">{titulo}</h2>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------
// O formulário
// ---------------------------------------------------------------------

function EditorDaVaga({ modo, listas, vaga }: { modo: Modo; listas: Listas; vaga: VagaDoPainel | null }) {
  const router = useRouter();
  const { recarregarConta } = usePainel();
  const id = useId();
  const formulario = useRef<HTMLFormElement>(null);
  const falhaRef = useRef<HTMLDivElement>(null);
  const hoje = diaEmBrasilia();
  const editando = modo.tipo === "editar";
  // Na edição, o prazo máximo conta da publicação; na vaga nova, de hoje.
  const publicadaEm = editando && vaga ? diaEmBrasilia(vaga.publicada_em) : hoje;
  const ultimoDia = somarDias(publicadaEm, MAXIMO_DIAS_NO_AR);

  const [f, setF] = useState<FormularioVaga>(() =>
    vaga ? formularioDaVaga(vaga, editando ? "editar" : "duplicar") : FORMULARIO_VAZIO,
  );
  const [erros, setErros] = useState<ErrosDaVaga>({});
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<React.ReactNode>(null);

  useEffect(() => {
    if (falha) falhaRef.current?.focus();
  }, [falha]);

  function mudar<K extends keyof FormularioVaga>(campo: K, valor: FormularioVaga[K]) {
    setF((atual) => ({ ...atual, [campo]: valor }));
    if (erros[campo]) setErros((atual) => ({ ...atual, [campo]: undefined }));
  }

  const areas = opcoesDaLista(listas.areas, [f.areaPrincipal, ...f.areasSecundarias]);
  const secundarias = areas.filter((a) => a.id !== f.areaPrincipal);
  const niveis = opcoesDaLista(listas.niveis, f.niveis);
  const contratos = opcoesDaLista(listas.contratos, f.contratos);
  const modalidades = opcoesDaLista(listas.modalidades, f.modalidades);
  const cidades = opcoesDaLista(listas.cidades, [f.cidade]);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFalha(null);
    const completo = { ...f, link: completarLinkDeCandidatura(f.link) };
    setF(completo);
    const encontrados = validarVaga(completo, { hoje, publicadaEm, curada: false });
    setErros(encontrados);
    const primeiro = ORDEM.find((campo) => encontrados[campo]);
    if (primeiro) {
      const alvo = formulario.current?.querySelector<HTMLElement>(`[data-campo="${primeiro}"]`);
      const foco = alvo?.matches("fieldset") ? alvo.querySelector<HTMLElement>("input:not([disabled])") : alvo;
      foco?.focus();
      if (alvo?.matches("fieldset")) alvo.scrollIntoView({ block: "center" });
      return;
    }

    setEnviando(true);
    const supabase = supabaseNoNavegador();
    const dados = dadosDaVagaParaOBanco(completo);

    if (editando && vaga) {
      const { data, error } = await supabase.from("vagas").update(dados).eq("id", vaga.id).select("slug").maybeSingle();
      if (error || !data) {
        setEnviando(false);
        setFalha(error ? mensagemDoErro(error) : "Não conseguimos salvar. Atualize a página e tente de novo.");
        return;
      }
      await recarregarConta();
      router.push(`/painel?salva=${encodeURIComponent(data.slug as string)}`);
      return;
    }

    const { data, error } = await supabase.rpc("publicar_vaga", { dados });
    const resposta = data as { ok: boolean; slug?: string; mensagem?: string } | null;
    if (error || !resposta) {
      setEnviando(false);
      setFalha(mensagemDoErro(error));
      return;
    }
    if (!resposta.ok) {
      // Bateu no limite entre abrir o formulário e publicar (ex.: outra aba).
      setEnviando(false);
      setFalha(<MensagemDoLimite mensagem={resposta.mensagem ?? ""} />);
      return;
    }
    await recarregarConta();
    router.push(`/painel?publicada=${encodeURIComponent(resposta.slug ?? "")}`);
  }

  return (
    <form ref={formulario} onSubmit={enviar} noValidate className="cartao flex flex-col gap-6 p-5 min-[700px]:p-8">
      <Secao titulo="A vaga">
        <CampoDeTexto
          campo="cargo"
          rotulo="Cargo"
          valor={f.cargo}
          limite={LIMITES.cargo}
          erro={erros.cargo}
          ajuda="Como aparece no título da vaga (ex.: Analista de Suporte Júnior)."
          aoMudar={(v) => mudar("cargo", v)}
        />

        <div className="flex flex-col gap-1.5">
          <label className="rotulo" htmlFor={`${id}-area`}>
            Área principal
          </label>
          <select
            id={`${id}-area`}
            data-campo="areaPrincipal"
            className="campo"
            value={f.areaPrincipal}
            aria-invalid={Boolean(erros.areaPrincipal)}
            aria-describedby={erros.areaPrincipal ? `${id}-area-erro` : undefined}
            onChange={(e) => {
              const nova = e.target.value;
              mudar("areaPrincipal", nova);
              // A área principal não pode repetir como secundária.
              if (f.areasSecundarias.includes(nova)) mudar("areasSecundarias", f.areasSecundarias.filter((a) => a !== nova));
            }}
          >
            <option value="">Escolha a área</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nome}
              </option>
            ))}
          </select>
          {erros.areaPrincipal && (
            <span id={`${id}-area-erro`} className="erro-campo">
              {erros.areaPrincipal}
            </span>
          )}
        </div>

        <GrupoDeOpcoes
          campo="areasSecundarias"
          legenda={`Áreas secundárias, até ${MAXIMO_AREAS_SECUNDARIAS}`}
          opcional
          itens={secundarias}
          marcados={f.areasSecundarias}
          maximo={MAXIMO_AREAS_SECUNDARIAS}
          erro={erros.areasSecundarias}
          ajuda="Só ajudam a vaga a aparecer na busca. Não aparecem no card."
          aoMudar={(v) => mudar("areasSecundarias", v)}
        />

        <GrupoDeOpcoes
          campo="niveis"
          legenda="Nível"
          itens={niveis}
          marcados={f.niveis}
          erro={erros.niveis}
          ajuda="Pode marcar mais de um (ex.: Júnior e Pleno)."
          aoMudar={(v) => mudar("niveis", v)}
        />
        <GrupoDeOpcoes
          campo="contratos"
          legenda="Contrato"
          itens={contratos}
          marcados={f.contratos}
          erro={erros.contratos}
          ajuda="Pode marcar mais de um (ex.: CLT e PJ)."
          aoMudar={(v) => mudar("contratos", v)}
        />
        <GrupoDeOpcoes
          campo="modalidades"
          legenda="Modalidade"
          itens={modalidades}
          marcados={f.modalidades}
          erro={erros.modalidades}
          ajuda="Pode marcar mais de uma (ex.: Presencial e Híbrido)."
          aoMudar={(v) => mudar("modalidades", v)}
        />

        <div className="flex flex-col gap-1.5">
          <label className="rotulo" htmlFor={`${id}-cidade`}>
            Cidade
          </label>
          <select
            id={`${id}-cidade`}
            data-campo="cidade"
            className="campo"
            value={f.cidade}
            aria-invalid={Boolean(erros.cidade)}
            aria-describedby={`${id}-cidade-ajuda`}
            onChange={(e) => mudar("cidade", e.target.value)}
          >
            <option value="">Escolha a cidade</option>
            {cidades.map((c) => (
              <option key={c.id} value={c.id}>
                {c.uf === "PR" ? c.nome : `${c.nome} (${c.uf})`}
              </option>
            ))}
          </select>
          <span id={`${id}-cidade-ajuda`} className={erros.cidade ? "erro-campo" : "ajuda"}>
            {erros.cidade ?? (
              <>
                Na vaga só remota, escolha a cidade da empresa. Sua cidade não está na lista? Peça a inclusão pelo
                e-mail{" "}
                <a className="font-bold" href={`mailto:${SITE.email}`}>
                  {SITE.email}
                </a>
                .
              </>
            )}
          </span>
        </div>
      </Secao>

      <Secao titulo="Detalhes">
        <CampoDeTexto
          campo="atividades"
          rotulo="Atividades"
          longo
          valor={f.atividades}
          limite={LIMITES.atividades}
          erro={erros.atividades}
          ajuda="Uma por linha: no site, cada linha vira um tópico."
          aoMudar={(v) => mudar("atividades", v)}
        />
        <CampoDeTexto
          campo="requisitos"
          rotulo="Requisitos"
          longo
          valor={f.requisitos}
          limite={LIMITES.requisitos}
          erro={erros.requisitos}
          ajuda="Um por linha, com as tecnologias: a busca do site procura nelas."
          aoMudar={(v) => mudar("requisitos", v)}
        />
        <CampoDeTexto
          campo="beneficios"
          rotulo="Benefícios"
          opcional
          longo
          valor={f.beneficios}
          limite={LIMITES.beneficios}
          erro={erros.beneficios}
          ajuda="Um por linha."
          aoMudar={(v) => mudar("beneficios", v)}
        />

        <fieldset data-campo="salario" className="flex flex-col gap-1" aria-describedby={`${id}-ajuda`}>
          <legend className="rotulo mb-1">
            <span>
              Salário
              <Opcional />
            </span>
          </legend>
          <div className="flex flex-col gap-x-5 min-[700px]:flex-row">
            {(
              [
                ["nao_informado", "Não informar"],
                ["a_combinar", "A combinar"],
                ["faixa", "Informar o valor"],
              ] as const
            ).map(([valor, nome]) => (
              <label key={valor} className="opcao">
                <input
                  type="radio"
                  name={`${id}-salario`}
                  checked={f.salario === valor}
                  onChange={() => {
                    mudar("salario", valor);
                    setErros((atual) => ({ ...atual, salarioMin: undefined, salarioMax: undefined }));
                  }}
                />
                {nome}
              </label>
            ))}
          </div>
          {f.salario === "faixa" && (
            <div className="mt-2 grid gap-4 min-[500px]:grid-cols-2">
              <CampoDeTexto
                campo="salarioMin"
                rotulo="De (R$ por mês)"
                valor={f.salarioMin}
                limite={15}
                inputMode="decimal"
                placeholder="3.000"
                erro={erros.salarioMin}
                aoMudar={(v) => mudar("salarioMin", v)}
              />
              <CampoDeTexto
                campo="salarioMax"
                rotulo="Até (R$ por mês)"
                valor={f.salarioMax}
                limite={15}
                inputMode="decimal"
                placeholder="4.500"
                erro={erros.salarioMax}
                aoMudar={(v) => mudar("salarioMax", v)}
              />
            </div>
          )}
          <span id={`${id}-ajuda`} className="ajuda">
            {f.salario === "faixa"
              ? "Valor mensal em reais. Pode preencher só um dos dois (ex.: “a partir de”)."
              : "Vagas com salário informado costumam receber mais candidatos."}
          </span>
        </fieldset>

        <label className="opcao">
          <input type="checkbox" checked={f.pcd} onChange={(e) => mudar("pcd", e.target.checked)} />
          Vaga também aberta a pessoas com deficiência (PcD)
        </label>
      </Secao>

      <Secao titulo="Candidatura e prazo">
        <CampoDeTexto
          campo="link"
          rotulo="Link de candidatura"
          valor={f.link}
          limite={LIMITES.link}
          inputMode="url"
          autoComplete="off"
          placeholder="https://"
          erro={erros.link}
          ajuda="O endereço da vaga no site da empresa ou o e-mail que recebe os currículos."
          aoMudar={(v) => mudar("link", v)}
          aoSair={(v) => mudar("link", completarLinkDeCandidatura(v))}
        />
        <CampoDeTexto
          campo="comoSeCandidatar"
          rotulo="Como se candidatar"
          opcional
          longo
          valor={f.comoSeCandidatar}
          limite={LIMITES.comoSeCandidatar}
          erro={erros.comoSeCandidatar}
          ajuda="Um passo por linha (ex.: mande o currículo com o assunto “Vaga de Suporte”)."
          aoMudar={(v) => mudar("comoSeCandidatar", v)}
        />
        <CampoDeTexto
          campo="encerraEm"
          rotulo="Data de encerramento"
          type="date"
          min={hoje}
          max={ultimoDia}
          valor={f.encerraEm}
          limite={10}
          erro={erros.encerraEm}
          ajuda={`A vaga fica no site até o fim desse dia. No máximo ${MAXIMO_DIAS_NO_AR} dias depois da publicação (até ${formatarData(ultimoDia)}).`}
          aoMudar={(v) => mudar("encerraEm", v)}
        />
        <CampoDeTexto
          campo="observacao"
          rotulo="Observação"
          opcional
          longo
          valor={f.observacao}
          limite={LIMITES.observacao}
          erro={erros.observacao}
          ajuda="Aparece no fim da página da vaga."
          aoMudar={(v) => mudar("observacao", v)}
        />
      </Secao>

      {falha && (
        <div ref={falhaRef} tabIndex={-1} className="aviso aviso-atencao outline-none" role="alert">
          {falha}
        </div>
      )}

      <div className="flex flex-col gap-3 border-t border-borda pt-5 min-[700px]:flex-row min-[700px]:items-center">
        <button type="submit" className="botao botao-cheio" disabled={enviando}>
          {enviando ? "Enviando…" : editando ? "Salvar alterações" : "Publicar vaga"}
        </button>
        <Link className="link-seta justify-center" href="/painel">
          Cancelar e voltar
        </Link>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------
// Carregamento: limite, listas e a vaga (na edição e na cópia)
// ---------------------------------------------------------------------

function FormularioDaVaga({ modo }: { modo: Modo }) {
  const [lida, setCarga] = useState<Carga>({ estado: "carregando" });
  const iniciou = useRef(false);
  const idInvalido = modo.tipo !== "nova" && !UUID.test(modo.id);
  const carga: Carga = idInvalido ? { estado: "nao_encontrada" } : lida;

  useEffect(() => {
    // Uma vez só: checar o limite registra a tentativa no banco.
    if (idInvalido || iniciou.current) return;
    iniciou.current = true;

    async function carregar() {
      const supabase = supabaseNoNavegador();
      if (modo.tipo !== "editar") {
        const { data, error } = await supabase.rpc("checar_limite_de_vagas");
        const limite = data as { ok: boolean; mensagem?: string } | null;
        if (error || !limite) {
          setCarga({ estado: "erro", mensagem: mensagemDoErro(error) });
          return;
        }
        if (!limite.ok) {
          setCarga({ estado: "limite", mensagem: limite.mensagem ?? "" });
          return;
        }
      }

      const ordem = { ascending: true };
      const [areas, niveis, contratos, modalidades, cidades, vaga] = await Promise.all([
        supabase.from("areas").select("id,nome,ativo").order("ordem", ordem).order("nome", ordem),
        supabase.from("niveis").select("id,nome,ativo").order("ordem", ordem).order("nome", ordem),
        supabase.from("contratos").select("id,nome,ativo").order("ordem", ordem).order("nome", ordem),
        supabase.from("modalidades").select("id,nome,ativo,remota").order("ordem", ordem).order("nome", ordem),
        supabase.from("cidades").select("id,nome,uf,ativo").order("nome", ordem),
        modo.tipo === "nova"
          ? Promise.resolve({ data: null, error: null })
          : supabase.from("vagas").select(COLUNAS_DA_VAGA).eq("id", modo.id).maybeSingle(),
      ]);
      const falha = areas.error ?? niveis.error ?? contratos.error ?? modalidades.error ?? cidades.error ?? vaga.error;
      if (falha) {
        setCarga({ estado: "erro", mensagem: mensagemDoErro(falha) });
        return;
      }
      const original = (vaga.data as VagaDoPainel | null) ?? null;
      if (modo.tipo !== "nova" && !original) {
        setCarga({ estado: "nao_encontrada" });
        return;
      }
      if (modo.tipo === "editar" && original) {
        if (situacaoDaVaga(original, diaEmBrasilia()) !== "no_ar") {
          setCarga({ estado: "nao_editavel", vaga: original, motivo: "fora_do_ar" });
          return;
        }
        if (original.origem === "curada") {
          setCarga({ estado: "nao_editavel", vaga: original, motivo: "curada" });
          return;
        }
      }
      setCarga({
        estado: "pronto",
        listas: {
          areas: areas.data as ItemDaLista[],
          niveis: niveis.data as ItemDaLista[],
          contratos: contratos.data as ItemDaLista[],
          modalidades: modalidades.data as Listas["modalidades"],
          cidades: cidades.data as Listas["cidades"],
        },
        vaga: original,
      });
    }
    void carregar();
  }, [modo, idInvalido]);

  const titulo = modo.tipo === "editar" ? "Editar vaga" : modo.tipo === "duplicar" ? "Duplicar vaga" : "Nova vaga";
  const voltar = (
    <Link className="link-seta self-start" href="/painel">
      Voltar para as vagas
    </Link>
  );

  if (carga.estado === "carregando") {
    return (
      <div className="flex flex-col gap-4">
        <Titulo>{titulo}</Titulo>
        <p className="text-apoio" role="status">
          Carregando…
        </p>
      </div>
    );
  }
  if (carga.estado !== "pronto") {
    let texto: React.ReactNode;
    if (carga.estado === "limite") texto = <MensagemDoLimite mensagem={carga.mensagem} />;
    else if (carga.estado === "erro") texto = carga.mensagem;
    else if (carga.estado === "nao_encontrada") texto = "Não encontramos esta vaga entre as da sua empresa.";
    else if (carga.motivo === "curada") {
      texto = (
        <>
          A vaga <strong>{carga.vaga.cargo}</strong> foi cadastrada pela Sudoeste Tech e não pode ser editada pela
          empresa. Você pode encerrar a vaga ou usar “Duplicar” para publicar uma nova com o texto que quiser.
        </>
      );
    } else {
      texto = (
        <>
          A vaga <strong>{carga.vaga.cargo}</strong> já saiu do ar e não pode mais ser alterada. Para anunciar de novo,
          use “Duplicar”: o formulário abre preenchido.
        </>
      );
    }
    return (
      <div className="flex flex-col gap-4">
        <Titulo>{titulo}</Titulo>
        <p className="aviso aviso-atencao" role="alert">
          {texto}
        </p>
        {carga.estado === "nao_editavel" && (
          <Link className="botao botao-contorno self-start" href={`/painel/vaga?duplicar=${carga.vaga.id}`} prefetch={false}>
            Duplicar esta vaga
          </Link>
        )}
        {voltar}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Titulo>{titulo}</Titulo>
      <p className="max-w-[760px] text-apoio">
        {modo.tipo === "editar"
          ? "As mudanças vão ao ar assim que você salvar. O link da vaga continua o mesmo."
          : modo.tipo === "duplicar"
            ? `O formulário veio preenchido com os dados de “${carga.vaga?.cargo ?? ""}”. Confira tudo e escolha a data de encerramento: a cópia vai ao ar como uma vaga nova, com link próprio.`
            : "A vaga vai ao ar assim que você publicar, sem esperar aprovação."}
      </p>
      <div className="max-w-[860px]">
        <EditorDaVaga modo={modo} listas={carga.listas} vaga={carga.vaga} />
      </div>
    </div>
  );
}

/** Lê o modo do endereço e recria o formulário quando ele muda. */
export function PaginaDaVaga() {
  const parametros = useSearchParams();
  const editar = parametros.get("editar");
  const duplicar = parametros.get("duplicar");
  const modo: Modo = editar
    ? { tipo: "editar", id: editar }
    : duplicar
      ? { tipo: "duplicar", id: duplicar }
      : { tipo: "nova" };
  const chave = modo.tipo === "nova" ? "nova" : `${modo.tipo}:${modo.id}`;
  return <FormularioDaVaga key={chave} modo={modo} />;
}
