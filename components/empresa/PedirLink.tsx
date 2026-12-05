"use client";

// "Esqueci minha senha": manda por e-mail um link para criar uma senha nova.
// Serve também para quem perdeu o prazo do convite (o link vale 3 horas).
//
// A resposta na tela é sempre a mesma, tenha o e-mail conta ou não, para
// ninguém descobrir pelo site quais e-mails são de empresas cadastradas.

import { useId, useState } from "react";
import { VALIDADE_DO_LINK, mensagemDoPedidoDeLink } from "@/lib/login";
import { LIMITES, emailValido } from "@/lib/painel";
import { supabaseNoNavegador } from "@/lib/supabase-navegador";

export function PedirLink({ emailInicial = "", titulo }: { emailInicial?: string; titulo?: string }) {
  const id = useId();
  const [email, setEmail] = useState(emailInicial);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviadoPara, setEnviadoPara] = useState<string | null>(null);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const limpo = email.trim().toLowerCase();
    if (!emailValido(limpo)) {
      setErro("Confira o e-mail.");
      return;
    }
    setErro(null);
    setEnviando(true);
    // Sem redirectTo: o modelo do e-mail monta o link com o endereço do site
    // cadastrado no Supabase ({{ .SiteURL }}/senha), e não com um endereço que
    // viesse do navegador.
    const { error } = await supabaseNoNavegador().auth.resetPasswordForEmail(limpo);
    setEnviando(false);
    const mensagem = mensagemDoPedidoDeLink(error);
    if (mensagem) {
      setErro(mensagem);
      return;
    }
    setEnviadoPara(limpo);
  }

  if (enviadoPara) {
    return (
      <div className="aviso" role="status">
        <p className="font-bold">Confira seu e-mail.</p>
        <p className="mt-1 text-[15px]">
          Se <strong className="break-all">{enviadoPara}</strong> for o e-mail de uma empresa cadastrada, enviamos um
          link para criar a senha. Ele vale por {VALIDADE_DO_LINK}. Se não chegar em alguns minutos, olhe a caixa
          de spam.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
      {titulo && <h2 className="text-lg font-extrabold text-white">{titulo}</h2>}
      <label className="rotulo">
        E-mail da empresa
        <input
          className="campo"
          type="email"
          inputMode="email"
          autoComplete="email"
          spellCheck={false}
          maxLength={LIMITES.email}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={Boolean(erro)}
          aria-describedby={erro ? `${id}-erro` : undefined}
        />
      </label>
      {erro && (
        <p id={`${id}-erro`} className="erro-campo" role="alert">
          {erro}
        </p>
      )}
      <button type="submit" className="botao botao-contorno min-[700px]:self-start" disabled={enviando}>
        {enviando ? "Enviando…" : "Enviar link por e-mail"}
      </button>
    </form>
  );
}
