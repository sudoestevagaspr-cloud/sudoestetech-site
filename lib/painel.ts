// Regras dos formulários das empresas que rodam no navegador (pré-cadastro e
// painel): situação de cada vaga, o formulário da vaga e a conferência dos
// campos antes de gravar.
//
// O banco confere tudo de novo (gatilhos e limites da Fase 1 e da migration
// 20261205120000). Conferir aqui antes só serve para a empresa ver o erro na
// hora, ao lado do campo, em vez de uma mensagem genérica depois de enviar.
// As funções são puras e têm testes em tests/unidade/painel.test.ts.

import { diaEmBrasilia, diasEntre, formatarData } from "./datas";

/** Tamanhos máximos, iguais aos do banco. */
export const LIMITES = {
  cargo: 150,
  atividades: 5000,
  requisitos: 5000,
  beneficios: 3000,
  comoSeCandidatar: 1000,
  observacao: 1000,
  link: 1000,
  descricaoEmpresa: 1000,
  enderecoWeb: 300,
  telefone: 30,
  razaoSocial: 200,
  nomeFantasia: 120,
  email: 254,
} as const;

/** A vaga fica no ar no máximo 90 dias depois da publicação (decisão 5). */
export const MAXIMO_DIAS_NO_AR = 90;
export const MINIMO_DA_SENHA = 8;
export const MAXIMO_AREAS_SECUNDARIAS = 2;

// ---------------------------------------------------------------------
// Datas
// ---------------------------------------------------------------------

/** "2026-12-05" + 3 dias → "2026-12-08". */
export function somarDias(dia: string, dias: number): string {
  const [a, m, d] = dia.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------
// Vagas no painel
// ---------------------------------------------------------------------

export type StatusDaVaga = "ativa" | "encerrada_empresa" | "expirada" | "removida_admin" | "suspensa";

/** Uma vaga como o painel lê da tabela vagas (o RLS só entrega as da empresa). */
export type VagaDoPainel = {
  id: string;
  slug: string;
  cargo: string;
  status: StatusDaVaga;
  origem: "empresa" | "curada";
  encerra_em: string;
  publicada_em: string;
  saiu_do_ar_em: string | null;
  prazo_informado: boolean;
  cidade_id: string;
  area_principal_id: string;
  areas_secundarias: string[];
  niveis: string[];
  contratos: string[];
  modalidades: string[];
  atividades: string;
  requisitos: string;
  link_candidatura: string;
  salario_min: number | string | null;
  salario_max: number | string | null;
  salario_a_combinar: boolean;
  beneficios: string | null;
  pcd: boolean;
  como_se_candidatar: string | null;
  observacao: string | null;
};

export const COLUNAS_DA_VAGA =
  "id,slug,cargo,status,origem,encerra_em,publicada_em,saiu_do_ar_em,prazo_informado,cidade_id,area_principal_id," +
  "areas_secundarias,niveis,contratos,modalidades,atividades,requisitos,link_candidatura,salario_min," +
  "salario_max,salario_a_combinar,beneficios,pcd,como_se_candidatar,observacao";

export type Situacao = "no_ar" | "encerrada" | "expirada" | "removida" | "suspensa";

export const NOMES_DAS_SITUACOES: Record<Situacao, string> = {
  no_ar: "No ar",
  encerrada: "Encerrada pela empresa",
  expirada: "Expirada",
  removida: "Removida pela administração",
  suspensa: "Suspensa",
};

/**
 * Situação que o painel mostra. Uma vaga "ativa" com o prazo vencido já saiu
 * do site (a vitrine esconde na hora), então aparece como expirada.
 */
export function situacaoDaVaga(vaga: Pick<VagaDoPainel, "status" | "encerra_em">, hoje: string): Situacao {
  switch (vaga.status) {
    case "ativa":
      return vaga.encerra_em >= hoje ? "no_ar" : "expirada";
    case "encerrada_empresa":
      return "encerrada";
    case "expirada":
      return "expirada";
    case "removida_admin":
      return "removida";
    case "suspensa":
      return "suspensa";
  }
}

/**
 * Frase da situação no card do painel: "No ar até 05/01/2027",
 * "Encerrada em 10/12/2026"...
 */
export function textoDaSituacao(
  vaga: Pick<VagaDoPainel, "status" | "encerra_em" | "saiu_do_ar_em" | "prazo_informado">,
  hoje: string,
): string {
  const situacao = situacaoDaVaga(vaga, hoje);
  const saiu = vaga.saiu_do_ar_em ? formatarData(diaEmBrasilia(vaga.saiu_do_ar_em)) : null;
  switch (situacao) {
    case "no_ar":
      return vaga.prazo_informado
        ? `No ar até ${formatarData(vaga.encerra_em)}`
        : `No ar até ${formatarData(vaga.encerra_em)} (no site: prazo não informado)`;
    case "encerrada":
      return saiu ? `Encerrada em ${saiu}` : "Encerrada";
    case "expirada":
      // "ativa" com o prazo vencido: saiu do site no fim do dia encerra_em.
      return vaga.status === "ativa" || !saiu
        ? `Prazo terminou em ${formatarData(vaga.encerra_em)}`
        : `Expirou em ${saiu}`;
    case "removida":
      return saiu ? `Removida pela administração em ${saiu}` : "Removida pela administração";
    case "suspensa":
      return "Fora do ar (suspensa)";
  }
}

/** "1 visualização", "2 visualizações". */
export function contar(n: number, singular: string, plural: string): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? singular : plural}`;
}

// ---------------------------------------------------------------------
// Listas fixas no formulário
// ---------------------------------------------------------------------

export type ItemDaLista = { id: string; nome: string; ativo: boolean };

/**
 * Opções de uma lista no formulário: os itens ativos, mais os desativados
 * que a vaga já usa (o admin pode desativar um item depois que a vaga foi
 * publicada; ele continua valendo nela até a empresa trocar).
 */
export function opcoesDaLista<T extends ItemDaLista>(itens: T[], usados: string[]): T[] {
  return itens.filter((item) => item.ativo || usados.includes(item.id));
}

// ---------------------------------------------------------------------
// Formulário da vaga
// ---------------------------------------------------------------------

export type SituacaoDoSalario = "faixa" | "a_combinar" | "nao_informado";

export type FormularioVaga = {
  cargo: string;
  areaPrincipal: string;
  areasSecundarias: string[];
  niveis: string[];
  contratos: string[];
  modalidades: string[];
  cidade: string;
  atividades: string;
  requisitos: string;
  link: string;
  encerraEm: string;
  salario: SituacaoDoSalario;
  salarioMin: string;
  salarioMax: string;
  beneficios: string;
  pcd: boolean;
  comoSeCandidatar: string;
  observacao: string;
};

export const FORMULARIO_VAZIO: FormularioVaga = {
  cargo: "",
  areaPrincipal: "",
  areasSecundarias: [],
  niveis: [],
  contratos: [],
  modalidades: [],
  cidade: "",
  atividades: "",
  requisitos: "",
  link: "",
  encerraEm: "",
  salario: "nao_informado",
  salarioMin: "",
  salarioMax: "",
  beneficios: "",
  pcd: false,
  comoSeCandidatar: "",
  observacao: "",
};

function valorParaTexto(valor: number | string | null): string {
  if (valor === null || valor === "") return "";
  const n = Number(valor);
  if (!Number.isFinite(n)) return "";
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ",");
}

/**
 * Preenche o formulário com uma vaga. Ao duplicar (decisão 6), a data de
 * encerramento fica em branco: a vaga nova tem prazo próprio.
 */
export function formularioDaVaga(vaga: VagaDoPainel, modo: "editar" | "duplicar"): FormularioVaga {
  const temFaixa = vaga.salario_min !== null || vaga.salario_max !== null;
  return {
    cargo: vaga.cargo,
    areaPrincipal: vaga.area_principal_id,
    areasSecundarias: [...vaga.areas_secundarias],
    niveis: [...vaga.niveis],
    contratos: [...vaga.contratos],
    modalidades: [...vaga.modalidades],
    cidade: vaga.cidade_id,
    atividades: vaga.atividades,
    requisitos: vaga.requisitos,
    link: vaga.link_candidatura,
    encerraEm: modo === "editar" ? vaga.encerra_em : "",
    salario: vaga.salario_a_combinar ? "a_combinar" : temFaixa ? "faixa" : "nao_informado",
    salarioMin: valorParaTexto(vaga.salario_min),
    salarioMax: valorParaTexto(vaga.salario_max),
    beneficios: vaga.beneficios ?? "",
    pcd: vaga.pcd,
    comoSeCandidatar: vaga.como_se_candidatar ?? "",
    observacao: vaga.observacao ?? "",
  };
}

/** "5.000" → 5000; "4500,50" → 4500.5; vazio → null; texto inválido → NaN. */
export function lerValorEmReais(texto: string): number | null {
  const limpo = texto.replace(/\s|R\$/gi, "");
  if (!limpo) return null;
  // Ponto como separador de milhar e vírgula como decimal, como se escreve no Brasil.
  const normal = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo.replace(/\.(?=\d{3}(\D|$))/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(normal)) return Number.NaN;
  return Number(normal);
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Link de candidatura aceito pelo banco: https://, http:// ou mailto: (decisão 14). */
export function linkDeCandidaturaValido(link: string): boolean {
  return /^(https?:\/\/|mailto:)\S+$/i.test(link) && link.length <= LIMITES.link;
}

/**
 * Ajuda quem digita o link: um e-mail vira "mailto:", e um endereço sem o
 * começo ganha "https://". "rh@empresa.com" → "mailto:rh@empresa.com".
 */
export function completarLinkDeCandidatura(texto: string): string {
  const t = texto.trim();
  if (!t || /^(https?:\/\/|mailto:)/i.test(t)) return t;
  if (EMAIL.test(t)) return `mailto:${t}`;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t)) return `https://${t}`;
  return t;
}

export type ErrosDaVaga = Partial<Record<keyof FormularioVaga, string>>;

/**
 * Confere o formulário antes de enviar.
 * @param hoje dia de hoje em Brasília
 * @param publicadaEm dia da publicação (na edição); na vaga nova, hoje
 * @param curada vaga cadastrada pelo admin (pode ficar sem nível)
 */
export function validarVaga(
  f: FormularioVaga,
  { hoje, publicadaEm = hoje, curada = false }: { hoje: string; publicadaEm?: string; curada?: boolean },
): ErrosDaVaga {
  const erros: ErrosDaVaga = {};
  const cargo = f.cargo.trim();
  if (cargo.length < 3) erros.cargo = "Escreva o cargo (pelo menos 3 letras).";
  else if (cargo.length > LIMITES.cargo) erros.cargo = `O cargo pode ter até ${LIMITES.cargo} caracteres.`;

  if (!f.areaPrincipal) erros.areaPrincipal = "Escolha a área principal.";
  if (f.areasSecundarias.length > MAXIMO_AREAS_SECUNDARIAS) erros.areasSecundarias = "Escolha no máximo 2 áreas secundárias.";
  else if (f.areasSecundarias.includes(f.areaPrincipal)) {
    erros.areasSecundarias = "A área secundária não pode ser igual à principal.";
  }
  if (f.niveis.length === 0 && !curada) erros.niveis = "Marque pelo menos um nível.";
  if (f.contratos.length === 0) erros.contratos = "Marque pelo menos um tipo de contrato.";
  if (f.modalidades.length === 0) erros.modalidades = "Marque pelo menos uma modalidade.";
  if (!f.cidade) erros.cidade = "Escolha a cidade.";

  const textos = [
    ["atividades", "as atividades", LIMITES.atividades, true],
    ["requisitos", "os requisitos", LIMITES.requisitos, true],
    ["beneficios", "Benefícios", LIMITES.beneficios, false],
    ["comoSeCandidatar", "Como se candidatar", LIMITES.comoSeCandidatar, false],
    ["observacao", "Observação", LIMITES.observacao, false],
  ] as const;
  for (const [campo, nome, limite, obrigatorio] of textos) {
    const valor = f[campo].trim();
    if (obrigatorio && !valor) erros[campo] = `Escreva ${nome}.`;
    else if (valor.length > limite) erros[campo] = `Este campo pode ter até ${limite.toLocaleString("pt-BR")} caracteres.`;
  }

  if (!f.link.trim()) erros.link = "Informe o link ou o e-mail para a candidatura.";
  else if (!linkDeCandidaturaValido(f.link.trim())) {
    erros.link = "Use um link que comece com https:// ou um e-mail (ex.: rh@empresa.com.br).";
  }

  const ultimoDia = somarDias(publicadaEm, MAXIMO_DIAS_NO_AR);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.encerraEm)) erros.encerraEm = "Escolha a data de encerramento.";
  else if (f.encerraEm < hoje) erros.encerraEm = "A data de encerramento não pode estar no passado.";
  else if (diasEntre(publicadaEm, f.encerraEm) > MAXIMO_DIAS_NO_AR) {
    erros.encerraEm = `A vaga pode ficar no ar até ${MAXIMO_DIAS_NO_AR} dias depois da publicação (até ${ultimoDia.split("-").reverse().join("/")}).`;
  }

  if (f.salario === "faixa") {
    const min = lerValorEmReais(f.salarioMin);
    const max = lerValorEmReais(f.salarioMax);
    if (min === null && max === null) erros.salarioMin = "Informe o salário mínimo, o máximo ou os dois.";
    else if (Number.isNaN(min) || Number.isNaN(max) || (min !== null && min <= 0) || (max !== null && max <= 0)) {
      erros.salarioMin = "Use só números, em reais por mês (ex.: 3.500).";
    } else if (min !== null && max !== null && min > max) erros.salarioMax = "O máximo não pode ser menor que o mínimo.";
    else if ((min ?? 0) > 999_999 || (max ?? 0) > 999_999) erros.salarioMin = "Confira o valor: é o salário por mês, em reais.";
  }
  return erros;
}

const textoOuNulo = (texto: string) => texto.trim() || null;

/**
 * Converte o formulário nas colunas da tabela vagas. Serve para publicar
 * (rpc publicar_vaga) e para editar (update). Empresa, origem, status e datas
 * automáticas ficam de fora: quem decide é o banco.
 */
export function dadosDaVagaParaOBanco(f: FormularioVaga): Record<string, unknown> {
  const faixa = f.salario === "faixa";
  return {
    cargo: f.cargo.trim(),
    area_principal_id: f.areaPrincipal,
    areas_secundarias: f.areasSecundarias.filter((a) => a !== f.areaPrincipal),
    niveis: f.niveis,
    contratos: f.contratos,
    modalidades: f.modalidades,
    cidade_id: f.cidade,
    atividades: f.atividades.trim(),
    requisitos: f.requisitos.trim(),
    link_candidatura: f.link.trim(),
    encerra_em: f.encerraEm,
    salario_a_combinar: f.salario === "a_combinar",
    salario_min: faixa ? lerValorEmReais(f.salarioMin) : null,
    salario_max: faixa ? lerValorEmReais(f.salarioMax) : null,
    beneficios: textoOuNulo(f.beneficios),
    pcd: f.pcd,
    como_se_candidatar: textoOuNulo(f.comoSeCandidatar),
    observacao: textoOuNulo(f.observacao),
  };
}

// ---------------------------------------------------------------------
// Dados da empresa
// ---------------------------------------------------------------------

export type DadosEditaveis = {
  descricao: string;
  site: string;
  linkedin: string;
  instagram: string;
  telefone: string;
};

export type ErrosDaEmpresa = Partial<Record<keyof DadosEditaveis, string>>;

/** Telefone aceito pelo banco: números e ( ) + - . e espaço, de 8 a 30 sinais. */
export function telefoneValido(telefone: string): boolean {
  return /^[0-9 ()+.-]{8,30}$/.test(telefone) && (telefone.match(/\d/g)?.length ?? 0) >= 8;
}

/** "46999990000" → "(46) 99999-0000". Telefone fora do padrão brasileiro fica como foi digitado. */
export function formatarTelefone(texto: string): string {
  const digitos = texto.replace(/\D/g, "");
  if (digitos.length === 11) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
  if (digitos.length === 10) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  return texto.trim();
}

/** E-mail no formato aceito pelo banco. */
export function emailValido(email: string): boolean {
  return EMAIL.test(email.trim()) && email.trim().length <= LIMITES.email;
}

/** Endereço com https:// na frente, se a pessoa esqueceu: "empresa.com.br" → "https://empresa.com.br". */
export function completarEndereco(texto: string): string {
  const t = texto.trim();
  if (!t || /^https?:\/\//i.test(t)) return t;
  return `https://${t}`;
}

/** "@empresa" ou "empresa" → "https://www.instagram.com/empresa/". */
export function completarInstagram(texto: string): string {
  const t = texto.trim();
  const perfil = t.match(/^@?([A-Za-z0-9._]{1,30})$/);
  if (perfil) return `https://www.instagram.com/${perfil[1]}/`;
  return completarEndereco(t);
}

function enderecoValido(texto: string, dominio?: RegExp): boolean {
  try {
    const url = new URL(texto);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    return dominio ? dominio.test(url.hostname) : url.hostname.includes(".");
  } catch {
    return false;
  }
}

export function validarEmpresa(d: DadosEditaveis): ErrosDaEmpresa {
  const erros: ErrosDaEmpresa = {};
  if (d.descricao.trim().length > LIMITES.descricaoEmpresa) {
    erros.descricao = `A descrição pode ter até ${LIMITES.descricaoEmpresa.toLocaleString("pt-BR")} caracteres.`;
  }
  const site = d.site.trim();
  if (site && (!enderecoValido(site) || site.length > LIMITES.enderecoWeb)) {
    erros.site = "Confira o endereço do site (ex.: https://www.empresa.com.br).";
  }
  const linkedin = d.linkedin.trim();
  if (linkedin && (!enderecoValido(linkedin, /(^|\.)linkedin\.com$/i) || linkedin.length > LIMITES.enderecoWeb)) {
    erros.linkedin = "Use o endereço da página da empresa no LinkedIn (ex.: https://www.linkedin.com/company/empresa).";
  }
  const instagram = d.instagram.trim();
  if (instagram && (!enderecoValido(instagram, /(^|\.)instagram\.com$/i) || instagram.length > LIMITES.enderecoWeb)) {
    erros.instagram = "Use o @ ou o endereço do perfil no Instagram (ex.: https://www.instagram.com/empresa/).";
  }
  // Obrigatório, como no pré-cadastro: é por ele que a Sudoeste Tech fala com a empresa.
  const telefone = d.telefone.trim();
  if (!telefone) erros.telefone = "Informe o telefone com DDD (ex.: (46) 99999-0000).";
  else if (!telefoneValido(telefone)) erros.telefone = "Use só números, com DDD (ex.: (46) 99999-0000).";
  return erros;
}

// ---------------------------------------------------------------------
// Mensagens de erro do banco
// ---------------------------------------------------------------------

/** Erro devolvido pelo supabase-js (PostgREST, Auth ou Storage). */
export type ErroDoSupabase = { code?: string; message?: string; status?: number; name?: string } | null | undefined;

const RESTRICOES: Record<string, string> = {
  vagas_cargo_tamanho: "O cargo precisa ter de 3 a 150 caracteres.",
  vagas_link_valido: "O link de candidatura precisa começar com https:// ou ser um e-mail.",
  vagas_atividades_tamanho: "As atividades passaram do tamanho máximo.",
  vagas_requisitos_tamanho: "Os requisitos passaram do tamanho máximo.",
  vagas_beneficios_tamanho: "Os benefícios passaram do tamanho máximo.",
  vagas_como_se_candidatar_tamanho: "\"Como se candidatar\" passou do tamanho máximo.",
  vagas_observacao_tamanho: "A observação passou do tamanho máximo.",
  vagas_salario_faixa: "O salário mínimo não pode ser maior que o máximo.",
  empresas_descricao_tamanho: "A descrição passou de 1.000 caracteres.",
  empresas_telefone_valido: "Confira o telefone: só números, com DDD.",
  empresas_site_valido: "O site precisa começar com https://.",
  empresas_linkedin_valido: "O LinkedIn precisa começar com https://.",
  empresas_instagram_valido: "O Instagram precisa começar com https://.",
  pedidos_telefone_valido: "Confira o telefone: só números, com DDD.",
  pedidos_cnpj_valido: "Confira o CNPJ: os dígitos não batem.",
  pedidos_email_valido: "Confira o e-mail.",
};

/**
 * Transforma o erro do banco numa frase para a empresa. As mensagens dos
 * gatilhos já são em português ("Informe pelo menos um nível."), então
 * aparecem como vieram; as restrições (check) ganham uma frase própria.
 */
export function mensagemDoErro(erro: ErroDoSupabase): string {
  if (!erro) return "Algo deu errado. Tente de novo.";
  const mensagem = erro.message ?? "";
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(mensagem) || erro.name === "AuthRetryableFetchError") {
    return "Não conseguimos falar com o servidor. Confira sua internet e tente de novo.";
  }
  if (erro.code === "PGRST301" || /jwt expired/i.test(mensagem)) {
    return "Seu login venceu. Entre de novo para continuar.";
  }
  if (erro.code === "23514") {
    const restricao = Object.keys(RESTRICOES).find((nome) => mensagem.includes(nome));
    return restricao ? RESTRICOES[restricao] : "Algum campo está fora do formato aceito. Confira e tente de novo.";
  }
  if (erro.code === "42501" || erro.code === "P0001" || erro.code === "ST001") {
    return mensagem || "Esta ação não é permitida.";
  }
  return "Algo deu errado. Tente de novo em alguns minutos.";
}
