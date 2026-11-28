import { ReactNode, useEffect, useState } from 'react';
import { useTema } from '../../contexto/tema-contexto';
import BotaoVerificarAtualizacoes from '../compartilhado/botao-verificar-atualizacoes';
import PainelMonitoramento from '../compartilhado/painel-monitoramento';
import { EmpresaSistema } from '../../tipos/boletos';
import type { EstadoInicializacaoWindows } from '../../tipos/sistema';

export type AbaConfiguracoes = 'geral' | 'planilhas' | 'importacao';

interface PropriedadesPainelConfiguracoes {
  aberto: boolean;
  aoFechar: () => void;
  aba: AbaConfiguracoes;
  aoTrocarAba: (aba: AbaConfiguracoes) => void;
  empresas: EmpresaSistema[];
  // Conteudo da aba "Planilhas" (cadastro de empresa, novo ano, baixar Excel),
  // que depende do estado da pagina de boletos.
  conteudoPlanilhas: ReactNode;
}

const ABAS: { id: AbaConfiguracoes; rotulo: string }[] = [
  { id: 'geral', rotulo: 'Geral' },
  { id: 'planilhas', rotulo: 'Planilhas' },
  { id: 'importacao', rotulo: 'Importação' },
];

function Interruptor({
  ligado,
  aoAlternar,
  rotulo,
  desabilitado = false,
}: {
  ligado: boolean;
  aoAlternar: () => void;
  rotulo: string;
  desabilitado?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      onClick={aoAlternar}
      disabled={desabilitado}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-40 ${
        ligado ? 'bg-marca-600' : 'bg-slate-300 dark:bg-slate-600'
      }`}
    >
      <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${ligado ? 'translate-x-5' : 'translate-x-0.5'}`} />
    </button>
  );
}

function Linha({ titulo, descricao, children }: { titulo: string; descricao?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{titulo}</p>
        {descricao && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{descricao}</p>}
      </div>
      {children}
    </div>
  );
}

function AbaGeral() {
  const { temaEscuro, alternarTema } = useTema();
  const [versao, setVersao] = useState<string | null>(null);
  const [inicializacao, setInicializacao] = useState<EstadoInicializacaoWindows | null>(null);

  useEffect(() => {
    window.atualizacoes?.obterVersaoAtual().then(setVersao).catch(() => setVersao(null));
    window.sistema?.obterInicializacaoComWindows().then(setInicializacao).catch(() => setInicializacao(null));
  }, []);

  async function alternarInicializacao() {
    if (!window.sistema || !inicializacao) return;
    setInicializacao(await window.sistema.definirInicializacaoComWindows(!inicializacao.ativo));
  }

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-slate-200 px-4 dark:border-slate-700">
        <h3 className="pt-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Aparência</h3>
        <Linha titulo="Modo escuro" descricao="Escurece o fundo das telas. A faixa vermelha continua igual.">
          <Interruptor ligado={temaEscuro} aoAlternar={alternarTema} rotulo="Modo escuro" />
        </Linha>
      </section>

      <section className="divide-y divide-slate-100 rounded-lg border border-slate-200 px-4 dark:divide-slate-800 dark:border-slate-700">
        <h3 className="pt-3 pb-1 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Sistema</h3>
        <Linha titulo="Iniciar com o Windows" descricao={
          inicializacao?.disponivel
            ? 'Abre o sistema ao ligar o PC e mostra os boletos novos para revisar.'
            : 'Disponivel apenas no sistema instalado.'
        }>
          <Interruptor
            ligado={Boolean(inicializacao?.ativo)}
            aoAlternar={alternarInicializacao}
            rotulo="Iniciar com o Windows"
            desabilitado={!inicializacao?.disponivel}
          />
        </Linha>
        <Linha titulo="Atualizações" descricao={versao ? `Versao instalada: ${versao}` : 'Disponivel apenas no sistema instalado.'}>
          <BotaoVerificarAtualizacoes />
        </Linha>
      </section>
    </div>
  );
}

/**
 * Painel lateral de Configuracoes (abre pela engrenagem do cabecalho).
 * Fica sempre montado para o botao de atualizacoes continuar ouvindo os
 * eventos do auto-update mesmo com o painel fechado.
 */
export default function PainelConfiguracoes({
  aberto,
  aoFechar,
  aba,
  aoTrocarAba,
  empresas,
  conteudoPlanilhas,
}: PropriedadesPainelConfiguracoes) {
  useEffect(() => {
    if (!aberto) return undefined;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') aoFechar();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [aberto, aoFechar]);

  return (
    <>
      {aberto && <button type="button" className="fixed inset-0 z-40 bg-black/30" onClick={aoFechar} aria-label="Fechar configurações" />}

      <aside
        aria-hidden={!aberto}
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-md transform flex-col border-l border-slate-200 bg-white shadow-2xl transition-transform duration-300 dark:border-slate-800 dark:bg-slate-900 ${
          aberto ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between bg-marca-600 px-5 py-4 text-white">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <IconeEngrenagem className="h-5 w-5" />
            Configurações
          </h2>
          <button type="button" onClick={aoFechar} className="rounded-md p-1 hover:bg-white/15" aria-label="Fechar">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <nav className="flex border-b border-slate-200 px-3 dark:border-slate-800" role="tablist">
          {ABAS.map(item => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={aba === item.id}
              onClick={() => aoTrocarAba(item.id)}
              className={`px-3 py-3 text-sm font-medium transition ${
                aba === item.id
                  ? 'text-marca-700 shadow-[inset_0_-2px_0] shadow-marca-600 dark:text-marca-300'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {item.rotulo}
            </button>
          ))}
        </nav>

        <div className="flex-1 overflow-y-auto p-5">
          {/* As abas ficam montadas (so escondidas) para manter o que foi digitado. */}
          <div hidden={aba !== 'geral'}>
            <AbaGeral />
          </div>
          <div hidden={aba !== 'planilhas'}>{conteudoPlanilhas}</div>
          <div hidden={aba !== 'importacao'}>
            <PainelMonitoramento empresas={empresas} />
          </div>
        </div>
      </aside>
    </>
  );
}

export function IconeEngrenagem({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
      />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  );
}
