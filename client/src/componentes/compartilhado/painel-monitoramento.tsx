import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { montarUrlApi } from '../../servicos/api';
import { EmpresaSistema } from '../../tipos/boletos';
import type { EstadoInicializacaoWindows } from '../../tipos/sistema';

interface PastaStatus {
  id: string;
  caminho: string;
  empresa: string;
  ativa: boolean;
  existe: boolean;
  erro?: string;
}

interface EventoHistorico {
  id: string;
  data: string;
  arquivo: string;
  tipo: 'remessa' | 'pagos';
  sucesso: boolean;
  mensagem: string;
}

interface StatusMonitoramento {
  intervaloSegundos: number;
  ultimaVerificacao: string | null;
  verificando: boolean;
  pastas: PastaStatus[];
  historico: EventoHistorico[];
}

interface PastaEncontrada {
  caminho: string;
  remessas: number;
  pdfsPagos: number;
  maisRecente: string;
  exemplo: string;
}

interface EstadoBusca {
  emAndamento: boolean;
  concluidaEm: string | null;
  pastasVarridas: number;
  pastaAtual: string;
  interrompidaPorTempo: boolean;
  resultados: PastaEncontrada[];
  erro?: string;
}

const classeCampo =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

function formatarHora(iso: string | null) {
  if (!iso) return 'ainda nao';
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export default function PainelMonitoramento({ empresas }: { empresas: EmpresaSistema[] }) {
  const apiSistema = typeof window !== 'undefined' ? window.sistema : undefined;
  const [inicializacao, setInicializacao] = useState<EstadoInicializacaoWindows | null>(null);
  const [caminhoNovo, setCaminhoNovo] = useState('');
  const [empresaNova, setEmpresaNova] = useState('');
  const [importarExistentes, setImportarExistentes] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [verificando, setVerificando] = useState(false);

  const { data: status, refetch } = useQuery<StatusMonitoramento>({
    queryKey: ['monitoramento-status'],
    queryFn: async () => {
      const resposta = await fetch(montarUrlApi('/api/monitoramento'));
      if (!resposta.ok) throw new Error('Erro ao consultar monitoramento');
      return resposta.json();
    },
    refetchInterval: 15000,
  });

  const [buscaSolicitada, setBuscaSolicitada] = useState(false);
  const { data: busca, refetch: refetchBusca } = useQuery<EstadoBusca>({
    queryKey: ['monitoramento-localizar'],
    enabled: buscaSolicitada,
    queryFn: async () => {
      const resposta = await fetch(montarUrlApi('/api/monitoramento/localizar'));
      if (!resposta.ok) throw new Error('Erro ao consultar busca de pastas');
      return resposta.json();
    },
    refetchInterval: consulta => (consulta.state.data?.emAndamento ? 1500 : false),
  });

  async function localizarPastas() {
    await fetch(montarUrlApi('/api/monitoramento/localizar'), { method: 'POST' });
    setBuscaSolicitada(true);
    await refetchBusca();
  }

  const caminhosMonitorados = new Set((status?.pastas || []).map(pasta => pasta.caminho.toLowerCase()));

  useEffect(() => {
    apiSistema?.obterInicializacaoComWindows().then(setInicializacao).catch(() => setInicializacao(null));
  }, [apiSistema]);

  useEffect(() => {
    if (!empresaNova && empresas.length > 0) setEmpresaNova(empresas[0].id);
  }, [empresas, empresaNova]);

  const nomeEmpresa = (id: string) => empresas.find(item => item.id === id)?.nome || id || 'detectar pelo PDF';

  async function alternarInicializacao(ativo: boolean) {
    if (!apiSistema) return;
    setInicializacao(await apiSistema.definirInicializacaoComWindows(ativo));
  }

  async function escolherPasta() {
    const caminho = await apiSistema?.escolherPasta();
    if (caminho) setCaminhoNovo(caminho);
  }

  async function adicionar() {
    if (!caminhoNovo.trim()) return;
    setSalvando(true);
    try {
      const resposta = await fetch(montarUrlApi('/api/monitoramento/pastas'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caminho: caminhoNovo, empresa: empresaNova, importarExistentes }),
      });
      const corpo = await resposta.json().catch(() => ({}));
      if (!resposta.ok) {
        alert(corpo.erro || 'Nao foi possivel adicionar a pasta.');
        return;
      }
      setCaminhoNovo('');
      setImportarExistentes(false);
      await refetch();
    } finally {
      setSalvando(false);
    }
  }

  async function alternarPasta(pasta: PastaStatus) {
    await fetch(montarUrlApi(`/api/monitoramento/pastas/${pasta.id}`), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ativa: !pasta.ativa }),
    });
    await refetch();
  }

  async function remover(pasta: PastaStatus) {
    if (!window.confirm(`Parar de monitorar "${pasta.caminho}"?\n\nOs arquivos da pasta nao serao apagados.`)) return;
    await fetch(montarUrlApi(`/api/monitoramento/pastas/${pasta.id}`), { method: 'DELETE' });
    await refetch();
  }

  async function verificarAgora() {
    setVerificando(true);
    try {
      await fetch(montarUrlApi('/api/monitoramento/verificar'), { method: 'POST' });
      await refetch();
    } finally {
      setVerificando(false);
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Importacao automatica</h3>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        O sistema verifica as pastas abaixo a cada {status?.intervaloSegundos ?? 60}s. Boletos novos das remessas (<b>.txt</b>)
        aparecem para revisao antes de serem cadastrados; <b>.pdf</b> de titulos pagos sao baixados direto. Os arquivos nao sao
        movidos nem apagados.
      </p>

      {inicializacao?.disponivel && (
        <label className="mt-3 flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
          <input type="checkbox" checked={inicializacao.ativo} onChange={evento => alternarInicializacao(evento.target.checked)} />
          Abrir com o Windows e mostrar os boletos novos
        </label>
      )}

      <ul className="mt-3 space-y-2">
        {(status?.pastas || []).map(pasta => (
          <li key={pasta.id} className="rounded-md border border-slate-200 p-2 text-xs dark:border-slate-700">
            <p className="break-all font-medium text-slate-800 dark:text-slate-100" title={pasta.caminho}>
              {pasta.caminho}
            </p>
            <p className="mt-0.5 text-slate-500 dark:text-slate-400">Empresa: {nomeEmpresa(pasta.empresa)}</p>
            {(pasta.erro || !pasta.existe) && (
              <p className="mt-0.5 text-red-600 dark:text-red-400">{pasta.erro || 'Pasta nao encontrada.'}</p>
            )}
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => alternarPasta(pasta)}
                className="rounded border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {pasta.ativa ? 'Pausar' : 'Retomar'}
              </button>
              <button
                type="button"
                onClick={() => remover(pasta)}
                className="rounded border border-red-300 px-2 py-1 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950"
              >
                Remover
              </button>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-3 rounded-md border border-dashed border-slate-300 p-2 dark:border-slate-600">
        {status && status.pastas.length === 0 && (
          <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">
            Nenhuma pasta configurada. Nao sabe onde ficam os arquivos do banco? Deixe o sistema procurar.
          </p>
        )}
        <button
          type="button"
          onClick={localizarPastas}
          disabled={busca?.emAndamento}
          className="w-full rounded-md border border-marca-600 px-3 py-2 text-sm font-semibold text-marca-700 hover:bg-marca-50 disabled:opacity-60 dark:border-marca-400 dark:text-marca-300 dark:hover:bg-slate-800"
        >
          {busca?.emAndamento ? 'Procurando...' : 'Localizar pastas automaticamente'}
        </button>

        {busca?.emAndamento && (
          <p className="mt-2 break-all text-xs text-slate-500 dark:text-slate-400">
            {busca.pastasVarridas} pasta(s) verificada(s). {busca.pastaAtual}
          </p>
        )}

        {busca && !busca.emAndamento && busca.concluidaEm && (
          <div className="mt-2 text-xs">
            {busca.erro && <p className="text-red-600 dark:text-red-400">Erro na busca: {busca.erro}</p>}
            {busca.resultados.length === 0 && !busca.erro && (
              <p className="text-slate-500 dark:text-slate-400">Nenhuma pasta com remessas ou PDFs de pagos foi encontrada.</p>
            )}
            {busca.interrompidaPorTempo && (
              <p className="mb-1 text-amber-600 dark:text-amber-400">A busca parou pelo limite de tempo; alguns locais podem ter ficado de fora.</p>
            )}
            {busca.resultados.length > 0 && (
              <p className="mb-1 text-slate-500 dark:text-slate-400">Encontradas (mais recente primeiro):</p>
            )}
            <ul className="max-h-56 space-y-1 overflow-y-auto">
              {busca.resultados.map(item => {
                const jaMonitorada = caminhosMonitorados.has(item.caminho.toLowerCase());
                return (
                  <li key={item.caminho} className="rounded border border-slate-200 p-1.5 dark:border-slate-700">
                    <p className="break-all font-medium text-slate-800 dark:text-slate-100">{item.caminho}</p>
                    <p className="text-slate-500 dark:text-slate-400">
                      {item.remessas} remessa(s), {item.pdfsPagos} PDF(s) de pagos. Ultimo: {formatarHora(item.maisRecente)} ({item.exemplo})
                    </p>
                    {jaMonitorada ? (
                      <span className="text-emerald-600 dark:text-emerald-400">Ja monitorada</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCaminhoNovo(item.caminho)}
                        className="font-semibold text-marca-600 hover:underline dark:text-marca-400"
                      >
                        Usar esta pasta
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <div className="mt-3 space-y-2">
        <div className="flex gap-2">
          <input
            value={caminhoNovo}
            onChange={evento => setCaminhoNovo(evento.target.value)}
            placeholder="Caminho da pasta"
            className={classeCampo}
          />
          {apiSistema && (
            <button
              type="button"
              onClick={escolherPasta}
              className="shrink-0 rounded-md border border-slate-300 px-3 text-sm text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Escolher
            </button>
          )}
        </div>
        <select value={empresaNova} onChange={evento => setEmpresaNova(evento.target.value)} className={classeCampo}>
          {empresas.map(empresa => (
            <option key={empresa.id} value={empresa.id}>
              {empresa.nome}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={importarExistentes} onChange={evento => setImportarExistentes(evento.target.checked)} />
          Importar tambem os arquivos que ja estao na pasta
        </label>
        <button
          type="button"
          onClick={adicionar}
          disabled={salvando || !caminhoNovo.trim()}
          className="w-full rounded-md bg-marca-600 px-3 py-2 text-sm font-semibold text-white hover:bg-marca-700 disabled:opacity-50"
        >
          {salvando ? 'Adicionando...' : 'Monitorar pasta'}
        </button>
      </div>

      <div className="mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span>Ultima verificacao: {formatarHora(status?.ultimaVerificacao ?? null)}</span>
        <button
          type="button"
          onClick={verificarAgora}
          disabled={verificando || !status?.pastas.length}
          className="font-semibold text-marca-600 hover:underline disabled:opacity-50 dark:text-marca-400"
        >
          {verificando ? 'Verificando...' : 'Verificar agora'}
        </button>
      </div>

      {status && status.historico.length > 0 && (
        <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto border-t border-slate-200 pt-2 text-xs dark:border-slate-700">
          {status.historico.slice(0, 15).map(evento => (
            <li key={evento.id} className={evento.sucesso ? 'text-slate-600 dark:text-slate-300' : 'text-red-600 dark:text-red-400'}>
              <span className="text-slate-400">{formatarHora(evento.data)}</span> <b className="break-all">{evento.arquivo}</b>:{' '}
              {evento.mensagem}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
