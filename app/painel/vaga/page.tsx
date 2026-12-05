import type { Metadata } from "next";
import { Suspense } from "react";
import { PaginaDaVaga } from "@/components/painel/FormularioDaVaga";

export const metadata: Metadata = {
  title: "Vaga",
  robots: { index: false, follow: false },
};

// Nova vaga, editar (?editar=<id>) ou duplicar (?duplicar=<id>). O endereço só
// é lido no navegador: a página chega pronta e igual para todos.
export default function Vaga() {
  return (
    <Suspense>
      <PaginaDaVaga />
    </Suspense>
  );
}
