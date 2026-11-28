import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { montarUrlApi } from '../servicos/api';

const INTERVALO_CONSULTA_MS = 15000;

/**
 * Quando o monitoramento de pastas importa algo no backend, a "versaoDados"
 * muda. Este gancho percebe a mudanca e recarrega todas as consultas da tela,
 * para a lista e os cards refletirem a importacao sem o usuario clicar em nada.
 */
export function useRecarregarAoMudarDados() {
  const queryClient = useQueryClient();
  const versaoAnterior = useRef<number | null>(null);

  const { data } = useQuery<{ versaoDados: number }>({
    queryKey: ['monitoramento-versao'],
    queryFn: async () => {
      const resposta = await fetch(montarUrlApi('/api/monitoramento/versao'));
      if (!resposta.ok) throw new Error('Erro ao consultar versao dos dados');
      return resposta.json();
    },
    refetchInterval: INTERVALO_CONSULTA_MS,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (data === undefined) return;
    if (versaoAnterior.current !== null && versaoAnterior.current !== data.versaoDados) {
      void queryClient.invalidateQueries({ predicate: consulta => consulta.queryKey[0] !== 'monitoramento-versao' });
    }
    versaoAnterior.current = data.versaoDados;
  }, [data, queryClient]);
}
