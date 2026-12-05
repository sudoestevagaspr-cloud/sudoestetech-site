// CNPJ no navegador: a mesma conta do banco (privado.cnpj_valido), para a
// empresa ver o erro de digitação na hora. O banco confere de novo ao gravar.
//
// Aceita o formato numérico e o novo formato alfanumérico da Receita (em uso
// desde julho de 2026), em que cada caractere vale o código dele menos 48:
// "0" vale 0, "9" vale 9, "A" vale 17, "B" vale 18...

/** Só letras e números, em maiúsculas: "12.abc.345/01de-35" → "12ABC34501DE35". */
export function normalizarCnpj(texto: string): string {
  return texto.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
}

function digitoVerificador(valores: number[], pesos: number[]): number {
  const soma = valores.reduce((total, valor, i) => total + valor * pesos[i], 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** Confere os dois dígitos verificadores (recebe o CNPJ com ou sem pontuação). */
export function cnpjValido(texto: string): boolean {
  const cnpj = normalizarCnpj(texto);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj)) return false;
  // "00000000000000", "11111111111111"... passam na conta, mas não existem.
  if (/^(.)\1{13}$/.test(cnpj)) return false;

  const valores = [...cnpj].map((c) => c.charCodeAt(0) - 48);
  const dv1 = digitoVerificador(valores.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const dv2 = digitoVerificador([...valores.slice(0, 12), dv1], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return valores[12] === dv1 && valores[13] === dv2;
}

/** "11222333000181" → "11.222.333/0001-81". Enquanto incompleto, pontua o que já tem. */
export function formatarCnpj(texto: string): string {
  const c = normalizarCnpj(texto).slice(0, 14);
  const partes = [c.slice(0, 2), c.slice(2, 5), c.slice(5, 8), c.slice(8, 12), c.slice(12, 14)];
  let resultado = partes[0];
  if (partes[1]) resultado += `.${partes[1]}`;
  if (partes[2]) resultado += `.${partes[2]}`;
  if (partes[3]) resultado += `/${partes[3]}`;
  if (partes[4]) resultado += `-${partes[4]}`;
  return resultado;
}
