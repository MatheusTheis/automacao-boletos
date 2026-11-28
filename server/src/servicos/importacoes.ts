import { marcarComoPago } from './escrita-planilhas.js';
import { parsearPdfPagos } from './importacao-pagos.js';
import { montarIdPendencia, salvarPendencias } from './conferencia-pagamentos.js';
import { invalidarCache, normalizarNossoNumero, obterBoletos } from './repositorio-boletos.js';
import { ItemConferenciaPagamento } from '../tipos/boletos.js';

export interface ResultadoImportacaoPagos {
  empresa: string;
  totalRegistros: number;
  aplicados: number;
  pendentes: number;
  divergencias: number;
  naoEncontrados: number;
}

export class ErroImportacao extends Error {}

export async function importarPdfPagos(bufferPdf: Buffer, empresaForcada?: string): Promise<ResultadoImportacaoPagos> {
  const { empresaDetectada, registros } = await parsearPdfPagos(bufferPdf);
  const empresa = empresaForcada || empresaDetectada || '';

  if (!empresa) {
    throw new ErroImportacao(
      'Nao foi possivel identificar a empresa beneficiaria no PDF. Selecione uma empresa antes de importar.'
    );
  }

  if (registros.length === 0) {
    throw new ErroImportacao('Nenhum registro de titulo liquidado encontrado no PDF.');
  }

  const boletosSistema = obterBoletos().filter(boleto => boleto.empresa === empresa);
  const agora = new Date().toISOString();
  const pendencias: ItemConferenciaPagamento[] = [];
  let aplicados = 0;

  for (const registro of registros) {
    const numeroNormalizado = normalizarNossoNumero(registro.nossoNumero);
    const boletoEncontrado = boletosSistema.find(
      boleto => normalizarNossoNumero(boleto.nossoNumero) === numeroNormalizado
    );

    if (!boletoEncontrado) {
      pendencias.push({
        id: montarIdPendencia(empresa, registro.nossoNumero),
        empresa,
        motivo: 'NAO_ENCONTRADO',
        criadoEm: agora,
        antes: null,
        depois: registro,
      });
      continue;
    }

    const valorBate = Math.abs(boletoEncontrado.valor - registro.valorTitulo) < 0.01;

    if (valorBate) {
      marcarComoPago(boletoEncontrado, registro.dataPagamento, registro.valorDebitoCredito);
      aplicados += 1;
      continue;
    }

    pendencias.push({
      id: montarIdPendencia(empresa, registro.nossoNumero),
      empresa,
      motivo: 'DIVERGENCIA_VALOR',
      criadoEm: agora,
      antes: boletoEncontrado,
      depois: registro,
    });
  }

  if (pendencias.length > 0) {
    salvarPendencias(pendencias);
  }

  if (aplicados > 0) {
    invalidarCache();
  }

  return {
    empresa,
    totalRegistros: registros.length,
    aplicados,
    pendentes: pendencias.length,
    divergencias: pendencias.filter(item => item.motivo === 'DIVERGENCIA_VALOR').length,
    naoEncontrados: pendencias.filter(item => item.motivo === 'NAO_ENCONTRADO').length,
  };
}
