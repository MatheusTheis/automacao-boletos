import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { obterDiretorioBoletos } from './leitura-planilhas.js';
import { marcarComoPago, registrarNovoBoleto } from './escrita-planilhas.js';
import { invalidarCache, normalizarNossoNumero, obterBoletos } from './repositorio-boletos.js';
import { RegistroRemessa } from './parser-remessa.js';
import { parsearPdfPagos } from './importacao-pagos.js';
import { montarIdPendencia, salvarPendencias } from './conferencia-pagamentos.js';
import { ItemConferenciaPagamento } from '../tipos/boletos.js';

/**
 * Fila de revisao: o que o monitoramento de pastas encontrou e que ainda nao
 * foi aplicado nas planilhas. Nada e gravado no Excel ate o usuario aceitar
 * (no modal de boas-vindas ou pelo aviso na tela).
 *
 * Dois tipos de item:
 *  - "novo": boleto da remessa cujo nosso numero nao existe em nenhum ano da
 *    empresa (mesma regra do cadastro). Ao aceitar, registrarNovoBoleto grava
 *    e confere a duplicidade de novo.
 *  - "pagamento": titulo do PDF de liquidados que bate (nosso numero e valor)
 *    com um boleto em aberto. Ao aceitar, o boleto e marcado como pago.
 *    Valor divergente ou boleto inexistente vao para a Conferencia de
 *    Pagamentos, como na importacao manual.
 */

const ARQUIVO_REVISAO = '_revisao-boletos.json';

export type TipoItemRevisao = 'novo' | 'pagamento';

export interface BoletoEmRevisao {
  id: string;
  tipo: TipoItemRevisao;
  empresa: string;
  cliente: string;
  nossoNumero: string;
  valor: number;
  emissao: string;
  vencimento: string;
  arquivoOrigem: string;
  detectadoEm: string;
  // so em "pagamento"
  dataPagamento?: string;
  valorPago?: number;
}

export interface ResultadoDecisao {
  aceitos: number;
  duplicados: number;
  rejeitados: number;
  descartados: number;
  erros: { id: string; nossoNumero: string; erro: string }[];
}

function caminhoArquivo() {
  return path.join(obterDiretorioBoletos(), ARQUIVO_REVISAO);
}

function lerFila(): BoletoEmRevisao[] {
  try {
    if (!fs.existsSync(caminhoArquivo())) return [];
    const dados = JSON.parse(fs.readFileSync(caminhoArquivo(), 'utf-8'));
    if (!Array.isArray(dados)) return [];
    // itens gravados antes de existir o tipo "pagamento" sao boletos novos
    return dados.map((item: BoletoEmRevisao) => ({ ...item, tipo: item.tipo || 'novo' }));
  } catch (erro) {
    console.error('[revisao] Erro ao ler fila de revisao:', erro);
    return [];
  }
}

function gravarFila(itens: BoletoEmRevisao[]) {
  fs.mkdirSync(obterDiretorioBoletos(), { recursive: true });
  fs.writeFileSync(caminhoArquivo(), JSON.stringify(itens, null, 2), 'utf-8');
}

function chave(tipo: TipoItemRevisao, empresa: string, nossoNumero: string) {
  return `${tipo}|${empresa}|${normalizarNossoNumero(nossoNumero)}`;
}

export function listarFilaRevisao(): BoletoEmRevisao[] {
  return lerFila().sort((a, b) => a.tipo.localeCompare(b.tipo) || a.vencimento.localeCompare(b.vencimento));
}

/**
 * Coloca na fila os registros da remessa que ainda nao existem.
 */
export function enfileirarRegistrosRemessa(
  empresa: string,
  registros: RegistroRemessa[],
  arquivoOrigem: string
): { novos: number; jaCadastrados: number; jaNaFila: number } {
  const cadastrados = new Set(
    obterBoletos()
      .filter(b => b.empresa === empresa)
      .map(b => chave('novo', empresa, b.nossoNumero))
  );
  const fila = lerFila();
  const naFila = new Set(fila.map(item => chave(item.tipo, item.empresa, item.nossoNumero)));
  const agora = new Date().toISOString();
  let novos = 0;
  let jaCadastrados = 0;
  let jaNaFila = 0;

  for (const registro of registros) {
    const k = chave('novo', empresa, registro.nossoNumero);
    if (cadastrados.has(k)) {
      jaCadastrados += 1;
      continue;
    }
    if (naFila.has(k)) {
      jaNaFila += 1;
      continue;
    }
    naFila.add(k);
    fila.push({
      id: randomUUID(),
      tipo: 'novo',
      empresa,
      cliente: registro.cliente.trim(),
      nossoNumero: registro.nossoNumero.trim(),
      valor: registro.valor,
      emissao: registro.emissao,
      vencimento: registro.vencimento,
      arquivoOrigem,
      detectadoEm: agora,
    });
    novos += 1;
  }

  if (novos > 0) gravarFila(fila);
  return { novos, jaCadastrados, jaNaFila };
}

export class ErroLeituraPdf extends Error {}

/**
 * Le um PDF de titulos liquidados e coloca na fila os pagamentos que batem
 * com boletos em aberto. Divergencias vao para a Conferencia de Pagamentos.
 */
export async function enfileirarPagamentosPdf(
  bufferPdf: Buffer,
  empresaPasta: string,
  arquivoOrigem: string
): Promise<{ empresa: string; novos: number; jaPagos: number; jaNaFila: number; conferencia: number }> {
  const { empresaDetectada, registros } = await parsearPdfPagos(bufferPdf);
  const empresa = empresaDetectada || empresaPasta;

  if (!empresa) {
    throw new ErroLeituraPdf('Nao foi possivel identificar a empresa no PDF. Defina a empresa da pasta.');
  }
  if (registros.length === 0) {
    throw new ErroLeituraPdf('Nenhum titulo liquidado encontrado no PDF.');
  }

  const boletosEmpresa = obterBoletos().filter(boleto => boleto.empresa === empresa);
  const fila = lerFila();
  const naFila = new Set(fila.map(item => chave(item.tipo, item.empresa, item.nossoNumero)));
  const agora = new Date().toISOString();
  const pendencias: ItemConferenciaPagamento[] = [];
  let novos = 0;
  let jaPagos = 0;
  let jaNaFila = 0;

  for (const registro of registros) {
    const numero = normalizarNossoNumero(registro.nossoNumero);
    const boleto = boletosEmpresa.find(item => normalizarNossoNumero(item.nossoNumero) === numero);

    if (!boleto) {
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

    if (boleto.status === 'pago') {
      jaPagos += 1;
      continue;
    }

    if (Math.abs(boleto.valor - registro.valorTitulo) >= 0.01) {
      pendencias.push({
        id: montarIdPendencia(empresa, registro.nossoNumero),
        empresa,
        motivo: 'DIVERGENCIA_VALOR',
        criadoEm: agora,
        antes: boleto,
        depois: registro,
      });
      continue;
    }

    const k = chave('pagamento', empresa, boleto.nossoNumero);
    if (naFila.has(k)) {
      jaNaFila += 1;
      continue;
    }
    naFila.add(k);
    fila.push({
      id: randomUUID(),
      tipo: 'pagamento',
      empresa,
      cliente: boleto.cliente,
      nossoNumero: boleto.nossoNumero,
      valor: boleto.valor,
      emissao: boleto.emissao,
      vencimento: boleto.vencimento,
      arquivoOrigem,
      detectadoEm: agora,
      dataPagamento: registro.dataPagamento,
      valorPago: registro.valorDebitoCredito,
    });
    novos += 1;
  }

  if (pendencias.length > 0) salvarPendencias(pendencias);
  if (novos > 0) gravarFila(fila);
  return { empresa, novos, jaPagos, jaNaFila, conferencia: pendencias.length };
}

/** Aceita os itens indicados (ou todos, se ids nao for informado). */
export function aceitarItens(ids?: string[]): ResultadoDecisao {
  const fila = lerFila();
  const alvo = ids ? new Set(ids) : null;
  const restantes: BoletoEmRevisao[] = [];
  const resultado: ResultadoDecisao = { aceitos: 0, duplicados: 0, rejeitados: 0, descartados: 0, erros: [] };
  const boletos = obterBoletos();

  for (const item of fila) {
    if (alvo && !alvo.has(item.id)) {
      restantes.push(item);
      continue;
    }

    if (item.tipo === 'pagamento') {
      const numero = normalizarNossoNumero(item.nossoNumero);
      const boleto = boletos.find(b => b.empresa === item.empresa && normalizarNossoNumero(b.nossoNumero) === numero);
      if (!boleto) {
        resultado.rejeitados += 1;
        resultado.erros.push({ id: item.id, nossoNumero: item.nossoNumero, erro: 'Boleto nao encontrado nas planilhas.' });
        restantes.push(item);
      } else if (boleto.status === 'pago') {
        // ja recebeu baixa por outro caminho enquanto esperava revisao
        resultado.duplicados += 1;
      } else if (marcarComoPago(boleto, item.dataPagamento || item.vencimento, item.valorPago)) {
        resultado.aceitos += 1;
      } else {
        resultado.rejeitados += 1;
        resultado.erros.push({ id: item.id, nossoNumero: item.nossoNumero, erro: 'Falha ao gravar o pagamento.' });
        restantes.push(item);
      }
      continue;
    }

    const r = registrarNovoBoleto({
      empresa: item.empresa,
      cliente: item.cliente,
      nossoNumero: item.nossoNumero,
      valor: item.valor,
      emissao: item.emissao,
      vencimento: item.vencimento,
    });

    if (r.sucesso) {
      resultado.aceitos += 1;
    } else if (r.codigo === 'DUPLICADO') {
      // Foi cadastrado por outro caminho enquanto esperava revisao: sai da fila.
      resultado.duplicados += 1;
    } else {
      resultado.rejeitados += 1;
      resultado.erros.push({ id: item.id, nossoNumero: item.nossoNumero, erro: r.erro });
      restantes.push(item);
    }
  }

  gravarFila(restantes);
  if (resultado.aceitos > 0) invalidarCache();
  return resultado;
}

export function descartarItens(ids: string[]): ResultadoDecisao {
  const alvo = new Set(ids);
  const fila = lerFila();
  const restantes = fila.filter(item => !alvo.has(item.id));
  gravarFila(restantes);
  return { aceitos: 0, duplicados: 0, rejeitados: 0, descartados: fila.length - restantes.length, erros: [] };
}
