import { ReactNode } from 'react';
import logoCemaviBranco from '../../assets/logo-cemavi-branco.png';

interface PropriedadesCabecalhoMarca {
  titulo: string;
  subtitulo?: string;
  acoes?: ReactNode;
}

// Classes para botoes colocados sobre a faixa vermelha do cabecalho.
export const classeBotaoCabecalhoPrincipal =
  'inline-flex items-center rounded-md bg-white px-4 py-2 text-sm font-semibold text-marca-700 shadow-sm transition hover:bg-marca-50';
export const classeBotaoCabecalhoContorno =
  'inline-flex items-center rounded-md px-4 py-2 text-sm font-medium text-white ring-1 ring-inset ring-white/60 transition hover:bg-white/10';

/**
 * Faixa vermelha Cemavi com o logo em branco. Fica vermelha tambem no modo
 * escuro (so o fundo das telas escurece).
 */
export default function CabecalhoMarca({ titulo, subtitulo, acoes }: PropriedadesCabecalhoMarca) {
  return (
    <header className="bg-marca-600 text-white shadow-md">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="flex items-center gap-5">
          <img src={logoCemaviBranco} alt="Cemavi" className="h-10 w-auto select-none" draggable={false} />
          <span className="hidden h-10 w-px bg-white/35 sm:block" aria-hidden="true" />
          <div>
            <h1 className="text-xl font-semibold leading-tight">{titulo}</h1>
            {subtitulo && <p className="text-sm text-white/85">{subtitulo}</p>}
          </div>
        </div>
        {acoes && <div className="flex flex-wrap items-center justify-end gap-2">{acoes}</div>}
      </div>
    </header>
  );
}
