import { Empresa } from '../../tipos/boletos';
import { EstatisticasEmpresa } from '../../tipos/boletos';

interface PropriedadesPainelEstatisticasCadastro {
  empresa: Empresa;
  estatisticas: EstatisticasEmpresa | null;
}

interface PropriedadesCartaoEstatistica {
  titulo: string;
  valor: number;
  total: number;
  cor: 'blue' | 'green' | 'yellow' | 'red';
}

export default function PainelEstatisticasCadastro({
  empresa,
  estatisticas,
}: PropriedadesPainelEstatisticasCadastro) {
  const totalEstatisticas = estatisticas
    ? estatisticas.abertos + estatisticas.pagos + estatisticas.vencendo + estatisticas.vencidos
    : 0;

  return (
    <div className="rounded-lg bg-white px-6 py-8 shadow transition-colors dark:bg-slate-900 dark:shadow-black/20">
      <h3 className="mb-4 text-lg font-semibold text-gray-900 dark:text-slate-100">Estatísticas {empresa}</h3>
      {estatisticas ? (
        <div className="space-y-4">
          <CartaoEstatistica titulo="Abertos" valor={estatisticas.abertos} total={totalEstatisticas} cor="blue" />
          <CartaoEstatistica titulo="Pagos" valor={estatisticas.pagos} total={totalEstatisticas} cor="green" />
          <CartaoEstatistica titulo="Vencendo" valor={estatisticas.vencendo} total={totalEstatisticas} cor="yellow" />
          <CartaoEstatistica titulo="Vencidos" valor={estatisticas.vencidos} total={totalEstatisticas} cor="red" />
        </div>
      ) : (
        <div className="flex items-center justify-center py-8">
          <svg className="h-8 w-8 animate-spin text-gray-400 dark:text-slate-500" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
        </div>
      )}
    </div>
  );
}

function CartaoEstatistica({ titulo, valor, total, cor }: PropriedadesCartaoEstatistica) {
  const percentual = total > 0 ? (valor / total) * 100 : 0;
  const larguraBarra = Math.min(percentual, 100);
  const cores = {
    blue: 'bg-slate-500',
    green: 'bg-green-500',
    yellow: 'bg-yellow-500',
    red: 'bg-atraso-700',
  };

  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 dark:border-slate-800 dark:bg-slate-950/70">
      <div className="text-sm font-medium text-gray-600 dark:text-slate-400">{titulo}</div>
      <div className="mt-1 text-2xl font-bold text-gray-900 dark:text-slate-100">{valor}</div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-slate-800">
        <div className={`h-full ${cores[cor]} transition-all`} style={{ width: `${larguraBarra}%` }} />
      </div>
      <div className="mt-1 text-xs text-gray-500 dark:text-slate-400">{percentual.toFixed(0)}%</div>
    </div>
  );
}
