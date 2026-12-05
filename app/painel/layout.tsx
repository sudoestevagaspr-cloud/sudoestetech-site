import type { Metadata } from "next";
import { AreaDaEmpresa } from "@/components/painel/AreaDaEmpresa";

// Área da empresa. As páginas chegam prontas e vazias (iguais para todos) e
// os dados da empresa vêm direto do Supabase, no navegador, com o login dela.
export const metadata: Metadata = {
  title: "Área da empresa",
  robots: { index: false, follow: false },
};

export default function LayoutDoPainel({ children }: { children: React.ReactNode }) {
  return <AreaDaEmpresa>{children}</AreaDaEmpresa>;
}
