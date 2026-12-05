import type { Metadata } from "next";
import { DadosDaEmpresa } from "@/components/painel/DadosDaEmpresa";

export const metadata: Metadata = {
  title: "Dados da empresa",
  robots: { index: false, follow: false },
};

export default function Empresa() {
  return <DadosDaEmpresa />;
}
