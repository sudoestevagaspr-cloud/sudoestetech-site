"use client";

// Criar ou trocar a senha, a partir do link dos e-mails de convite e de nova
// senha: /senha?token_hash=...&type=invite (ou type=recovery).
//
// Por que o código do link só é usado depois do clique em "Criar senha"?
// Alguns e-mails de empresa abrem os links sozinhos para procurar vírus. Se a
// página usasse o código ao abrir, o robô do antivírus gastaria o link antes
// da pessoa. Assim, abrir a página não gasta nada: o código só é trocado por
// um login (verifyOtp) no clique, como recomenda a documentação do Supabase.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { conferirSenha, mensagemDaSenha, mensagemDoLink } from "@/lib/login";
import { MINIMO_DA_SENHA } from "@/lib/painel";
import { supabaseNoNavegador } from "@/lib/supabase-navegador";
import { PedirLink } from "./PedirLink";

type Etapa = "senha" | "link_invalido" | "feito";

export function CriarSenha() {
  const id = useId();
  const router = useRouter();
  const parametros = useSearchParams();
  const tokenHash = parametros.get("token_hash");
  const tipoNoEndereco = parametros.get("type");
  const tipo = tipoNoEndereco === "invite" || tipoNoEndereco === "recovery" ? tipoNoEndereco : null;

  const [etapa, setEtapa] = useState<Etapa>("senha");
  const [senha, setSenha] = useState("");
  const [repeticao, setRepeticao] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  // O link já virou login (a senha pode ter falhado depois, e aí só falta ela).
  const [verificado, setVerificado] = useState(false);

  const convite = tipo === "invite";
  const titulo = convite ? "Crie a senha da sua empresa" : "Crie uma nova senha";

  async function salvar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const problema = conferirSenha(senha, repeticao);
    if (problema) {
      setErro(problema);
      return;
    }
    if (!tokenHash || !tipo) return;
    setErro(null);
    setSalvando(true);
    const supabase = supabaseNoNavegador();

    if (!verificado) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: tipo });
      if (error) {
        setSalvando(false);
        setAviso(mensagemDoLink(error));
        setEtapa("link_invalido");
        return;
      }
      setVerificado(true);
      // Tira o código do endereço: ele já foi usado e não deve ficar no histórico.
      window.history.replaceState(null, "", "/senha");
    }

    const { error } = await supabase.auth.updateUser({ password: senha });
    setSalvando(false);
    if (error) {
      const mensagem = mensagemDaSenha(error);
      if (error.status === 401 || error.code === "session_not_found" || error.code === "session_expired") {
        setAviso(mensagem);
        setEtapa("link_invalido");
      } else {
        setErro(mensagem);
      }
      return;
    }
    // Senha nova desconecta os outros aparelhos (decisão 37): quem entrou com
    // uma senha vazada perde a sessão. Este aparelho continua logado. Se a
    // chamada falhar, a senha já foi trocada; o painel abre do mesmo jeito.
    await supabase.auth.signOut({ scope: "others" }).catch(() => undefined);
    setEtapa("feito");
    router.replace("/painel");
  }

  if (etapa === "feito") {
    return (
      <div className="flex flex-col gap-3" role="status">
        <h1 className="text-[28px] leading-tight font-extrabold text-white">Senha salva!</h1>
        <p>
          Abrindo o painel… Se não abrir, <Link href="/painel">clique aqui</Link>.
        </p>
      </div>
    );
  }

  if (!tokenHash || !tipo || etapa === "link_invalido") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-[28px] leading-tight font-extrabold text-white">Peça um link novo</h1>
        <p className={aviso ? "aviso aviso-atencao" : "text-apoio"} role={aviso ? "alert" : undefined}>
          {aviso ?? "Esta página abre pelo link dos e-mails de convite e de nova senha. Se você não tem o link, peça um novo."}
        </p>
        <div className="cartao p-5 min-[700px]:p-8">
          <PedirLink />
        </div>
        <p className="text-sm text-apoio">
          Já tem senha? <Link href="/entrar">Entre na área da empresa</Link>.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[28px] leading-tight font-extrabold text-white">{titulo}</h1>
      <p className="text-apoio">
        {convite
          ? "O cadastro da sua empresa foi aprovado. Crie uma senha para entrar na área da empresa."
          : "Escolha a senha nova para entrar na área da empresa."}
      </p>
      <form onSubmit={salvar} noValidate className="cartao flex flex-col gap-5 p-5 min-[700px]:p-8">
        <label className="rotulo">
          Senha nova
          <input
            className="campo"
            type={mostrar ? "text" : "password"}
            autoComplete="new-password"
            maxLength={72}
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            aria-describedby={`${id}-regra`}
            aria-invalid={Boolean(erro)}
          />
          <span id={`${id}-regra`} className="ajuda">
            Pelo menos {MINIMO_DA_SENHA} caracteres. Misture letras e números.
          </span>
        </label>
        <label className="rotulo">
          Repita a senha
          <input
            className="campo"
            type={mostrar ? "text" : "password"}
            autoComplete="new-password"
            maxLength={72}
            value={repeticao}
            onChange={(e) => setRepeticao(e.target.value)}
            aria-invalid={Boolean(erro)}
          />
        </label>
        <label className="opcao">
          <input type="checkbox" checked={mostrar} onChange={(e) => setMostrar(e.target.checked)} />
          Mostrar as senhas
        </label>
        {erro && (
          <p className="aviso aviso-atencao" role="alert">
            {erro}
          </p>
        )}
        <button type="submit" className="botao botao-cheio" disabled={salvando}>
          {salvando ? "Salvando…" : convite ? "Criar senha" : "Salvar senha nova"}
        </button>
      </form>
    </div>
  );
}
