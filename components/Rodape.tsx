import Link from "next/link";
import { SITE } from "@/lib/config";

export function Rodape() {
  return (
    <footer className="mt-auto border-t border-borda">
      <div className="conteudo flex flex-col gap-2.5 pt-6 pb-8 text-sm text-apoio lg:flex-row lg:items-start lg:justify-between lg:gap-8">
        <div className="flex max-w-[720px] flex-col gap-2.5">
          <p>
            Não somos agência de empregos e não recebemos currículos. A candidatura é feita no link
            de cada empresa: confira sempre as informações na fonte.
          </p>
          <p>
            Tem vaga de TI?{" "}
            <Link className="font-bold" href="/anunciar">
              Faça o pré-cadastro da sua empresa
            </Link>
            . Dúvidas:{" "}
            <a className="font-bold break-words" href={`mailto:${SITE.email}`}>
              {SITE.email}
            </a>
          </p>
        </div>
        <div className="flex flex-col gap-2.5 lg:items-end">
          {/* Links para as empresas e os textos legais (decisão 34). */}
          <nav aria-label="Empresas e informações">
            <ul className="flex flex-wrap gap-x-5 gap-y-1">
              <li>
                <Link className="link-seta min-h-11 lg:min-h-0" href="/entrar">
                  Área da empresa
                </Link>
              </li>
              <li>
                <Link className="link-seta min-h-11 lg:min-h-0" href="/termos">
                  Termos de uso
                </Link>
              </li>
              <li>
                <Link className="link-seta min-h-11 lg:min-h-0" href="/privacidade">
                  Privacidade
                </Link>
              </li>
            </ul>
          </nav>
          <p>
            {SITE.nome} ·{" "}
            <a className="font-bold" href={SITE.instagram} target="_blank" rel="noopener noreferrer">
              {SITE.perfil}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
