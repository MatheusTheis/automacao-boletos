import { ReactNode } from 'react';
import { useValoresResumoVisiveis } from '../../ganchos/use-valores-resumo-visiveis';
import { ResumoBoletos } from '../../tipos/boletos';
import { formatarMoeda, mascararMoeda, mascararNumero } from '../../utilitarios/formatacao';

interface PropriedadesCardsResumo {
  resumo: ResumoBoletos;
}

interface CardResumo {
  titulo: string;
  quantidade: number;
  valor: string;
  valorOculto: string;
  estilo: EstiloCard;
  icone: ReactNode;
}

// Faixa de cor cheia no topo (titulo + icone) e corpo com fundo suave da
// mesma cor, com o numero na cor forte. No modo escuro o texto clareia
// para manter o contraste sobre o fundo escuro.
interface EstiloCard {
  faixa: string;
  fundo: string;
  texto: string;
  textoSecundario: string;
}

const ESTILOS: Record<'total' | 'pagos' | 'emAberto' | 'atrasados' | 'vencemHoje', EstiloCard> = {
  // Total e informativo, nao alerta: grafite neutro para nao competir com a
  // faixa vermelha do cabecalho nem com o bordo de "Atrasados".
  total: {
    faixa: 'bg-zinc-700',
    fundo: 'bg-zinc-500/10 dark:bg-zinc-400/10',
    texto: 'text-zinc-700 dark:text-zinc-100',
    textoSecundario: 'text-zinc-600 dark:text-zinc-300',
  },
  pagos: {
    faixa: 'bg-emerald-700',
    fundo: 'bg-emerald-600/10 dark:bg-emerald-400/10',
    texto: 'text-emerald-700 dark:text-emerald-300',
    textoSecundario: 'text-emerald-700/80 dark:text-emerald-300/80',
  },
  emAberto: {
    faixa: 'bg-amber-600',
    fundo: 'bg-amber-500/15 dark:bg-amber-400/10',
    texto: 'text-amber-700 dark:text-amber-300',
    textoSecundario: 'text-amber-700/80 dark:text-amber-300/80',
  },
  atrasados: {
    faixa: 'bg-atraso-700',
    fundo: 'bg-atraso-600/10 dark:bg-atraso-400/10',
    texto: 'text-atraso-700 dark:text-atraso-300',
    textoSecundario: 'text-atraso-700/80 dark:text-atraso-300/80',
  },
  vencemHoje: {
    faixa: 'bg-orange-600',
    fundo: 'bg-orange-500/10 dark:bg-orange-400/10',
    texto: 'text-orange-700 dark:text-orange-300',
    textoSecundario: 'text-orange-700/80 dark:text-orange-300/80',
  },
};

function IconeTotal() {
  return (
    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 20V10m5 10V4m5 16v-6" />
    </svg>
  );
}

function IconePago() {
  return (
    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="m5 13 4 4L19 7" />
    </svg>
  );
}

function IconeEmAberto() {
  return (
    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3a9 9 0 1 0 9 9" />
    </svg>
  );
}

function IconeAlerta() {
  return (
    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01" />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
      />
    </svg>
  );
}

export default function CardsResumo({ resumo }: PropriedadesCardsResumo) {
  const { totais, valores } = resumo;
  const { valoresVisiveis, alternarVisibilidade } = useValoresResumoVisiveis();

  const cards: CardResumo[] = [
    {
      titulo: 'Total de Boletos',
      quantidade: totais.linhas,
      valor: formatarMoeda(valores.total),
      valorOculto: mascararMoeda(),
      estilo: ESTILOS.total,
      icone: <IconeTotal />,
    },
    {
      titulo: 'Pagos',
      quantidade: totais.pagos,
      valor: formatarMoeda(valores.pago),
      valorOculto: mascararMoeda(),
      estilo: ESTILOS.pagos,
      icone: <IconePago />,
    },
    {
      titulo: 'Em Aberto',
      quantidade: totais.emAberto,
      valor: formatarMoeda(valores.emAberto),
      valorOculto: mascararMoeda(),
      estilo: ESTILOS.emAberto,
      icone: <IconeEmAberto />,
    },
    {
      titulo: 'Atrasados',
      quantidade: totais.atrasados,
      valor: formatarMoeda(valores.atrasado),
      valorOculto: mascararMoeda(),
      estilo: ESTILOS.atrasados,
      icone: <IconeAlerta />,
    },
    {
      titulo: 'Vencem Hoje',
      quantidade: totais.vencemHoje,
      valor: 'Atencao',
      valorOculto: '*******',
      estilo: ESTILOS.vencemHoje,
      icone: <IconeAlerta />,
    },
  ];

  return (
    <section className="mb-6">
      {/* Ocultar valores fica colado no titulo: age sobre os numeros destes cards. */}
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-slate-100">Resumo Geral</h2>
        <button
          type="button"
          onClick={alternarVisibilidade}
          aria-pressed={!valoresVisiveis}
          aria-label={valoresVisiveis ? 'Ocultar valores' : 'Mostrar valores'}
          title={valoresVisiveis ? 'Ocultar valores' : 'Mostrar valores'}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          {valoresVisiveis ? (
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
              />
            </svg>
          ) : (
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3l18 18" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.477 10.487A3 3 0 0012 15a3 3 0 002.121-.879" />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9.88 5.09A9.771 9.771 0 0112 5c4.478 0 8.268 2.943 9.542 7a9.75 9.75 0 01-4.076 5.135M6.228 6.228A9.776 9.776 0 002.458 12c1.274 4.057 5.064 7 9.542 7a9.77 9.77 0 005.087-1.424"
              />
            </svg>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
        {cards.map(card => (
          <div key={card.titulo} className={`overflow-hidden rounded-xl ${card.estilo.fundo}`}>
            <div className={`flex items-center justify-between px-4 py-2 text-white ${card.estilo.faixa}`}>
              <p className="text-sm font-medium">{card.titulo}</p>
              <span aria-hidden="true">{card.icone}</span>
            </div>
            <div className="px-4 pb-4 pt-3">
              <p className={`text-3xl font-bold tabular-nums ${card.estilo.texto}`}>
                {valoresVisiveis ? card.quantidade : mascararNumero(card.quantidade)}
              </p>
              <p className={`mt-1 text-xs tabular-nums ${card.estilo.textoSecundario}`}>
                {valoresVisiveis ? card.valor : card.valorOculto}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
