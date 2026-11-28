import { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import logoCemaviBranco from '../../assets/logo-cemavi-branco.png';
import { useAtualizacaoPronta } from '../../ganchos/use-atualizacao-pronta';
import type { AbaConfiguracoes } from '../configuracoes/painel-configuracoes';

type PaginaAtiva = 'boletos' | 'cadastro' | 'conferencia';

interface PropriedadesLayoutApp {
  ativo: PaginaAtiva;
  children: ReactNode;
  // Na pagina de boletos o painel de Configuracoes abre ali mesmo; nas outras
  // paginas o botao volta para Boletos e pede para abrir o painel.
  aoAbrirConfiguracoes?: (aba: AbaConfiguracoes) => void;
  // Empresa ja escolhida, repassada ao abrir "Registrar boleto".
  empresaSelecionada?: string;
}

export interface EstadoNavegacaoConfiguracoes {
  abrirConfiguracoes?: AbaConfiguracoes;
}

const classeBotaoContorno =
  'relative inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium text-white ring-1 ring-inset ring-white/60 transition hover:bg-white/10';
const classeBotaoBranco =
  'inline-flex items-center gap-2 rounded-md bg-white px-4 py-2 text-sm font-semibold text-marca-700 shadow-sm transition hover:bg-marca-50';

function Icone({ d, tamanho = 'h-4 w-4' }: { d: string; tamanho?: string }) {
  return (
    <svg className={`${tamanho} shrink-0`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d={d} />
    </svg>
  );
}

const ICONES = {
  boletos: 'M9 7h6m-6 4h6m-6 4h4M6 3h12a1 1 0 011 1v17l-3-2-2 2-2-2-2 2-2-2-3 2V4a1 1 0 011-1z',
  registrar: 'M12 4v16m8-8H4',
  conferencia:
    'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  planilhas: 'M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm0 5h16M4 15h16M10 5v14',
  importacao: 'M3 7a2 2 0 012-2h4l2 2h6a2 2 0 012 2v7a2 2 0 01-2 2H5a2 2 0 01-2-2V7zm9 3v5m0 0l-2-2m2 2l2-2',
  configuracoes:
    'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z',
};

function ItemMenu({ rotulo, icone, ativo = false, aoClicar }: { rotulo: string; icone: string; ativo?: boolean; aoClicar: () => void }) {
  return (
    <button
      type="button"
      onClick={aoClicar}
      aria-current={ativo ? 'page' : undefined}
      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${
        ativo ? 'bg-white font-semibold text-marca-700 shadow-sm' : 'text-white/90 hover:bg-white/10 hover:text-white'
      }`}
    >
      <Icone d={icone} tamanho="h-5 w-5" />
      {rotulo}
    </button>
  );
}

/**
 * Estrutura comum das telas em "L invertido": header vermelho no topo (logo,
 * nome do sistema e os botoes de sempre) e menu lateral na mesma cor,
 * emendados. O conteudo fica na area clara, com o canto de dentro
 * arredondado. Header e menu ficam fixos; so o conteudo rola.
 * O menu so leva a telas e paineis que ja existem no sistema.
 */
export default function LayoutApp({ ativo, children, aoAbrirConfiguracoes, empresaSelecionada }: PropriedadesLayoutApp) {
  const navigate = useNavigate();
  const atualizacaoPronta = useAtualizacaoPronta();

  const abrirConfiguracoes = (aba: AbaConfiguracoes) => {
    if (aoAbrirConfiguracoes) {
      aoAbrirConfiguracoes(aba);
      return;
    }
    const estado: EstadoNavegacaoConfiguracoes = { abrirConfiguracoes: aba };
    navigate('/', { state: estado });
  };

  const abrirCadastro = () => navigate('/cadastro', { state: empresaSelecionada ? { empresaSelecionada } : undefined });

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-marca-600">
      <header className="flex shrink-0 flex-wrap items-center gap-4 py-4 pl-6 pr-8 text-white">
        <button type="button" onClick={() => navigate('/')} className="flex items-center gap-5 text-left" title="Ir para Boletos">
          <img src={logoCemaviBranco} alt="Cemavi" className="h-10 w-auto select-none" draggable={false} />
          <span className="hidden h-10 w-px bg-white/35 sm:block" aria-hidden="true" />
          <span className="text-2xl font-semibold leading-tight">Gestão de Boletos</span>
        </button>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => navigate('/conferencia-pagamentos')}
            className={classeBotaoContorno}
            title="Boletos pendentes de conferencia (divergencia ou nao encontrados)"
          >
            <Icone d={ICONES.conferencia} />
            Conferência de Pagamentos
          </button>
          <button type="button" onClick={abrirCadastro} className={classeBotaoBranco}>
            <Icone d={ICONES.registrar} />
            Registrar Boleto
          </button>
          <button
            type="button"
            onClick={() => abrirConfiguracoes('geral')}
            className={classeBotaoContorno}
            title={atualizacaoPronta ? 'Atualizacao pronta para instalar' : 'Configuracoes'}
          >
            <Icone d={ICONES.configuracoes} />
            Configurações
            {atualizacaoPronta && (
              <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-destaque ring-2 ring-marca-600" aria-label="Atualizacao pronta" />
            )}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-60 shrink-0 flex-col overflow-y-auto px-3 pb-6 pt-2 text-white">
          <nav className="flex flex-col gap-1" aria-label="Menu principal">
            <ItemMenu rotulo="Boletos" icone={ICONES.boletos} ativo={ativo === 'boletos'} aoClicar={() => navigate('/')} />
            <ItemMenu rotulo="Registrar boleto" icone={ICONES.registrar} ativo={ativo === 'cadastro'} aoClicar={abrirCadastro} />
            <ItemMenu
              rotulo="Conferência"
              icone={ICONES.conferencia}
              ativo={ativo === 'conferencia'}
              aoClicar={() => navigate('/conferencia-pagamentos')}
            />
          </nav>

          <p className="mx-3 mb-2 mt-7 text-xs font-medium text-white/60">Ferramentas</p>
          <nav className="flex flex-col gap-1" aria-label="Ferramentas">
            <ItemMenu rotulo="Planilhas" icone={ICONES.planilhas} aoClicar={() => abrirConfiguracoes('planilhas')} />
            <ItemMenu rotulo="Importação automática" icone={ICONES.importacao} aoClicar={() => abrirConfiguracoes('importacao')} />
          </nav>
        </aside>

        <main className="min-w-0 flex-1 overflow-y-auto rounded-tl-[28px] bg-papel transition-colors duration-300 dark:bg-[#0f0c0c]">
          {children}
        </main>
      </div>
    </div>
  );
}

/** Titulo da pagina com as acoes a direita. */
export function TopoPagina({
  titulo,
  descricao,
  extra,
  acoes,
}: {
  titulo: string;
  descricao?: string;
  extra?: ReactNode;
  acoes?: ReactNode;
}) {
  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">{titulo}</h1>
        {extra}
        {acoes && <div className="ml-auto flex flex-wrap items-center gap-2">{acoes}</div>}
      </div>
      {descricao && <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">{descricao}</p>}
    </div>
  );
}

export const classeBotaoPrincipal =
  'inline-flex items-center gap-2 rounded-lg bg-marca-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-marca-700 disabled:cursor-not-allowed disabled:opacity-50';
export const classeBotaoSecundario =
  'inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-inset ring-slate-200 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800';
