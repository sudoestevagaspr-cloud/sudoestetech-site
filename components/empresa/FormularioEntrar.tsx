"use client";

// Login da empresa com e-mail e senha. A empresa fica conectada neste
// navegador até clicar em "Sair" (o supabase-js renova o login sozinho).

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { mensagemDoLogin } from "@/lib/login";
import { LIMITES } from "@/lib/painel";
import { supabaseNoNavegador } from "@/lib/supabase-navegador";
import { PedirLink } from "./PedirLink";

export function FormularioEntrar() {
  const id = useId();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);
  const [esqueci, setEsqueci] = useState(false);

  // Já está logado neste navegador: vai direto para o painel.
  useEffect(() => {
    supabaseNoNavegador()
      .auth.getSession()
      .then(({ data }) => {
        if (data.session) router.replace("/painel");
      });
  }, [router]);

  async function entrar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email.trim() || !senha) {
      setErro("Preencha o e-mail e a senha.");
      return;
    }
    setErro(null);
    setEntrando(true);
    const { error } = await supabaseNoNavegador().auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password: senha,
    });
    if (error) {
      setEntrando(false);
      setErro(mensagemDoLogin(error));
      return;
    }
    router.replace("/painel");
  }

  if (esqueci) {
    return (
      <div className="cartao flex flex-col gap-4 p-5 min-[700px]:p-8">
        <h2 className="text-xl font-extrabold text-white">Esqueci minha senha</h2>
        <p className="text-[15px] text-apoio">
          Informe o e-mail da empresa. Mandamos um link para você criar uma senha nova.
        </p>
        <PedirLink emailInicial={email} />
        <button type="button" className="link-seta self-start" onClick={() => setEsqueci(false)}>
          Voltar para o login
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={entrar} noValidate className="cartao flex flex-col gap-5 p-5 min-[700px]:p-8">
      <label className="rotulo">
        E-mail
        <input
          className="campo"
          type="email"
          inputMode="email"
          autoComplete="username"
          spellCheck={false}
          maxLength={LIMITES.email}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <div className="flex flex-col gap-1.5">
        <label className="rotulo" htmlFor={`${id}-senha`}>
          Senha
        </label>
        <div className="relative">
          <input
            id={`${id}-senha`}
            className="campo pr-24"
            type={mostrarSenha ? "text" : "password"}
            autoComplete="current-password"
            maxLength={72}
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
          />
          <button
            type="button"
            className="absolute top-1/2 right-2 min-h-11 -translate-y-1/2 px-3 text-sm font-bold text-ciano"
            onClick={() => setMostrarSenha((m) => !m)}
            aria-pressed={mostrarSenha}
          >
            {mostrarSenha ? "Esconder" : "Mostrar"}
          </button>
        </div>
      </div>
      {erro && (
        <p className="aviso aviso-atencao" role="alert">
          {erro}
        </p>
      )}
      <button type="submit" className="botao botao-cheio" disabled={entrando}>
        {entrando ? "Entrando…" : "Entrar"}
      </button>
      <div className="flex flex-col gap-1 text-[15px] min-[700px]:flex-row min-[700px]:justify-between">
        <button type="button" className="link-seta self-start" onClick={() => setEsqueci(true)}>
          Esqueci minha senha
        </button>
        <Link className="link-seta self-start" href="/anunciar">
          Ainda não tem cadastro?
        </Link>
      </div>
    </form>
  );
}
