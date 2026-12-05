// Moldura das páginas de texto corrido (termos de uso, política de
// privacidade): coluna estreita, boa para ler no celular e no computador.

export function PaginaDeTexto({
  sobretitulo,
  titulo,
  subtitulo,
  children,
}: {
  sobretitulo: string;
  titulo: string;
  subtitulo?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="conteudo pt-7 pb-12 lg:pt-12">
      <div className="mx-auto flex max-w-[760px] flex-col gap-3">
        <span className="sobretitulo">{sobretitulo}</span>
        <h1 className="text-[28px] leading-tight font-extrabold text-white min-[700px]:text-[36px]">{titulo}</h1>
        {subtitulo && <p className="text-sm text-apoio">{subtitulo}</p>}
        <div className="texto-longo mt-3">{children}</div>
      </div>
    </div>
  );
}
