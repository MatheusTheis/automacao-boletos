import path from 'path';
import { lerArquivosBoletos, lerBoletos, obterDiretorioBoletos } from './leitura-planilhas.js';
import { normalizarIdEmpresa } from './empresas.js';
import { Boleto } from '../tipos/boletos.js';

const CACHE_TTL = 10000;

let cache: { boletos: Boleto[]; timestamp: number } | null = null;

// Incrementa a cada escrita nas planilhas. A interface consulta esse numero
// para saber quando recarregar a lista (ex.: apos uma importacao automatica).
let versaoDados = 0;

export function obterBoletos(): Boleto[] {
  const agora = Date.now();
  if (cache && agora - cache.timestamp < CACHE_TTL) {
    return cache.boletos;
  }

  const diretorioBoletos = obterDiretorioBoletos();

  try {
    const arquivos = lerArquivosBoletos();
    let todosBoletos: Boleto[] = [];

    for (const arquivo of arquivos) {
      const caminhoArquivo = path.join(diretorioBoletos, arquivo);
      const match = arquivo.match(/^(.*?)(20\d{2})\.xlsx$/i);
      if (!match) continue;

      const empresa = normalizarIdEmpresa(match[1] || '');
      const ano = Number(match[2]);
      if (!empresa) continue;
      if (!Number.isFinite(ano)) continue;

      todosBoletos = todosBoletos.concat(lerBoletos(caminhoArquivo, empresa, ano));
    }

    cache = { boletos: todosBoletos, timestamp: agora };
    return todosBoletos;
  } catch (erro) {
    console.error('Erro ao carregar boletos:', erro);
    return [];
  }
}

export function invalidarCache() {
  cache = null;
  versaoDados += 1;
}

export function obterVersaoDados(): number {
  return versaoDados;
}

export function normalizarNossoNumero(valor: string): string {
  return valor.replace(/[.\-\s]/g, '');
}
