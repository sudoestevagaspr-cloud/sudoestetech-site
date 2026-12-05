import type { Metadata } from "next";
import Link from "next/link";
import { PaginaDeTexto } from "@/components/PaginaDeTexto";
import { SITE } from "@/lib/config";
import { DATA_DOS_TERMOS, RESPONSAVEL, VERSAO_DOS_TERMOS } from "@/lib/termos";

// Rascunho escrito na Fase 3 para o Luan revisar (decisões 24 e 29). Mudou o
// texto? Mude também a versão em lib/termos.ts.

export const metadata: Metadata = {
  title: "Política de privacidade",
  description: "Quais dados a Sudoeste Tech guarda, para quê e como pedir a exclusão.",
  alternates: { canonical: "/privacidade" },
};

export default function Privacidade() {
  return (
    <PaginaDeTexto
      sobretitulo="Sudoeste Tech"
      titulo="Política de privacidade"
      subtitulo={`Versão de ${DATA_DOS_TERMOS} (${VERSAO_DOS_TERMOS})`}
    >
      <p>
        Esta política explica quais dados a {SITE.nome} guarda, para quê, com quem eles são
        compartilhados e como pedir acesso, correção ou exclusão, conforme a Lei Geral de Proteção de
        Dados (LGPD, Lei 13.709/2018).
      </p>

      <h2>1. Quem cuida dos dados</h2>
      <p>
        O responsável pelos dados (controlador) é {RESPONSAVEL.nome}, que mantém a {SITE.nome}. Para
        qualquer assunto sobre dados pessoais, escreva para{" "}
        <a href={`mailto:${SITE.email}`}>{SITE.email}</a>.
      </p>

      <h2>2. Candidatos: não guardamos seus dados</h2>
      <ul>
        <li>
          Você busca e vê as vagas sem cadastro. Não pedimos nome, e-mail nem currículo: a candidatura é
          feita no site da empresa, que tem a própria política de privacidade.
        </li>
        <li>
          Quando alguém abre os detalhes de uma vaga ou clica em &ldquo;Candidatar-se&rdquo;, somamos 1
          ao total daquela vaga naquele dia. Não guardamos quem foi, o endereço de internet (IP) nem o
          horário.
        </li>
        <li>
          Para não contar a mesma pessoa duas vezes no mesmo dia, o navegador guarda uma marca com a vaga
          e a data. Ela fica só no seu aparelho (no armazenamento local do navegador, não em cookie) e é
          apagada nos dias seguintes.
        </li>
        <li>
          O &ldquo;Reportar vaga&rdquo; não pede nome nem e-mail. Guardamos o motivo e o texto escrito.
          Não coloque dados pessoais nesse texto.
        </li>
      </ul>

      <h2>3. Empresas: o que guardamos</h2>
      <ul>
        <li>
          Do pré-cadastro: CNPJ, razão social, nome fantasia, e-mail e telefone de contato, e a versão
          destes termos aceita, com data e hora.
        </li>
        <li>
          Do login: o e-mail e a senha. A senha é guardada de forma criptografada pelo nosso fornecedor
          de login, e nem nós conseguimos vê-la.
        </li>
        <li>
          Do perfil, se a empresa preencher: logo, descrição, site, LinkedIn e Instagram. Eles aparecem
          nas vagas, junto com o nome fantasia. O e-mail e o telefone de contato não aparecem no site.
        </li>
        <li>
          Das vagas: o conteúdo de cada vaga, as datas, os totais de visualizações e cliques e as vezes
          em que a empresa tentou publicar além do limite.
        </li>
        <li>
          Ao digitar o CNPJ no pré-cadastro, o navegador consulta a BrasilAPI, um serviço gratuito com os
          dados públicos da Receita Federal, para preencher a razão social.
        </li>
      </ul>

      <h2>4. Para que usamos e com qual base legal</h2>
      <ul>
        <li>
          Conferir que a empresa existe e aprovar o cadastro, inclusive com uma ligação para o telefone
          informado: procedimentos antes do contrato (LGPD, art. 7º, V).
        </li>
        <li>
          Dar acesso ao painel, publicar as vagas e enviar os e-mails do serviço (convite, nova senha,
          avisos sobre as vagas e reports): execução do contrato (art. 7º, V).
        </li>
        <li>
          Segurança, prevenção de golpes e moderação das vagas, e estatísticas que não identificam
          ninguém: legítimo interesse (art. 7º, IX).
        </li>
        <li>Cumprir a lei e atender pedidos de autoridades: obrigação legal (art. 7º, II).</li>
      </ul>
      <p>Não vendemos dados e não os usamos para publicidade.</p>

      <h2>5. Com quem compartilhamos</h2>
      <p>Usamos estes fornecedores, que tratam os dados só para prestar o serviço para nós:</p>
      <ul>
        <li>Supabase: banco de dados, login e arquivos dos logos, com servidores em São Paulo.</li>
        <li>
          Cloudflare: hospedagem e entrega do site. Para isso, recebe dados técnicos de quem visita,
          como o IP e o navegador.
        </li>
        <li>Serviço de envio de e-mails: para os e-mails do serviço às empresas.</li>
        <li>BrasilAPI: consulta pública do CNPJ no pré-cadastro.</li>
        <li>
          GoatCounter: conta as visitas às páginas, sem cookies e sem identificar quem visita.
        </li>
      </ul>
      <p>
        Alguns desses fornecedores podem tratar dados fora do Brasil. Escolhemos serviços que adotam
        medidas de proteção compatíveis com a LGPD (art. 33).
      </p>

      <h2>6. Por quanto tempo guardamos</h2>
      <ul>
        <li>Dados da empresa: enquanto a conta existir.</li>
        <li>
          Na exclusão da conta, apagamos o e-mail, o telefone, a descrição, o site, as redes sociais, o
          logo e o login. Ficam o nome fantasia, a razão social, o CNPJ e as vagas antigas, que são
          informações públicas da empresa e formam o histórico do site.
        </li>
        <li>
          Pré-cadastro recusado: fica guardado para consulta, caso a empresa envie um novo pedido. Você
          pode pedir a exclusão pelo e-mail.
        </li>
        <li>Totais de visualizações e cliques: sem prazo, porque não identificam ninguém.</li>
      </ul>

      <h2>7. Seus direitos</h2>
      <p>
        Você pode pedir a confirmação de que tratamos seus dados, o acesso, a correção, a exclusão, a
        portabilidade, a informação sobre com quem compartilhamos e a revisão do consentimento, entre os
        outros direitos do art. 18 da LGPD. Escreva para{" "}
        <a href={`mailto:${SITE.email}`}>{SITE.email}</a>; respondemos em até 15 dias. A empresa também
        corrige o perfil e exclui a conta direto no painel. Você também pode reclamar à Autoridade
        Nacional de Proteção de Dados (ANPD).
      </p>

      <h2>8. Segurança</h2>
      <p>
        O site usa conexão criptografada (HTTPS). As regras de acesso ficam no próprio banco de dados:
        cada empresa só vê e altera os próprios dados. O acesso de administração exige verificação em
        duas etapas.
      </p>

      <h2>9. Cookies e armazenamento no navegador</h2>
      <p>
        O site não usa cookies. Ele usa o armazenamento local do navegador para a marca das contagens
        (item 2) e, para as empresas, para manter o login até clicar em &ldquo;Sair&rdquo;. Você pode
        apagar esses dados nas configurações do navegador.
      </p>

      <h2>10. Mudanças nesta política</h2>
      <p>
        Podemos atualizar esta política. A data da versão fica no topo da página, e mudanças importantes
        são avisadas às empresas cadastradas. Veja também os <Link href="/termos">termos de uso</Link>.
      </p>
    </PaginaDeTexto>
  );
}
