import type { Metadata } from "next";
import { Suspense } from "react";
import { AvisoDaConta } from "@/components/empresa/AvisoDaConta";
import { FormularioEntrar } from "@/components/empresa/FormularioEntrar";

export const metadata: Metadata = {
  title: "Área da empresa",
  description: "Entre para publicar e gerenciar as vagas da sua empresa na Sudoeste Tech.",
  // Página de login: não precisa aparecer na busca do Google.
  robots: { index: false, follow: true },
};

export default function Entrar() {
  return (
    <div className="conteudo pt-7 pb-12 lg:pt-12">
      <div className="mx-auto flex max-w-[30rem] flex-col gap-4">
        <span className="sobretitulo">Para empresas</span>
        <h1 className="text-[28px] leading-tight font-extrabold text-white min-[700px]:text-[34px]">Área da empresa</h1>
        <p className="text-apoio">Entre com o e-mail e a senha da empresa para publicar e gerenciar as vagas.</p>
        <Suspense>
          <AvisoDaConta />
        </Suspense>
        <FormularioEntrar />
      </div>
    </div>
  );
}
