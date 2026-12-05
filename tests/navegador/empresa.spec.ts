// Área da empresa (Fase 3), de ponta a ponta, contra o banco local:
// pré-cadastro, aprovação, criação da senha, vagas (publicar, duplicar,
// limite, editar, encerrar), dados da empresa e logo, "Esqueci minha senha",
// uma segunda empresa tentando mexer na primeira pelo console e a exclusão
// de conta.
//
// Os testes deste arquivo rodam em ordem e dependem uns dos outros (o
// segundo usa a empresa aprovada no primeiro, e assim por diante). O
// celular e o computador usam empresas diferentes, com CNPJs que começam
// com TESTE. Antes e depois, o teste apaga tudo o que elas criaram com o
// mesmo comando que o Luan usa no SQL Editor (supabase/scripts).
//
// Os e-mails (convite e nova senha) chegam ao Mailpit, a caixa de e-mails do
// Supabase local (http://127.0.0.1:54324).

import { readFileSync } from "node:fs";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import {
  api,
  apagarDadosDeTeste,
  apagarEmails,
  aprovarPreCadastro,
  convidar,
  criarLogin,
  entrarEmOutroAparelho,
  linkDoEmail,
  logosNoStorage,
  renovarSessao,
  revalidar,
  sql,
} from "./banco";

type EmpresaDeTeste = {
  cnpj: string;
  cnpjFormatado: string;
  nome: string;
  /** Pedaço do link das vagas que vem do nome da empresa. */
  noLink: string;
  razao: string;
  email: string;
};

function empresaDeTeste(letra: string, digitos: string): EmpresaDeTeste {
  return {
    cnpj: `TESTE${letra}000001${digitos}`,
    cnpjFormatado: `TE.STE.${letra}00/0001-${digitos}`,
    nome: `Empresa Teste ${letra}`,
    noLink: `empresa-teste-${letra.toLowerCase()}`,
    razao: `EMPRESA TESTE ${letra} LTDA`,
    email: `empresa-${letra.toLowerCase()}@teste.invalid`,
  };
}

// A primeira empresa faz o caminho inteiro; a segunda tenta mexer na primeira.
const EMPRESAS: Record<string, [EmpresaDeTeste, EmpresaDeTeste]> = {
  celular: [empresaDeTeste("C", "82"), empresaDeTeste("D", "09")],
  computador: [empresaDeTeste("E", "35"), empresaDeTeste("F", "61")],
};

function empresas(info: TestInfo): [EmpresaDeTeste, EmpresaDeTeste] {
  const par = EMPRESAS[info.project.name];
  if (!par) throw new Error(`Projeto sem empresas de teste: ${info.project.name}`);
  return par;
}

const SENHA = "senha-do-teste-1";
const SENHA_NOVA = "senha-nova-do-teste-2";
const SENHA_DA_OUTRA = "senha-da-outra-empresa-3";

const CARGO = "Analista de Suporte Júnior";
const CARGO_EDITADO = "Analista de Suporte Júnior ou Pleno";
const MENSAGEM_DO_LIMITE =
  "Você atingiu o limite de 2 vagas ativas. Para anunciar mais vagas, entre em contato pelo e-mail sudoestevagaspr@gmail.com.";

/** Dia de hoje (ou daqui a alguns dias) no horário de Brasília, no formato do campo de data. */
function diaDaquiA(dias: number): string {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const dia = new Date(`${hoje}T12:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() + dias);
  return dia.toISOString().slice(0, 10);
}

async function idDaEmpresa(cnpj: string): Promise<string> {
  const [empresa] = await api<{ id: string }[]>(`empresas?select=id&cnpj=eq.${cnpj}`);
  if (!empresa) throw new Error(`Empresa ${cnpj} não encontrada.`);
  return empresa.id;
}

/** A BrasilAPI de mentira: conhece só o CNPJ da primeira empresa. */
async function simularBrasilApi(page: Page, conhecida: EmpresaDeTeste) {
  await page.route("https://brasilapi.com.br/**", (rota) => {
    const cabecalhos = { "Access-Control-Allow-Origin": "*" };
    if (rota.request().url().endsWith(conhecida.cnpj)) {
      return rota.fulfill({
        headers: cabecalhos,
        json: { razao_social: conhecida.razao, nome_fantasia: null, descricao_situacao_cadastral: "ATIVA" },
      });
    }
    return rota.fulfill({ status: 404, headers: cabecalhos, json: { message: "CNPJ não encontrado" } });
  });
}

async function preencherPreCadastro(page: Page, empresa: EmpresaDeTeste, telefone: string) {
  await page.getByLabel(/^CNPJ/).fill(empresa.cnpj);
  await expect(page.getByLabel(/^CNPJ/)).toHaveValue(empresa.cnpjFormatado);
  await page.getByLabel(/^Nome fantasia/).fill(empresa.nome);
  await page.getByLabel(/^E-mail/).fill(empresa.email);
  await page.getByLabel(/^Telefone com DDD/).fill(telefone);
}

async function tentarEntrar(page: Page, email: string, senha: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

async function entrar(page: Page, email: string, senha: string) {
  await tentarEntrar(page, email, senha);
  await expect(page).toHaveURL(/\/painel$/);
  await expect(contador(page)).toBeVisible();
}

const contador = (page: Page) => page.locator('[data-teste="vagas-no-ar"]');
const cartao = (page: Page, slug: string) => page.locator(`li[data-vaga="${slug}"]`);
const avisoNaPagina = (page: Page) => page.locator("main").getByRole("alert");

// Guardados de um teste para o outro (os testes rodam em ordem).
let slugDaVaga = "";
let slugDaCopia = "";

test.describe("área da empresa", () => {
  test.describe.configure({ mode: "serial", timeout: 90_000 });

  test.beforeAll(async ({}, info) => {
    const [a, b] = empresas(info);
    // Sobras de uma rodada interrompida.
    await apagarDadosDeTeste([a.cnpj, b.cnpj], [a.email, b.email]);
    await apagarEmails(a.email);
    await apagarEmails(b.email);
  });

  test.afterAll(async ({ baseURL }, info) => {
    const [a, b] = empresas(info);
    await apagarDadosDeTeste([a.cnpj, b.cnpj], [a.email, b.email]);
    await apagarEmails(a.email);
    await apagarEmails(b.email);
    await revalidar(baseURL!);
  });

  test("pré-cadastro: confere o CNPJ, pede o aceite e não repete CNPJ em análise", async ({ page }, info) => {
    const [a, b] = empresas(info);
    await simularBrasilApi(page, a);
    await page.goto("/anunciar");
    const enviar = page.getByRole("button", { name: "Enviar pré-cadastro" });

    // CNPJ com os dígitos verificadores errados.
    await page.getByLabel(/^CNPJ/).fill("TESTEA00000121");
    await enviar.click();
    await expect(page.getByText("Confira o CNPJ: os números não batem.")).toBeVisible();
    await expect(page.getByLabel(/^CNPJ/)).toBeFocused();

    // CNPJ certo: a razão social vem da BrasilAPI.
    await preencherPreCadastro(page, a, "46999990001");
    await expect(page.getByText(`Encontrado: ${a.razao} (situação na Receita: ATIVA).`)).toBeVisible();
    await expect(page.getByLabel(/^Razão social/)).toHaveValue(a.razao);

    // Sem aceitar os termos, não envia.
    await enviar.click();
    await expect(page.getByText("Para enviar, aceite os termos de uso e a política de privacidade.")).toBeVisible();
    await page.getByRole("checkbox", { name: /Li e aceito os termos de uso/ }).check();
    await enviar.click();
    await expect(page.getByRole("heading", { name: "Recebemos seu pré-cadastro!" })).toBeVisible();
    await expect(page.getByText(a.email)).toBeVisible();

    const pedidos = await api<Record<string, unknown>[]>(
      `pedidos_cadastro?select=status,razao_social,nome_fantasia,email,telefone,termos_versao,termos_aceitos_em&cnpj=eq.${a.cnpj}`,
    );
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]).toMatchObject({
      status: "pendente",
      razao_social: a.razao,
      nome_fantasia: a.nome,
      email: a.email,
      telefone: "(46) 99999-0001",
    });
    expect(pedidos[0].termos_versao).toBeTruthy();
    expect(pedidos[0].termos_aceitos_em).toBeTruthy();

    // O mesmo CNPJ de novo, enquanto o primeiro pedido está em análise: recusado.
    await page.goto("/anunciar");
    await preencherPreCadastro(page, a, "46999990001");
    await page.getByRole("checkbox", { name: /Li e aceito os termos de uso/ }).check();
    await enviar.click();
    await expect(avisoNaPagina(page)).toContainText("Já existe um pré-cadastro deste CNPJ em análise.");
    expect(await api(`pedidos_cadastro?select=id&cnpj=eq.${a.cnpj}`)).toHaveLength(1);

    // Robô (preenche o campo escondido): a tela diz que foi, mas nada chega ao banco.
    await page.goto("/anunciar");
    await preencherPreCadastro(page, b, "46999990002");
    await expect(page.getByText("Não conseguimos buscar este CNPJ agora. Preencha a razão social abaixo.")).toBeVisible();
    await page.getByLabel(/^Razão social/).fill(b.razao);
    await page.getByRole("checkbox", { name: /Li e aceito os termos de uso/ }).check();
    await page.locator('input[name="website"]').fill("https://propaganda.invalid", { force: true });
    await enviar.click();
    await expect(page.getByRole("heading", { name: "Recebemos seu pré-cadastro!" })).toBeVisible();
    expect(await api(`pedidos_cadastro?select=id&cnpj=eq.${b.cnpj}`)).toHaveLength(0);
  });

  test("aprovação e convite: cria a senha pelo link, que só vale uma vez", async ({ page }, info) => {
    const [a] = empresas(info);
    // O que o Luan faz no painel do Supabase e no SQL Editor (guia da Fase 3).
    await convidar(a.email);
    aprovarPreCadastro(a.email);
    const [pedido] = await api<{ status: string }[]>(`pedidos_cadastro?select=status&cnpj=eq.${a.cnpj}`);
    expect(pedido.status).toBe("aprovado");

    const link = await linkDoEmail(a.email, "invite");
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Crie a senha da sua empresa" })).toBeVisible();

    await page.getByLabel(/^Senha nova/).fill(SENHA);
    await page.getByLabel("Repita a senha").fill("outra-senha-qualquer");
    await page.getByRole("button", { name: "Criar senha" }).click();
    await expect(avisoNaPagina(page)).toHaveText("As duas senhas não são iguais.");

    await page.getByLabel("Repita a senha").fill(SENHA);
    await page.getByRole("button", { name: "Criar senha" }).click();
    await expect(page).toHaveURL(/\/painel$/);
    await expect(page.getByText(a.nome, { exact: true })).toBeVisible();
    await expect(contador(page)).toHaveText("Vagas no ar: 0 de 2");
    await expect(page.getByText("Nenhuma vaga no ar agora.")).toBeVisible();

    // Sair e usar o mesmo link de novo: não vale mais.
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/entrar$/);
    await page.goto(link);
    await page.getByLabel(/^Senha nova/).fill("mais-uma-senha-9");
    await page.getByLabel("Repita a senha").fill("mais-uma-senha-9");
    await page.getByRole("button", { name: "Criar senha" }).click();
    await expect(page.getByRole("heading", { name: "Peça um link novo" })).toBeVisible();
    await expect(avisoNaPagina(page)).toContainText("Este link venceu ou já foi usado.");
    await expect(page).toHaveURL(/\/senha\?token_hash=/);
  });

  test("vagas: publicar, duplicar, bater no limite, editar e encerrar", async ({ page, baseURL }, info) => {
    const [a] = empresas(info);
    await entrar(page, a.email, SENHA);

    // Formulário vazio: aponta o que falta.
    await page.getByRole("link", { name: "Nova vaga" }).click();
    await expect(page.getByRole("heading", { name: "Nova vaga" })).toBeVisible();
    await page.getByRole("button", { name: "Publicar vaga" }).click();
    await expect(page.getByLabel("Cargo", { exact: true })).toBeFocused();
    await expect(page.getByText("Escreva o cargo (pelo menos 3 letras).")).toBeVisible();
    await expect(page.getByText("Marque pelo menos um nível.")).toBeVisible();
    await expect(page.getByText("Escolha a data de encerramento.")).toBeVisible();

    // Vaga nova.
    await page.getByLabel("Cargo", { exact: true }).fill(CARGO);
    await page.getByLabel("Área principal").selectOption({ label: "Suporte técnico e help desk" });
    await page.getByRole("group", { name: /^Áreas secundárias/ }).getByLabel("Infraestrutura e redes").check();
    await page.getByRole("group", { name: "Nível" }).getByLabel("Júnior", { exact: true }).check();
    await page.getByRole("group", { name: "Contrato" }).getByLabel("CLT", { exact: true }).check();
    await page.getByRole("group", { name: "Modalidade" }).getByLabel("Presencial", { exact: true }).check();
    await page.getByRole("group", { name: "Modalidade" }).getByLabel("Híbrido", { exact: true }).check();
    await page.getByLabel("Cidade", { exact: true }).selectOption({ label: "Pato Branco" });
    await page.getByLabel("Atividades", { exact: true }).fill("Atender os chamados dos usuários\nInstalar e configurar computadores");
    await page.getByLabel("Requisitos", { exact: true }).fill("Windows e Linux\nRedes TCP/IP");
    await page.getByLabel("Informar o valor").check();
    await page.getByLabel("De (R$ por mês)").fill("3.000");
    await page.getByLabel("Até (R$ por mês)").fill("4.500");
    const link = page.getByLabel("Link de candidatura", { exact: true });
    await link.fill("vagas@empresa-teste.invalid");
    await link.blur();
    await expect(link).toHaveValue("mailto:vagas@empresa-teste.invalid");
    await page.getByLabel("Data de encerramento").fill(diaDaquiA(30));
    await page.getByRole("button", { name: "Publicar vaga" }).click();

    await expect(page).toHaveURL(/\/painel\?publicada=/);
    slugDaVaga = new URL(page.url()).searchParams.get("publicada") ?? "";
    expect(slugDaVaga).toBe(`analista-de-suporte-junior-${a.noLink}-pato-branco`);
    await expect(page.getByText("Vaga publicada!")).toBeVisible();
    await expect(contador(page)).toHaveText("Vagas no ar: 1 de 2");
    await expect(cartao(page, slugDaVaga)).toContainText("0 visualizações · 0 cliques em “Candidatar-se”");

    // No site (o banco de verdade avisa o site sozinho; aqui, quem avisa é o teste).
    expect((await revalidar(baseURL!)).ok).toBe(true);
    const visualizacao = page.waitForResponse((r) => r.url().includes("/rpc/registrar_metrica"));
    await page.goto(`/vagas/${slugDaVaga}`);
    await visualizacao;
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(CARGO);
    await expect(page.getByText(/R\$\s3\.000 a R\$\s4\.500 por mês/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Candidatar-se por e-mail" }).first()).toHaveAttribute(
      "href",
      "mailto:vagas@empresa-teste.invalid",
    );
    await page.goto("/painel");
    await expect(cartao(page, slugDaVaga)).toContainText("1 visualização · 0 cliques em “Candidatar-se”");

    // Duplicar: o formulário vem preenchido, menos a data.
    await cartao(page, slugDaVaga).getByRole("link", { name: "Duplicar" }).click();
    await expect(page.getByRole("heading", { name: "Duplicar vaga" })).toBeVisible();
    await expect(page.getByLabel("Cargo", { exact: true })).toHaveValue(CARGO);
    await expect(page.getByLabel("Data de encerramento")).toHaveValue("");
    await page.getByLabel("Data de encerramento").fill(diaDaquiA(60));
    await page.getByRole("button", { name: "Publicar vaga" }).click();
    await expect(page).toHaveURL(/\/painel\?publicada=/);
    slugDaCopia = new URL(page.url()).searchParams.get("publicada") ?? "";
    expect(slugDaCopia).toBe(`${slugDaVaga}-2`);
    await expect(contador(page)).toHaveText("Vagas no ar: 2 de 2");

    // No limite: só a mensagem dos requisitos, e o banco conta a tentativa.
    const idEmpresa = await idDaEmpresa(a.cnpj);
    await page.getByRole("link", { name: "Nova vaga" }).click();
    await expect(avisoNaPagina(page)).toHaveText(MENSAGEM_DO_LIMITE);
    await expect(avisoNaPagina(page).getByRole("link", { name: "sudoestevagaspr@gmail.com" })).toHaveAttribute(
      "href",
      "mailto:sudoestevagaspr@gmail.com",
    );
    await expect(page.getByRole("button", { name: "Publicar vaga" })).toHaveCount(0);
    expect(await api(`limite_atingido?select=id&empresa_id=eq.${idEmpresa}`)).toHaveLength(1);

    // Editar: vai ao ar na hora e o link não muda (decisão 7).
    await page.getByRole("link", { name: "Voltar para as vagas" }).click();
    await cartao(page, slugDaVaga).getByRole("link", { name: "Editar" }).click();
    await expect(page.getByRole("heading", { name: "Editar vaga" })).toBeVisible();
    await page.getByLabel("Cargo", { exact: true }).fill(CARGO_EDITADO);
    await page.getByRole("group", { name: "Nível" }).getByLabel("Pleno", { exact: true }).check();
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page).toHaveURL(new RegExp(`/painel\\?salva=${slugDaVaga}$`));
    await expect(page.getByText("Alterações salvas.")).toBeVisible();
    await expect(cartao(page, slugDaVaga).getByRole("heading")).toHaveText(CARGO_EDITADO);
    await revalidar(baseURL!);
    await page.goto(`/vagas/${slugDaVaga}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(CARGO_EDITADO);

    // Encerrar a cópia: sai do site, vai para "Fora do ar" e não volta (decisão 6).
    await page.goto("/painel");
    const copia = cartao(page, slugDaCopia);
    await copia.getByRole("button", { name: "Encerrar" }).click();
    await copia.getByRole("button", { name: "Sim, encerrar" }).click();
    await expect(page.getByText(`A vaga "${CARGO}" foi encerrada e saiu do site.`)).toBeVisible();
    await expect(contador(page)).toHaveText("Vagas no ar: 1 de 2");
    await expect(page.getByRole("heading", { name: "Fora do ar (1)" })).toBeVisible();
    await expect(copia).toContainText(/Encerrada em \d{2}\/\d{2}\/\d{4}/);
    await expect(copia.getByRole("link", { name: "Editar" })).toHaveCount(0);
    await expect(copia.getByRole("button", { name: "Encerrar" })).toHaveCount(0);
    await expect(copia.getByRole("link", { name: "Duplicar" })).toBeVisible();

    // Nem pelo endereço dá para editar a vaga encerrada.
    const [encerrada] = await api<{ id: string; status: string }[]>(`vagas?select=id,status&slug=eq.${slugDaCopia}`);
    expect(encerrada.status).toBe("encerrada_empresa");
    await page.goto(`/painel/vaga?editar=${encerrada.id}`);
    await expect(avisoNaPagina(page)).toContainText("já saiu do ar e não pode mais ser alterada");
    await expect(page.getByRole("link", { name: "Duplicar esta vaga" })).toBeVisible();

    await revalidar(baseURL!);
    const resposta = await page.goto(`/vagas/${slugDaCopia}`);
    expect(resposta?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Esta vaga não está mais no ar" })).toBeVisible();
  });

  test("dados da empresa: cadastro travado, perfil e logo", async ({ page, baseURL }, info) => {
    const [a] = empresas(info);
    const idEmpresa = await idDaEmpresa(a.cnpj);
    await entrar(page, a.email, SENHA);
    await page.getByRole("link", { name: "Dados da empresa" }).click();
    await expect(page.getByRole("heading", { name: "Dados da empresa", level: 1 })).toBeVisible();

    // CNPJ, razão social, nome e e-mail: só o admin muda.
    await expect(page.getByLabel("CNPJ", { exact: true })).toHaveValue(a.cnpjFormatado);
    await expect(page.getByLabel("Razão social", { exact: true })).toHaveValue(a.razao);
    for (const rotulo of ["CNPJ", "Razão social", "Nome fantasia", "E-mail"]) {
      await expect(page.getByLabel(rotulo, { exact: true })).not.toBeEditable();
    }

    // Perfil: os endereços são completados ao sair do campo.
    await page.getByLabel("Descrição", { exact: true }).fill("Empresa de mentira, criada pelo teste automático.");
    await page.getByLabel("Site", { exact: true }).fill("empresa-teste.invalid");
    await page.getByLabel("LinkedIn", { exact: true }).fill("www.linkedin.com/company/empresa-teste");
    await page.getByLabel("Instagram", { exact: true }).fill("@empresateste");
    await page.getByLabel("Telefone com DDD", { exact: true }).fill("4632220000");
    await page.getByRole("button", { name: "Salvar dados" }).click();
    await expect(page.getByText("Dados salvos.")).toBeVisible();
    await expect(page.getByLabel("Instagram", { exact: true })).toHaveValue("https://www.instagram.com/empresateste/");
    const [perfil] = await api<Record<string, string>[]>(
      `empresas?select=descricao,site,linkedin,instagram,telefone&id=eq.${idEmpresa}`,
    );
    expect(perfil).toEqual({
      descricao: "Empresa de mentira, criada pelo teste automático.",
      site: "https://empresa-teste.invalid",
      linkedin: "https://www.linkedin.com/company/empresa-teste",
      instagram: "https://www.instagram.com/empresateste/",
      telefone: "(46) 3222-0000",
    });

    // Logo: prévia antes de salvar; o arquivo vai para a pasta da empresa.
    await page.getByLabel("Enviar logo").setInputFiles("public/img/apple-touch-icon.png");
    await expect(page.getByText("Prévia: assim o logo novo aparece nos cards.")).toBeVisible();
    await page.getByRole("button", { name: "Salvar logo" }).click();
    await expect(page.getByText("Logo salvo. Ele já aparece nas suas vagas.")).toBeVisible();
    const [{ logo_path: logo }] = await api<{ logo_path: string }[]>(`empresas?select=logo_path&id=eq.${idEmpresa}`);
    expect(logo).toMatch(new RegExp(`^${idEmpresa}/logo-\\d{14}\\.(webp|png)$`));
    expect(await logosNoStorage(idEmpresa)).toEqual([logo]);
    const imagem = page.locator('[data-teste="previa-do-logo"] img');
    await expect(imagem).toHaveAttribute("src", new RegExp(`/storage/v1/object/public/logos/${logo}$`));
    expect((await page.request.get((await imagem.getAttribute("src")) ?? "")).status()).toBe(200);

    // Na página da vaga: logo e "Sobre a empresa".
    await revalidar(baseURL!);
    await page.goto(`/vagas/${slugDaVaga}`);
    await expect(page.locator(`img[src$="${logo}"]`).first()).toBeVisible();
    const sobre = page.getByRole("region", { name: "Sobre a empresa" });
    await expect(sobre.getByText("Empresa de mentira, criada pelo teste automático.")).toBeVisible();
    await expect(sobre.getByRole("link", { name: "Instagram" })).toHaveAttribute(
      "href",
      "https://www.instagram.com/empresateste/",
    );
    // O telefone é só para a Sudoeste Tech: não aparece no site.
    await expect(page.getByText("(46) 3222-0000")).toHaveCount(0);
  });

  test("esqueci minha senha: o link do e-mail troca a senha", async ({ page }, info) => {
    const [a] = empresas(info);
    await apagarEmails(a.email);
    await page.goto("/entrar");
    // Outro aparelho logado antes da troca: a senha nova o desconecta (decisão 37).
    const outroAparelho = await entrarEmOutroAparelho(a.email, SENHA);
    expect(await renovarSessao(outroAparelho)).toBe(200);
    const outroAparelhoDepois = await entrarEmOutroAparelho(a.email, SENHA);

    await page.getByRole("button", { name: "Esqueci minha senha" }).click();
    await page.getByLabel("E-mail da empresa").fill(a.email);
    await page.getByRole("button", { name: "Enviar link por e-mail" }).click();
    await expect(page.getByText("Confira seu e-mail.")).toBeVisible();

    await page.goto(await linkDoEmail(a.email, "recovery"));
    await expect(page.getByRole("heading", { name: "Crie uma nova senha" })).toBeVisible();
    await page.getByLabel(/^Senha nova/).fill(SENHA_NOVA);
    await page.getByLabel("Repita a senha").fill(SENHA_NOVA);
    await page.getByRole("button", { name: "Salvar senha nova" }).click();
    await expect(page).toHaveURL(/\/painel$/);
    await expect(contador(page)).toHaveText("Vagas no ar: 1 de 2");
    await expect.poll(() => renovarSessao(outroAparelhoDepois)).not.toBe(200);
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/entrar$/);

    // A senha antiga não vale mais; a nova, sim.
    await tentarEntrar(page, a.email, SENHA);
    await expect(avisoNaPagina(page)).toHaveText("E-mail ou senha incorretos.");
    await entrar(page, a.email, SENHA_NOVA);
  });

  test("outra empresa não lê nem altera nada da primeira (comando do console)", async ({ page, baseURL }, info) => {
    const [a, b] = empresas(info);
    const idA = await idDaEmpresa(a.cnpj);

    // A segunda empresa: pré-cadastro pelo site e login criado direto, já com
    // senha (como no guia: Add user > Create new user, com Auto Confirm).
    await simularBrasilApi(page, a);
    await page.goto("/anunciar");
    await preencherPreCadastro(page, b, "46999990002");
    await page.getByLabel(/^Razão social/).fill(b.razao);
    await page.getByRole("checkbox", { name: /Li e aceito os termos de uso/ }).check();
    await page.getByRole("button", { name: "Enviar pré-cadastro" }).click();
    await expect(page.getByRole("heading", { name: "Recebemos seu pré-cadastro!" })).toBeVisible();
    await criarLogin(b.email, SENHA_DA_OUTRA);
    aprovarPreCadastro(b.email);
    await entrar(page, b.email, SENHA_DA_OUTRA);
    await expect(contador(page)).toHaveText("Vagas no ar: 0 de 2");

    const antes = await api<unknown[]>(`vagas?select=*&empresa_id=eq.${idA}&order=slug`);
    const empresaAntes = await api<unknown[]>(`empresas?select=*&id=eq.${idA}`);

    // O mesmo comando que o Luan cola no console do navegador.
    const comando = readFileSync("docs/fase-3-teste-console.js", "utf8").replace(
      "COLE-AQUI-O-LINK-DA-VAGA-DA-PRIMEIRA-EMPRESA",
      `${baseURL}/vagas/${slugDaVaga}`,
    );
    const resultado = (await page.evaluate(comando)) as {
      total: number;
      problemas: number;
      resultados: { tentativa: string; resultado: string; detalhe: string }[];
    };
    expect(resultado.resultados.filter((r) => r.resultado !== "RECUSADO (certo)")).toEqual([]);
    expect(resultado.total).toBe(15);

    // Conferido também direto no banco: nada mudou na primeira empresa...
    expect(await api(`vagas?select=*&empresa_id=eq.${idA}&order=slug`)).toEqual(antes);
    expect(await api(`empresas?select=*&id=eq.${idA}`)).toEqual(empresaAntes);
    // ...nem o limite ou o papel da segunda.
    const idB = await idDaEmpresa(b.cnpj);
    const [empresaB] = await api<{ limite_personalizado: number | null; cnpj: string; razao_social: string }[]>(
      `empresas?select=limite_personalizado,cnpj,razao_social&id=eq.${idB}`,
    );
    expect(empresaB).toEqual({ limite_personalizado: null, cnpj: b.cnpj, razao_social: b.razao });
    expect(sql(`select papel, empresa_id from public.usuarios u join auth.users l on l.id = u.id where l.email = '${b.email}';`).trim()).toBe(
      `empresa|${idB}`,
    );
  });

  test("exclusão de conta: apaga contato, logo e login, e as vagas saem do ar", async ({ page, baseURL }, info) => {
    const [a] = empresas(info);
    const idEmpresa = await idDaEmpresa(a.cnpj);
    await entrar(page, a.email, SENHA_NOVA);
    await page.getByRole("link", { name: "Dados da empresa" }).click();
    await page.getByRole("button", { name: "Quero excluir a conta" }).click();
    const excluir = page.getByRole("button", { name: "Excluir conta" });
    await expect(excluir).toBeDisabled();
    await page.getByLabel("Para confirmar, digite EXCLUIR").fill("excluir");
    await excluir.click();

    await expect(page).toHaveURL(/\/entrar\?conta=excluida$/);
    await expect(page.getByText("Conta excluída.")).toBeVisible();

    // O login não existe mais.
    await tentarEntrar(page, a.email, SENHA_NOVA);
    await expect(avisoNaPagina(page)).toHaveText("E-mail ou senha incorretos.");
    expect(sql(`select count(*) from auth.users where email = '${a.email}';`).trim()).toBe("0");

    // Ficam o nome, a razão social e o CNPJ (decisão 12); o resto sai.
    const [empresa] = await api<Record<string, unknown>[]>(
      `empresas?select=status,nome_fantasia,razao_social,cnpj,email_contato,telefone,descricao,site,linkedin,instagram,logo_path&id=eq.${idEmpresa}`,
    );
    expect(empresa).toEqual({
      status: "excluida",
      nome_fantasia: a.nome,
      razao_social: a.razao,
      cnpj: a.cnpj,
      email_contato: null,
      telefone: null,
      descricao: null,
      site: null,
      linkedin: null,
      instagram: null,
      logo_path: null,
    });
    expect(await logosNoStorage(idEmpresa)).toEqual([]);
    expect(await api(`pedidos_cadastro?select=email,telefone&cnpj=eq.${a.cnpj}`)).toEqual([
      { email: null, telefone: null },
    ]);

    // As vagas ficam no histórico, fora do ar.
    const vagas = await api<{ slug: string; status: string }[]>(
      `vagas?select=slug,status&empresa_id=eq.${idEmpresa}&order=slug`,
    );
    expect(vagas).toEqual([
      { slug: slugDaVaga, status: "encerrada_empresa" },
      { slug: slugDaCopia, status: "encerrada_empresa" },
    ]);
    await revalidar(baseURL!);
    const resposta = await page.goto(`/vagas/${slugDaVaga}`);
    expect(resposta?.status()).toBe(404);
  });
});
