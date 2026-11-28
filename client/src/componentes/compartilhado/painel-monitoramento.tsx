import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { montarUrlApi } from '../../servicos/api';
import { EmpresaSistema } from '../../tipos/boletos';

type TipoPasta = 'remessas' | 'pagos' | 'ambos';
type TipoSecao = 'remessas' | 'pagos';

interface PastaStatus {
  id: string;
  caminho: string;
  tipo: TipoPasta;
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

const TEXTOS: Record<TipoSecao, { titulo: string; descricao: string; arquivo: string; vazio: string; nenhumaEncontrada: string }> = {
  remessas: {
    titulo: 'Remessas (boletos novos)',
    descricao: 'Arquivos .txt de remessa. Os boletos que ainda nao estao cadastrados aparecem para revisao.',
    arquivo: 'remessa(s)',
    vazio: 'Nenhuma pasta de remessas configurada.',
    nenhumaEncontrada: 'Nenhuma pasta com arquivos de remessa foi encontrada.',
  },
  pagos: {
    titulo: 'Boletos pagos (PDF do banco)',
    descricao: 'PDFs de titulos liquidados. Os pagamentos que batem aparecem para revisao; divergencias vao para a Conferencia.',
    arquivo: 'PDF(s) de pagos',
    vazio: 'Nenhuma pasta de boletos pagos configurada.',
    nenhumaEncontrada: 'Nenhuma pasta com PDFs de titulos liquidados foi encontrada.',
  },
};

const classeCampo =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

function formatarHora(iso: string | null) {
  if (!iso) return 'ainda nao';
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

interface PropriedadesSecao {
  tipo: TipoSecao;
  empresas: EmpresaSistema[];
  pastas: PastaStatus[];
  busca: EstadoBusca | undefined;
  buscaEhDestaSecao: boolean;
  aoLocalizar: () => void;
  aoMudar: () => Promise<unknown>;
}

function SecaoPastas({ tipo, empresas, pastas, busca, buscaEhDestaSecao, aoLocalizar, aoMudar }: PropriedadesSecao) {
  const apiSistema = typeof window !== 'undefined' ? window.sistema : undefined;
  const textos = TEXTOS[tipo];
  const [caminhoNovo, setCaminhoNovo] = useState('');
  // Para PDFs a empresa e opcional ('' = o beneficiario do PDF identifica a empresa).
  const [empresaNova, setEmpresaNova] = useState('');
  const [importarExistentes, setImportarExistentes] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (tipo === 'remessas' && !empresaNova && empresas.length > 0) setEmpresaNova(empresas[0].id);
  }, [tipo, empresas, empresaNova]);

  const pastasDaSecao = pastas.filter(pasta => pasta.tipo === tipo || pasta.tipo === 'ambos');
  const caminhosMonitorados = new Set(pastasDaSecao.map(pasta => pasta.caminho.toLowerCase()));
  const resultados = (busca?.resultados || []).filter(item => (tipo === 'remessas' ? item.remessas > 0 : item.pdfsPagos > 0));
  const nomeEmpresa = (id: string) => empresas.find(item => item.id === id)?.nome || id || 'detectar pelo PDF';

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
        body: JSON.stringify({ caminho: caminhoNovo, empresa: empresaNova, tipo, importarExistentes }),
      });
      const corpo = await resposta.json().catch(() => ({}));
      if (!resposta.ok) {
        alert(corpo.erro || 'Nao foi possivel salvar a pasta.');
        return;
      }
      setCaminhoNovo('');
      setImportarExistentes(false);
      await aoMudar();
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
    await aoMudar();
  }

  async function remover(pasta: PastaStatus) {
    const aviso = pasta.tipo === 'ambos' ? '\n\nEsta pasta e usada para remessas e boletos pagos; as duas leituras param.' : '';
    if (!window.confirm(`Parar de monitorar "${pasta.caminho}"?${aviso}\n\nOs arquivos da pasta nao serao apagados.`)) return;
    await fetch(montarUrlApi(`/api/monitoramento/pastas/${pasta.id}`), { method: 'DELETE' });
    await aoMudar();
  }

  return (
    <section className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{textos.titulo}</h3>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{textos.descricao}</p>

      {pastasDaSecao.length === 0 ? (
        <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">{textos.vazio}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {pastasDaSecao.map(pasta => (
            <li key={pasta.id} className="rounded-md border border-slate-200 p-2 text-xs dark:border-slate-700">
              <p className="break-all font-medium text-slate-800 dark:text-slate-100" title={pasta.caminho}>
                {pasta.caminho}
              </p>
              <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                Empresa: {nomeEmpresa(pasta.empresa)}
                {pasta.tipo === 'ambos' && ' · remessas e pagos'}
                {!pasta.ativa && ' · pausada'}
              </p>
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
      )}

      <div className="mt-3 rounded-md border border-dashed border-slate-300 p-2 dark:border-slate-600">
        <button
          type="button"
          onClick={aoLocalizar}
          disabled={busca?.emAndamento}
          className="w-full rounded-md border border-marca-600 px-3 py-2 text-sm font-semibold text-marca-700 hover:bg-marca-50 disabled:opacity-60 dark:border-marca-400 dark:text-marca-300 dark:hover:bg-slate-800"
        >
          {busca?.emAndamento && buscaEhDestaSecao ? 'Procurando...' : 'Localizar pasta automaticamente'}
        </button>

        {buscaEhDestaSecao && busca?.emAndamento && (
          <p className="mt-2 break-all text-xs text-slate-500 dark:text-slate-400">
            {busca.pastasVarridas} pasta(s) verificada(s). {busca.pastaAtual}
          </p>
        )}

        {buscaEhDestaSecao && busca && !busca.emAndamento && busca.concluidaEm && (
          <div className="mt-2 text-xs">
            {busca.erro && <p className="text-red-600 dark:text-red-400">Erro na busca: {busca.erro}</p>}
            {resultados.length === 0 && !busca.erro && <p className="text-slate-500 dark:text-slate-400">{textos.nenhumaEncontrada}</p>}
            {busca.interrompidaPorTempo && (
              <p className="mb-1 text-amber-600 dark:text-amber-400">A busca parou pelo limite de tempo; alguns locais podem ter ficado de fora.</p>
            )}
            {resultados.length > 0 && <p className="mb-1 text-slate-500 dark:text-slate-400">Encontradas (mais recente primeiro):</p>}
            <ul className="max-h-56 space-y-1 overflow-y-auto">
              {resultados.map(item => {
                const quantidade = tipo === 'remessas' ? item.remessas : item.pdfsPagos;
                return (
                  <li key={item.caminho} className="rounded border border-slate-200 p-1.5 dark:border-slate-700">
                    <p className="break-all font-medium text-slate-800 dark:text-slate-100">{item.caminho}</p>
                    <p className="text-slate-500 dark:text-slate-400">
                      {quantidade} {textos.arquivo}. Ultimo: {formatarHora(item.maisRecente)}
                    </p>
                    {caminhosMonitorados.has(item.caminho.toLowerCase()) ? (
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
          <input value={caminhoNovo} onChange={evento => setCaminhoNovo(evento.target.value)} placeholder="Caminho da pasta" className={classeCampo} />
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
          {tipo === 'pagos' && <option value="">Detectar empresa pelo PDF</option>}
          {empresas.map(empresa => (
            <option key={empresa.id} value={empresa.id}>
              {empresa.nome}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={importarExistentes} onChange={evento => setImportarExistentes(evento.target.checked)} />
          Ler tambem os arquivos que ja estao na pasta
        </label>
        <button
          type="button"
          onClick={adicionar}
          disabled={salvando || !caminhoNovo.trim()}
          className="w-full rounded-md bg-marca-600 px-3 py-2 text-sm font-semibold text-white hover:bg-marca-700 disabled:opacity-50"
        >
          {salvando ? 'Salvando...' : 'Salvar pasta'}
        </button>
      </div>
    </section>
  );
}

export default function PainelMonitoramento({ empresas }: { empresas: EmpresaSistema[] }) {
  const [verificando, setVerificando] = useState(false);
  const [buscaPara, setBuscaPara] = useState<TipoSecao | null>(null);

  const { data: status, refetch } = useQuery<StatusMonitoramento>({
    queryKey: ['monitoramento-status'],
    queryFn: async () => {
      const resposta = await fetch(montarUrlApi('/api/monitoramento'));
      if (!resposta.ok) throw new Error('Erro ao consultar monitoramento');
      return resposta.json();
    },
    refetchInterval: 15000,
  });

  // Uma busca so no disco atende as duas secoes; cada uma filtra o que lhe interessa.
  const { data: busca, refetch: refetchBusca } = useQuery<EstadoBusca>({
    queryKey: ['monitoramento-localizar'],
    enabled: buscaPara !== null,
    queryFn: async () => {
      const resposta = await fetch(montarUrlApi('/api/monitoramento/localizar'));
      if (!resposta.ok) throw new Error('Erro ao consultar busca de pastas');
      return resposta.json();
    },
    refetchInterval: consulta => (consulta.state.data?.emAndamento ? 1500 : false),
  });

  async function localizar(tipo: TipoSecao) {
    await fetch(montarUrlApi('/api/monitoramento/localizar'), { method: 'POST' });
    setBuscaPara(tipo);
    await refetchBusca();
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

  const pastas = status?.pastas || [];

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-500 dark:text-slate-400">
        As pastas ficam salvas. O sistema le os arquivos novos ao abrir (inclusive quando inicia com o Windows) e depois a cada{' '}
        {status?.intervaloSegundos ?? 60}s. Nada e gravado nas planilhas sem a sua revisao, e os arquivos nunca sao movidos nem apagados.
      </p>

      {(['remessas', 'pagos'] as TipoSecao[]).map(tipo => (
        <SecaoPastas
          key={tipo}
          tipo={tipo}
          empresas={empresas}
          pastas={pastas}
          busca={busca}
          buscaEhDestaSecao={buscaPara === tipo}
          aoLocalizar={() => localizar(tipo)}
          aoMudar={refetch}
        />
      ))}

      <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Ultima verificacao: {formatarHora(status?.ultimaVerificacao ?? null)}</span>
          <button
            type="button"
            onClick={verificarAgora}
            disabled={verificando || pastas.length === 0}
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
    </div>
  );
}
