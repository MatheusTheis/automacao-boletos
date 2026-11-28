import { useEffect, useState } from 'react';

/**
 * true quando o app terminou de baixar uma atualizacao e ela so espera o
 * usuario reiniciar. Usado para marcar o botao de Configuracoes, ja que o
 * botao "Buscar atualizacoes" fica dentro do painel.
 */
export function useAtualizacaoPronta(): boolean {
  const [pronta, setPronta] = useState(false);

  useEffect(() => {
    if (!window.atualizacoes) return undefined;
    return window.atualizacoes.aoMudarStatus(evento => {
      if (evento.tipo === 'atualizacao:baixada') setPronta(true);
    });
  }, []);

  return pronta;
}
