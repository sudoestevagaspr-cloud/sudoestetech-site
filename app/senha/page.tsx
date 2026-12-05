import type { Metadata } from "next";
import { Suspense } from "react";
import { CriarSenha } from "@/components/empresa/CriarSenha";

export const metadata: Metadata = {
  title: "Criar senha",
  robots: { index: false, follow: false },
};

// Aberta pelo link dos e-mails de convite e de nova senha:
// /senha?token_hash=...&type=invite (ou type=recovery). O código do link só é
// usado quando a pessoa clica em "Criar senha" (veja components/empresa/CriarSenha).
export default function Senha() {
  return (
    <div className="conteudo pt-7 pb-12 lg:pt-12">
      <div className="mx-auto flex max-w-[30rem] flex-col gap-4">
        <span className="sobretitulo">Área da empresa</span>
        {/* O endereço só é lido no navegador: a página chega pronta e igual para todos. */}
        <Suspense fallback={<p className="text-apoio">Carregando…</p>}>
          <CriarSenha />
        </Suspense>
      </div>
    </div>
  );
}
