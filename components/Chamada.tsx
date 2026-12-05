import Link from "next/link";

// Chamada para empresas no fim da lista. Desde a Fase 3 leva ao pré-cadastro
// (decisão 18): aprovada, a empresa publica as próprias vagas no painel.
export function Chamada() {
  return (
    <div className="conteudo">
      <section
        aria-labelledby="titulo-chamada"
        className="cartao mt-6 mb-8 flex flex-col gap-3.5 p-[22px] min-[700px]:flex-row min-[700px]:items-center min-[700px]:justify-between min-[700px]:px-8 min-[700px]:py-7"
      >
        <div>
          <h2 id="titulo-chamada" className="mb-1.5 text-[19px] font-extrabold text-white">
            Tem vaga de TI na região?
          </h2>
          <p className="text-[15px] text-apoio">
            Faça o pré-cadastro da sua empresa. Depois da aprovação, você publica e edita as vagas
            direto no site, e elas vão ao ar na hora.
          </p>
        </div>
        <Link className="botao botao-cheio flex-none" href="/anunciar">
          Anunciar vaga
        </Link>
      </section>
    </div>
  );
}
