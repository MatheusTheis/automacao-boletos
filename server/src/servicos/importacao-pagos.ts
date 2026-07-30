import { PDFParse } from 'pdf-parse';
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';
import { RegistroPagoPdf } from '../tipos/boletos.js';
import { listarEmpresas, normalizarIdEmpresa } from './empresas.js';

dayjs.extend(customParseFormat);

const MARCADOR_FIM_CABECALHO = 'Valor Deb./Cred. Tipo';

const REGEX_LINHA_DETALHE =
  /(\d{2}\/\d{2}\/\d{4})\s+(.+?)\s+(\d{10})\s+(\d+\/\d+)\s+(\d{2}\/\d{2}\/\d{4})\s+R\$\s*([\d.,]+)\s+R\$\s*([\d.,]+)\s+R\$\s*([\d.,]+)\s+R\$\s*([\d.,]+)/g;

function converterDataBrasileiraParaIso(data: string): string {
  return dayjs(data, 'DD/MM/YYYY', true).format('YYYY-MM-DD');
}

function converterValorBrasileiro(valor: string): number {
  const numero = Number.parseFloat(valor.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(numero) ? numero : 0;
}

export async function extrairTextoPdf(bufferPdf: Buffer): Promise<string> {
  const parser = new PDFParse({ data: bufferPdf });
  try {
    const resultado = await parser.getText();
    return resultado.text.replace(/\s+/g, ' ').trim();
  } finally {
    await parser.destroy();
  }
}

function compactarParaComparacao(valor: string): string {
  return normalizarIdEmpresa(valor).replace(/_/g, '');
}

export function detectarEmpresaPeloTexto(textoAchatado: string): string | null {
  const match = textoAchatado.match(/Benefici[áa]rio:\s*[\d.\-]+\s*\/\s*(.+?)\s*Data:/i);
  const nomeBeneficiario = match?.[1];
  if (!nomeBeneficiario) {
    return null;
  }

  // O extrator de PDF as vezes insere espacos indevidos no meio de palavras
  // do cabecalho (ex.: "CEMA VI MA QUINA S"), entao a comparacao ignora
  // espacos por completo em vez de depender de limites de palavra.
  const nomeCompacto = compactarParaComparacao(nomeBeneficiario);
  const empresas = listarEmpresas();

  const encontrada = empresas.find(empresa => nomeCompacto.includes(compactarParaComparacao(empresa.id)));

  return encontrada?.id || null;
}

export function extrairRegistrosPagos(textoAchatado: string): RegistroPagoPdf[] {
  const indiceCabecalho = textoAchatado.indexOf(MARCADOR_FIM_CABECALHO);
  const textoTabela = indiceCabecalho >= 0 ? textoAchatado.slice(indiceCabecalho + MARCADOR_FIM_CABECALHO.length) : textoAchatado;

  const registros: RegistroPagoPdf[] = [];
  const regex = new RegExp(REGEX_LINHA_DETALHE);
  let resultado: RegExpExecArray | null;

  while ((resultado = regex.exec(textoTabela)) !== null) {
    const [, dataPagamento, nomePagador, nossoNumero, seuNumero, dataVencimento, valorTitulo, , , valorDebitoCredito] = resultado;

    registros.push({
      dataPagamento: converterDataBrasileiraParaIso(dataPagamento),
      nomePagador: nomePagador.trim(),
      nossoNumero: nossoNumero.trim(),
      seuNumero: seuNumero.trim(),
      dataVencimento: converterDataBrasileiraParaIso(dataVencimento),
      valorTitulo: converterValorBrasileiro(valorTitulo),
      valorDebitoCredito: converterValorBrasileiro(valorDebitoCredito),
    });
  }

  return registros;
}

export async function parsearPdfPagos(
  bufferPdf: Buffer
): Promise<{ empresaDetectada: string | null; registros: RegistroPagoPdf[] }> {
  const textoAchatado = await extrairTextoPdf(bufferPdf);

  return {
    empresaDetectada: detectarEmpresaPeloTexto(textoAchatado),
    registros: extrairRegistrosPagos(textoAchatado),
  };
}
