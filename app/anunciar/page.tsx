import type { Metadata } from "next";
import Link from "next/link";
import { FormularioPreCadastro } from "@/components/empresa/FormularioPreCadastro";
import { SITE } from "@/lib/config";

export const metadata: Metadata = {
  title: "Anunciar vagas de TI",
  description:
    "Cadastre sua empresa na Sudoeste Tech e publique vagas de TI de Francisco Beltrão, Pato Branco e região.",
  alternates: { canonical: "/anunciar" },
};

export default function Anunciar() {
  return (
    <div className="conteudo pt-7 pb-12 lg:pt-12">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] lg:items-start lg:gap-12">
        <section className="flex flex-col gap-4" aria-labelledby="titulo-anunciar">
          <span className="sobretitulo">Para empresas</span>
          <h1
            id="titulo-anunciar"
            className="text-[28px] leading-[1.15] font-extrabold text-white min-[700px]:text-[40px]"
          >
            Anuncie suas vagas de TI na {SITE.nome}
          </h1>
          <p className="text-apoio lg:text-[17px]">
            As vagas aparecem para quem procura emprego em tecnologia no Sudoeste do Paraná, com o link
            oficial de candidatura da sua empresa.
          </p>
          <h2 className="titulo-secao mt-3">Como funciona</h2>
          <ol className="passos">
            <li>Você faz o pré-cadastro da empresa nesta página.</li>
            <li>A gente confere os dados e liga para confirmar.</li>
            <li>Aprovado, você recebe um e-mail para criar a senha.</li>
            <li>Na área da empresa, você publica, edita e encerra as vagas. Elas vão ao ar na hora.</li>
          </ol>
          <p className="text-sm text-apoio">
            Já tem cadastro?{" "}
            <Link className="font-bold" href="/entrar">
              Entre na área da empresa
            </Link>
            . Dúvidas:{" "}
            <a className="font-bold break-words" href={`mailto:${SITE.email}`}>
              {SITE.email}
            </a>
          </p>
        </section>

        <section aria-label="Pré-cadastro">
          <FormularioPreCadastro />
        </section>
      </div>
    </div>
  );
}
