import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import BotaoAlternarTema from '../componentes/compartilhado/botao-alternar-tema';
import { montarUrlApi } from '../servicos/api';
import { EmpresaSistema, ItemConferenciaPagamento } from '../tipos/boletos';

function formatarValor(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarData(dataIso: string): string {
  if (!dataIso) return '-';
  const data = new Date(dataIso);
  if (Number.isNaN(data.getTime())) return dataIso;
  return data.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
}

export default function PaginaConferenciaPagamentos() {
  const navigate = useNavigate();
  const [empresas, setEmpresas] = useState<EmpresaSistema[]>([]);
  const [empresaFiltro, setEmpresaFiltro] = useState('');
  const [pendencias, setPendencias] = useState<ItemConferenciaPagamento[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [processandoId, setProcessandoId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    fetch(montarUrlApi('/api/empresas'))
      .then(resposta => resposta.json())
      .then((dados: EmpresaSistema[]) => setEmpresas(dados))
      .catch(() => setEmpresas([]));
  }, []);

  const carregarPendencias = async () => {
    setCarregando(true);
    setErro(null);

    try {
      const query = empresaFiltro ? `?empresa=${encodeURIComponent(empresaFiltro)}` : '';
      const resposta = await fetch(montarUrlApi(`/api/pagos/pendentes${query}`));
      if (!resposta.ok) {
        throw new Error('Falha ao carregar pendencias.');
      }
      const dados = (await resposta.json()) as ItemConferenciaPagamento[];
      setPendencias(dados);
    } catch (erroRequisicao) {
      console.error('Erro ao carregar pendencias de conferencia:', erroRequisicao);
      setErro('Nao foi possivel carregar as pendencias de conferencia.');
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarPendencias();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaFiltro]);

  const aplicarPendencia = async (item: ItemConferenciaPagamento) => {
    setProcessandoId(item.id);
    try {
      const resposta = await fetch(montarUrlApi(`/api/pagos/pendentes/${encodeURIComponent(item.id)}/aceitar`), {
        method: 'POST',
      });
      const resultado = await resposta.json();
      if (!resposta.ok) {
        alert(`Erro ao aplicar: ${resultado.erro || 'Falha desconhecida.'}`);
        return;
      }
      setPendencias(atual => atual.filter(pendencia => pendencia.id !== item.id));
    } catch (erroRequisicao) {
      console.error('Erro ao aplicar pendencia:', erroRequisicao);
      alert('Nao foi possivel aplicar essa pendencia.');
    } finally {
      setProcessandoId(null);
    }
  };

  const ignorarPendencia = async (item: ItemConferenciaPagamento) => {
    setProcessandoId(item.id);
    try {
      const resposta = await fetch(montarUrlApi(`/api/pagos/pendentes/${encodeURIComponent(item.id)}/ignorar`), {
        method: 'POST',
      });
      if (!resposta.ok) {
        const resultado = await resposta.json();
        alert(`Erro ao ignorar: ${resultado.erro || 'Falha desconhecida.'}`);
        return;
      }
      setPendencias(atual => atual.filter(pendencia => pendencia.id !== item.id));
    } catch (erroRequisicao) {
      console.error('Erro ao ignorar pendencia:', erroRequisicao);
      alert('Nao foi possivel ignorar essa pendencia.');
    } finally {
      setProcessandoId(null);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50 transition-colors duration-300 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-slate-100">Conferência de Pagamentos</h1>
            <p className="mt-2 text-sm text-gray-600 dark:text-slate-400">
              Boletos do PDF de liquidação que vieram com valor diferente do sistema ou que não foram encontrados.
              Nada aqui é aplicado automaticamente até você decidir.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <BotaoAlternarTema />
            <button
              onClick={() => navigate('/')}
              className="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <svg className="mr-2 h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Voltar
            </button>
          </div>
        </div>

        <div className="mb-6 flex items-center gap-3">
          <label className="text-sm font-medium text-gray-700 dark:text-slate-300">Empresa</label>
          <select
            value={empresaFiltro}
            onChange={evento => setEmpresaFiltro(evento.target.value)}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">Todas as empresas</option>
            {empresas.map(empresa => (
              <option key={empresa.id} value={empresa.id}>
                {empresa.nome}
              </option>
            ))}
          </select>
        </div>

        {carregando && <p className="text-sm text-gray-500 dark:text-slate-400">Carregando pendências...</p>}

        {erro && <p className="text-sm text-red-600 dark:text-red-400">{erro}</p>}

        {!carregando && !erro && pendencias.length === 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            Nenhuma pendência de conferência no momento.
          </div>
        )}

        <div className="space-y-4">
          {pendencias.map(item => {
            const divergenciaValor =
              item.motivo === 'DIVERGENCIA_VALOR' && item.antes ? Math.abs(item.antes.valor - item.depois.valorTitulo) >= 0.01 : false;

            return (
              <div
                key={item.id}
                className="rounded-lg border border-amber-200 bg-gradient-to-r from-amber-50 via-white to-white p-5 shadow-sm dark:border-amber-900/50 dark:from-amber-950/20 dark:via-slate-900 dark:to-slate-900"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        item.motivo === 'NAO_ENCONTRADO'
                          ? 'bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                      }`}
                    >
                      {item.motivo === 'NAO_ENCONTRADO' ? 'Não encontrado no sistema' : 'Valor diferente'}
                    </span>
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                      Nosso Número: {item.depois.nossoNumero}
                    </span>
                  </div>
                  <span className="text-xs text-slate-400">{item.empresa}</span>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-md border border-slate-200 bg-white/70 p-3 dark:border-slate-700 dark:bg-slate-950/40">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Antes (sistema)</p>
                    {item.antes ? (
                      <dl className="space-y-1 text-sm text-slate-700 dark:text-slate-200">
                        <div className="flex justify-between">
                          <dt className="text-slate-500 dark:text-slate-400">Cliente</dt>
                          <dd>{item.antes.cliente}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-500 dark:text-slate-400">Valor</dt>
                          <dd className={divergenciaValor ? 'font-semibold text-red-600 dark:text-red-400' : ''}>
                            {formatarValor(item.antes.valor)}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-500 dark:text-slate-400">Vencimento</dt>
                          <dd>{formatarData(item.antes.vencimento)}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-500 dark:text-slate-400">Situação</dt>
                          <dd>{item.antes.situacao || 'Em aberto'}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="text-sm italic text-slate-400">Este boleto não existe no sistema.</p>
                    )}
                  </div>

                  <div className="rounded-md border border-blue-200 bg-blue-50/60 p-3 dark:border-blue-900/50 dark:bg-blue-950/20">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-blue-500 dark:text-blue-300">
                      Depois (PDF do banco)
                    </p>
                    <dl className="space-y-1 text-sm text-slate-700 dark:text-slate-200">
                      <div className="flex justify-between">
                        <dt className="text-slate-500 dark:text-slate-400">Pagador</dt>
                        <dd>{item.depois.nomePagador}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-500 dark:text-slate-400">Valor Título</dt>
                        <dd className={divergenciaValor ? 'font-semibold text-emerald-600 dark:text-emerald-400' : ''}>
                          {formatarValor(item.depois.valorTitulo)}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-500 dark:text-slate-400">Vencimento</dt>
                        <dd>{formatarData(item.depois.dataVencimento)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-500 dark:text-slate-400">Pago em</dt>
                        <dd>{formatarData(item.depois.dataPagamento)}</dd>
                      </div>
                    </dl>
                  </div>
                </div>

                <div className="mt-4 flex justify-end gap-2">
                  <button
                    onClick={() => ignorarPendencia(item)}
                    disabled={processandoId === item.id}
                    className="inline-flex items-center rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Ignorar
                  </button>
                  <button
                    onClick={() => aplicarPendencia(item)}
                    disabled={processandoId === item.id}
                    className="inline-flex items-center rounded-md bg-gradient-to-r from-emerald-600 to-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:from-emerald-700 hover:to-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {processandoId === item.id
                      ? 'Aplicando...'
                      : item.motivo === 'NAO_ENCONTRADO'
                        ? 'Cadastrar e marcar pago'
                        : 'Atualizar valor e marcar pago'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
