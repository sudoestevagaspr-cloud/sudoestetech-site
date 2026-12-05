"use client";

// Formulário de pré-cadastro da empresa (requisitos, seção 2).
//
// - O CNPJ é conferido aqui (dígitos verificadores) e de novo no banco.
// - A razão social é buscada na BrasilAPI para evitar erro de digitação; se
//   ela não responder, a empresa digita. O pré-cadastro é aceito mesmo com o
//   CNPJ inativo na Receita: o admin vê a situação na aprovação (decisão 33).
// - Proteção contra robôs sem captcha: um campo escondido que só robô
//   preenche (plano da Fase 3). O banco aceita um pedido em análise por CNPJ.

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { enviarPreCadastro } from "@/lib/api-navegador";
import { consultarCnpj, type DadosDaReceita } from "@/lib/brasilapi";
import { cnpjValido, formatarCnpj, normalizarCnpj } from "@/lib/cnpj";
import { SITE } from "@/lib/config";
import { LIMITES, emailValido, formatarTelefone, telefoneValido } from "@/lib/painel";
import { VERSAO_DOS_TERMOS } from "@/lib/termos";

type Campos = {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  email: string;
  telefone: string;
  aceite: boolean;
};

type Erros = Partial<Record<keyof Campos, string>>;

type Consulta =
  | { estado: "parada" }
  | { estado: "buscando" }
  | { estado: "achou"; dados: DadosDaReceita }
  | { estado: "nao_achou" };

const VAZIO: Campos = { cnpj: "", razaoSocial: "", nomeFantasia: "", email: "", telefone: "", aceite: false };

function conferir(c: Campos): Erros {
  const erros: Erros = {};
  if (!normalizarCnpj(c.cnpj)) erros.cnpj = "Informe o CNPJ.";
  else if (!cnpjValido(c.cnpj)) erros.cnpj = "Confira o CNPJ: os números não batem.";
  if (!c.razaoSocial.trim()) erros.razaoSocial = "Informe a razão social.";
  if (!c.nomeFantasia.trim()) erros.nomeFantasia = "Informe o nome da empresa como deve aparecer nas vagas.";
  if (!emailValido(c.email)) erros.email = "Confira o e-mail (ex.: rh@empresa.com.br).";
  if (!telefoneValido(c.telefone.trim())) erros.telefone = "Informe o telefone com DDD (ex.: (46) 99999-0000).";
  if (!c.aceite) erros.aceite = "Para enviar, aceite os termos de uso e a política de privacidade.";
  return erros;
}

const ORDEM_DOS_CAMPOS: (keyof Campos)[] = ["cnpj", "razaoSocial", "nomeFantasia", "email", "telefone", "aceite"];

export function FormularioPreCadastro() {
  const id = useId();
  const [campos, setCampos] = useState<Campos>(VAZIO);
  const [erros, setErros] = useState<Erros>({});
  const [consulta, setConsulta] = useState<Consulta>({ estado: "parada" });
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState<string | null>(null);
  const [falha, setFalha] = useState<React.ReactNode>(null);
  const [robo, setRobo] = useState("");
  const razaoPreenchidaPelaConsulta = useRef(false);
  const cnpjConsultado = useRef<string | null>(null);
  const consultaEmAndamento = useRef<AbortController | null>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const confirmacao = useRef<HTMLDivElement>(null);

  const cnpj = normalizarCnpj(campos.cnpj);

  // Saiu da página no meio da busca: cancela.
  useEffect(() => () => consultaEmAndamento.current?.abort(), []);

  useEffect(() => {
    if (enviado) confirmacao.current?.focus();
  }, [enviado]);

  function mudar<K extends keyof Campos>(campo: K, valor: Campos[K]) {
    if (campo === "razaoSocial") razaoPreenchidaPelaConsulta.current = false;
    setCampos((atual) => ({ ...atual, [campo]: valor }));
    if (erros[campo]) setErros((atual) => ({ ...atual, [campo]: undefined }));
  }

  // Busca a razão social quando o CNPJ fica completo e válido.
  function mudarCnpj(texto: string) {
    const formatado = formatarCnpj(texto);
    mudar("cnpj", formatado);
    const novo = normalizarCnpj(formatado);
    const completo = novo.length === 14 && cnpjValido(novo);
    if (completo && novo === cnpjConsultado.current) return;
    consultaEmAndamento.current?.abort();
    consultaEmAndamento.current = null;
    cnpjConsultado.current = completo ? novo : null;
    if (!completo) {
      setConsulta({ estado: "parada" });
      return;
    }
    const cancelar = new AbortController();
    consultaEmAndamento.current = cancelar;
    setConsulta({ estado: "buscando" });
    consultarCnpj(novo, cancelar.signal).then((dados) => {
      if (cancelar.signal.aborted) return;
      consultaEmAndamento.current = null;
      if (!dados) {
        setConsulta({ estado: "nao_achou" });
        return;
      }
      setConsulta({ estado: "achou", dados });
      setCampos((atual) => {
        // Só troca a razão social se a pessoa ainda não digitou uma.
        if (atual.razaoSocial.trim() && !razaoPreenchidaPelaConsulta.current) return atual;
        razaoPreenchidaPelaConsulta.current = true;
        return { ...atual, razaoSocial: dados.razaoSocial.slice(0, LIMITES.razaoSocial) };
      });
    });
  }

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFalha(null);
    const encontrados = conferir(campos);
    setErros(encontrados);
    const primeiro = ORDEM_DOS_CAMPOS.find((c) => encontrados[c]);
    if (primeiro) {
      formulario.current?.querySelector<HTMLElement>(`[data-campo="${primeiro}"]`)?.focus();
      return;
    }

    const email = campos.email.trim().toLowerCase();
    // Campo escondido preenchido: é robô. Finge que deu certo e não envia nada.
    if (robo) {
      setEnviado(email);
      return;
    }

    setEnviando(true);
    const resultado = await enviarPreCadastro({
      cnpj,
      razao_social: campos.razaoSocial.trim(),
      nome_fantasia: campos.nomeFantasia.trim(),
      email,
      telefone: formatarTelefone(campos.telefone),
      termos_versao: VERSAO_DOS_TERMOS,
    });
    setEnviando(false);

    if (resultado.ok) {
      setEnviado(email);
      return;
    }
    if (resultado.motivo === "cnpj_em_analise") {
      setFalha(
        <>
          Já existe um pré-cadastro deste CNPJ em análise. Aguarde o nosso contato ou escreva para{" "}
          <a className="font-bold" href={`mailto:${SITE.email}`}>
            {SITE.email}
          </a>
          .
        </>,
      );
    } else if (resultado.motivo === "dados_invalidos") {
      setFalha("Algum dado não foi aceito. Confira o CNPJ, o e-mail e o telefone e tente de novo.");
    } else {
      setFalha("Não conseguimos enviar agora. Confira sua internet e tente de novo em alguns minutos.");
    }
  }

  if (enviado) {
    return (
      <div ref={confirmacao} tabIndex={-1} className="cartao flex flex-col gap-3 p-6 outline-none min-[700px]:p-8" role="status">
        <h2 className="text-[22px] font-extrabold text-white">Recebemos seu pré-cadastro!</h2>
        <p>Agora é com a gente:</p>
        <ol className="passos">
          <li>Conferimos os dados da empresa e ligamos para o telefone informado.</li>
          <li>
            Aprovado o cadastro, você recebe um e-mail em <strong className="break-all">{enviado}</strong> com um link
            para criar a senha.
          </li>
          <li>Com a senha, você entra na área da empresa e publica as vagas.</li>
        </ol>
        <p className="text-sm text-apoio">
          Se o e-mail não chegar, confira a caixa de spam. Dúvidas:{" "}
          <a className="font-bold" href={`mailto:${SITE.email}`}>
            {SITE.email}
          </a>
          .
        </p>
      </div>
    );
  }

  const ajudaCnpj =
    consulta.estado === "buscando"
      ? "Buscando o CNPJ na Receita…"
      : consulta.estado === "achou"
        ? `Encontrado: ${consulta.dados.razaoSocial}${consulta.dados.situacao ? ` (situação na Receita: ${consulta.dados.situacao})` : ""}.`
        : consulta.estado === "nao_achou"
          ? "Não conseguimos buscar este CNPJ agora. Preencha a razão social abaixo."
          : "Só os números ou com pontuação. Aceita o CNPJ novo, com letras.";

  return (
    <form ref={formulario} onSubmit={enviar} noValidate className="cartao flex flex-col gap-5 p-5 min-[700px]:p-8">
      <label className="rotulo">
        CNPJ
        <input
          data-campo="cnpj"
          className="campo"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={18}
          value={campos.cnpj}
          onChange={(e) => mudarCnpj(e.target.value)}
          aria-invalid={Boolean(erros.cnpj)}
          aria-describedby={`${id}-cnpj`}
          placeholder="00.000.000/0000-00"
        />
        <span id={`${id}-cnpj`} className={erros.cnpj ? "erro-campo" : "ajuda"} aria-live="polite">
          {erros.cnpj ?? ajudaCnpj}
        </span>
      </label>

      <label className="rotulo">
        Razão social
        <input
          data-campo="razaoSocial"
          className="campo"
          autoComplete="organization"
          maxLength={LIMITES.razaoSocial}
          value={campos.razaoSocial}
          onChange={(e) => mudar("razaoSocial", e.target.value)}
          aria-invalid={Boolean(erros.razaoSocial)}
          aria-describedby={erros.razaoSocial ? `${id}-razao` : undefined}
        />
        {erros.razaoSocial && (
          <span id={`${id}-razao`} className="erro-campo">
            {erros.razaoSocial}
          </span>
        )}
      </label>

      <label className="rotulo">
        Nome fantasia
        <input
          data-campo="nomeFantasia"
          className="campo"
          maxLength={LIMITES.nomeFantasia}
          value={campos.nomeFantasia}
          onChange={(e) => mudar("nomeFantasia", e.target.value)}
          aria-invalid={Boolean(erros.nomeFantasia)}
          aria-describedby={`${id}-fantasia`}
        />
        <span id={`${id}-fantasia`} className={erros.nomeFantasia ? "erro-campo" : "ajuda"}>
          {erros.nomeFantasia ?? "É o nome que aparece nas vagas (ex.: Cresol, Unimed Pato Branco)."}
        </span>
      </label>

      <label className="rotulo">
        E-mail
        <input
          data-campo="email"
          className="campo"
          type="email"
          inputMode="email"
          autoComplete="email"
          spellCheck={false}
          maxLength={LIMITES.email}
          value={campos.email}
          onChange={(e) => mudar("email", e.target.value)}
          aria-invalid={Boolean(erros.email)}
          aria-describedby={`${id}-email`}
        />
        <span id={`${id}-email`} className={erros.email ? "erro-campo" : "ajuda"}>
          {erros.email ?? "Vai ser o login da empresa. O convite para criar a senha chega nele."}
        </span>
      </label>

      <label className="rotulo">
        Telefone com DDD
        <input
          data-campo="telefone"
          className="campo"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={LIMITES.telefone}
          value={campos.telefone}
          onChange={(e) => mudar("telefone", e.target.value)}
          onBlur={(e) => mudar("telefone", formatarTelefone(e.target.value))}
          aria-invalid={Boolean(erros.telefone)}
          aria-describedby={`${id}-telefone`}
          placeholder="(46) 99999-0000"
        />
        <span id={`${id}-telefone`} className={erros.telefone ? "erro-campo" : "ajuda"}>
          {erros.telefone ?? "Ligamos neste número para confirmar o cadastro. Ele não aparece no site."}
        </span>
      </label>

      {/* Campo armadilha: escondido de quem usa o site, só robô preenche. */}
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label>
          Não preencha este campo
          <input tabIndex={-1} autoComplete="off" name="website" value={robo} onChange={(e) => setRobo(e.target.value)} />
        </label>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="opcao">
          <input
            data-campo="aceite"
            type="checkbox"
            checked={campos.aceite}
            onChange={(e) => mudar("aceite", e.target.checked)}
            aria-invalid={Boolean(erros.aceite)}
            aria-describedby={erros.aceite ? `${id}-aceite` : undefined}
          />
          <span>
            Li e aceito os{" "}
            <Link href="/termos" target="_blank" className="font-bold">
              termos de uso
            </Link>{" "}
            e a{" "}
            <Link href="/privacidade" target="_blank" className="font-bold">
              política de privacidade
            </Link>
            .
          </span>
        </label>
        {erros.aceite && (
          <span id={`${id}-aceite`} className="erro-campo">
            {erros.aceite}
          </span>
        )}
      </div>

      {falha && (
        <p className="aviso aviso-atencao" role="alert">
          {falha}
        </p>
      )}

      <button type="submit" className="botao botao-cheio min-[700px]:self-start" disabled={enviando}>
        {enviando ? "Enviando…" : "Enviar pré-cadastro"}
      </button>
    </form>
  );
}
