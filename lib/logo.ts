// Logo da empresa: o navegador diminui a imagem antes de enviar ao Storage.
//
// Por quê: o logo aparece pequeno (48 a 64 px no card, um pouco maior na
// prévia do WhatsApp). Uma foto de 3 MB tiraria o site do ar no celular com
// internet fraca. Com no máximo 400 px de lado, o arquivo fica com poucos KB.
//
// Cada troca grava um arquivo com nome novo ("logo-<data>.webp"): o navegador
// e a Cloudflare guardam imagens em cache pelo endereço, então um nome novo
// garante que ninguém continua vendo o logo antigo.

export const TIPOS_ACEITOS = ["image/png", "image/jpeg", "image/webp"] as const;
/** Tamanho máximo do arquivo escolhido. O arquivo enviado fica bem menor depois de reduzido. */
export const TAMANHO_MAXIMO_DA_ESCOLHA = 5 * 1024 * 1024;
/** Limite do bucket "logos" no Supabase (migration 20261123040800). */
export const TAMANHO_MAXIMO_DO_ARQUIVO = 1024 * 1024;
export const LADO_MAXIMO = 400;

export type LogoPronto = { arquivo: Blob; extensao: "webp" | "png" | "jpg"; tipo: string };

/** Confere o arquivo escolhido. Devolve a mensagem de erro, ou null se está tudo certo. */
export function conferirArquivoDeLogo(arquivo: { type: string; size: number }): string | null {
  if (!(TIPOS_ACEITOS as readonly string[]).includes(arquivo.type)) {
    return "Use uma imagem PNG, JPEG ou WebP.";
  }
  if (arquivo.size > TAMANHO_MAXIMO_DA_ESCOLHA) {
    return "A imagem passa de 5 MB. Escolha uma menor.";
  }
  return null;
}

/** Medidas novas, sem passar de 400 px de lado e sem aumentar imagem pequena. */
export function medidasReduzidas(largura: number, altura: number, lado = LADO_MAXIMO): { largura: number; altura: number } {
  const escala = Math.min(1, lado / Math.max(largura, altura));
  return { largura: Math.max(1, Math.round(largura * escala)), altura: Math.max(1, Math.round(altura * escala)) };
}

function carregarImagem(arquivo: Blob): Promise<HTMLImageElement> {
  return new Promise((pronto, falhou) => {
    const endereco = URL.createObjectURL(arquivo);
    const imagem = new Image();
    imagem.onload = () => {
      URL.revokeObjectURL(endereco);
      pronto(imagem);
    };
    imagem.onerror = () => {
      URL.revokeObjectURL(endereco);
      falhou(new Error("Não conseguimos abrir esta imagem."));
    };
    imagem.src = endereco;
  });
}

function paraArquivo(tela: HTMLCanvasElement, tipo: string, qualidade?: number): Promise<Blob | null> {
  return new Promise((pronto) => tela.toBlob(pronto, tipo, qualidade));
}

/**
 * Reduz a imagem para no máximo 400 px de lado. Grava em WebP (mantém o
 * fundo transparente e fica pequeno); se o navegador não souber gravar WebP,
 * usa PNG.
 */
export async function prepararLogo(arquivo: Blob): Promise<LogoPronto> {
  const imagem = await carregarImagem(arquivo);
  const { largura, altura } = medidasReduzidas(imagem.naturalWidth, imagem.naturalHeight);
  const tela = document.createElement("canvas");
  tela.width = largura;
  tela.height = altura;
  const desenho = tela.getContext("2d");
  if (!desenho) throw new Error("Este navegador não conseguiu preparar a imagem.");
  desenho.imageSmoothingQuality = "high";
  desenho.drawImage(imagem, 0, 0, largura, altura);

  const webp = await paraArquivo(tela, "image/webp", 0.9);
  // Navegadores que não gravam WebP devolvem PNG no lugar.
  const final = webp && webp.type === "image/webp" ? webp : await paraArquivo(tela, "image/png");
  if (!final) throw new Error("Este navegador não conseguiu preparar a imagem.");
  if (final.size > TAMANHO_MAXIMO_DO_ARQUIVO) throw new Error("A imagem continuou grande demais. Tente outra.");
  const extensao = final.type === "image/webp" ? "webp" : final.type === "image/jpeg" ? "jpg" : "png";
  return { arquivo: final, extensao, tipo: final.type };
}

/** Caminho do arquivo no bucket: sempre na pasta da empresa e com nome novo. */
export function caminhoDoLogo(idEmpresa: string, extensao: string, agora = new Date()): string {
  const carimbo = agora.toISOString().replace(/\D/g, "").slice(0, 14);
  return `${idEmpresa}/logo-${carimbo}.${extensao}`;
}
