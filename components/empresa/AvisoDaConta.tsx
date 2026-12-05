"use client";

// Aviso no login depois que a empresa exclui a conta pelo painel
// (/entrar?conta=excluida).

import { useSearchParams } from "next/navigation";

export function AvisoDaConta() {
  const conta = useSearchParams().get("conta");
  if (conta !== "excluida") return null;
  return (
    <p className="aviso" role="status">
      <strong>Conta excluída.</strong> O e-mail, o telefone, o perfil, o logo e o login da empresa foram apagados, e as
      vagas saíram do site.
    </p>
  );
}
