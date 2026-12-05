import type { Metadata } from "next";
import { Suspense } from "react";
import { VagasDaEmpresa } from "@/components/painel/VagasDaEmpresa";

export const metadata: Metadata = {
  title: "Suas vagas",
  robots: { index: false, follow: false },
};

export default function Painel() {
  return (
    <Suspense>
      <VagasDaEmpresa />
    </Suspense>
  );
}
