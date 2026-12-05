import type { Metadata } from "next";
import Link from "next/link";
import { PaginaDeTexto } from "@/components/PaginaDeTexto";
import { SITE } from "@/lib/config";
import { DATA_DOS_TERMOS, RESPONSAVEL, VERSAO_DOS_TERMOS } from "@/lib/termos";

// Rascunho escrito na Fase 3 para o Luan revisar (decisões 24 e 29). Mudou o
// texto? Mude também a versão em lib/termos.ts.

export const metadata: Metadata = {
  title: "Termos de uso",
  description: "Regras para usar a Sudoeste Tech e anunciar vagas de TI no site.",
  alternates: { canonical: "/termos" },
};

export default function Termos() {
  return (
    <PaginaDeTexto
      sobretitulo="Sudoeste Tech"
      titulo="Termos de uso"
      subtitulo={`Versão de ${DATA_DOS_TERMOS} (${VERSAO_DOS_TERMOS})`}
    >
      <p>
        Estes termos explicam como funciona a {SITE.nome} e as regras para anunciar vagas no site. Ao
        enviar o pré-cadastro, a empresa declara que leu e aceita estes termos e a{" "}
        <Link href="/privacidade">política de privacidade</Link>.
      </p>

      <h2>1. O que é a {SITE.nome}</h2>
      <p>
        A {SITE.nome} ({SITE.dominioPrincipal}) divulga vagas de tecnologia da informação de Francisco
        Beltrão, Pato Branco e região. O site é mantido por {RESPONSAVEL.nome}, chamado aqui de
        &ldquo;nós&rdquo;.
      </p>
      <p>
        O site só anuncia as vagas e leva o candidato ao link de candidatura da empresa. Não somos
        agência de empregos, não participamos da seleção, não recebemos currículos e não cobramos nada
        de candidatos.
      </p>

      <h2>2. Candidatos</h2>
      <p>
        Qualquer pessoa pode buscar e ver as vagas, sem cadastro. A candidatura é feita no site ou no
        e-mail indicado pela empresa, que tem as próprias regras. Confira sempre as informações na fonte
        e desconfie de qualquer pedido de pagamento: nenhuma vaga séria cobra do candidato. Se algo
        parecer errado, use o botão &ldquo;Reportar vaga&rdquo;.
      </p>

      <h2>3. Cadastro da empresa</h2>
      <ul>
        <li>
          A empresa faz o pré-cadastro com CNPJ, razão social, nome fantasia, e-mail e telefone. Quem
          envia declara que pode representar a empresa e que os dados são verdadeiros.
        </li>
        <li>
          Conferimos os dados, inclusive a situação do CNPJ na Receita Federal, e podemos ligar para o
          telefone informado. Podemos recusar um cadastro ou pedir mais informações.
        </li>
        <li>
          Aprovado o cadastro, a empresa recebe por e-mail um link para criar a própria senha. Nunca
          enviamos senhas por e-mail.
        </li>
        <li>
          Cada empresa tem um login. Ele é da empresa e não deve ser compartilhado com terceiros. A
          empresa responde pelo que for feito com ele e deve nos avisar se suspeitar de uso indevido.
        </li>
      </ul>

      <h2>4. Regras para as vagas</h2>
      <ul>
        <li>
          A vaga precisa ser real, estar aberta, ser da área de tecnologia e ser da própria empresa.
        </li>
        <li>As informações precisam ser corretas e ficar atualizadas. Preenchida a vaga, a empresa a encerra no painel.</li>
        <li>
          É proibido cobrar qualquer valor do candidato, publicar conteúdo discriminatório (por exemplo,
          por raça, cor, sexo, orientação sexual, identidade de gênero, religião, idade, deficiência,
          origem ou estado civil) e usar links enganosos ou perigosos. Vagas afirmativas, como as
          exclusivas para pessoas com deficiência, são permitidas.
        </li>
        <li>
          A vaga vai ao ar na hora, sem aprovação prévia, e a empresa é responsável pelo que publica.
        </li>
        <li>
          Cada vaga fica no ar até o fim do dia de encerramento (horário de Brasília), escolhido pela
          empresa, em até 90 dias depois da publicação. O site pode pedir de tempos em tempos a
          confirmação de que a vaga continua aberta; sem resposta, ela pode sair do ar.
        </li>
        <li>
          Há um limite de vagas no ar ao mesmo tempo por empresa, mostrado no painel. Para anunciar mais
          vagas, a empresa entra em contato pelo e-mail {SITE.email}.
        </li>
        <li>
          Vagas que saem do ar não são apagadas: deixam de aparecer no site e ficam guardadas para o
          histórico e as estatísticas.
        </li>
      </ul>

      <h2>5. Divulgação</h2>
      <p>
        A empresa autoriza a {SITE.nome} a mostrar o nome, o logo, a descrição, o site, as redes sociais
        e o conteúdo das vagas no site e a divulgar as vagas nos perfis da {SITE.nome} nas redes
        sociais, sempre com o link oficial de candidatura.
      </p>

      <h2>6. Reports e moderação</h2>
      <p>
        Qualquer pessoa pode reportar uma vaga. Avaliamos cada report e, se ele for procedente, avisamos
        a empresa por e-mail. Podemos tirar do ar uma vaga, suspender ou encerrar a conta de uma empresa
        que descumpra estes termos ou que coloque candidatos em risco. Com a conta suspensa, o login fica
        bloqueado e todas as vagas da empresa saem do ar.
      </p>

      <h2>7. Métricas do painel</h2>
      <p>
        O painel mostra, para cada vaga, quantas vezes os detalhes foram abertos e quantas vezes o botão
        &ldquo;Candidatar-se&rdquo; foi clicado. São contagens aproximadas, e um clique não é uma
        candidatura: a candidatura acontece no site da empresa.
      </p>

      <h2>8. Limites da nossa responsabilidade</h2>
      <p>
        Fazemos o possível para manter o site no ar e funcionando bem, mas ele pode ficar fora do ar em
        alguns momentos. Não garantimos contratações nem um número de candidatos, e não respondemos
        pelas informações publicadas pelas empresas, pelos processos seletivos nem pelos sites de
        terceiros para onde os links levam.
      </p>

      <h2>9. Exclusão da conta</h2>
      <p>
        A empresa pode excluir a conta quando quiser, no painel (Dados da empresa) ou pelo e-mail{" "}
        {SITE.email}. Na exclusão, as vagas saem do ar, o login é removido e apagamos o e-mail, o
        telefone, a descrição, o site, as redes sociais e o logo. O nome fantasia, a razão social, o CNPJ
        e as vagas antigas ficam guardados para o histórico, como explica a{" "}
        <Link href="/privacidade">política de privacidade</Link>.
      </p>

      <h2>10. Mudanças nestes termos</h2>
      <p>
        Podemos atualizar estes termos. A data da versão fica no topo da página. Se a mudança for
        importante, avisamos as empresas cadastradas por e-mail ou no painel.
      </p>

      <h2>11. Lei e foro</h2>
      <p>
        Estes termos seguem as leis do Brasil. Fica eleito o foro da comarca de {RESPONSAVEL.foro} para
        resolver qualquer questão, ressalvado o direito de quem for consumidor de propor a ação no
        próprio domicílio.
      </p>

      <h2>12. Contato</h2>
      <p>
        Dúvidas, pedidos e avisos: <a href={`mailto:${SITE.email}`}>{SITE.email}</a>.
      </p>
    </PaginaDeTexto>
  );
}
