import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { montarUrlApi } from '../../servicos/api';
import logoCemaviBranco from '../../assets/logo-cemavi-branco.png';
import { EmpresaSistema } from '../../tipos/boletos';

interface BoletoEmRevisao {
  id: string;
  // "novo": boleto da remessa a cadastrar; "pagamento": baixa vinda do PDF do banco
  tipo: 'novo' | 'pagamento';
  empresa: string;
  cliente: string;
  nossoNumero: string;
  valor: number;
  emissao: string;
  vencimento: string;
  arquivoOrigem: string;
  detectadoEm: string;
  dataPagamento?: string;
  valorPago?: number;
}

interface RespostaRevisao {
  itens: BoletoEmRevisao[];
  verificacaoInicialConcluida: boolean;
  verificando: boolean;
}

interface ResultadoDecisao {
  aceitos: number;
  duplicados: number;
  rejeitados: number;
  descartados: number;
  erros: { nossoNumero: string; erro: string }[];
}

const formatoMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function formatarData(iso: string) {
  const [ano, mes, dia] = iso.slice(0, 10).split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : iso;
}

function saudacao() {
  const hora = new Date().getHours();
  if (hora < 12) return 'Bom dia';
  if (hora < 18) return 'Boa tarde';
  return 'Boa noite';
}

/**
 * Ao abrir o app (inclusive quando ele sobe junto com o Windows), espera a
 * primeira varredura das pastas e, se houver boletos novos, abre este modal
 * para o usuario revisar antes de qualquer coisa ir para as planilhas.
 */
export default function ModalBoletosNovos({ empresas }: { empresas: EmpresaSistema[] }) {
  const queryClient = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [processando, setProcessando] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const quantidadeAnterior = useRef<number | null>(null);
  const vistos = useRef<Set<string>>(new Set());

  const { data, refetch } = useQuery<RespostaRevisao>({
    queryKey: ['revisao-boletos'],
    queryFn: async () => {
      const resposta = await fetch(montarUrlApi('/api/revisao'));
      if (!resposta.ok) throw new Error('Erro ao consultar boletos em revisao');
      return resposta.json();
    },
    // Enquanto a varredura inicial nao termina, consulta mais rapido.
    refetchInterval: consulta => (consulta.state.data?.verificacaoInicialConcluida ? 15000 : 1500),
  });

  const itens = useMemo(() => data?.itens ?? [], [data]);

  // Abre sozinho quando a varredura inicial termina com itens, e de novo se
  // chegarem boletos novos durante o dia.
  useEffect(() => {
    if (!data?.verificacaoInicialConcluida) return;
    const atual = itens.length;
    const anterior = quantidadeAnterior.current;
    if (atual > 0 && (anterior === null || atual > anterior)) {
      setAberto(true);
      setMensagem(null);
    }
    quantidadeAnterior.current = atual;
  }, [data?.verificacaoInicialConcluida, itens.length]);

  // Itens novos chegam marcados; os que sairam da fila saem da selecao.
  useEffect(() => {
    const ids = new Set(itens.map(item => item.id));
    const novos = itens.filter(item => !vistos.current.has(item.id)).map(item => item.id);
    novos.forEach(id => vistos.current.add(id));
    // A funcao passada ao setState precisa ser pura (o React pode chamá-la duas vezes).
    setSelecionados(anterior => new Set([...[...anterior].filter(id => ids.has(id)), ...novos]));
  }, [itens]);

  const nomeEmpresa = (id: string) => empresas.find(item => item.id === id)?.nome || id;
  const novos = itens.filter(item => item.tipo !== 'pagamento');
  const pagamentos = itens.filter(item => item.tipo === 'pagamento');

  function resumoDoQueFoiEncontrado() {
    const partes: string[] = [];
    if (novos.length > 0) {
      const total = novos.reduce((soma, item) => soma + item.valor, 0);
      partes.push(`${novos.length} boleto(s) novo(s) para cadastrar (${formatoMoeda.format(total)})`);
    }
    if (pagamentos.length > 0) {
      const total = pagamentos.reduce((soma, item) => soma + (item.valorPago ?? item.valor), 0);
      partes.push(`${pagamentos.length} pagamento(s) para dar baixa (${formatoMoeda.format(total)})`);
    }
    return `Encontramos nas pastas monitoradas ${partes.join(' e ')}. Revise antes de aplicar nas planilhas.`;
  }
  const todosMarcados = itens.length > 0 && selecionados.size === itens.length;

  function alternar(id: string) {
    setSelecionados(anterior => {
      const proximo = new Set(anterior);
      if (proximo.has(id)) proximo.delete(id);
      else proximo.add(id);
      return proximo;
    });
  }

  async function decidir(acao: 'aceitar' | 'descartar', ids?: string[]) {
    if (acao === 'descartar' && ids && !window.confirm(`Descartar ${ids.length} item(ns)? Nada sera gravado para eles.`)) {
      return;
    }

    setProcessando(true);
    try {
      const resposta = await fetch(montarUrlApi(`/api/revisao/${acao}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ids ? { ids } : {}),
      });
      const r = (await resposta.json()) as ResultadoDecisao;

      const partes: string[] = [];
      if (r.aceitos) partes.push(`${r.aceitos} item(ns) aplicado(s) nas planilhas`);
      if (r.duplicados) partes.push(`${r.duplicados} ja estava(m) aplicado(s)`);
      if (r.descartados) partes.push(`${r.descartados} descartado(s)`);
      if (r.rejeitados) partes.push(`${r.rejeitados} com erro: ${r.erros.map(e => `${e.nossoNumero} (${e.erro})`).join('; ')}`);
      setMensagem(partes.join(', ') + '.');

      await refetch();
      await queryClient.invalidateQueries({ predicate: consulta => consulta.queryKey[0] !== 'revisao-boletos' });
    } finally {
      setProcessando(false);
    }
  }

  const aguardandoVarredura = data && !data.verificacaoInicialConcluida;

  return (
    <>
      {aguardandoVarredura && (
        <div className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm text-slate-600 shadow-lg dark:bg-slate-900 dark:text-slate-300">
          <svg className="h-4 w-4 animate-spin text-marca-600" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
          </svg>
          Procurando boletos novos e pagamentos nas pastas...
        </div>
      )}

      {!aberto && itens.length > 0 && (
        <button
          type="button"
          onClick={() => setAberto(true)}
          className="fixed bottom-4 right-4 z-40 rounded-full bg-marca-600 px-5 py-3 text-sm font-semibold text-white shadow-lg hover:brightness-110"
        >
          {itens.length} item(ns) para revisar
        </button>
      )}

      {aberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center gap-5 bg-marca-600 px-6 py-5 text-white">
              <img src={logoCemaviBranco} alt="Cemavi" className="hidden h-11 w-auto select-none sm:block" draggable={false} />
              <div>
              <h2 className="text-xl font-bold">{saudacao()}! Bem-vindo de volta.</h2>
              <p className="mt-1 text-sm text-white/90">
                {itens.length > 0 ? resumoDoQueFoiEncontrado() : 'Nao ha mais nada aguardando revisao.'}
              </p>
              </div>
            </div>

            {mensagem && (
              <p className="border-b border-slate-200 bg-emerald-50 px-6 py-2 text-sm text-emerald-800 dark:border-slate-700 dark:bg-emerald-950 dark:text-emerald-200">
                {mensagem}
              </p>
            )}

            {itens.length > 0 && (
              <div className="flex-1 overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-100 text-left text-xs uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={todosMarcados}
                          onChange={() => setSelecionados(todosMarcados ? new Set() : new Set(itens.map(item => item.id)))}
                          aria-label="Marcar todos"
                        />
                      </th>
                      <th className="px-3 py-2">Tipo</th>
                      <th className="px-3 py-2">Empresa</th>
                      <th className="px-3 py-2">Cliente</th>
                      <th className="px-3 py-2">Nosso numero</th>
                      <th className="px-3 py-2 text-right">Valor</th>
                      <th className="px-3 py-2">Detalhe</th>
                      <th className="px-3 py-2">Vencimento</th>
                      <th className="px-3 py-2">Arquivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {itens.map(item => (
                      <tr
                        key={item.id}
                        onClick={() => alternar(item.id)}
                        className={`cursor-pointer text-slate-800 dark:text-slate-100 ${
                          selecionados.has(item.id) ? '' : 'opacity-50'
                        } hover:bg-slate-50 dark:hover:bg-slate-800`}
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={selecionados.has(item.id)}
                            onChange={() => alternar(item.id)}
                            onClick={evento => evento.stopPropagation()}
                          />
                        </td>
                        <td className="px-3 py-2">
                          {item.tipo === 'pagamento' ? (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-100">
                              Pago
                            </span>
                          ) : (
                            <span className="rounded-full bg-marca-100 px-2 py-0.5 text-xs font-semibold text-marca-800 dark:bg-marca-900/60 dark:text-marca-100">
                              Novo
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">{nomeEmpresa(item.empresa)}</td>
                        <td className="px-3 py-2">{item.cliente}</td>
                        <td className="px-3 py-2 font-mono text-xs">{item.nossoNumero}</td>
                        <td className="px-3 py-2 text-right">{formatoMoeda.format(item.valor)}</td>
                        <td className="px-3 py-2 text-xs">
                          {item.tipo === 'pagamento'
                            ? `Pago em ${formatarData(item.dataPagamento || '')} · ${formatoMoeda.format(item.valorPago ?? item.valor)}`
                            : `Emissao ${formatarData(item.emissao)}`}
                        </td>
                        <td className="px-3 py-2">{formatarData(item.vencimento)}</td>
                        <td className="max-w-[10rem] truncate px-3 py-2 text-xs text-slate-500" title={item.arquivoOrigem}>
                          {item.arquivoOrigem}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-6 py-4 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setAberto(false)}
                disabled={processando}
                className="rounded-md px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {itens.length > 0 ? 'Revisar depois' : 'Fechar'}
              </button>

              {itens.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => decidir('descartar', [...selecionados])}
                    disabled={processando || selecionados.size === 0}
                    className="rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950"
                  >
                    Descartar selecionados
                  </button>
                  {!todosMarcados && (
                    <button
                      type="button"
                      onClick={() => decidir('aceitar', [...selecionados])}
                      disabled={processando || selecionados.size === 0}
                      className="rounded-md border border-marca-600 px-4 py-2 text-sm font-semibold text-marca-700 hover:bg-marca-50 disabled:opacity-50 dark:border-marca-400 dark:text-marca-300 dark:hover:bg-slate-800"
                    >
                      Aceitar selecionados ({selecionados.size})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => decidir('aceitar')}
                    disabled={processando}
                    className="rounded-md bg-marca-600 px-5 py-2 text-sm font-semibold text-white shadow hover:brightness-110 disabled:opacity-50"
                  >
                    {processando ? 'Cadastrando...' : `Aceitar todos (${itens.length})`}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
